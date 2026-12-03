"""Sportsbook backfill (nba.odds.backfill): own store, capture_mode, guards, pricing, stop rules.

Recorded probe payloads (``tests/fixtures/odds/the_odds_api/``) and a fake ``http_get`` only; no
network, no live store, no key beyond a unit-test string.
"""

from __future__ import annotations

import json
import os
from dataclasses import replace
from datetime import date, datetime
from pathlib import Path

import duckdb
import pytest

from nba.odds import backfill as bf
from nba.odds import the_odds_api as api
from nba.odds.history_pull import PullState
from tests.odds.test_the_odds_api import NYK, PHI, FakeHttp, FakeResp, make_client

BOOKS = ("pinnacle", "draftkings", "fanduel", "betmgm", "williamhill_us", "betrivers",
         "betonlineag", "novig", "prophetx")  # fmt: skip
T60 = bf.SnapSpec("t60", 60, (*bf.PROP_MARKETS, *bf.CORE_MARKETS), bookmakers=BOOKS)
CLOSE = bf.SnapSpec("close", 1, bf.CORE_MARKETS, bookmakers=BOOKS)
TIP = datetime(2025, 1, 16, 0, 10)  # the recorded probe game's commence time (NYK @ PHI)


def target(
    gid: str = "0022600901", t60: bool = True, close: bool = True, lead: float | None = None
) -> bf.Target:
    return bf.Target(gid, 2026, date(2026, 11, 29), TIP, PHI, NYK, t60, close, lead, "test")


@pytest.fixture
def cfg(tmp_path: Path) -> bf.BackfillConfig:
    return bf.BackfillConfig(
        snapshots=(T60, CLOSE),
        targets_file=tmp_path / "targets.json",
        out_db=tmp_path / "odds" / "odds_backfill.duckdb",
        raw_dir=tmp_path / "raw" / "odds_backfill_test",
        state_path=tmp_path / "odds" / "backfill" / "state.jsonl",
        ledger_path=tmp_path / "odds" / "backfill" / "ledger.json",
        min_interval_s=0.0,
        backoff_429_s=0.0,
    )


def base_history() -> api.HistoryConfig:
    return api.HistoryConfig(retry_backoff_s=0.0)


def client(cfg: bf.BackfillConfig, fake: FakeHttp) -> api.HistoricalClient:
    return make_client(cfg.history_config(base_history()), fake)  # type: ignore[no-any-return]


# ---------------------------------------------------------------------------------------------
# Store guard and holdout
# ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "name",
    ["market_asof.duckdb", "odds_history.duckdb", "nba.duckdb", "kalshi.duckdb", "lineups.duckdb"],
)
def test_refuses_every_live_or_frozen_store(tmp_path: Path, name: str) -> None:
    with pytest.raises(bf.BackfillRefused):
        bf.assert_backfill_db(tmp_path / name)
    with pytest.raises(bf.BackfillRefused):
        bf.BackfillStore(tmp_path / name)
    assert not (tmp_path / name).exists()  # nothing was created or opened


def test_refuses_a_store_not_named_backfill(tmp_path: Path) -> None:
    with pytest.raises(bf.BackfillRefused):
        bf.assert_backfill_db(tmp_path / "anything.duckdb")
    assert bf.assert_backfill_db(tmp_path / "odds_backfill.duckdb").name == "odds_backfill.duckdb"


def test_run_refuses_market_asof_before_any_request(cfg: bf.BackfillConfig) -> None:
    fake = FakeHttp(regions=1)
    bad = replace(cfg, out_db=cfg.out_db.parent / "market_asof.duckdb")
    with pytest.raises(bf.BackfillRefused):
        bf.run_backfill(bad, [target()], client=client(cfg, fake), base_history=base_history())
    assert fake.calls == []


