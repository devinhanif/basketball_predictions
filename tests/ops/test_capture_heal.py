"""Capture heal job (nba.ops.capture_heal): recorded fixtures and fakes only, never the network."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import duckdb
import pytest

from nba.odds import backfill as obf
from nba.ops import capture_heal as ch
from nba.ops import watchdog as wd
from tests.kalshi.test_backfill import TIPS, FakeGetter, _live_store
from tests.odds.test_backfill import target as odds_target
from tests.odds.test_the_odds_api import FakeHttp, make_client

NOW = datetime(2026, 12, 2, 19, 0, tzinfo=UTC)


def _root(tmp_path: Path) -> Path:
    (tmp_path / "data" / "kalshi").mkdir(parents=True)
    _live_store(tmp_path / "data" / "kalshi" / "kalshi.duckdb").close()
    return tmp_path


def _cfg(**odds: Any) -> ch.HealConfig:
    base = ch.HealConfig()
    return replace(
        base,
        kalshi=replace(base.kalshi, start_from=datetime(2026, 11, 28)),
        odds=replace(base.odds, **odds),
    )


def _boom(*_a: Any, **_k: Any) -> Any:
    raise AssertionError("no vendor call expected")


def _run(root: Path, cfg: ch.HealConfig, **kw: Any) -> dict[str, Any]:
    kw.setdefault("tips_fn", lambda _d, _n: [])
    kw.setdefault("kalshi_tips", lambda _a, _b: TIPS)
    kw.setdefault("odds_targets", lambda _c, _n: [])
    kw.setdefault("sleep", lambda _s: None)
    return ch.run(cfg, data_root=root, now=NOW, **kw)


def _stream(status: dict[str, Any], name: str) -> dict[str, Any]:
    return next(s for s in status["streams"] if s["stream"] == name)


def _count(db: Path, sql: str) -> int:
    con = duckdb.connect(str(db), read_only=True)
    try:
        row = con.execute(sql).fetchone()
    finally:
        con.close()
    return int(row[0]) if row else 0


def test_gap_found_and_healed_into_the_backfill_store_only(tmp_path: Path) -> None:
    root = _root(tmp_path)
    live = root / "data/kalshi/kalshi.duckdb"
    before = _count(live, "SELECT count(*) FROM kalshi_prices")
    g = FakeGetter()
    st = _run(root, _cfg(), getter=g)
    k = _stream(st, "kalshi")
    assert st["decision"] == "ran" and k["calls"] == 4 and len(g.calls) == 4
    assert len(k["healed"]) == 1 and k["open"] == [] and k["rows_loaded"] > 0
    bdb = root / "data/kalshi/kalshi_backfill.duckdb"
    bad = "SELECT count(*) FROM kalshi_backfill_prices WHERE capture_mode <> 'backfill'"
    assert _count(bdb, bad) == 0
    # the fake vendor answers every request with the same five candles: one key each in the store
    assert _count(bdb, "SELECT count(*) FROM kalshi_backfill_prices") == 5
    assert _count(live, "SELECT count(*) FROM kalshi_prices") == before  # live table untouched
    assert (root / "data/ops/heartbeat" / ch.STATUS_NAME).exists()


def test_nothing_new_makes_zero_vendor_calls(tmp_path: Path) -> None:
    root = _root(tmp_path)
    _run(root, _cfg(), getter=FakeGetter())
    st = _run(root, _cfg(), getter=_boom)  # high-water mark past the healed gap
    assert _stream(st, "kalshi")["calls"] == 0
    (root / "data/ops" / ch.STATE_NAME).unlink()  # lost state: the gap is found again ...
    st = _run(root, _cfg(), getter=_boom)
    k = _stream(st, "kalshi")
    assert k["calls"] == 0 and len(k["healed"]) == 1  # ... and healed from the raw cache


def test_vendor_with_nothing_is_recorded_once_and_not_retried(tmp_path: Path) -> None:
    root = _root(tmp_path)
    g = FakeGetter(script=[404] * 10)
    st = _run(root, _cfg(), getter=g)
    assert _stream(st, "kalshi")["calls"] == 3  # three 404s in a row stop the run
    st = _run(root, _cfg(), getter=g)
    k = _stream(st, "kalshi")
    assert k["calls"] == 1  # only the fourth request was still untried
    assert len(k["unhealable"]) == 1 and k["open"] == []  # recorded, with its reason
    st = _run(root, _cfg(), getter=_boom)  # the hole is behind the high-water mark now
    k = _stream(st, "kalshi")
    assert k["calls"] == 0 and k["unhealable"] == [] and k["open"] == []


def test_quiet_window_before_a_tip_touches_nothing(tmp_path: Path) -> None:
    root = tmp_path  # no store at all: opening one would fail the run
    for tip in (NOW + timedelta(minutes=90), NOW - timedelta(hours=2)):
        st = _run(root, _cfg(), getter=_boom, tips_fn=lambda _d, _n, t=tip: [t])
        assert st["decision"] == "quiet_window"
    assert not (root / "data/kalshi").exists()
    st = _run(root, _cfg(), getter=_boom, tips_fn=_boom)  # unknown schedule: never guess
    assert st["decision"] == "skipped"
    # 2 h 10 min before a tip is outside the window
    assert ch.quiet_reason(NOW, [NOW + timedelta(minutes=130)], ch.HealConfig()) is None


def test_time_limit_leaves_resumable_state(tmp_path: Path) -> None:
    root = _root(tmp_path)
    ticks = iter([0.0, 0.0, 0.0] + [10_000.0] * 50)  # deadline, two requests, then past it
    g = FakeGetter()
    st = _run(root, _cfg(), getter=g, monotonic=lambda: next(ticks))
    k = _stream(st, "kalshi")
    assert k["calls"] == 2 and k["stopped"] == "time_limit"
    assert len(k["open"]) == 1 and "time limit" in k["open"][0]["why"]
    assert _stream(st, "odds")["note"].startswith("skipped: run time limit")
    st = _run(root, _cfg(), getter=g)
    k = _stream(st, "kalshi")
    assert k["calls"] == 2 and len(k["healed"]) == 1 and len(g.calls) == 4


def test_odds_disabled_plans_and_spends_nothing(tmp_path: Path) -> None:
    root = _root(tmp_path)
    st = _run(
        root,
        _cfg(enabled=False),
        getter=FakeGetter(),
        odds_targets=lambda _c, _n: [odds_target()],
        odds_client=_boom,  # building a client (and reading a key) would fail the test
    )
    o = _stream(st, "odds")
    assert o["calls"] == 0 and o["enabled"] is False and o["pending_requests"] == 2
    assert "odds healing OFF" in o["note"] and "spent 0" in o["note"]
    assert o["credits_planned"] == 101
    assert not (root / "data/odds").exists()  # no store, ledger or raw dir created


def test_odds_daily_credit_cap(tmp_path: Path) -> None:
    root = _root(tmp_path)
    fake = FakeHttp(regions=1)

    def client(run_cfg: obf.BackfillConfig) -> Any:
        return make_client(run_cfg.history_config(), fake)

    games = [odds_target("0022600901"), odds_target("0022600902")]  # 101 credits each
    cfg = _cfg(enabled=True, max_credits_per_day=150)
    st = _run(root, cfg, getter=FakeGetter(), odds_targets=lambda _c, _n: games, odds_client=client)
    o = _stream(st, "odds")
    assert o["spent_today"] == 101 and o["credits_this_run"] == 101
    assert (
        len(o["healed"]) == 2 and [x["key"].split("|")[0] for x in o["open"]] == ["0022600902"] * 2
    )
    n_calls = len(fake.calls)
    st = _run(root, cfg, getter=_boom, odds_targets=lambda _c, _n: games, odds_client=client)
    o = _stream(st, "odds")
    assert len(fake.calls) == n_calls and "daily credit cap" in o["note"]
    # the next UTC day has a fresh budget
    st = ch.run(cfg, data_root=root, now=NOW + timedelta(days=1), tips_fn=lambda _d, _n: [],
                kalshi_tips=lambda _a, _b: TIPS, getter=_boom,
                odds_targets=lambda _c, _n: games, odds_client=client)  # fmt: skip
    assert _stream(st, "odds")["spent_today"] == 101 and len(fake.calls) > n_calls


def test_watchdog_sees_a_missing_heartbeat(tmp_path: Path) -> None:
    spec = next(j for j in wd.JOBS if j.name == "capture-heal")
    now = datetime(2026, 12, 2, 20, 0, tzinfo=UTC)
    hb = tmp_path / "heartbeat"
    hb.mkdir()
    loaded = "-\t0\tlocal.nba.capture-heal\n"
    alerts = wd.evaluate(now, hb, loaded, now - timedelta(days=1), None, jobs=(spec,))
    assert [a.key for a in alerts] == ["capture-heal:stale"]
    assert "no heartbeat" in alerts[0].message
    assert (
        wd.evaluate(now, hb, "", now - timedelta(days=1), None, jobs=(spec,)) == []
    )  # not installed
    start = now - timedelta(minutes=50)
    (hb / "capture-heal.json").write_text(
        f'{{"start_ts": "{start.isoformat()}", "end_ts": "{start.isoformat()}", "rc": 0}}'
    )
    assert wd.evaluate(now, hb, loaded, now - timedelta(days=1), None, jobs=(spec,)) == []


def test_summary_line_is_safe_for_the_heartbeat() -> None:
    s = ch.summary_line({"decision": "quiet_window", "why": 'a "quoted" \\ reason'})
    assert '"' not in s and "\\" not in s


def test_committed_config_defaults() -> None:
    cfg = ch.load_config()
    assert cfg.odds.enabled is False and cfg.odds.max_credits_per_day == 2000
    assert cfg.kalshi.enabled is True and cfg.quiet_before_tip_min == 120
    assert cfg.odds.config.name == "odds_backfill.yaml"


def test_script_passes_the_key_file_only_when_odds_are_on() -> None:
    sh = (Path(ch.__file__).resolve().parents[2] / "ops" / "nba_capture_heal.sh").read_text()
    assert "--env-file .env" in sh and "enabled: *true" in sh
    assert "launchctl" not in sh.split("set -u", 1)[1]  # never touches the scheduler
    assert "nice -n 20" in sh


@pytest.mark.parametrize("tip_offset_min", [-30, 0, 119])
def test_quiet_reason_inside_the_window(tip_offset_min: int) -> None:
    tip = NOW + timedelta(minutes=tip_offset_min)
    assert ch.quiet_reason(NOW, [tip], ch.HealConfig()) is not None
