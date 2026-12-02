"""The three capture-gap alerts of 2026-12-02: power near a tip, the odds key refused, an old open
gap. Injected readers only (no pmset, no real logs); one ALERTS.md line per ET day per condition."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

import nba.ops.watchdog as wd

NOW = datetime(2026, 12, 2, 20, 0, tzinfo=UTC)  # 15:00 ET
TIP = NOW + timedelta(hours=4)

BATT = """Now drawing from 'Battery Power'
 -InternalBattery-0 (id=1234)\t22%; discharging; 1:40 remaining present: true
"""
AC = """Now drawing from 'AC Power'
 -InternalBattery-0 (id=1234)\t100%; charged; 0:00 remaining present: true
"""
CUSTOM = """Battery Power:
 lidwake              1
 sleep                1
 displaysleep         2
AC Power:
 sleep                0
"""


def test_pmset_parsers() -> None:
    assert wd.parse_pmset_batt(BATT) == (True, 22)
    assert wd.parse_pmset_batt(AC) == (False, 100)
    assert wd.parse_pmset_battery_sleep(CUSTOM) == 1
    assert wd.parse_pmset_battery_sleep("AC Power:\n sleep 0\n") is None


def _power(tmp: Path, ps: wd.PowerState, tips: list[datetime]) -> list[wd.Alert]:
    return wd.evaluate_power(
        NOW, tmp / "ops", power_fn=lambda: ps, tips_fn=lambda _d, _n: tips, data_dir=tmp
    )


def test_power_alerts_near_a_tip(tmp_path: Path) -> None:
    a = _power(tmp_path, wd.PowerState(True, 85, 1), [TIP])
    assert [x.key for x in a] == ["gameday:2026-12-02:power-battery"]
    assert "sudo pmset -b sleep 0" in a[0].message and "85%" in a[0].message
    low = _power(tmp_path, wd.PowerState(True, 22, 0), [TIP])
    assert [x.key.rsplit(":", 1)[1] for x in low] == ["power-battery", "power-low"]
    assert "pmset" not in low[0].message  # battery sleep already 0
    assert _power(tmp_path, wd.PowerState(False, 22, 1), [TIP]) == []  # on AC
    live = _power(tmp_path, wd.PowerState(True, 50, 1), [NOW - timedelta(hours=1)])
    assert live and "may be live" in live[0].message


def test_power_is_not_read_far_from_a_tip(tmp_path: Path) -> None:
    def boom() -> wd.PowerState:
        raise AssertionError("pmset must not run without a tip near")

    for tips in ([], [NOW + timedelta(hours=7)], [NOW - timedelta(hours=5)]):
        assert (
            wd.evaluate_power(NOW, tmp_path, power_fn=boom, tips_fn=lambda _d, _n, t=tips: t) == []
        )


def _log(ops: Path, name: str, lines: list[str]) -> None:
    ops.mkdir(parents=True, exist_ok=True)
    (ops / name).write_text("\n".join(lines) + "\n")


def test_odds_auth_finds_the_first_refusal_without_echoing_it(tmp_path: Path) -> None:
    ops = tmp_path / "ops"
    day = NOW.astimezone().date()
    _log(ops, f"lineups_{day:%Y%m%d}.log", [
        "[2026-12-02 10:00:00] tick ok",
        "[2026-12-02 10:05:00] odds capture",
        '  note: AuthError: HTTP 401: {"message":"API key is deactivated",'
        '"error_code":"DEACTIVATED_KEY"}',
        "[2026-12-02 10:10:00] odds capture",
        "  note: AuthError: HTTP 401: again",
    ])  # fmt: skip
    a = wd.evaluate_odds_auth(NOW, ops)
    assert [x.key for x in a] == [f"localday:{day:%Y-%m-%d}:odds-auth"]
    assert "lineups_" in a[0].message and "10:05:00" in a[0].message
    assert "API key is deactivated" not in a[0].message  # the log line itself is never copied
    # a quiet day, another day's log, or a Kalshi-style 401 without AuthError: silent
    assert wd.evaluate_odds_auth(NOW + timedelta(days=1), ops) == []
    _log(ops, f"pulls_{day:%Y%m%d}.log", ["[x] HTTPStatusError 401 Unauthorized"])
    (ops / f"lineups_{day:%Y%m%d}.log").unlink()
    assert wd.evaluate_odds_auth(NOW, ops) == []


def _status(ops: Path, streams: list[dict[str, object]]) -> None:
    hb = ops / "heartbeat"
    hb.mkdir(parents=True, exist_ok=True)
    (hb / wd.HEAL_STATUS).write_text(json.dumps({"decision": "ran", "streams": streams}))


def test_heal_open_gap_older_than_a_day(tmp_path: Path) -> None:
    ops = tmp_path / "ops"
    assert wd.evaluate_heal_gaps(NOW, ops) == []  # never ran: silent
    old_end = (NOW - timedelta(hours=30)).replace(tzinfo=None).isoformat()
    new_end = (NOW - timedelta(hours=10)).replace(tzinfo=None).isoformat()
    _status(ops, [{"stream": "kalshi", "open": [{"gap_id": "g-new", "end": new_end}]}])
    assert wd.evaluate_heal_gaps(NOW, ops) == []
    _status(ops, [{"stream": "kalshi", "open": [{"gap_id": "g-old", "end": old_end}]}])
    a = wd.evaluate_heal_gaps(NOW, ops)
    assert [x.key for x in a] == ["gameday:2026-12-02:heal-open"] and "g-old" in a[0].message
    off = {
        "stream": "odds",
        "enabled": False,
        "open": [{"key": "0022600901|t60|backfill", "tip": old_end}],
    }
    _status(ops, [off])
    assert (
        wd.evaluate_heal_gaps(NOW, ops) == []
    )  # odds healing off is Devin's choice, not a failure
    _status(ops, [{**off, "enabled": True}])
    assert len(wd.evaluate_heal_gaps(NOW, ops)) == 1


def test_one_alerts_line_per_day_per_condition(tmp_path: Path) -> None:
    ops = tmp_path / "ops"
    day = NOW.astimezone().date()
    _log(ops, f"lineups_{day:%Y%m%d}.log", ["[2026-12-02 10:05:00] DEACTIVATED_KEY"])
    old_end = (NOW - timedelta(hours=30)).replace(tzinfo=None).isoformat()
    _status(ops, [{"stream": "kalshi", "open": [{"gap_id": "g-old", "end": old_end}]}])
    for minutes in (0, 10, 400):  # past the 6-hour re-alert of ordinary keys: still once a day
        wd.check(ops, now=NOW + timedelta(minutes=minutes), launchctl_text="", notifier=None)
    lines = (ops / "ALERTS.md").read_text().splitlines()
    assert sum("refused the key" in x for x in lines) == 1
    assert sum("capture heal:" in x for x in lines) == 1


def test_odds_auth_once_per_local_day_across_midnight(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review m4: the key is the Mac's local day, the day the log file is named by. From 23:00
    CST the ET date is already tomorrow; the same refusal must not alert twice, and the next local
    day's first refusal must alert."""
    ct = ZoneInfo("America/Chicago")
    monkeypatch.setattr(wd, "LOCAL_TZ", ct)
    ops = tmp_path / "ops"
    _log(ops, "lineups_20261202.log", ["[2026-12-02 21:00:00] DEACTIVATED_KEY"])
    for hh, mm, d in ((22, 50, 2), (23, 10, 2), (23, 50, 2), (0, 10, 3), (0, 50, 3)):
        wd.check(ops, now=datetime(2026, 12, d, hh, mm, tzinfo=ct), launchctl_text="",
                 notifier=None)  # fmt: skip
    lines = [x for x in (ops / "ALERTS.md").read_text().splitlines() if "refused the key" in x]
    assert len(lines) == 1  # 12-03 has no refusal in its own log yet
    _log(ops, "lineups_20261203.log", ["[2026-12-03 00:55:00] AuthError: HTTP 401: x"])
    for hh, mm in ((1, 0), (1, 10), (23, 50)):
        wd.check(ops, now=datetime(2026, 12, 3, hh, mm, tzinfo=ct), launchctl_text="",
                 notifier=None)  # fmt: skip
    lines = [x for x in (ops / "ALERTS.md").read_text().splitlines() if "refused the key" in x]
    assert len(lines) == 2 and "lineups_20261203.log" in lines[1]
    a = wd.evaluate_odds_auth(datetime(2026, 12, 2, 23, 30, tzinfo=ct), ops)
    assert [x.key for x in a] == ["localday:2026-12-02:odds-auth"]
