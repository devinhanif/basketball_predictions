"""Capture heal job (nba.ops.capture_heal): recorded fixtures and fakes only, never the network."""

from __future__ import annotations

import json
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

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
    kw.setdefault("now", NOW)
    return ch.run(cfg, data_root=root, **kw)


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


def _odds_client(fake: FakeHttp) -> Any:
    def client(run_cfg: obf.BackfillConfig) -> Any:
        return make_client(run_cfg.history_config(), fake)

    return client


GAMES = [odds_target("0022600901"), odds_target("0022600902")]  # 101 credits each (70 + 30 + 1)


def _paid_today(root: Path, now: datetime) -> int:
    """What the shared ledger says was paid on ``now``'s Central day (the client stamps real
    time, so odds tests run at the real clock)."""
    cfg = obf.load_backfill_config(ch.OddsHeal().config, root)
    tz = ZoneInfo("America/Chicago")
    return ch.ledger_spent_on(cfg.ledger_path.with_suffix(".jsonl"), now.astimezone(tz).date(), tz)


def test_odds_daily_credit_cap(tmp_path: Path) -> None:
    root = _root(tmp_path)
    now = datetime.now(UTC)
    fake = FakeHttp(regions=1)
    cfg = _cfg(enabled=True, max_credits_per_day=150)
    kw: dict[str, Any] = {"odds_targets": lambda _c, _n: GAMES, "odds_client": _odds_client(fake)}
    st = _run(root, cfg, getter=FakeGetter(), now=now, **kw)
    o = _stream(st, "odds")
    assert o["spent_today"] == 101 and o["credits_this_run"] == 101
    assert len(o["healed"]) == 2
    assert [x["key"].split("|")[0] for x in o["open"]] == ["0022600902"] * 2
    n_calls = len(fake.calls)
    st = _run(root, cfg, getter=_boom, now=now + timedelta(minutes=5), **kw)
    o = _stream(st, "odds")
    assert len(fake.calls) == n_calls and "daily credit cap" in o["note"]
    assert _paid_today(root, now) <= 150
    # the next Central day has a fresh budget
    st = _run(root, cfg, getter=_boom, now=now + timedelta(days=1), **kw)
    assert len(fake.calls) > n_calls


class _CutAfter:
    """The fake vendor, but the ``n``-th call raises ``exc`` (before it is paid)."""

    def __init__(self, fake: FakeHttp, n: int, exc: BaseException) -> None:
        self.fake, self.n, self.exc, self.k = fake, n, exc, 0

    def __call__(self, url: str, **kw: Any) -> Any:
        self.k += 1
        if self.k == self.n:
            raise self.exc
        return self.fake(url, **kw)

    @property
    def calls(self) -> list[dict[str, Any]]:
        return self.fake.calls


@pytest.mark.parametrize(
    "exc", [ch.HardTimeLimit("alarm"), RuntimeError("duckdb said no")], ids=["alarm", "error"]
)
def test_interrupted_odds_run_still_counts_its_spend(tmp_path: Path, exc: BaseException) -> None:
    """Review M1: paid calls (events 1 + t60 70) then the alarm or an unexpected error on the
    close call. The next run the same day must see the 71 already paid: total paid <= the cap."""
    root = _root(tmp_path)
    now = datetime.now(UTC)
    fake = FakeHttp(regions=1)
    cut = _CutAfter(fake, 3, exc)
    cfg = _cfg(enabled=True, max_credits_per_day=150)

    def client(run_cfg: obf.BackfillConfig) -> Any:
        return make_client(run_cfg.history_config(), cut)

    kw: dict[str, Any] = {"odds_targets": lambda _c, _n: GAMES, "odds_client": client}
    if isinstance(exc, ch.HardTimeLimit):
        with pytest.raises(ch.HardTimeLimit):
            _run(root, cfg, getter=FakeGetter(), now=now, **kw)
    else:
        st = _run(root, cfg, getter=FakeGetter(), now=now, **kw)
        assert "RuntimeError" in _stream(st, "odds")["error"]
    assert _paid_today(root, now) == 71
    st = _run(root, cfg, getter=_boom, now=now + timedelta(minutes=60), **kw)
    o = _stream(st, "odds")
    # game 1's close fitted (30 + a fresh events call 1, as priced); game 2 (101) did not
    assert o["spent_today"] == 102
    assert [x["key"].split("|")[0] for x in o["open"]] == ["0022600902"] * 2
    st = _run(root, cfg, getter=_boom, now=now + timedelta(minutes=120), **kw)
    assert _paid_today(root, now) == 102 <= 150


