"""Capture heal job: fill holes in the live market capture after the fact, into the backfill stores.

``python -m nba.ops.capture_heal run [--data-root DIR] [--config PATH]`` (launchd, hourly at :10,
through ``ops/nba_capture_heal.sh``; by hand the same).

One run, top to bottom:

1. **Quiet window.** If any game tips within ``quiet_before_tip_min`` (2 h) or may still be live
   (tip .. tip + ``quiet_after_tip_min``), stop at once: nothing opened, no vendor call. The live
   capture shares both vendors and always comes first. An unreadable schedule also stops the run.
2. **Kalshi** (on by default; public, free, no key). Read the live 15-minute snapshot series from
   the high-water mark on (``kalshi.duckdb`` read-only, one short connection), find the holes
   (:func:`nba.kalshi.backfill.find_gaps`), plan 1-minute candle requests for the pre-tip windows,
   fetch at most ``max_requests_per_run`` at ``rate_per_s``, load what arrived into
   ``kalshi_backfill.duckdb``. Raw files are write-once and keyed by the request, so a rerun of
   a healed gap makes zero calls. A request the vendor refuses for good (a 4xx that is not a rate
   limit or auth) is recorded once in the state and never retried.
3. **Sportsbooks.** Find tipped season-2026 games without a live T-60 Pinnacle props capture or a
   pre-tip close (:func:`nba.odds.backfill.build_targets`, stores read-only), and price the missing
   requests. Only if ``odds.enabled`` is true (default false: Devin's switch; money) does it fetch,
   within ``odds.max_credits_per_day`` (own daily tally, enforced again by the shared client's cap
   and the server floor). Off: the plan and its cost are logged, nothing is spent, no key is read.
4. **Status.** ``data/ops/heartbeat/capture-heal.status.json``: healed this run, still open (with
   the reason), unhealable (recorded once). The shell wrapper writes the START/END heartbeat.

Never blocks the live jobs: own lock (wrapper), skips while the daily lock or heavy.lock is held,
the quiet window, a wall-clock limit (``max_wall_s``: no new request after it, a hard alarm 60 s
later), ``nice`` + launchd ``Background`` priority, read-only connections held for milliseconds,
and writes only to its own stores. Never writes ``kalshi_prices``, ``live_book_odds`` or any table
a frozen rule reads. No orders, no credentials in this module (the odds key reaches the shared
client only through the environment, and only when ``odds.enabled`` is true).
"""

from __future__ import annotations

import argparse
import json
import signal
import sys
import time
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import yaml

from nba.kalshi import backfill as kbf

ROOT = Path(__file__).resolve().parents[2]
CONFIG_PATH = ROOT / "configs" / "capture_heal.yaml"
JOB = "capture-heal"
STATE_NAME = "capture_heal_state.json"
STATUS_NAME = f"{JOB}.status.json"
#: HTTP statuses that mean "the vendor has nothing for this request": recorded once, never retried
GIVE_UP_STATUSES = frozenset({400, 404, 410, 422})


@dataclass(frozen=True)
class KalshiHeal:
    enabled: bool = True
    start_from: datetime = datetime(2026, 12, 1)
    window_h: float = kbf.DEFAULT_WINDOW_H
    max_requests_per_run: int = 240
    rate_per_s: float = 1.0
    use_batch: bool = True
    settle_min: float = 30.0


@dataclass(frozen=True)
class OddsHeal:
    enabled: bool = False
    max_credits_per_day: int = 2000
    config: Path = ROOT / "configs" / "odds_backfill.yaml"
    #: the cap's day: midnight to midnight on this clock (the Mac's, Central), not UTC (review m8)
    cap_day_tz: str = "America/Chicago"
    #: the odds stage starts only with at least this much of ``max_wall_s`` left, and stops
    #: starting new requests at the run deadline (review M1)
    min_remaining_s: float = 180.0


@dataclass(frozen=True)
class HealConfig:
    quiet_before_tip_min: float = 120.0
    quiet_after_tip_min: float = 240.0
    max_wall_s: float = 480.0
    kalshi: KalshiHeal = field(default_factory=KalshiHeal)
    odds: OddsHeal = field(default_factory=OddsHeal)