def test_targets_file_refuses_holdout_and_non_regular_season(tmp_path: Path) -> None:
    p = tmp_path / "t.json"
    for bad in (replace(target(), season=2025), target(gid="0042600101"), target(gid="0022500101")):
        bf.write_targets(p, [bad], {})
        with pytest.raises((api.HoldoutRefused, bf.BackfillRefused)):
            bf.read_targets(p)
    bf.write_targets(p, [target()], {})
    assert bf.read_targets(p) == [target()]


def test_module_never_names_the_live_table_in_a_write() -> None:
    src = Path(bf.__file__).read_text()
    assert bf.TABLE == "book_odds_backfill"
    for verb in ("INSERT INTO", "DELETE FROM", "UPDATE ", "CREATE TABLE IF NOT EXISTS"):
        assert f"{verb} live_book_odds" not in src
        assert f"{verb} kalshi_prices" not in src
    for word in ("/orders", "/portfolio", "create_order", "place_order"):
        assert word not in src


# ---------------------------------------------------------------------------------------------
# Plan and pricing (the dry run)
# ---------------------------------------------------------------------------------------------


def test_plan_prices_with_the_vendor_formula_and_skips_near_close(cfg: bf.BackfillConfig) -> None:
    ts = [
        target("0022600901", t60=True, close=True, lead=None),  # both: 70 + 30 + 1 events
        target("0022600902", t60=False, close=True, lead=5.0),  # live t5 exists: close skipped
        target("0022600903", t60=False, close=True, lead=45.0),  # close only: 30 + 1
    ]
    reqs, skipped = bf.plan_requests(cfg, ts)
    assert [(r.target.game_id, r.spec.kind) for r in reqs] == [
        ("0022600901", "t60"), ("0022600901", "close"), ("0022600903", "close"),
    ]  # fmt: skip
    assert len(skipped) == 1 and skipped[0].startswith("0022600902")
    s = bf.price_plan(cfg, reqs)
    assert (s.credits_odds, s.credits_events, s.total) == (130, 2, 132)
    assert s.by_market["player_points"] == 10 and s.by_market["h2h"] == 30
    # a second region set doubles: regions eu+us instead of <=10 named books
    two = replace(cfg, snapshots=(replace(T60, bookmakers=(), regions=("eu", "us")), CLOSE))
    assert bf.price_plan(two, bf.plan_requests(two, ts)[0]).credits_odds == 200
    # eleven books are two billing units
    assert replace(T60, bookmakers=(*BOOKS, "bovada", "lowvig")).billing_units == 2


def test_snap_spec_needs_exactly_one_of_regions_or_books() -> None:
    with pytest.raises(ValueError):
        bf.SnapSpec("t60", 60, ("h2h",))
    with pytest.raises(ValueError):
        bf.SnapSpec("t60", 60, ("h2h",), regions=("eu",), bookmakers=("pinnacle",))


def test_cli_plan_is_a_dry_run(
    tmp_path: Path, cfg: bf.BackfillConfig, capsys: pytest.CaptureFixture[str]
) -> None:
    conf = tmp_path / "odds_backfill.yaml"
    conf.write_text(
        json.dumps(
            {
                "targets_file": str(cfg.targets_file),
                "snapshots": {
                    "t60": {
                        "minutes_before_tip": 60,
                        "markets": list(T60.markets),
                        "bookmakers": list(BOOKS),
                    },
                    "close": {
                        "minutes_before_tip": 1,
                        "markets": list(CLOSE.markets),
                        "bookmakers": list(BOOKS),
                    },
                },
                "max_credits": 30000,
                "out_db": "data/odds/odds_backfill.duckdb",
                "raw_dir": "data/raw/odds_backfill_test",
                "state_path": "data/odds/backfill/state.jsonl",
                "ledger_path": "data/odds/backfill/ledger.json",
            }
        )
    )
    bf.write_targets(cfg.targets_file, [target()], {})
    rc = bf.main(["plan", "--config", str(conf), "--data-root", str(tmp_path / "root")])
    out = capsys.readouterr().out
    assert rc == 0
    assert "credits_total=101 cap=30,000 WITHIN CAP" in out
    assert not (tmp_path / "root").exists()  # no store, raw dir, state or ledger created


