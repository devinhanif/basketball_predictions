"""Independent "did it run?" watchdog for the launchd jobs.

A job that cannot start cannot alert (macOS TCC once blocked every /bin/sh job with exit 126 and
nothing fired). This checker runs from its own launchd label and judges the jobs from the outside:

* heartbeat files ``data/ops/heartbeat/<job>.json`` written by the shell wrappers at START and END
  (flat keys: ``job, mode, host, start_ts, end_ts, rc``); a stale start or ``rc != 0`` alerts;
* ``launchctl list`` last exit status of every ``local.nba.*`` label (exit-126 launch failures);
* the Kalshi snapshot job is judged from the mtime of its append-only ``snapshot.log`` (read only);
* the game-day probe (``evaluate_game_day``): from the first check at or after 09:00 ET on a day
  with a regular-season game, one alert per day (key ``gameday:<ET date>:<check>``) if the Mac is
  on battery, today's slate is not in the ``games`` table (read-only DuckDB, bounded wait), the
  morning job has no END today, or ``caffeinate`` is not running (the Mac slept on battery on
  opening night 2026-10-20 and nothing told anyone). A probe that cannot compute alerts as itself.

Alerts append to ``data/ops/ALERTS.md`` and raise a guarded macOS notification, de-duplicated:
the same condition is re-alerted only after ``REALERT_AFTER``. Read-only; no credentials.

CLI: ``python -m nba.ops.watchdog check [--no-notify]``.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta, tzinfo
from pathlib import Path
from zoneinfo import ZoneInfo

from nba.ops import live_capture as lc
from nba.ops.exitcodes import RC_INFORMATIONAL

#: the Mac's launchd calendar runs in local time; slots are rebuilt per local day so a DST change
#: (2026-11-01 fall back) moves yesterday's slots with it
SCHEDULE_TZ = ZoneInfo("America/Chicago")
#: launchd evaluates StartCalendarInterval in the timezone it captured when it started, not the
#: current one. The Mac's launchd has been up for months and still fires on Eastern time while the
#: wall clock is Central (2026-10-11: ``Hour 9`` ran at 08:20 CDT, the morning job at 07:00 CDT), so
#: the slots must be judged in that zone or every night raises two false "stale" alerts. Override:
#: env ``NBA_SCHEDULE_TZ`` or the one-line file ``data/ops/schedule_tz`` (machine-local, untracked;
#: delete it after a reboot/relogin once launchd has picked up the real zone).
TZ_FILE = "schedule_tz"
LABEL_PREFIX = "local.nba."
REALERT_AFTER = timedelta(hours=6)
ET = ZoneInfo("America/New_York")
#: the game-day probe starts at this ET wall-clock time
GAMEDAY_PROBE_FROM = time(9, 0)
#: alert keys with this prefix fire once per ET game day (the date is in the key), never every 6 h
GAMEDAY_PREFIX = "gameday:"
#: alert keys with this prefix fire once per day of the Mac's local clock (logs are named by it)
LOCALDAY_PREFIX = "localday:"
#: the Mac's local zone (None = the system's); tests set it
LOCAL_TZ: tzinfo | None = None
#: regular-season game ids ("002...")
REGULAR_SEASON_PREFIX = "002"
#: bounded wait for a writer on nba.duckdb: the probe never holds up the 10-minute check
GAMEDAY_DB_WAIT_S = 20.0
GAMEDAY_DB_RETRY_S = 5.0
KALSHI_LABEL = "local.nba.kalshi-snapshot"
#: the pre-tip window: loud, repeating alerts when the Mac can sleep or Kalshi capture is stale
PRETIP_ALERT_WINDOW = timedelta(hours=6)
KALSHI_FRESH = timedelta(minutes=30)
KALSHI_ALERT_WINDOW = timedelta(minutes=150)
OK_RC: dict[str, frozenset[int]] = {"daily-pretip": frozenset({0, RC_INFORMATIONAL})}


@dataclass(frozen=True)
class JobSpec:
    """Expected schedule of one job. ``kind``: interval | daily | hourly_window."""

    name: str
    label: str
    kind: str
    grace: timedelta
    interval: timedelta | None = None
    minutes: tuple[int, ...] = (0,)  # local minutes past each hour the job fires (slots)
    hours: tuple[int, ...] = ()  # local hours the job fires (slots)
    heartbeat: bool = True  # False: judged from ``log_path`` mtime instead
    #: alert when the wrapper reports this many consecutive skipped runs (lock held)
    max_skips: int | None = None
    #: judged only once the job has ever left a heartbeat or its launchd label is loaded: a job the
    #: maintainer has not installed yet is silent, an installed job that never starts still alerts
    optional: bool = False


JOBS: tuple[JobSpec, ...] = (
    JobSpec(
        "daily-pretip",
        "local.nba.daily-pretip",
        "slots",
        timedelta(minutes=25),
        minutes=(20, 50),  # keep in step with ops/install_launchd.sh and ops/vm/install_cron.sh
        hours=tuple(range(9, 23)),
        max_skips=3,
    ),
    JobSpec(
        "daily-morning",
        "local.nba.daily-morning",
        "slots",
        timedelta(minutes=45),
        minutes=(0,),
        hours=(8,),
        max_skips=1,
    ),
    JobSpec(
        "lineups",
        "local.nba.lineups",
        "interval",
        timedelta(minutes=10),
        timedelta(minutes=5),
        max_skips=6,
    ),
    JobSpec(
        # the app export (nba.ops.app_export, ops/launchd/local.nba.app-export.plist): two slots
        # an hour (:05 and :35) from 12 to 23 on the schedule clock, between the pretip runs (:20
        # + a few minutes, :50); most slots are a one-second no-op (nothing newer). Keep in step
        # with the plist.
        "app-export",
        "local.nba.app-export",
        "slots",
        timedelta(minutes=25),
        minutes=(5, 35),
        hours=tuple(range(12, 24)),
        max_skips=2,
        optional=True,
    ),
    JobSpec(
        # the beat-reporter poll (python -m nba.ingest.reporters tick, ops/launchd/
        # local.nba.reporters.plist): every 5 minutes, most ticks idle. Optional: silent until the
        # maintainer installs it. The tick also writes its own coverage alert at T-55.
        "reporters",
        "local.nba.reporters",
        "interval",
        timedelta(minutes=10),
        timedelta(minutes=5),
        optional=True,
    ),
    JobSpec(
        # the Kalshi prop price history build (nba.kalshi.prop_history_job, ops/launchd/
        # local.nba.kalshi-prop-history.plist): slots :02 :17 :32 :47 every hour; most are a
        # one-second no-op. Judged as an interval job (no start for 15 + 30 min = three missed
        # slots, skips included: a skip writes no start), since a slot grace longer than the
        # 15-minute spacing could never fire. Optional: silent until installed. Its game-day
        # checks (last success, live set age, final set) are evaluate_prop_history.
        "kalshi-prop-history",
        "local.nba.kalshi-prop-history",
        "interval",
        timedelta(minutes=30),
        timedelta(minutes=15),
        max_skips=4,
        optional=True,
    ),
    JobSpec(
        # the capture heal job (nba.ops.capture_heal, ops/launchd/local.nba.capture-heal.plist):
        # hourly at :10. Judged as an interval job with a two-hour grace (a slot skipped for the
        # daily lock or heavy.lock writes no start; two skipped hours are normal on a fit day).
        # The 6th consecutive skip alerts. Optional: silent until installed. Its open gaps are
        # evaluate_heal_gaps.
        "capture-heal",
        "local.nba.capture-heal",
        "interval",
        timedelta(hours=2),
        timedelta(hours=1),
        max_skips=6,
        optional=True,
    ),
    JobSpec(
        "kalshi-snapshot",
        "local.nba.kalshi-snapshot",
        "interval",
        timedelta(minutes=10),
        timedelta(minutes=15),
        heartbeat=False,
    ),
)


#: skip-only records written by a sub-step of a job (``<name>.skip.json``, no heartbeat of its own):
#: name -> consecutive skips that raise an alert. ``lineups_t30`` / ``lineups_t15``: run-t30 /
#: run-t15 gave up waiting for nba.duckdb (rc 75); one deferral is normal contention, two in a row
#: means that arm's rows are missing.
SKIP_ONLY: dict[str, int] = {"lineups_t30": 2, "lineups_t15": 2}


@dataclass(frozen=True)
class ShadowJob:
    """A shadow step that is not a launchd job: it writes its own heartbeat ``<name>.json`` from
    inside the pretip run (flat keys of the wrappers plus ``status``, ``consecutive_bad`` and
    ``month_block``). Alert after ``max_consecutive`` failed or skipped slate runs; a missed
    monthly install alerts at once past day ``install_deadline_day`` of the month."""

    name: str
    max_consecutive: int
    install_deadline_day: int | None = None


#: AVG_SHADOW_LIVE_2 (docs/prereg/AVG_SHADOW_LIVE_2.md, "What the steward builds" 6): alert after 3
#: consecutive failed or missing slate heartbeats on game days, 1 for a missed monthly weights
#: install past the 3rd. Silent until the step has written its first heartbeat (flag off = no
#: file = no alert).
#: COMBO_STOCKS_SHADOW (docs/prereg/COMBO_STOCKS_SHADOW.md, "What the steward builds" 1): the
#: same contract, heartbeat ``combo_shadow.json`` written by nba.daily.combo_shadow.run; no
#: monthly install.
SHADOW_JOBS: tuple[ShadowJob, ...] = (ShadowJob("avg_shadow", 3, 3), ShadowJob("combo_shadow", 3))


@dataclass(frozen=True)
class Alert:
    key: str  # stable dedupe key, e.g. "lineups:stale"
    message: str


def schedule_tz(ops_dir: Path | None = None) -> ZoneInfo:
    """Zone the calendar slots are written in: env, then ``<ops_dir>/schedule_tz``, then default."""
    name = os.environ.get("NBA_SCHEDULE_TZ", "").strip()
    if not name and ops_dir is not None:
        try:
            name = (ops_dir / TZ_FILE).read_text().strip()
        except OSError:
            name = ""
    if name:
        try:
            return ZoneInfo(name)
        except (KeyError, ValueError, OSError):
            pass  # a typo must not blind the watchdog: fall back to the default
    return SCHEDULE_TZ


def last_due(spec: JobSpec, now: datetime, tz: ZoneInfo = SCHEDULE_TZ) -> datetime:
    """Most recent time the job should have started at or before ``now`` (slots in ``tz``)."""
    if spec.kind == "interval":
        assert spec.interval is not None
        return now - spec.interval - spec.grace  # latest acceptable start, grace included
    local = now.astimezone(tz)
    slots = [
        datetime.combine(local.date() + timedelta(days=d), time(h, m), tzinfo=tz)
        for d in (0, -1)
        for h in spec.hours
        for m in spec.minutes
    ]
    return max(s for s in slots if s <= now)


def _parse_ts(value: object) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def read_skips(hb_dir: Path, job: str) -> int:
    """Consecutive skipped runs reported by the wrapper (``<job>.skip.json``); 0 when none.
    The skip record is separate from the run heartbeat so a skip never looks like a run."""
    try:
        data = json.loads((hb_dir / f"{job}.skip.json").read_text())
        return int(data["consecutive_skips"]) if data.get("status") == "skipped" else 0
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return 0


def read_skip_reason(hb_dir: Path, job: str) -> str | None:
    """The reason the wrapper recorded for its latest skip (``<job>.skip.json``), if any."""
    try:
        reason = json.loads((hb_dir / f"{job}.skip.json").read_text()).get("reason")
    except (OSError, ValueError, AttributeError):
        return None
    return str(reason) if reason else None


def read_heartbeat(hb_dir: Path, job: str) -> dict[str, object] | None:
    path = hb_dir / f"{job}.json"
    try:
        data = json.loads(path.read_text())
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def parse_launchctl(text: str) -> dict[str, int]:
    """Parse ``launchctl list`` (``PID<TAB>Status<TAB>Label``) into {label: last exit status}."""
    out: dict[str, int] = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) != 3 or not parts[2].startswith(LABEL_PREFIX):
            continue
        try:
            out[parts[2]] = int(parts[1])
        except ValueError:
            continue
    return out


def run_launchctl() -> str:
    try:
        res = subprocess.run(["launchctl", "list"], capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.SubprocessError):
        return ""
    return res.stdout


def evaluate(
    now: datetime,
    hb_dir: Path,
    launchctl_text: str,
    first_seen: datetime,
    kalshi_log: Path | None = None,
    jobs: tuple[JobSpec, ...] = JOBS,
    tz: ZoneInfo = SCHEDULE_TZ,
) -> list[Alert]:
    """Pure-ish health check: returns the alerts for the current moment (no dedupe)."""
    alerts: list[Alert] = []
    loaded = parse_launchctl(launchctl_text)
    for spec in jobs:
        if spec.optional and read_heartbeat(hb_dir, spec.name) is None and spec.label not in loaded:
            continue  # never installed (no heartbeat, label not loaded): nothing to judge yet
        due = last_due(spec, now, tz)
        start: datetime | None
        rc: object = None
        if spec.heartbeat:
            hb = read_heartbeat(hb_dir, spec.name)
            start = _parse_ts(hb.get("start_ts")) if hb else None
            end = _parse_ts(hb.get("end_ts")) if hb else None
            rc = hb.get("rc") if hb else None
            if hb and end is not None and start is not None and end >= start and rc is not None:
                ok = OK_RC.get(spec.name, frozenset({0}))
                if rc not in ok:
                    alerts.append(Alert(f"{spec.name}:rc", f"{spec.name} last run exited rc={rc}"))
        else:
            mtime = None
            if kalshi_log is not None and kalshi_log.exists():
                mtime = datetime.fromtimestamp(kalshi_log.stat().st_mtime).astimezone()
            start = mtime
        if spec.name == APP_EXPORT_JOB and spec.max_skips is not None:
            alerts += app_export_skip_alerts(now, hb_dir, spec.max_skips, tz, jobs)
        elif spec.max_skips is not None and spec.heartbeat:
            n_skips = read_skips(hb_dir, spec.name)
            if n_skips >= spec.max_skips:
                why = (
                    read_skip_reason(hb_dir, spec.name)
                    or "lock held by another job or a stale lock"
                )
                alerts.append(
                    Alert(
                        f"{spec.name}:skipped",
                        f"{spec.name} skipped {n_skips} consecutive runs ({why}); "
                        "no predictions/ticks in that window",
                    )
                )
        reference = start if start is not None else first_seen
        if now > due + spec.grace and reference < due:
            if start is None:
                msg = f"{spec.name} has no heartbeat (expected since {due:%Y-%m-%d %H:%M})"
            else:
                msg = (
                    f"{spec.name} stale: last start {start:%Y-%m-%d %H:%M}, expected by {due:%H:%M}"
                )
            alerts.append(Alert(f"{spec.name}:stale", msg))
    for name, limit in SKIP_ONLY.items():
        n_skips = read_skips(hb_dir, name)
        if n_skips >= limit:
            alerts.append(
                Alert(
                    f"{name}:skipped",
                    f"{name} deferred {n_skips} consecutive times (nba.duckdb stayed busy past "
                    "the bounded wait); that arm's shadow rows are missing",
                )
            )
    alerts += evaluate_shadow_jobs(now, hb_dir, tz)
    status = parse_launchctl(launchctl_text)
    for label, code in sorted(status.items()):
        if code != 0 and label != "local.nba.watchdog":
            if label == KALSHI_LABEL and code == 1:
                # unmatched player names make every run exit 1; judged by content in
                # evaluate_game_day (snapshot age + FAILED series). Other codes still alert.
                continue
            alerts.append(
                Alert(f"{label}:launchctl", f"launchctl last exit status {code} for {label}")
            )
    return alerts


APP_EXPORT_JOB = "app-export"
MORNING_JOB = "daily-morning"


def _morning_due(export_date: date, tz: ZoneInfo, jobs: tuple[JobSpec, ...]) -> datetime:
    """When the morning job of ``export_date`` should have ended (slot plus grace, slot clock)."""
    spec = next((j for j in (*jobs, *JOBS) if j.name == MORNING_JOB), None)
    if spec is None or not spec.hours:
        return datetime.combine(export_date, time(9, 0), tzinfo=tz)
    slot = datetime.combine(export_date, time(spec.hours[0], spec.minutes[0]), tzinfo=tz)
    return slot + spec.grace


def app_export_skip_alerts(
    now: datetime,
    hb_dir: Path,
    max_skips: int,
    tz: ZoneInfo = SCHEDULE_TZ,
    jobs: tuple[JobSpec, ...] = JOBS,
) -> list[Alert]:
    """The app export's skip alert, with its reason and count (2026-12-02).

    Silent when the latest skip is EXPECTED: recorded before the morning job of its export date
    was due (the 23:05 / 23:35 slots build for tomorrow's ET date, whose morning run is 08:00), so
    "morning heartbeat is stale" there is the normal state of the night, not a failure. Otherwise
    one alert at ``max_skips`` consecutive skips, keyed once per ET day per distinct reason (digits
    masked, so "ended 08:16" and "ended 08:17" are one reason): a changed reason alerts again, the
    same reason does not repeat every tick or every 6 h. A cleared skip record (an export or a
    no-op ran) is silence. The count includes any expected night skips before it."""
    try:
        rec = json.loads((hb_dir / f"{APP_EXPORT_JOB}.skip.json").read_text())
    except (OSError, ValueError):
        return []
    if not isinstance(rec, dict) or rec.get("status") != "skipped":
        return []
    try:
        n = int(rec.get("consecutive_skips", 0))
    except (TypeError, ValueError):
        n = 0
    if n < max_skips:
        return []
    reason = str(rec.get("reason") or "no reason recorded")
    ts = _parse_ts(rec.get("ts"))
    exp: date | None = None
    with contextlib.suppress(TypeError, ValueError):
        exp = date.fromisoformat(str(rec.get("export_date")))
    if exp is None and ts is not None:
        exp = ts.astimezone(ET).date()  # older records: the export date is the ET date of the run
    if ts is not None and exp is not None and ts < _morning_due(exp, tz, jobs):
        return []  # the night slots for tomorrow, before its morning run: expected
    norm = re.sub(r"\d+", "#", reason)
    when = f" at {ts.astimezone(tz):%H:%M}" if ts is not None else ""
    return [
        Alert(
            f"{GAMEDAY_PREFIX}{now.astimezone(ET):%Y-%m-%d}:{APP_EXPORT_JOB}:skipped:{norm}",
            f"{APP_EXPORT_JOB} skipped {n} consecutive runs, latest{when} for "
            f"{exp or 'unknown date'}: {reason}; the app still shows the previous export",
        )
    ]


#: a shadow heartbeat whose last activity is older than this is a flag that was switched off: silent
SHADOW_IDLE_AFTER = timedelta(days=3)
#: a run that wrote its START but no END within this long died mid-run
SHADOW_RUN_TIMEOUT = timedelta(minutes=30)


def evaluate_shadow_jobs(
    now: datetime,
    hb_dir: Path,
    tz: ZoneInfo = SCHEDULE_TZ,
    jobs: tuple[ShadowJob, ...] = SHADOW_JOBS,
) -> list[Alert]:
    """Alerts for the in-process shadow steps from their heartbeat files (no file, or no
    activity for ``SHADOW_IDLE_AFTER`` = flag off: silent)."""
    alerts: list[Alert] = []
    for spec in jobs:
        hb = read_heartbeat(hb_dir, spec.name)
        if not hb:
            continue
        start, end = _parse_ts(hb.get("start_ts")), _parse_ts(hb.get("end_ts"))
        last = end or start
        if last is None:
            continue
        if last.tzinfo is None:
            last = last.replace(tzinfo=UTC)  # the step writes naive UTC
        if now - last > SHADOW_IDLE_AFTER:
            continue
        if end is None and start is not None and now - last > SHADOW_RUN_TIMEOUT:
            alerts.append(
                Alert(
                    f"{spec.name}:hung",
                    f"{spec.name} started {last:%Y-%m-%d %H:%M} UTC and never finished "
                    "(died mid-run); the shadow is missing rows, production is unaffected",
                )
            )
        bad = hb.get("consecutive_bad")
        if isinstance(bad, int) and bad >= spec.max_consecutive:
            alerts.append(
                Alert(
                    f"{spec.name}:failed",
                    f"{spec.name} failed or skipped {bad} consecutive slate runs (last status "
                    f"{hb.get('status')}); the shadow is missing rows, production is unaffected",
                )
            )
        block, today = hb.get("month_block"), now.astimezone(tz)
        past_deadline = spec.install_deadline_day is not None and (
            today.day > spec.install_deadline_day
        )
        behind = isinstance(block, str) and block < today.strftime("%Y-%m")
        if past_deadline and (behind or hb.get("stale_model") is True):
            alerts.append(
                Alert(
                    f"{spec.name}:install",
                    f"{spec.name} is serving stale weights for {today:%Y-%m} (newest bundle "
                    f"{block}); rows are written stale_model=1 (deadline: the 1st, alert after "
                    f"the {spec.install_deadline_day}th)",
                )
            )
    return alerts


def on_battery() -> bool:
    """True when ``pmset -g batt`` reports battery power ("Battery Power" vs "AC Power")."""
    res = subprocess.run(["pmset", "-g", "batt"], capture_output=True, text=True, timeout=10)
    return "Battery Power" in res.stdout


def caffeinate_running() -> bool:
    """True when a ``caffeinate`` process exists (``pgrep -x`` exit 0); exit 1 = none; any other
    exit is an error, not "not running"."""
    rc = subprocess.run(["pgrep", "-x", "caffeinate"], capture_output=True, timeout=10).returncode
    if rc not in (0, 1):
        raise RuntimeError(f"pgrep exit {rc}")
    return rc == 0


def todays_tips(data_dir: Path, today: date) -> dict[str, datetime]:
    """Regular-season game_id -> tip time (UTC) whose ET date is ``today``: the schedule cache,
    plus the live tips parquet (real tip times, which can move a game across midnight)."""
    tips_by_id: dict[str, datetime] = {}
    read_any = False
    y = today.year if today.month >= 8 else today.year - 1
    cache = data_dir / "schedule_cache" / f"schedule_{y}-{(y + 1) % 100:02d}.json"
    try:
        rows = json.loads(cache.read_text())
        read_any = True
    except (OSError, ValueError):
        rows = []
    for row in rows:
        gid, tip = str(row[0]), datetime.fromisoformat(row[1]).replace(tzinfo=UTC)
        if gid.startswith(REGULAR_SEASON_PREFIX) and tip.astimezone(ET).date() == today:
            tips_by_id[gid] = tip
    tips = data_dir / "schedule" / f"live_tips_{y}-{(y + 1) % 100:02d}.parquet"
    if tips.exists():
        import polars as pl

        try:
            tip_rows = list(pl.read_parquet(tips).iter_rows(named=True))
            read_any = True
        except Exception:  # unreadable parquet: judged by whether the cache was read
            tip_rows = []
        for r in tip_rows:
            gid = str(r["gameId"])
            tip = datetime.fromisoformat(str(r["gameDateTimeUTC"]).replace("Z", "+00:00"))
            if gid.startswith(REGULAR_SEASON_PREFIX) and tip.astimezone(ET).date() == today:
                tips_by_id[gid] = tip  # the live tip time wins over the cached one
    if not read_any:  # "nothing could be read" must never look like "no games today"
        raise FileNotFoundError(f"no readable schedule source for {today} under {data_dir}")
    return tips_by_id


def todays_slate(data_dir: Path, today: date) -> list[str]:
    """Regular-season game_ids whose ET date is ``today`` (see ``todays_tips``)."""
    return sorted(todays_tips(data_dir, today))


def kalshi_snapshot_status(kalshi_dir: Path) -> tuple[datetime | None, list[str]]:
    """(timestamp of the newest ``snapshot ...Z`` line in snapshot.log, series that FAILED in that
    run according to snapshot.err). Read only. ``snapshot`` exits 1 whenever any player name is
    unmatched, so launchd's exit status cannot tell a failed fetch from a clean run; this can."""
    last: datetime | None = None
    try:
        with (kalshi_dir / "snapshot.log").open("rb") as fh:
            fh.seek(0, os.SEEK_END)
            fh.seek(max(0, fh.tell() - 65536))
            for line in fh.read().decode("utf-8", "replace").splitlines():
                if line.startswith("snapshot "):
                    last = _parse_ts(line[9:].split(" ", 1)[0].replace("Z", "+00:00")) or last
    except OSError:
        return None, []
    failed: list[str] = []
    if last is not None:
        stamp = last.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S")
        try:
            with (kalshi_dir / "snapshot.err").open("rb") as fh:
                fh.seek(0, os.SEEK_END)
                fh.seek(max(0, fh.tell() - 131072))
                for line in fh.read().decode("utf-8", "replace").splitlines():
                    parts = line.split(" ", 2)
                    if line.startswith(stamp) and len(parts) > 2 and parts[1] == "FAILED":
                        failed.append(parts[2].split(":", 1)[0])
        except OSError:
            pass
    return last, failed


class DbBusy(Exception):
    """nba.duckdb stayed write-locked past the bounded wait: try again at the next check."""


def games_in_db(db_path: Path, game_ids: Sequence[str]) -> set[str]:
    """The subset of ``game_ids`` present in ``games`` (read-only, bounded wait on a writer)."""
    import duckdb

    from nba.ops.coverage import connect_ro

    try:
        con = connect_ro(db_path, retry_s=GAMEDAY_DB_RETRY_S, max_s=GAMEDAY_DB_WAIT_S)
    except duckdb.IOException as e:
        if "lock" in str(e).lower():
            raise DbBusy(str(e)) from e
        raise
    try:
        ph = ",".join("?" for _ in game_ids)
        rows = con.execute(
            f"SELECT game_id FROM games WHERE game_id IN ({ph})",  # noqa: S608
            list(game_ids),
        ).fetchall()
    finally:
        con.close()
    return {str(r[0]) for r in rows}


def evaluate_game_day(
    now: datetime,
    ops_dir: Path,
    *,
    battery: Callable[[], bool] = on_battery,
    caffeinate: Callable[[], bool] = caffeinate_running,
    slate_fn: Callable[[Path, date], list[str]] = todays_slate,
    present_fn: Callable[[Path, Sequence[str]], set[str]] = games_in_db,
    data_dir: Path | None = None,
    db_path: Path | None = None,
    tips_fn: Callable[[Path, date], dict[str, datetime]] = todays_tips,
    kalshi_fn: Callable[[Path], tuple[datetime | None, list[str]]] = kalshi_snapshot_status,
    live_fn: Callable[[Path, datetime, Sequence[datetime], date], str | None] | None = None,
    pulls_fn: Callable[[Path, datetime, dict[str, datetime]], list[str]] | None = None,
) -> list[Alert]:
    """Game-day probe: silent off game days and before 09:00 ET; otherwise the four checks.

    Every alert key is ``gameday:<ET date>:<check>``. ``battery``, ``caffeinate``, ``slate_fn`` and
    ``present_fn`` are injected (real ``pmset`` / ``pgrep`` / schedule files / read-only DuckDB by
    default). A check that cannot compute becomes its own ``...:probe`` alert; nothing raises."""
    local = now.astimezone(ET)
    if local.time() < GAMEDAY_PROBE_FROM:
        return []
    day = f"{local.date():%Y-%m-%d}"
    prefix = f"{GAMEDAY_PREFIX}{day}"
    data = data_dir if data_dir is not None else ops_dir.parent
    db = db_path if db_path is not None else data.parent / "nba.duckdb"
    try:
        slate = slate_fn(data, local.date())
    except Exception as e:
        return [
            Alert(
                f"{prefix}:probe",
                f"game day {day}: probe cannot read the slate ({type(e).__name__}: {e})",
            )
        ]
    if not slate:
        return []
    alerts: list[Alert] = []

    def fail(check_name: str, e: Exception) -> None:
        alerts.append(
            Alert(
                f"{prefix}:probe-{check_name}",
                f"game day {day}: {check_name} probe could not compute ({type(e).__name__}: {e})",
            )
        )

    try:
        if battery():
            alerts.append(
                Alert(
                    f"{prefix}:battery",
                    f"game day {day}: on battery; plug in and run `caffeinate -dimsu`",
                )
            )
    except Exception as e:
        fail("battery", e)
    try:
        if not caffeinate():
            alerts.append(
                Alert(
                    f"{prefix}:caffeinate",
                    f"game day {day}: caffeinate is not running; run `caffeinate -dimsu`",
                )
            )
    except Exception as e:
        fail("caffeinate", e)
    try:
        hb = read_heartbeat(ops_dir / "heartbeat", "daily-morning")
        start = _parse_ts(hb.get("start_ts")) if hb else None
        end = _parse_ts(hb.get("end_ts")) if hb else None
        started_today = start is not None and start.astimezone(ET).date() == local.date()
        if not started_today:
            alerts.append(
                Alert(
                    f"{prefix}:morning",
                    f"game day {day}: the morning job has not started today; check "
                    "`launchctl list | grep daily-morning`; "
                    f"log data/ops/morning_{local:%Y%m%d}.log",
                )
            )
        elif end is None or (start is not None and end < start):
            assert start is not None
            elapsed = (now - start).total_seconds() / 60
            alerts.append(
                Alert(
                    f"{prefix}:morning",
                    f"game day {day}: the morning job started but has not ended "
                    f"({elapsed:.0f} min since start); check data/ops/morning_{local:%Y%m%d}.log",
                )
            )
    except Exception as e:
        fail("morning", e)
    # order matters for the 200-char notification: battery, caffeinate, morning, then slate
    try:
        have = present_fn(db, slate)
        missing = [g for g in slate if g not in have]
        if missing:
            alerts.append(
                Alert(
                    f"{prefix}:slate",
                    f"game day {day}: games table lacks today's slate: {len(missing)} of "
                    f"{len(slate)} game_ids missing (the pretip ingest writes today's slate at its "
                    "first run; this fires if no pretip run has happened yet)",
                )
            )
    except DbBusy:
        pass  # a writer holds nba.duckdb: judged again at the next check, not an alert
    except Exception as e:
        fail("slate", e)
    # pre-tip window: a sleeping Mac or a dark Kalshi capture cannot be backfilled (2026-10-23)
    all_tips: list[datetime] = []
    tip_map: dict[str, datetime] = {}
    try:
        tips = tips_fn(data, local.date())
        all_tips = list(tips.values())
        tip_map = dict(tips)
        upcoming = [t for t in tips.values() if t > now]
        first = min(upcoming) if upcoming else None  # the NEXT tip: later games stay covered
    except Exception:
        first = None  # unknown tips: the checks above stand as they were
    if first is not None and timedelta(0) < first - now <= PRETIP_ALERT_WINDOW:
        mins = int((first - now).total_seconds() // 60)
        for a in list(alerts):
            if a.key in (f"{prefix}:battery", f"{prefix}:caffeinate"):
                alerts.remove(a)
                alerts.append(
                    Alert(
                        f"{a.key}@{local:%H}",
                        f"ACTION NEEDED: next tip in {mins} min and the Mac can sleep. Plug in "
                        "AC power (caffeinate -s does nothing on battery and a closed lid still "
                        "sleeps), then run `caffeinate -dimsu`. " + a.message.split(": ", 1)[-1],
                    )
                )
        if first - now <= KALSHI_ALERT_WINDOW:
            try:
                last, failed = kalshi_fn(data / "kalshi")
                age = None if last is None else now - last
                if age is None or age > KALSHI_FRESH or failed:
                    why = (
                        "no snapshot found"
                        if age is None
                        else f"newest snapshot {int(age.total_seconds() // 60)} min old"
                    )
                    if failed:
                        why += f"; last run FAILED {', '.join(failed[:4])}"
                    half = "00" if local.minute < 30 else "30"
                    alerts.append(
                        Alert(
                            f"{prefix}:kalshi@{local:%H}{half}",
                            f"ACTION NEEDED: next tip in {mins} min, Kalshi capture not fresh "
                            f"({why}); pre-tip prices cannot be backfilled",
                        )
                    )
            except Exception as e:
                fail("kalshi", e)
    # nightly live capture (docs/DAILY_PIPELINE.md, "Live capture launcher"): inside its window
    # (first tip - 2 h .. last tip + 4 h) the capture heartbeat must be fresh; in-game prices cannot
    # be backfilled. Judged once the capture or its launcher has ever left a heartbeat (a night
    # nobody ever started it on stays silent), repeating every half hour like the Kalshi check.
    try:
        live_why = (live_fn or live_capture_problem)(ops_dir, now, all_tips, local.date())
        if live_why:
            half = "00" if local.minute < 30 else "30"
            alerts.append(
                Alert(
                    f"{prefix}:livecap@{local:%H}{half}",
                    f"ACTION NEEDED: live capture is not running ({live_why}); in-game "
                    "Kalshi prices cannot be backfilled. Start it: "
                    "launchctl kickstart gui/$(id -u)/"
                    "local.nba.live-capture-start (never start it by hand: a second writer can "
                    "overwrite raw files)",
                )
            )
    except Exception as e:
        fail("livecap", e)
    try:
        fresh_why = live_fresh_problem(ops_dir, now, all_tips, local.date())
        if fresh_why:
            half = "00" if local.minute < 30 else "30"
            alerts.append(
                Alert(
                    f"{prefix}:livefresh@{local:%H}{half}",
                    f"ESPN fresh poller degraded ({fresh_why}); the capture itself is running and "
                    "unaffected (do not kickstart it). See data/raw/live_<date>/fresh_errors.log "
                    "and fresh_stopped_reason in data/ops/heartbeat/live_capture.json. To stop "
                    "the poller set espn_fresh_interval_s: 0 in configs/live_capture.yaml.",
                )
            )
    except Exception as e:
        fail("livefresh", e)
    # pull orchestrator (docs/DESIGN_PULL_ORCHESTRATOR.md): Pinnacle freshness for games near
    # tip, and the pulls job heartbeat. Unknown (store held by a writer, nothing captured yet)
    # never alerts.
    try:
        for why in (pulls_fn or pulls_problems_default)(ops_dir, now, tip_map):
            half = "00" if local.minute < 30 else "30"
            kind = "heartbeat" if why.startswith("pulls job") else "pinnacle"
            alerts.append(
                Alert(f"{prefix}:pulls-{kind}@{local:%H}{half}", f"pull orchestrator: {why}")
            )
    except Exception as e:
        fail("pulls", e)
    return alerts


# ------------------------------------------------------------------------------------------------
# capture-gap alerts (2026-12-02, docs/reviews/capture_heal_build_2026-12-02.md): each fires at
# most once per ET day per condition (key ``gameday:<ET date>:<condition>``; see ``dedupe``).

#: power alert: on battery (or low) from this long before a tip until the game may still be live
POWER_TIP_WINDOW = timedelta(hours=6)
POWER_LIVE_AFTER = timedelta(hours=4)
LOW_BATTERY_PCT = 30


@dataclass(frozen=True)
class PowerState:
    on_battery: bool
    percent: int | None
    battery_sleep_min: int | None  # pmset "Battery Power" sleep setting; 0 = never


def parse_pmset_batt(text: str) -> tuple[bool, int | None]:
    """``pmset -g batt``: ("Now drawing from 'Battery Power'", "... 85%; discharging ...")."""
    m = re.search(r"(\d{1,3})%", text)
    return "Battery Power" in text, (int(m.group(1)) if m else None)


def parse_pmset_battery_sleep(text: str) -> int | None:
    """``pmset -g custom``: the ``sleep`` value of the "Battery Power:" block, or None."""
    block = False
    for line in text.splitlines():
        if line.strip().endswith(":"):
            block = line.strip().startswith("Battery Power")
            continue
        parts = line.split()
        if block and len(parts) == 2 and parts[0] == "sleep" and parts[1].isdigit():
            return int(parts[1])
    return None


def power_state() -> PowerState:
    """Reads ``pmset -g batt`` (source and charge, the same command as ``on_battery``) and
    ``pmset -g custom`` (the battery sleep setting). Read only."""
    batt = subprocess.run(["pmset", "-g", "batt"], capture_output=True, text=True, timeout=10)
    custom = subprocess.run(["pmset", "-g", "custom"], capture_output=True, text=True, timeout=10)
    on_batt, pct = parse_pmset_batt(batt.stdout)
    return PowerState(on_batt, pct, parse_pmset_battery_sleep(custom.stdout))


def tips_around(data_dir: Path, now: datetime) -> list[datetime]:
    """Tips of the ET game days of yesterday and today (a late game runs past midnight)."""
    today = now.astimezone(ET).date()
    out: list[datetime] = []
    for d in (today - timedelta(days=1), today):
        with contextlib.suppress(FileNotFoundError):
            out += list(todays_tips(data_dir, d).values())
    return out


def evaluate_power(
    now: datetime,
    ops_dir: Path,
    *,
    power_fn: Callable[[], PowerState] | None = None,
    tips_fn: Callable[[Path, datetime], list[datetime]] | None = None,
    data_dir: Path | None = None,
) -> list[Alert]:
    """On battery, or on battery under ``LOW_BATTERY_PCT``, within six hours before a tip or while
    a game may be live (tip .. tip + 4 h): the 11-25..11-30 hole (battery sleep = 1 minute, charge
    down to 1%). One line per ET day per condition."""
    data = data_dir if data_dir is not None else ops_dir.parent
    tips = (tips_fn or tips_around)(data, now)
    near = [t for t in tips if t - POWER_TIP_WINDOW <= now <= t + POWER_LIVE_AFTER]
    if not near:
        return []
    ps = (power_fn or power_state)()
    if not ps.on_battery:
        return []
    day = f"{now.astimezone(ET):%Y-%m-%d}"
    nxt = min(near)
    when = (
        f"next tip in {int((nxt - now).total_seconds() // 60)} min"
        if nxt > now
        else f"a game that tipped at {nxt.astimezone(ET):%H:%M} ET may be live"
    )
    pct = f"{ps.percent}%" if ps.percent is not None else "unknown charge"
    sleep_note = (
        f" Battery sleep is {ps.battery_sleep_min} min: Devin can run `sudo pmset -b sleep 0`."
        if ps.battery_sleep_min
        else ""
    )
    alerts = [
        Alert(
            f"{GAMEDAY_PREFIX}{day}:power-battery",
            f"ACTION NEEDED: the Mac is on battery ({pct}) and {when}; plug in AC power or "
            f"captures stop when it sleeps.{sleep_note}",
        )
    ]
    if ps.percent is not None and ps.percent < LOW_BATTERY_PCT:
        alerts.append(
            Alert(
                f"{GAMEDAY_PREFIX}{day}:power-low",
                f"ACTION NEEDED: battery at {ps.percent}% (< {LOW_BATTERY_PCT}%) and {when}; "
                "plug in now (the 11-29 capture died at 1%).",
            )
        )
    return alerts


#: the day's logs of the jobs that call the-odds-api.com (live capture ticks, pulls, the heal job)
ODDS_LOG_PREFIXES = ("lineups_", "pulls_", "capture_heal_")
_ODDS_AUTH = re.compile(r"DEACTIVATED_KEY|AuthError: HTTP 401")


def first_odds_auth_failure(ops_dir: Path, day: date) -> tuple[str, str] | None:
    """``(log file name, time stamp or '')`` of the first ``DEACTIVATED_KEY`` / ``AuthError: HTTP
    401`` line in ``day``'s odds capture logs (file date = the Mac's local date), else None. Only
    the file and the line's leading time stamp are returned, never the line itself."""
    for prefix in ODDS_LOG_PREFIXES:
        path = ops_dir / f"{prefix}{day:%Y%m%d}.log"
        try:
            fh = path.open("rb")
        except OSError:
            continue
        with fh:
            last_ts = ""
            for raw in fh:
                line = raw.decode("utf-8", "replace")
                m = re.match(r"\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\]", line)
                if m:
                    last_ts = m.group(1)
                if _ODDS_AUTH.search(line):
                    return path.name, last_ts
    return None


def evaluate_odds_auth(now: datetime, ops_dir: Path) -> list[Alert]:
    """The first vendor key refusal of the day (dead key 11-14..11-16, and nothing said so).
    Keyed by the Mac's local day, the same day the log file is named by (review m4): from 23:00
    CST the ET date is already tomorrow's, so an ET key would repeat the line and mask the next
    day's first refusal."""
    local_day = now.astimezone(LOCAL_TZ).date()
    hit = first_odds_auth_failure(ops_dir, local_day)
    if hit is None:
        return []
    name, ts = hit
    return [
        Alert(
            f"{LOCALDAY_PREFIX}{local_day:%Y-%m-%d}:odds-auth",
            f"ACTION NEEDED: the-odds-api.com refused the key (DEACTIVATED_KEY or HTTP 401) in "
            f"data/ops/{name}{' at ' + ts if ts else ''}; the sportsbook capture is dark until the "
            "account is fixed (card or plan: Devin's call).",
        )
    ]


HEAL_JOB = "capture-heal"
HEAL_STATUS = f"{HEAL_JOB}.status.json"
HEAL_OPEN_AFTER = timedelta(hours=24)


def evaluate_heal_gaps(now: datetime, ops_dir: Path) -> list[Alert]:
    """A capture gap older than 24 h that the heal job has not closed, from its status file
    (``heartbeat/capture-heal.status.json``). Kalshi: a hole whose end is over 24 h ago with
    requests still pending. Sportsbooks: only while odds healing is switched on (off, the open list
    is Devin's known choice, not a failure). Silent when the job has never run."""
    st = read_heartbeat(ops_dir / "heartbeat", HEAL_STATUS.removesuffix(".json"))
    if not st:
        return []
    cut = now.astimezone(UTC).replace(tzinfo=None) - HEAL_OPEN_AFTER
    old: list[str] = []
    streams = st.get("streams")
    for s in streams if isinstance(streams, list) else []:
        if not isinstance(s, dict):
            continue
        if s.get("stream") == "odds" and not s.get("enabled"):
            continue
        for item in s.get("open") or []:
            ref = _parse_ts(item.get("end") or item.get("tip"))
            if ref is None:
                continue
            if ref.tzinfo is not None:
                ref = ref.astimezone(UTC).replace(tzinfo=None)
            if ref < cut:
                old.append(f"{s.get('stream')} {item.get('gap_id') or item.get('key')}")
    if not old:
        return []
    return [
        Alert(
            f"{GAMEDAY_PREFIX}{now.astimezone(ET):%Y-%m-%d}:heal-open",
            f"capture heal: {len(old)} gap(s) older than 24 h still open ({', '.join(old[:3])}"
            f"{', ...' if len(old) > 3 else ''}); see data/ops/heartbeat/{HEAL_STATUS}",
        )
    ]


def pulls_problems_default(ops_dir: Path, now: datetime, tips: dict[str, datetime]) -> list[str]:
    from nba.odds.live_close import load_live_config
    from nba.pulls.config import load_pulls_config
    from nba.pulls.freshness import pulls_problems

    # the 60-minute rule leans on the hourly kinds (t240..t480, `extended`); without them it would
    # alarm on most games, so it is skipped rather than guessed at. Playoff ids (004/005) are out of
    # REGULAR_SEASON_PREFIX, so the check is silent then too.
    hourly = any(e.kind == "t240" for e in load_live_config().active_schedule())
    return pulls_problems(load_pulls_config(), ops_dir, now, tips, check_pinnacle=hourly)


PROP_HISTORY_JOB = "kalshi-prop-history"


def evaluate_prop_history(
    now: datetime,
    ops_dir: Path,
    *,
    data_dir: Path | None = None,
    tips_fn: Callable[[Path, date], dict[str, datetime]] = todays_tips,
) -> list[Alert]:
    """The prop price history job's own checks (``nba.kalshi.prop_history_job.problem``) for its
    current slate (ET date of now - 6 h, the launcher's rule) and whether the previous slate got
    its final set. Silent until the job has left a heartbeat (never installed: nothing)."""
    from nba.kalshi import prop_history_job as pj

    hb_dir = ops_dir / "heartbeat"
    hb = read_heartbeat(hb_dir, PROP_HISTORY_JOB)
    if hb is None:
        return []
    data = data_dir if data_dir is not None else ops_dir.parent
    export = data / "export" / "kalshi_prop_history"
    slate = (now.astimezone(ET) - timedelta(hours=6)).date()
    alerts: list[Alert] = []
    try:
        latest = json.loads((export / "latest" / "index.json").read_text())
    except (OSError, ValueError):
        latest = None
    for day in (slate, slate - timedelta(days=1)):
        try:
            tips = list(tips_fn(data, day).values())
        except Exception:
            # an unreadable schedule is the game-day probe's alert (gameday:<date>:probe); the
            # heartbeat checks above (JobSpec) still run, so this is not silence
            continue
        final = pj.read_final_index(export, day)
        why = (
            pj.problem(now, hb, latest, tips, day, final)
            if day == slate
            else pj.final_overdue(now, tips, day, final)
        )
        if why:
            alerts.append(Alert(f"{PROP_HISTORY_JOB}:{day}", why))
    return alerts


def live_capture_problem(
    ops_dir: Path, now: datetime, tips: Sequence[datetime], day: date
) -> str | None:
    hb_dir = ops_dir / "heartbeat"
    path = hb_dir / lc.HEARTBEAT
    hb = lc.read_json(path)
    if hb is None and not (hb_dir / lc.LAUNCH_HEARTBEAT).exists():
        return None  # never installed, never run by hand
    return lc.problem(now, tips, hb, lc.beat_time(path, hb), day)


def live_fresh_problem(
    ops_dir: Path, now: datetime, tips: Sequence[datetime], day: date
) -> str | None:
    """ESPN fresh poller trouble (own alert; the capture itself is running). None when off/idle."""
    if not tips:
        return None
    first, last = min(tips), max(tips)
    if not (first - lc.WINDOW_LEAD + lc.OPEN_GRACE <= now <= last + lc.WINDOW_TAIL):
        return None
    hb = lc.read_json(ops_dir / "heartbeat" / lc.HEARTBEAT)
    if hb is None or hb.get("date") != day.isoformat() or hb.get("status") in lc.FINISHED:
        return None
    if lc.problem(now, tips, hb, lc.beat_time(ops_dir / "heartbeat" / lc.HEARTBEAT, hb), day):
        return None  # the capture itself is down: the livecap alert owns that, no contradiction
    return lc.fresh_problem(hb, now)


def dedupe(
    alerts: list[Alert], state: dict[str, str], now: datetime
) -> tuple[list[Alert], dict[str, str]]:
    """Return alerts due now and the new state (resolved conditions are forgotten)."""
    fresh: list[Alert] = []
    # game-day keys stay in the state for the rest of their day even when the condition clears, so a
    # flapping condition does not alert twice; other days' keys are forgotten
    et_day = f"{now.astimezone(ET):%Y-%m-%d}"
    local_day = f"{now.astimezone(LOCAL_TZ):%Y-%m-%d}"
    new_state: dict[str, str] = {
        k: v
        for k, v in state.items()
        if (k.startswith(GAMEDAY_PREFIX) and k.split(":")[1] == et_day)
        or (k.startswith(LOCALDAY_PREFIX) and k.split(":")[1] == local_day)
    }
    for a in alerts:
        prev = _parse_ts(state.get(a.key))
        # the ET date (gameday:) or the local date (localday:) is in the key
        once_a_day = a.key.startswith((GAMEDAY_PREFIX, LOCALDAY_PREFIX))
        if prev is None or (not once_a_day and now - prev >= REALERT_AFTER):
            fresh.append(a)
            new_state[a.key] = now.isoformat()
        else:
            new_state[a.key] = state[a.key]
    return fresh, new_state


def notify(message: str) -> None:
    """macOS notification; silently skipped where osascript does not exist."""
    if shutil.which("osascript") is None:
        return
    text = message.replace('"', "'")
    with contextlib.suppress(OSError, subprocess.SubprocessError):
        subprocess.run(
            ["osascript", "-e", f'display notification "{text}" with title "NBA watchdog"'],
            capture_output=True,
            timeout=10,
        )


def write_heartbeat(hb_dir: Path, job: str, now: datetime, rc: int) -> None:
    hb_dir.mkdir(parents=True, exist_ok=True)
    rec = {
        "job": job,
        "mode": "check",
        "host": socket.gethostname(),
        "start_ts": now.isoformat(),
        "end_ts": now.isoformat(),
        "rc": rc,
    }
    (hb_dir / f"{job}.json").write_text(json.dumps(rec))


def check(
    ops_dir: Path,
    now: datetime | None = None,
    launchctl_text: str | None = None,
    kalshi_log: Path | None = None,
    notifier: Callable[[str], None] | None = notify,
    gameday: Callable[[datetime, Path], list[Alert]] | None = None,
) -> list[Alert]:
    """Run one check; append new alerts to ALERTS.md and notify. Returns the alerts emitted."""
    now = now or datetime.now().astimezone()
    ops_dir.mkdir(parents=True, exist_ok=True)
    state_path = ops_dir / "watchdog_state.json"
    try:
        state = json.loads(state_path.read_text())
    except (OSError, ValueError):
        state = {}
    first_seen = _parse_ts(state.get("_first_seen")) or now
    alerts_state = {k: v for k, v in state.items() if not k.startswith("_")}
    text = run_launchctl() if launchctl_text is None else launchctl_text
    kl = kalshi_log if kalshi_log is not None else ops_dir.parent / "kalshi" / "snapshot.log"
    current = evaluate(now, ops_dir / "heartbeat", text, first_seen, kl, tz=schedule_tz(ops_dir))
    try:
        current += evaluate_prop_history(now, ops_dir)
    except Exception as e:  # display data: its check must never take the rest down
        current.append(
            Alert(f"{PROP_HISTORY_JOB}:probe-crash", f"prop history check crashed: {e!r}")
        )
    for name, fn in (
        ("power", evaluate_power if gameday is None else None),
        ("odds-auth", evaluate_odds_auth),
        ("heal-open", evaluate_heal_gaps),
    ):
        if fn is None:  # an injected game-day probe (tests, the drill): no real pmset either
            continue
        try:
            current += fn(now, ops_dir)
        except Exception as e:  # one check must never take the rest down
            current.append(
                Alert(
                    f"{GAMEDAY_PREFIX}{now.astimezone(ET):%Y-%m-%d}:probe-{name}",
                    f"{name} check crashed: {type(e).__name__}: {e}",
                )
            )
    try:
        current += (gameday or evaluate_game_day)(now, ops_dir)
    except Exception as e:  # the probe must never take the rest of the check down
        current.append(
            Alert(
                f"{GAMEDAY_PREFIX}{now.astimezone(ET):%Y-%m-%d}:probe-crash",
                f"game-day probe crashed:  {type(e).__name__}: {e}",
            )
        )
    fresh, new_alerts_state = dedupe(current, alerts_state, now)
    if fresh:
        with (ops_dir / "ALERTS.md").open("a") as fh:
            for a in fresh:
                fh.write(f"- {now:%Y-%m-%d %H:%M} [watchdog] {a.message}\n")
        if notifier is not None:
            notifier("; ".join(a.message for a in fresh)[:200])
    state_path.write_text(json.dumps({"_first_seen": first_seen.isoformat(), **new_alerts_state}))
    return fresh


def health_section(ops_dir: Path = Path("data/ops")) -> str:
    """Markdown 'job health' block for ``nba.daily report`` (no alerts emitted, state untouched)."""
    now = datetime.now().astimezone()
    try:
        state = json.loads((ops_dir / "watchdog_state.json").read_text())
    except (OSError, ValueError):
        state = {}
    first_seen = _parse_ts(state.get("_first_seen")) or now
    alerts = evaluate(
        now,
        ops_dir / "heartbeat",
        run_launchctl(),
        first_seen,
        ops_dir.parent / "kalshi" / "snapshot.log",
        tz=schedule_tz(ops_dir),
    )
    lines = ["## Job health", ""]
    if not alerts:
        lines.append("All launchd jobs healthy (heartbeats fresh, no non-zero launchctl status).")
    else:
        lines += [f"- {a.message}" for a in alerts]
    return "\n".join(lines) + "\n"


def _write_fake_heartbeat(
    hb_dir: Path, job: str, start: datetime, end: datetime | None, rc: int | None
) -> None:
    hb_dir.mkdir(parents=True, exist_ok=True)
    rec = {
        "job": job,
        "mode": "drill",
        "host": "drill",
        "start_ts": start.isoformat(),
        "end_ts": end.isoformat() if end else None,
        "rc": rc,
    }
    (hb_dir / f"{job}.json").write_text(json.dumps(rec))


def drill(source_hb: Path, now: datetime | None = None) -> dict[str, object]:
    """Fault-injection drill on a TEMPORARY copy of the heartbeat dir (``source_hb`` is only read).

    Builds a healthy baseline for every heartbeat job, then injects (1) a missed pretip (the newest
    pretip start is one slot older than the slot that is due) and (2) a failed morning job (rc 1),
    runs the real ``check`` on the copy with a collecting notifier, and returns what it raised. The
    checker is evaluated just past the pretip grace window of the last due slot, so the missed run
    is overdue by construction. Nothing outside the temporary directory is written; no launchctl,
    no osascript."""
    real_now = now or datetime.now().astimezone()
    tz = schedule_tz(source_hb.parent)
    specs = {s.name: s for s in JOBS}
    pre, mor = specs["daily-pretip"], specs["daily-morning"]
    drill_now = (
        last_due(pre, real_now, tz) + pre.grace + timedelta(minutes=2)
    )  # < the 30 min slot gap
    with tempfile.TemporaryDirectory(prefix="watchdog_drill_") as tmp:
        ops = Path(tmp) / "ops"
        hb = ops / "heartbeat"
        if source_hb.is_dir():
            shutil.copytree(source_hb, hb)
        hb.mkdir(parents=True, exist_ok=True)
        tz_file = source_hb.parent / TZ_FILE
        if tz_file.exists():
            shutil.copy(
                tz_file, ops / TZ_FILE
            )  # the copy is judged in the zone the live checker uses
        for f in hb.glob("*.skip.json"):
            f.unlink()
        for sj in SHADOW_JOBS:
            (hb / f"{sj.name}.json").unlink(missing_ok=True)
        for spec in JOBS:
            if spec.heartbeat and not spec.optional:
                start = last_due(spec, drill_now, tz) + timedelta(seconds=30)
                _write_fake_heartbeat(hb, spec.name, start, start + timedelta(minutes=1), 0)
        (hb / "app-export.json").unlink(missing_ok=True)
        healthy = (
            "-\t0\tlocal.nba.lineups\n-\t0\tlocal.nba.daily-pretip\n-\t0\tlocal.nba.daily-morning\n"
        )
        base = evaluate(drill_now, hb, healthy, drill_now, None, tz=tz)
        missed = last_due(pre, drill_now, tz) - timedelta(minutes=30)
        _write_fake_heartbeat(hb, "daily-pretip", missed, missed + timedelta(minutes=1), 0)
        m_start = last_due(mor, drill_now, tz) + timedelta(seconds=30)
        _write_fake_heartbeat(hb, "daily-morning", m_start, m_start + timedelta(hours=1), 1)
        sent: list[str] = []
        fresh = check(
            ops,
            now=drill_now,
            launchctl_text=healthy,
            kalshi_log=None,
            notifier=sent.append,
            gameday=lambda _now, _ops: [],  # the drill judges heartbeats, not the real slate
        )
        alerts_md = (
            (ops / "ALERTS.md").read_text().splitlines() if (ops / "ALERTS.md").exists() else []
        )
    keys = [a.key for a in fresh]
    return {
        "drill_now": drill_now.isoformat(),
        "baseline_alerts": [a.key for a in base],
        "raised": keys,
        "missed_pretip_raised": "daily-pretip:stale" in keys,
        "failed_morning_raised": "daily-morning:rc" in keys,
        "notifications": sent,
        "alerts_md": alerts_md,
        "source_untouched": str(source_hb),
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="nba.ops.watchdog")
    sub = p.add_subparsers(dest="command", required=True)
    c = sub.add_parser("check", help="check job heartbeats + launchctl status, alert on problems")
    c.add_argument("--ops-dir", default="data/ops")
    c.add_argument("--no-notify", action="store_true")
    d = sub.add_parser(
        "drill", help="fault-injection drill on a temporary copy of the heartbeat dir"
    )
    d.add_argument("--hb-dir", default="data/ops/heartbeat", help="read-only source of the copy")
    args = p.parse_args(argv)
    if args.command == "drill":
        res = drill(Path(args.hb_dir))
        print(json.dumps(res, indent=1))
        return 0 if res["missed_pretip_raised"] and res["failed_morning_raised"] else 1
    ops = Path(args.ops_dir)
    now = datetime.now().astimezone()
    fresh = check(ops, now=now, notifier=None if args.no_notify else notify)
    write_heartbeat(ops / "heartbeat", "watchdog", now, 0)
    print(f"watchdog: {len(fresh)} new alert(s)")
    for a in fresh:
        print(f"  {a.message}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