def load_config(path: Path | None = None) -> HealConfig:
    raw: dict[str, Any] = yaml.safe_load((path or CONFIG_PATH).read_text()) or {}
    k: dict[str, Any] = dict(raw.get("kalshi") or {})
    o: dict[str, Any] = dict(raw.get("odds") or {})
    if "start_from" in k:
        k["start_from"] = kbf._dt(str(k["start_from"]))
    if "config" in o:
        p = Path(str(o["config"]))
        o["config"] = p if p.is_absolute() else ROOT / p
    top = {
        key: float(raw[key])
        for key in ("quiet_before_tip_min", "quiet_after_tip_min", "max_wall_s")
        if key in raw
    }
    return HealConfig(**top, kalshi=KalshiHeal(**k), odds=OddsHeal(**o))


# ------------------------------------------------------------------------------------------------
# state (data/ops/capture_heal_state.json): small JSON, rewritten atomically after each stream


def read_state(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text())
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def write_json(path: Path, data: Mapping[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(dict(data), indent=1, sort_keys=True, default=str) + "\n")
    tmp.replace(path)


def _now_naive_utc(now: datetime) -> datetime:
    return now.astimezone(UTC).replace(tzinfo=None) if now.tzinfo else now


# ------------------------------------------------------------------------------------------------
# 1. quiet window


def schedule_tips(data_dir: Path, now: datetime) -> list[datetime]:
    """Tips (UTC, aware) of the ET game days of yesterday, today and tomorrow (the watchdog's
    schedule reader: cache plus live tips parquet). Raises when nothing can be read."""
    from nba.ops.watchdog import ET, todays_tips

    today = now.astimezone(ET).date()
    out: list[datetime] = []
    for d in (today - timedelta(days=1), today, today + timedelta(days=1)):
        out += list(todays_tips(data_dir, d).values())
    return out


def quiet_reason(now: datetime, tips: Sequence[datetime], cfg: HealConfig) -> str | None:
    """Why this run must not touch a vendor now, or None. ``tips`` aware UTC."""
    before = timedelta(minutes=cfg.quiet_before_tip_min)
    after = timedelta(minutes=cfg.quiet_after_tip_min)
    for t in sorted(tips):
        if t - before <= now < t:
            return f"a game tips at {t:%Y-%m-%d %H:%MZ} (within {cfg.quiet_before_tip_min:.0f} min)"
        if t <= now <= t + after:
            return f"a game that tipped at {t:%Y-%m-%d %H:%MZ} may be live"
    return None


# ------------------------------------------------------------------------------------------------
# 2. Kalshi


@dataclass
class StreamResult:
    stream: str
    calls: int = 0
    healed: list[dict[str, Any]] = field(default_factory=list)
    open: list[dict[str, Any]] = field(default_factory=list)
    unhealable: list[dict[str, Any]] = field(default_factory=list)
    note: str = ""
    extra: dict[str, Any] = field(default_factory=dict)

    def as_dict(self) -> dict[str, Any]:
        return {
            "stream": self.stream,
            "calls": self.calls,
            "healed": self.healed,
            "open": self.open,
            "unhealable": self.unhealable,
            "note": self.note,
            **self.extra,
        }


def _outcomes_since(state_path: Path, offset: int) -> list[dict[str, Any]]:
    """Outcome lines the fetch appended to its JSONL state after byte ``offset``."""
    out: list[dict[str, Any]] = []
    try:
        with state_path.open("rb") as fh:
            fh.seek(offset)
            for line in fh.read().decode("utf-8", "replace").splitlines():
                try:
                    rec = json.loads(line)
                except ValueError:
                    continue
                if isinstance(rec, dict):
                    out.append(rec)
    except OSError:
        pass
    return out


def heal_kalshi(
    cfg: HealConfig,
    state: dict[str, Any],
    now: datetime,
    *,
    live_db: Path,
    backfill_db: Path,
    raw_root: Path,
    tips_loader: Callable[[datetime, datetime], Mapping[str, datetime]],
    deadline: float,
    getter: Callable[[str, dict[str, Any]], Any] | None = None,
    sleep: Callable[[float], None] = time.sleep,
    monotonic: Callable[[], float] = time.monotonic,
) -> StreamResult:
    """One Kalshi pass. Mutates ``state`` (``kalshi_since``, ``kalshi_gave_up``)."""
    kc = cfg.kalshi
    res = StreamResult("kalshi")
    now_u = _now_naive_utc(now)
    since_s = state.get("kalshi_since")
    since = kbf._dt(since_s) if isinstance(since_s, str) else kc.start_from
    until = now_u - timedelta(minutes=kc.settle_min)
    gave_up: dict[str, Any] = dict(state.get("kalshi_gave_up") or {})
    tips = tips_loader(since - timedelta(days=1), until + timedelta(days=1))
    con = kbf.open_read_only(live_db)  # one short read-only look; the snapshot job keeps writing
    try:
        row = con.execute(
            "SELECT max(ts) FROM kalshi_prices WHERE source = 'live' AND ts >= ? AND ts <= ?",
            [since, until],
        ).fetchone()
        newest = row[0] if row else None
        rep = kbf.find_gaps(con, tips, since=since, until=until, window_h=kc.window_h)
    finally:
        con.close()
    p = kbf.plan(
        rep,
        use_batch=kc.use_batch,
        rate_per_s=kc.rate_per_s,
        max_requests=10**9,  # the per-run cap is on calls, below; the plan itself is complete
    )
    state_path = raw_root / kbf.STATE_FILE_NAME

    def rescan() -> None:
        """The WHOLE fetch record, before and after the fetch: a give-up written by a run the
        alarm cut short (its heal state never saved) is still found (review m2)."""
        for rec in _outcomes_since(state_path, 0):
            st = rec.get("status")
            if rec.get("outcome") == "failed" and isinstance(st, int) and st in GIVE_UP_STATUSES:
                gave_up.setdefault(str(rec["request_id"]), {"status": st, "at": str(rec.get("at"))})

    rescan()
    frep = kbf.fetch(
        p,
        getter=getter,
        raw_root=raw_root,
        state_path=state_path,
        sleep=sleep,
        max_requests=kc.max_requests_per_run,
        deadline=deadline,
        monotonic=monotonic,
        skip=lambda r: r.request_id in gave_up,
    )
    res.calls = frep.calls
    rescan()
    # load every fetched raw file of this plan that the store does not hold yet (resumable)
    have = {r.request_id: kbf.raw_path_for(r, raw_root) for r in p.requests}
    on_disk = {rid: f for rid, f in have.items() if f.exists()}
    loaded_rows = 0
    if on_disk:
        bcon = kbf.open_backfill_store(backfill_db)
        try:
            stored = {
                str(r[0])
                for r in bcon.execute(
                    f"SELECT DISTINCT request_id FROM {kbf.TABLE} "
                    "WHERE list_contains(?, request_id)",
                    [sorted(on_disk)],
                ).fetchall()
            }
            todo = [f for rid, f in sorted(on_disk.items()) if rid not in stored]
            if todo:
                loaded_rows = kbf.load_files(todo, bcon).rows
        finally:
            bcon.close()
    # per gap: healed, still open (why), or unhealable
    why_open = {
        "cap": "per-run request cap reached; next run continues",
        "time_limit": "run time limit reached; next run continues",
        "rate_limited": "vendor rate limit (429); next run continues",
        "unauthorized": "vendor refused without a key (401/403): try kalshi.use_batch: false",
        "consecutive_failures": "three failures in a row; next run retries",
        None: "vendor error (5xx or transport); next run retries",
    }
    pending_starts: list[datetime] = []
    for g in rep.gaps:
        reqs = [r for r in p.requests if r.gap_id == g.gap_id]
        if not reqs:
            continue  # no pre-tip market window in this hole: nothing to heal
        n_disk = sum(1 for r in reqs if r.request_id in on_disk)
        n_gone = sum(1 for r in reqs if r.request_id in gave_up)
        item = {
            "gap_id": g.gap_id,
            "start": g.start.isoformat(),
            "end": g.end.isoformat(),
            "requests": len(reqs),
            "fetched": n_disk,
        }
        if n_disk + n_gone == len(reqs):
            if n_gone:
                res.unhealable.append(
                    {**item, "gave_up": n_gone, "why": "vendor returned 4xx (nothing to give)"}
                )
            else:
                res.healed.append(item)
        else:
            pending_starts.append(g.start)
            res.open.append(
                {**item, "pending": len(reqs) - n_disk - n_gone, "why": why_open[frep.stopped]}
            )
    # the next run starts at the oldest hole still pending, else at the newest live snapshot seen
    nxt = min(pending_starts) if pending_starts else (newest or since)
    state["kalshi_since"] = max(nxt, since).isoformat()
    state["kalshi_gave_up"] = gave_up
    res.note = (
        f"gaps={len(rep.gaps)} requests_planned={p.total_needed} calls={frep.calls} "
        f"cached={frep.cached} done={frep.done} failed={frep.failed} "
        f"stopped={frep.stopped} rows_loaded={loaded_rows}"
    )
    res.extra = {"stopped": frep.stopped, "rows_loaded": loaded_rows}
    return res


# ------------------------------------------------------------------------------------------------
# 3. sportsbooks


def ledger_spent_on(calls_path: Path, day: date, tz: ZoneInfo) -> int:
    """Credits actually paid on ``day`` (in ``tz``): the sum of ``cost`` over the shared ledger's
    per-call JSONL lines whose ``ts`` falls on that day. A torn last line is skipped."""
    total = 0
    try:
        fh = calls_path.open()
    except OSError:
        return 0
    with fh:
        for line in fh:
            try:
                rec = json.loads(line)
                ts = datetime.fromisoformat(str(rec["ts"]))
                cost = int(rec["cost"])
            except (ValueError, KeyError, TypeError):
                continue
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=UTC)
            if ts.astimezone(tz).date() == day:
                total += cost
    return total