def test_cap_day_is_the_central_day(tmp_path: Path) -> None:
    """Review m8: 17:30 and 18:30 CST are one Central day (UTC rolls over at 18:00 CST)."""
    led = tmp_path / "ledger.jsonl"
    led.write_text(
        '{"ts": "2026-12-02T23:30:00+00:00", "cost": 1000}\n'
        '{"ts": "2026-12-03T00:30:00+00:00", "cost": 950}\n'
        '{"ts": "2026-12-03T06:30:00+00:00", "cost": 7}\n'
        "{torn\n"
    )
    tz = ZoneInfo("America/Chicago")
    assert ch.ledger_spent_on(led, date(2026, 12, 2), tz) == 1950
    assert ch.ledger_spent_on(led, date(2026, 12, 3), tz) == 7
    assert ch.ledger_spent_on(tmp_path / "missing.jsonl", date(2026, 12, 2), tz) == 0
    assert ch.HealConfig().odds.cap_day_tz == "America/Chicago"


def test_odds_stage_gets_its_own_deadline(tmp_path: Path) -> None:
    """Review M1: with under ``min_remaining_s`` left the odds stage does not start; inside it,
    no new request starts after the run deadline."""
    root = _root(tmp_path)
    fake = FakeHttp(regions=1)
    kw: dict[str, Any] = {"odds_targets": lambda _c, _n: GAMES, "odds_client": _odds_client(fake)}
    ticks = iter([0.0] + [400.0] * 100)  # deadline 480; Kalshi done; 80 s left < 180
    st = _run(root, _cfg(enabled=True), getter=FakeGetter(), monotonic=lambda: next(ticks), **kw)
    assert "under 180 s" in _stream(st, "odds")["note"] and fake.calls == []
    cfg = obf.load_backfill_config(ch.OddsHeal().config, root)
    rep = obf.run_backfill(cfg, GAMES, client=_odds_client(fake)(cfg), deadline=1.0,
                           monotonic=lambda: 2.0)  # fmt: skip
    assert rep.aborted and "time limit" in rep.aborted and fake.calls == []


def test_hard_time_limit_is_not_swallowed_by_the_kalshi_fetch(tmp_path: Path) -> None:
    """Review m1: the alarm raised inside a vendor call goes through the fetch's classifier."""
    root = _root(tmp_path)

    def alarm(_url: str, _params: dict[str, Any]) -> Any:
        raise ch.HardTimeLimit("alarm")

    with pytest.raises(ch.HardTimeLimit):
        _run(root, _cfg(), getter=alarm)
    assert issubclass(ch.HardTimeLimit, BaseException)
    assert not issubclass(ch.HardTimeLimit, Exception)


def test_give_ups_survive_a_run_cut_short(tmp_path: Path) -> None:
    """Review m2: three 404s are in the fetch record, but the heal state that lists them as given
    up is lost (as when the alarm cuts the run before it is saved). The next run still skips them
    (only the fourth request is tried); the old offset-based read retried all three."""
    root = _root(tmp_path)
    st = _run(root, _cfg(), getter=FakeGetter(script=[404] * 3))
    assert _stream(st, "kalshi")["calls"] == 3
    (root / "data/ops" / ch.STATE_NAME).unlink()  # the save the alarm prevented
    g2 = FakeGetter()
    st = _run(root, _cfg(), getter=g2)
    k = _stream(st, "kalshi")
    assert k["calls"] == 1 and len(g2.calls) == 1 and len(k["unhealable"]) == 1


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


def test_script_failure_alerts_once_per_local_day(tmp_path: Path) -> None:
    """Review m5: three failing runs on one day write one ALERTS line (and three log lines and a
    heartbeat with the rc each time). A fake ``uv`` exits 3; no python, no vendor."""
    import os
    import subprocess

    script = Path(ch.__file__).resolve().parents[2] / "ops" / "nba_capture_heal.sh"
    root = tmp_path / "root"
    (root / "configs").mkdir(parents=True)
    (root / "configs" / "capture_heal.yaml").write_text("odds:\n  enabled: false\n")
    uv = tmp_path / "uv"
    uv.write_text("#!/bin/sh\nexit 3\n")
    uv.chmod(0o755)
    env = {**os.environ, "NBA_ROOT": str(root), "NBA_UV": str(uv)}
    for _ in range(3):
        res = subprocess.run(["sh", str(script)], env=env, capture_output=True, timeout=60)
        assert res.returncode == 0
    alerts = (root / "data/ops/ALERTS.md").read_text().splitlines()
    assert sum("heal run exited rc=3" in x for x in alerts) == 1
    hb = json.loads((root / "data/ops/heartbeat/capture-heal.json").read_text())
    assert hb["rc"] == 3
    assert not (root / "data/ops/capture_heal_lock").exists()  # the lock is released