# ---------------------------------------------------------------------------------------------
# Run (fake HTTP)
# ---------------------------------------------------------------------------------------------


def test_run_writes_marked_rows_to_own_store_and_rerun_is_free(cfg: bf.BackfillConfig) -> None:
    fake = FakeHttp(regions=1)
    rep = bf.run_backfill(cfg, [target()], client=client(cfg, fake), base_history=base_history())
    assert rep.aborted is None and rep.refused is None and rep.done == 2
    urls = [c["url"].rsplit("/", 1)[-1] for c in fake.calls]
    assert urls == ["events", "odds", "odds"]  # the event id is reused for the close
    assert all("regions" not in c["params"] for c in fake.calls if c["url"].endswith("/odds"))
    assert rep.credits == 1 + 70 + 30
    con = duckdb.connect(str(cfg.out_db), read_only=True)
    try:
        tables = {r[0] for r in con.execute("SHOW TABLES").fetchall()}
        assert tables == {"book_odds_backfill"}
        modes = con.execute("SELECT DISTINCT capture_mode FROM book_odds_backfill").fetchall()
        assert modes == [("backfill",)]
        bad = con.execute(
            "SELECT count(*) FROM book_odds_backfill WHERE fetched_at IS NULL "
            "OR snapshot_ts IS NULL OR snapshot_ts > requested_at"
        ).fetchone()
        assert bad == (0,)
        kinds = {
            r[0]
            for r in con.execute("SELECT DISTINCT snapshot_kind FROM book_odds_backfill").fetchall()
        }
        assert kinds == {"t60", "close"}
    finally:
        con.close()
    # raw responses are on disk under the backfill raw dir
    assert list(cfg.raw_dir.rglob("odds_t60_*.json.gz")) and list(
        cfg.raw_dir.rglob("events_*.json.gz")
    )
    n_calls = len(fake.calls)
    rep2 = bf.run_backfill(cfg, [target()], client=client(cfg, fake), base_history=base_history())
    assert rep2.skipped_done == 2 and rep2.requests == 0 and len(fake.calls) == n_calls


def test_capture_mode_column_rejects_anything_but_backfill(cfg: bf.BackfillConfig) -> None:
    bf.BackfillStore(cfg.out_db)._connect().close()
    con = duckdb.connect(str(cfg.out_db))
    try:
        with pytest.raises(duckdb.ConstraintException):
            con.execute(
                "INSERT INTO book_odds_backfill (capture_mode, fetched_at) VALUES ('live', now())"
            )
    finally:
        con.close()


def test_401_stops_at_once(cfg: bf.BackfillConfig) -> None:
    fake = FakeHttp(regions=1)
    fake.script = [FakeResp(401, {"message": "API key is deactivated"})]
    ts = [target("0022600901"), target("0022600902")]
    rep = bf.run_backfill(cfg, ts, client=client(cfg, fake), base_history=base_history())
    assert rep.aborted and "AuthError" in rep.aborted
    assert len(fake.calls) == 1


def test_three_consecutive_failures_stop_the_run(cfg: bf.BackfillConfig) -> None:
    fake = FakeHttp(regions=1)
    fake.script = [FakeResp(422, {"message": "bad"}) for _ in range(10)]
    ts = [target(f"002260090{i}", close=False) for i in range(1, 6)]
    rep = bf.run_backfill(cfg, ts, client=client(cfg, fake), base_history=base_history())
    assert rep.aborted and "3 consecutive failures" in rep.aborted
    assert len(fake.calls) == 3 and len(rep.failures) == 3
    st = PullState(cfg.state_path)
    assert not any(st.done(k) for k in st.items)


def test_cap_refuses_before_any_request(cfg: bf.BackfillConfig) -> None:
    fake = FakeHttp(regions=1)
    small = replace(cfg, max_credits=100)  # the plan is 101 (70 + 30 + 1 events)
    rep = bf.run_backfill(
        small, [target()], client=client(small, fake), base_history=base_history()
    )
    assert rep.refused and "exceeds the cap 100" in rep.refused
    assert fake.calls == []