def heal_odds(
    cfg: HealConfig,
    state: dict[str, Any],
    now: datetime,
    *,
    data_root: Path,
    targets_fn: Callable[[Any, datetime], list[Any]] | None = None,
    client_factory: Callable[[Any], Any] | None = None,
    deadline: float | None = None,
    monotonic: Callable[[], float] = time.monotonic,
) -> StreamResult:
    """One sportsbook pass. Plans always; fetches only with ``odds.enabled`` and within the daily
    cap. Today's spend is read from the shared credit ledger's per-call lines (what was actually
    paid, written by the client after each paid call), so a run cut short by the alarm or by an
    error still counts (review M1). ``deadline`` (a ``monotonic`` value): no new request after
    it."""
    from nba.odds import backfill as obf
    from nba.odds.history_pull import PullState
    from nba.odds.the_odds_api import CreditLedger, HistoryError

    oc = cfg.odds
    res = StreamResult("odds")
    now_u = _now_naive_utc(now)
    try:
        bcfg = obf.load_backfill_config(oc.config, data_root)
        if targets_fn is not None:
            targets = targets_fn(bcfg, now_u)
        else:
            targets = obf.build_targets(
                data_root / "data" / "lineups" / "lineups.duckdb",
                data_root / "data" / "markets" / "market_asof.duckdb",
                data_root / "nba.duckdb",
                now_u,
                bcfg.season,
            )
    except HistoryError as exc:
        res.note = f"targets unavailable: {type(exc).__name__}: {exc}"
        return res
    pstate = PullState(bcfg.state_path)
    gave_up = {k for k, rec in pstate.items.items() if rec.get("status") == "error"}
    reqs, _skipped = obf.plan_requests(bcfg, targets)
    pending = [r for r in reqs if not pstate.done(r.key) and r.key not in gave_up]
    for k in sorted(gave_up):
        rec = pstate.items[k]
        res.unhealable.append({"key": k, "why": str(rec.get("detail", "vendor error"))[:200]})
    summary = obf.price_plan(bcfg, pending)
    tz = ZoneInfo(oc.cap_day_tz)
    day = now.astimezone(tz).date() if now.tzinfo else now.replace(tzinfo=UTC).astimezone(tz).date()
    ledger = CreditLedger(bcfg.ledger_path, bcfg.max_credits, bcfg.min_server_remaining)
    spent_today = ledger_spent_on(ledger.calls_path, day, tz)
    res.extra = {
        "enabled": oc.enabled,
        "pending_requests": len(pending),
        "credits_planned": summary.total,
        "spent_today": spent_today,
        "max_credits_per_day": oc.max_credits_per_day,
    }
    for r in pending:
        res.open.append(
            {
                "key": r.key,
                "tip": r.target.tipoff_utc.isoformat(),
                "credits": r.odds_cost(bcfg),
                "why": "odds healing is off (configs/capture_heal.yaml odds.enabled: false)"
                if not oc.enabled
                else "pending",
            }
        )
    if not oc.enabled:
        res.note = (
            f"odds healing OFF: {len(pending)} requests over {summary.games} games would cost "
            f"{summary.total:,} credits; spent 0"
        )
        return res
    budget = oc.max_credits_per_day - spent_today
    # whole games in tip order while their price fits today's remaining budget
    chosen: list[Any] = []
    chosen_cost = 0
    by_game: dict[str, list[Any]] = {}
    for r in pending:
        by_game.setdefault(r.target.game_id, []).append(r)
    for rs in by_game.values():
        c = obf.price_plan(bcfg, rs).total
        if chosen_cost + c > budget:
            break
        kinds = {r.spec.kind for r in rs}
        chosen.append(replace(rs[0].target, need_t60="t60" in kinds, need_close="close" in kinds))
        chosen_cost += c
    if not chosen:
        res.note = (
            f"daily credit cap reached or too small: spent today {spent_today:,} of "
            f"{oc.max_credits_per_day:,}; {len(pending)} requests wait for tomorrow"
        )
        for item in res.open:
            item["why"] = "daily credit cap"
        return res
    # the shared client's own cap is set to exactly what today's budget allows: a vendor bill
    # above the plan stops the run at the cap (CreditBudgetExceeded), never past it
    run_cfg = replace(bcfg, max_credits=ledger.spent() + chosen_cost)
    try:
        client = client_factory(run_cfg) if client_factory is not None else None
        rep = obf.run_backfill(
            run_cfg, chosen, client=client, deadline=deadline, monotonic=monotonic
        )
    except HistoryError as exc:
        res.note = f"odds run refused: {type(exc).__name__}: {exc}"
        return res
    res.calls = rep.requests
    res.extra["spent_today"] = ledger_spent_on(ledger.calls_path, day, tz)
    res.extra["credits_this_run"] = rep.credits
    after = PullState(bcfg.state_path)
    still: list[dict[str, Any]] = []
    for item in res.open:
        if after.done(str(item["key"])):
            res.healed.append(item)
        else:
            still.append(item)
    res.open = still
    res.note = " | ".join(rep.lines()[:1] + ([f"ABORTED: {rep.aborted}"] if rep.aborted else []))
    if rep.refused:
        res.note += f" REFUSED: {rep.refused}"
    return res


# ------------------------------------------------------------------------------------------------
# run


class HardTimeLimit(BaseException):
    """The alarm past ``max_wall_s``: the run stops where it is; every finished step is on disk.
    A ``BaseException`` so no ``except Exception`` on the way (the Kalshi fetch's classifier, a
    stream guard) can swallow it (review m1)."""


def run(
    cfg: HealConfig,
    *,
    data_root: Path,
    now: datetime | None = None,
    tips_fn: Callable[[Path, datetime], list[datetime]] = schedule_tips,
    kalshi_tips: Callable[[datetime, datetime], Mapping[str, datetime]] | None = None,
    getter: Callable[[str, dict[str, Any]], Any] | None = None,
    odds_targets: Callable[[Any, datetime], list[Any]] | None = None,
    odds_client: Callable[[Any], Any] | None = None,
    monotonic: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], None] = time.sleep,
) -> dict[str, Any]:
    """One heal run; returns (and writes) the status. Never raises for a stream's failure: the
    stream's error is its status line."""
    now = now or datetime.now(UTC)
    data = data_root / "data"
    ops = data / "ops"
    status: dict[str, Any] = {"job": JOB, "at": now.isoformat(), "streams": []}
    try:
        tips = tips_fn(data, now)
    except Exception as exc:  # unknown schedule: never guess that the coast is clear
        status["decision"] = "skipped"
        status["why"] = f"schedule unreadable ({type(exc).__name__}); not touching the vendors"
        write_json(ops / "heartbeat" / STATUS_NAME, status)
        return status
    why = quiet_reason(now, tips, cfg)
    if why:
        status["decision"] = "quiet_window"
        status["why"] = why
        prev = read_state(ops / "heartbeat" / STATUS_NAME)
        status["streams"] = prev.get(
            "streams", []
        )  # keep the last known open list for the watchdog
        status["streams_at"] = prev.get("streams_at", prev.get("at"))
        write_json(ops / "heartbeat" / STATUS_NAME, status)
        return status
    deadline = monotonic() + cfg.max_wall_s
    state_path = ops / STATE_NAME
    state = read_state(state_path)
    streams: list[dict[str, Any]] = []
    if cfg.kalshi.enabled:
        try:
            loader = kalshi_tips or (
                lambda a, b: kbf.load_tips(data / "lineups" / "lineups.duckdb", since=a, until=b)[0]
            )
            r = heal_kalshi(
                cfg,
                state,
                now,
                live_db=data / "kalshi" / "kalshi.duckdb",
                backfill_db=data / "kalshi" / "kalshi_backfill.duckdb",
                raw_root=data / "raw",
                tips_loader=loader,
                deadline=deadline,
                getter=getter,
                sleep=sleep,
                monotonic=monotonic,
            )
            streams.append(r.as_dict())
        except Exception as exc:
            streams.append({"stream": "kalshi", "error": f"{type(exc).__name__}: {exc}"[:300]})
        write_json(state_path, state)
    if deadline - monotonic() >= cfg.odds.min_remaining_s:
        try:
            o = heal_odds(
                cfg,
                state,
                now,
                data_root=data_root,
                targets_fn=odds_targets,
                client_factory=odds_client,
                deadline=deadline,
                monotonic=monotonic,
            )
            streams.append(o.as_dict())
        except Exception as exc:
            streams.append({"stream": "odds", "error": f"{type(exc).__name__}: {exc}"[:300]})
        write_json(state_path, state)
    else:
        streams.append(
            {
                "stream": "odds",
                "note": f"skipped: run time limit reached (under {cfg.odds.min_remaining_s:.0f} s "
                "left for the odds stage)",
            }
        )
    status["decision"] = "ran"
    status["streams"] = streams
    status["streams_at"] = now.isoformat()
    write_json(ops / "heartbeat" / STATUS_NAME, status)
    return status