def test_429_backs_off_then_continues(cfg: bf.BackfillConfig) -> None:
    fake = FakeHttp(regions=1)
    fake.script = [FakeResp(429, {"message": "slow down"})]
    rep = bf.run_backfill(
        cfg, [target(close=False)], client=client(cfg, fake), base_history=base_history()
    )
    assert rep.aborted is None and rep.done == 1
    assert len(fake.calls) == 3  # 429, then events, then odds


def test_verify_reports_recovery_and_staleness(cfg: bf.BackfillConfig) -> None:
    fake = FakeHttp(regions=1)
    bf.run_backfill(cfg, [target()], client=client(cfg, fake), base_history=base_history())
    out = "\n".join(bf.verify_lines(cfg, [target()]))
    assert "recovered close (any core row): 1/1 target games" in out
    assert "staleness t60" in out
    assert "capture_mode/fetched_at: 0" in out


# ---------------------------------------------------------------------------------------------
# Review minors (adversary 2026-12-02)
# ---------------------------------------------------------------------------------------------


def test_hard_link_to_another_writers_store_is_refused(tmp_path: Path) -> None:
    """Minor 1: a *backfill*.duckdb name that is a hard link to market_asof.duckdb."""
    live = tmp_path / "market_asof.duckdb"
    live.write_bytes(b"live")
    link = tmp_path / "odds_backfill.duckdb"
    os.link(live, link)
    with pytest.raises(bf.BackfillRefused, match="hard links"):
        bf.assert_backfill_db(link)
    with pytest.raises(bf.BackfillRefused):
        bf.BackfillStore(link)
    lone = tmp_path / "x_backfill.duckdb"
    lone.write_bytes(b"x")
    assert bf._hard_link_problem(lone, (lone,)) is not None  # the inode rule on its own
    assert bf._hard_link_problem(lone, (live,)) is None
    assert live.read_bytes() == b"live"


def test_history_config_passes_the_floor_and_cap_through(cfg: bf.BackfillConfig) -> None:
    """Minor 2 (mutants O4, O5): the shared client gets THIS backfill's cap and server floor."""
    c = replace(cfg, max_credits=1_234, min_server_remaining=4_567_890)
    h = c.history_config(base_history())
    assert (h.max_credits, h.min_server_remaining) == (1_234, 4_567_890)
    assert h.ledger_path == c.ledger_path and h.raw_dir == c.raw_dir


def test_server_floor_hit_mid_run_aborts(cfg: bf.BackfillConfig) -> None:
    """Minor 2: the plan passes the up-front check, then the server's remaining credits reach the
    floor after the first call; the client refuses the next call and the run reports aborted."""
    fake = FakeHttp(regions=1)
    fake.remaining = 4_999_000
    c = replace(cfg, min_server_remaining=4_998_950)  # events (1) fits; odds (70) would not
    rep = bf.run_backfill(c, [target()], client=client(c, fake), base_history=base_history())
    assert rep.aborted and "CreditBudgetExceeded" in rep.aborted
    assert [x["url"].rsplit("/", 1)[-1] for x in fake.calls] == ["events"]
    assert rep.done == 0


def test_credit_cap_hit_mid_run_aborts(cfg: bf.BackfillConfig) -> None:
    """Minor 2: the vendor bills more than the plan priced (three regions' worth), so the own cap
    is reached mid-run; the next call is refused and the run reports aborted."""
    fake = FakeHttp(regions=3)
    c = replace(cfg, max_credits=150)  # plan 101 passes; actual 1 + 210 leaves no room for close
    rep = bf.run_backfill(c, [target()], client=client(c, fake), base_history=base_history())
    assert rep.aborted and "CreditBudgetExceeded" in rep.aborted
    assert rep.done == 1 and len(fake.calls) == 2