def summary_line(status: Mapping[str, Any]) -> str:
    """One short line for the heartbeat ``detail`` (no quotes or backslashes)."""
    if status.get("decision") != "ran":
        s = f"{status.get('decision')}: {status.get('why', '')}"
    else:
        parts = []
        for st in status.get("streams", []):
            if "error" in st:
                parts.append(f"{st['stream']} ERROR")
                continue
            parts.append(
                f"{st['stream']} healed={len(st.get('healed', []))} "
                f"open={len(st.get('open', []))} calls={st.get('calls', 0)}"
            )
        s = "; ".join(parts)
    return s.replace('"', "'").replace("\\", "/")[:240]


def main(argv: Sequence[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m nba.ops.capture_heal")
    ap.add_argument("cmd", choices=["run"])
    ap.add_argument("--data-root", type=Path, default=ROOT, help="where data/ lives")
    ap.add_argument("--config", type=Path, default=None)
    a = ap.parse_args(argv)
    cfg = load_config(a.config)

    def _alarm(_signum: int, _frame: Any) -> None:
        raise HardTimeLimit(f"hard time limit {cfg.max_wall_s + 60:.0f} s")

    signal.signal(signal.SIGALRM, _alarm)
    signal.alarm(int(cfg.max_wall_s) + 60)
    try:
        status = run(cfg, data_root=a.data_root)
    except HardTimeLimit as exc:
        status = {"job": JOB, "decision": "hard_time_limit", "why": str(exc)}
    finally:
        signal.alarm(0)
    print(json.dumps({"summary": summary_line(status), "decision": status.get("decision")}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
