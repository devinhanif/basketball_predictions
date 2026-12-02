"""Kalshi gap backfill (nba/kalshi/backfill.py): recorded fixtures only, never the network.

The candle fixtures (``backfill_batch_candles.json``, ``backfill_single_candles.json``) are
HAND-BUILT from the response schemas on docs.kalshi.com (batch-get-market-candlesticks and
get-market-candlesticks, read 2026-12-02). Their shape has NOT been confirmed against a live call;
the first live call checklist in docs/reviews/kalshi_backfill_build_2026-12-02.md does that.
"""

from __future__ import annotations

import ast
import json
import os
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import duckdb
import pytest

from nba.kalshi import __main__ as kmain
from nba.kalshi import backfill as bf
from nba.kalshi.client import DEFAULT_KALSHI_DB

FIX = Path(__file__).parent / "fixtures"
MODULE = Path(bf.__file__)

GAP_START = datetime(2026, 11, 29, 16, 0)
GAP_END = GAP_START + timedelta(hours=25)  # 11-30 17:00: a 25-hour hole
TIP1 = datetime(2026, 11, 30, 0, 0)  # 26NOV29MEMWAS, inside the hole
TIP2 = datetime(2026, 11, 30, 19, 0)  # 26NOV30BOSNYK, window 13:00..19:00 overlaps hole to 17:00
TIP_OLD = datetime(2026, 11, 28, 12, 0)  # 26NOV27LALGSW, before the hole


def _fixture(name: str) -> dict[str, Any]:
    out = json.loads((FIX / name).read_text())
    assert isinstance(out, dict)
    return out


def _live_store(path: str | Path = ":memory:") -> duckdb.DuckDBPyConnection:
    con = duckdb.connect(str(path))
    con.execute(
        "CREATE TABLE kalshi_prices (ticker VARCHAR, ts TIMESTAMP, yes_bid DOUBLE, yes_ask DOUBLE,"
        " last DOUBLE, volume DOUBLE, open_interest DOUBLE, source VARCHAR)"
    )
    con.execute(
        "CREATE TABLE kalshi_markets (ticker VARCHAR, series_ticker VARCHAR, event_ticker VARCHAR,"
        " title VARCHAR, player_id INTEGER, stat VARCHAR, threshold DOUBLE, open_time TIMESTAMP,"
        " close_time TIMESTAMP, settled_ts TIMESTAMP, result VARCHAR)"
    )
    ts: list[datetime] = []
    t = datetime(2026, 11, 28, 0, 0)
    while t <= GAP_START:
        ts.append(t)
        t += timedelta(minutes=15)
    ts.remove(datetime(2026, 11, 28, 6, 15))  # a 30-minute step: NOT a gap (twice the cadence)
    t = GAP_END
    while t <= datetime(2026, 11, 30, 20, 0):
        ts.append(t)
        t += timedelta(minutes=15)
    con.executemany(
        "INSERT INTO kalshi_prices VALUES ('X', ?, 0.4, 0.5, NULL, 0, 0, 'live')", [[x] for x in ts]
    )
    con.execute(  # historical rows must not count as live snapshots
        "INSERT INTO kalshi_prices VALUES ('X', '2026-11-29 20:00', 0.4, 0.5, NULL, 0, 0, "
        "'historical')"
    )
    mk = []
    for i in range(60):
        mk.append((f"KXNBAPTS-26NOV29MEMWAS-P{i:02d}-20", "KXNBAPTS", "KXNBAPTS-26NOV29MEMWAS"))
    for i in range(5):
        mk.append((f"KXNBAREB-26NOV30BOSNYK-P{i:02d}-8", "KXNBAREB", "KXNBAREB-26NOV30BOSNYK"))
    mk.append(("KXNBAGAME-26NOV27LALGSW-LAL", "KXNBAGAME", "KXNBAGAME-26NOV27LALGSW"))
    mk.append(("KXNBAGAME-26NOV29XXXYYY-XXX", "KXNBAGAME", "KXNBAGAME-26NOV29XXXYYY"))
    for tk, s, ev in mk:
        con.execute(
            "INSERT INTO kalshi_markets VALUES (?,?,?,'t',NULL,'pts',20,"
            "'2026-11-27 15:00','2026-12-01 06:00',NULL,NULL)",
            [tk, s, ev],
        )
    return con


TIPS = {"26NOV29MEMWAS": TIP1, "26NOV30BOSNYK": TIP2, "26NOV27LALGSW": TIP_OLD}


def _report() -> bf.GapReport:
    return bf.find_gaps(_live_store(), TIPS)


# ---------------------------------------------------------------------------------------- gaps


def test_find_gaps_on_a_25_hour_hole() -> None:
    rep = _report()
    assert len(rep.gaps) == 1  # the 30-minute step is not a gap
    g = rep.gaps[0]
    assert (g.start, g.end, g.minutes, g.missed_ticks) == (GAP_START, GAP_END, 1500.0, 99)
    by_event: dict[str, list[bf.GapMarket]] = {}
    for m in rep.markets:
        by_event.setdefault(m.event_code, []).append(m)
    assert sorted(by_event) == ["26NOV29MEMWAS", "26NOV30BOSNYK"]  # old game outside window
    w1 = by_event["26NOV29MEMWAS"][0]
    assert (w1.win_start, w1.win_end) == (TIP1 - timedelta(hours=6), TIP1)
    w2 = by_event["26NOV30BOSNYK"][0]
    assert (w2.win_start, w2.win_end) == (TIP2 - timedelta(hours=6), GAP_END)
    assert len(by_event["26NOV29MEMWAS"]) == 60 and len(by_event["26NOV30BOSNYK"]) == 5
    assert rep.events_without_tip == ["26NOV29XXXYYY"]  # listed, never guessed


def test_load_tips_lists_games_without_teams(tmp_path: Path) -> None:
    db = tmp_path / "lu.duckdb"
    con = duckdb.connect(str(db))
    con.execute(
        "CREATE TABLE game_tips (game_id VARCHAR, game_date DATE, tipoff TIMESTAMP, "
        "source VARCHAR, recorded_at TIMESTAMP)"
    )
    con.execute(
        "CREATE TABLE lineup_snapshots (game_id VARCHAR, team_abbr VARCHAR, is_home BOOLEAN)"
    )
    con.execute("INSERT INTO game_tips VALUES ('g1','2026-11-29','2026-11-30 00:00','s',NULL)")
    con.execute("INSERT INTO game_tips VALUES ('g2','2026-11-29','2026-11-30 01:00','s',NULL)")
    con.execute("INSERT INTO lineup_snapshots VALUES ('g1','WAS',true),('g1','MEM',false)")
    con.close()
    tips, missing = bf.load_tips(db)
    assert tips == {"26NOV29MEMWAS": TIP1}
    assert missing == ["g2"]


# ---------------------------------------------------------------------------------------- plan


def test_plan_packs_batches_and_respects_the_cap() -> None:
    rep = _report()
    p = bf.plan(rep)
    # 360-minute window -> 361 periods -> 27 tickers per batch -> 60 tickers in 3 requests;
    # 240-minute window -> 241 periods -> 41 per batch -> 5 tickers in 1 request.
    assert p.total_needed == 4 and len(p.requests) == 4 and not p.capped
    for r in p.requests:
        n = len(r.params["market_tickers"].split(","))
        assert n <= bf.BATCH_MAX_TICKERS
        assert n * bf._periods(r.start_ts, r.end_ts, 1) <= bf.BATCH_MAX_PERIODS
        assert r.params["period_interval"] == 1 and r.path == "/markets/candlesticks"
    assert p.est_seconds == 4.0  # 1 request per second by default
    capped = bf.plan(rep, max_requests=2, rate_per_s=0.5)
    assert (len(capped.requests), capped.total_needed, capped.capped) == (2, 4, True)
    assert capped.est_seconds == 4.0
    single = bf.plan(rep, use_batch=False)
    assert single.total_needed == 65 and {r.route for r in single.requests} == {"single_live"}
    hist = bf.plan(rep, historical_cutoff=datetime(2027, 1, 1))  # settled_ts NULL: stays live
    assert {r.route for r in hist.requests} == {"batch"}


def test_request_id_is_a_pure_function_of_the_request(tmp_path: Path) -> None:
    a, b = bf.plan(_report()), bf.plan(_report())
    assert [r.request_id for r in a.requests] == [r.request_id for r in b.requests]
    assert len({r.request_id for r in a.requests}) == len(a.requests)
    paths = {bf.raw_path_for(r, tmp_path) for r in a.requests}
    assert all(p.parent.name.startswith("kalshi_backfill_2026-11-") for p in paths)


# ---------------------------------------------------------------------------------------- fetch


class FakeHTTPError(Exception):
    def __init__(self, code: int) -> None:
        super().__init__(f"HTTP {code}")
        self.response = type("R", (), {"status_code": code})()


class FakeGetter:
    def __init__(self, script: list[int] | None = None) -> None:
        self.calls: list[tuple[str, dict[str, Any]]] = []
        self.script = list(script or [])

    def __call__(self, url: str, params: dict[str, Any]) -> dict[str, Any]:
        self.calls.append((url, params))
        if self.script:
            code = self.script.pop(0)
            if code != 200:
                raise FakeHTTPError(code)
        return _fixture("backfill_batch_candles.json")


FETCHED = datetime(2026, 12, 2, 19, 0)


def _fetch(p: bf.Plan, raw: Path, getter: Any, sleeps: list[float] | None = None) -> bf.FetchReport:
    return bf.fetch(
        p,
        getter=getter,
        raw_root=raw,
        sleep=(sleeps.append if sleeps is not None else lambda s: None),
        clock=lambda: FETCHED,
    )


def test_rerun_is_idempotent_with_zero_calls(tmp_path: Path) -> None:
    p = bf.plan(_report())
    g = FakeGetter()
    rep = _fetch(p, tmp_path, g)
    assert (rep.calls, rep.done, rep.cached, rep.failed) == (4, 4, 0, 0)
    files = sorted(tmp_path.glob("kalshi_backfill_*/*.json.gz"))
    assert len(files) == 4
    before = {f: f.stat().st_mtime_ns for f in files}

    def boom(url: str, params: dict[str, Any]) -> dict[str, Any]:
        raise AssertionError("a cached request must not call the vendor")

    rep2 = _fetch(p, tmp_path, boom)
    assert (rep2.calls, rep2.cached) == (0, 4)
    assert {f: f.stat().st_mtime_ns for f in files} == before  # raw is write-once
    lines = (tmp_path / bf.STATE_FILE_NAME).read_text().splitlines()
    assert [json.loads(x)["outcome"] for x in lines] == ["done"] * 4


def test_backoff_on_429_then_success(tmp_path: Path) -> None:
    p = bf.plan(_report(), max_requests=1)
    g = FakeGetter(script=[429, 503, 200])
    sleeps: list[float] = []
    rep = _fetch(p, tmp_path, g, sleeps)
    assert (rep.calls, rep.done, rep.stopped) == (3, 1, None)
    assert sleeps == [2.0, 4.0]  # exponential


def test_persistent_429_stops_the_run_and_is_resumable(tmp_path: Path) -> None:
    p = bf.plan(_report())
    g = FakeGetter(script=[429] * 5)
    sleeps: list[float] = []
    rep = _fetch(p, tmp_path, g, sleeps)
    assert rep.stopped == "rate_limited" and rep.done == 0 and rep.calls == 5
    assert sleeps == [2.0, 4.0, 8.0, 16.0]
    assert not list(tmp_path.glob("kalshi_backfill_*/*.json.gz"))
    rep2 = _fetch(p, tmp_path, FakeGetter())  # next run resumes from the start of the plan
    assert rep2.done == 4


def test_401_stops_the_run(tmp_path: Path) -> None:
    rep = _fetch(bf.plan(_report()), tmp_path, FakeGetter(script=[401]))
    assert rep.stopped == "unauthorized" and rep.calls == 1


# ---------------------------------------------------------------------------------------- load


def _loaded(tmp_path: Path) -> tuple[Path, Path]:
    raw = tmp_path / "raw"
    _fetch(bf.plan(_report(), max_requests=1), raw, FakeGetter())
    db = tmp_path / "kalshi_backfill.duckdb"
    rep = bf.load(raw, db)
    assert rep.files == 1 and rep.rows == 5 and rep.refused_not_yet_closed == 0
    return raw, db


def test_load_marks_backfill_and_keeps_both_clocks(tmp_path: Path) -> None:
    _raw, db = _loaded(tmp_path)
    con = duckdb.connect(str(db), read_only=True)
    rows = con.execute(
        "SELECT capture_mode, vendor_ts, fetched_at, period_s, yes_bid_close, yes_ask_close, "
        "price_close, tier FROM kalshi_backfill_prices"
    ).fetchall()
    con.close()
    assert {r[0] for r in rows} == {"backfill"}
    assert all(r[2] > r[1] for r in rows)  # fetched_at always later than vendor_ts
    assert {r[2] for r in rows} == {FETCHED}
    assert {r[3] for r in rows} == {60} and {r[7] for r in rows} == {"live"}
    assert any(r[6] is None for r in rows) and all(r[4] is not None for r in rows)


def test_candle_not_closed_at_fetch_time_is_refused() -> None:
    raw = {
        "request": {"period_interval": 1, "tickers": ["T"], "tier": "live", "request_id": "r"},
        "fetched_at": "2026-11-29T18:02:00",
        "response": _fixture("backfill_single_candles.json"),
    }
    rows, refused = bf.parse_raw(raw, "x")
    assert (len(rows), refused) == (1, 1)  # the 18:02 candle is not before fetched_at


def test_check_refuses_non_backfill_and_future_rows() -> None:
    con = bf.open_backfill_store(":memory:")
    base = "INSERT INTO kalshi_backfill_prices (ticker, vendor_ts, fetched_at, capture_mode, "
    base += "period_s, tier, raw_path, request_id) VALUES "
    with pytest.raises(duckdb.ConstraintException):
        con.execute(base + "('T','2026-11-29 18:00','2026-12-02 19:00','live',60,'live','p','r')")
    with pytest.raises(duckdb.ConstraintException):
        con.execute(
            base + "('T','2026-12-02 19:00','2026-12-02 19:00','backfill',60,'live','p','r')"
        )
    con.execute(base + "('T','2026-11-29 18:00','2026-12-02 19:00','backfill',60,'live','p','r')")


def test_reparse_equals_load(tmp_path: Path) -> None:
    raw, db = _loaded(tmp_path)
    bf.load(raw, db)  # loading twice changes nothing
    other = tmp_path / "other_backfill.duckdb"
    bf.reparse(raw, other)
    q = "SELECT * FROM kalshi_backfill_prices ORDER BY ticker, vendor_ts"
    a = duckdb.connect(str(db), read_only=True)
    b = duckdb.connect(str(other), read_only=True)
    try:
        assert a.execute(q).fetchall() == b.execute(q).fetchall()
        assert len(a.execute(q).fetchall()) == 5
    finally:
        a.close()
        b.close()


def test_single_route_raw_parses(tmp_path: Path) -> None:
    raw = {
        "request": {"period_interval": 1, "tickers": ["T"], "tier": "historical",
                    "request_id": "r"},
        "fetched_at": FETCHED.isoformat(),
        "response": _fixture("backfill_single_candles.json"),
    }  # fmt: skip
    rows, refused = bf.parse_raw(raw, "x")
    assert len(rows) == 2 and refused == 0 and {r[0] for r in rows} == {"T"}


# ---------------------------------------------------------------------------------------- display


def test_prices_with_backfill_keeps_the_label(tmp_path: Path) -> None:
    live = tmp_path / "live_copy.duckdb"
    con = _live_store(live)
    con.execute(
        "INSERT INTO kalshi_prices VALUES "
        "('KXNBAGAME-26NOV29MEMWAS-MEM','2026-11-29 17:45',0.6,0.62,NULL,0,0,'live')"
    )
    con.close()
    _raw, db = _loaded(tmp_path)
    rows = bf.prices_with_backfill(live, db, ["KXNBAGAME-26NOV29MEMWAS-MEM"])
    modes = [r["capture_mode"] for r in rows]
    assert modes.count("live") == 1 and modes.count("backfill") == 2
    for r in rows:
        assert (r["vendor_ts"] is None) == (r["capture_mode"] == "live")
        assert r["known_at"] is not None


# ------------------------------------------------------------------------------------ protection


@pytest.mark.parametrize("name", ["kalshi.duckdb", "market_asof.duckdb", "nba.duckdb"])
def test_writers_refuse_live_stores(tmp_path: Path, name: str) -> None:
    target = tmp_path / name
    raw = tmp_path / "raw"
    raw.mkdir()
    for call in (
        lambda: bf.open_backfill_store(target),
        lambda: bf.load(raw, target),
        lambda: bf.reparse(raw, target),
        lambda: bf.main(["load", "--raw-root", str(raw), "--backfill-db", str(target)]),
        lambda: kmain.main(["backfill", "reparse", "--raw-root", str(raw), "--backfill-db",
                            str(target)]),
    ):  # fmt: skip
        with pytest.raises(bf.BackfillStoreRefused):
            call()
    assert not target.exists()
    link = tmp_path / "sneaky_backfill.duckdb"  # a backfill-looking name that resolves to it
    link.symlink_to(target)
    with pytest.raises(bf.BackfillStoreRefused):
        bf.open_backfill_store(link)
    with pytest.raises(bf.BackfillStoreRefused):
        bf.open_backfill_store(DEFAULT_KALSHI_DB)
    with pytest.raises(bf.BackfillStoreRefused):
        bf.open_backfill_store(tmp_path / "anything_else.duckdb")


def test_live_store_is_only_opened_read_only(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    live = tmp_path / "kalshi.duckdb"
    _live_store(live).close()
    lu = tmp_path / "lineups.duckdb"
    c = duckdb.connect(str(lu))
    c.execute(
        "CREATE TABLE game_tips (game_id VARCHAR, game_date DATE, tipoff TIMESTAMP, "
        "source VARCHAR, recorded_at TIMESTAMP)"
    )
    c.execute("CREATE TABLE lineup_snapshots (game_id VARCHAR, team_abbr VARCHAR, is_home BOOLEAN)")
    c.close()
    real = duckdb.connect
    seen: list[tuple[str, bool]] = []

    def spy(database: str = ":memory:", read_only: bool = False, **kw: Any) -> Any:
        seen.append((Path(str(database)).name, read_only))
        return real(database, read_only=read_only, **kw)

    monkeypatch.setattr(duckdb, "connect", spy)

    def boom(*a: Any, **k: Any) -> Any:
        raise AssertionError("dry run must not build a client")

    monkeypatch.setattr(bf, "default_getter", boom)
    rc = bf.main(["fetch", "--dry-run", "--live-db", str(live), "--lineups-db", str(lu),
                  "--raw-root", str(tmp_path / "raw")])  # fmt: skip
    assert rc == 0
    assert ("kalshi.duckdb", True) in seen and ("lineups.duckdb", True) in seen
    assert all(ro for name, ro in seen if name in bf.PROTECTED_STORE_NAMES)
    assert not (tmp_path / "raw").exists()  # a dry run writes nothing


_WRITE_VERBS = ("INSERT", "UPDATE", "DELETE", "CREATE", "DROP", "ALTER", "COPY", "REPLACE",
                "TRUNCATE", "MERGE")  # fmt: skip


def _strings(tree: ast.AST) -> list[str]:
    """Every string literal in the module except docstrings (f-strings with holes as ``{}``)."""
    docs: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.FunctionDef, ast.ClassDef)) and node.body:
            first = node.body[0]
            if isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant):
                docs.add(id(first.value))
    out: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.JoinedStr):
            for v in node.values:
                if isinstance(v, ast.Constant):
                    docs.add(id(v))
            out.append("{}".join(v.value if isinstance(v, ast.Constant) else ""
                                 for v in node.values))  # fmt: skip
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            if id(node) not in docs:
                out.append(node.value)
    return out


def test_module_sql_never_writes_a_protected_table() -> None:
    tree = ast.parse(MODULE.read_text())
    sql = [s for s in _strings(tree) if any(v in s.upper() for v in _WRITE_VERBS)]
    assert sql, "scanner found no SQL at all; it is not looking at the right thing"
    for s in sql:
        low = s.lower()
        for t in bf.PROTECTED_TABLES:
            assert t not in low, f"protected table {t} in a write statement: {s!r}"
    # every write statement names the backfill table (directly or through the TABLE constant)
    assert bf.TABLE == "kalshi_backfill_prices" and bf.TABLE not in bf.PROTECTED_TABLES
    assert "kalshi_backfill_prices" in bf.SCHEMA_SQL
    # and no route that could act on an account exists in the module
    src = MODULE.read_text().lower()
    for word in (
        "/orders",
        "/portfolio",
        "place_order",
        "cancel_order",
        "api_key",
        "authorization",
    ):
        assert word not in src


def test_every_writable_connect_goes_through_the_guard() -> None:
    tree = ast.parse(MODULE.read_text())
    for fn in ast.walk(tree):
        if not isinstance(fn, ast.FunctionDef):
            continue
        for node in ast.walk(fn):
            if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                    and node.func.attr == "connect"):  # fmt: skip
                continue
            ro = any(k.arg == "read_only" and isinstance(k.value, ast.Constant)
                     and k.value.value is True for k in node.keywords)  # fmt: skip
            mem = (
                bool(node.args)
                and isinstance(node.args[0], ast.Constant)
                and (node.args[0].value == ":memory:")
            )
            assert ro or mem or fn.name == "open_backfill_store", (
                f"{fn.name} opens a writable DuckDB outside open_backfill_store"
            )
    # ATTACHes are read-only
    for s in _strings(tree):
        if "ATTACH" in s.upper():
            assert "READ_ONLY" in s.upper(), s


# ------------------------------------------------------------------- review minors (2026-12-02)


def test_hard_link_to_a_live_store_is_refused(tmp_path: Path) -> None:
    """Minor 1: a backfill-looking name that is a HARD link to a live store (the name check alone
    accepted it). Refused by the link count and, separately, by the inode of a protected path."""
    live = tmp_path / "kalshi.duckdb"
    live.write_bytes(b"live store")
    evil = tmp_path / "evil_backfill.duckdb"
    os.link(live, evil)
    with pytest.raises(bf.BackfillStoreRefused, match="hard links"):
        bf.open_backfill_store(evil)
    assert live.read_bytes() == b"live store"
    # the inode rule on its own (link count 1 is not the only test): same file as a protected path
    lone = tmp_path / "lone_backfill.duckdb"
    lone.write_bytes(b"x")
    assert bf.refuse_hard_links(lone, (lone,)) is not None
    assert bf.refuse_hard_links(lone, (live,)) is None
    assert bf.refuse_hard_links(tmp_path / "new_backfill.duckdb") is None  # missing: fine


def test_three_consecutive_404s_stop_the_fetch(tmp_path: Path) -> None:
    """Minor 4: failures that are neither a rate limit nor auth stop after three in a row."""
    p = bf.plan(_report(), use_batch=False)  # 65 single requests
    g = FakeGetter(script=[404] * 10)
    rep = _fetch(p, tmp_path, g)
    assert rep.stopped == "consecutive_failures" and rep.failed == 3 and rep.calls == 3
    # a success between failures resets the count
    g2 = FakeGetter(script=[404, 404, 200, 404, 404, 200])
    rep2 = _fetch(bf.plan(_report(), use_batch=False, max_requests=6), tmp_path / "b", g2)
    assert rep2.stopped is None and rep2.failed == 4 and rep2.done == 2


def test_fetch_time_limit_leaves_a_resumable_plan(tmp_path: Path) -> None:
    p = bf.plan(_report())
    ticks = iter([0.0, 0.0, 100.0, 100.0])
    rep = bf.fetch(p, getter=FakeGetter(), raw_root=tmp_path, sleep=lambda s: None,
                   clock=lambda: FETCHED, deadline=50.0, monotonic=lambda: next(ticks))  # fmt: skip
    assert rep.stopped == "time_limit" and rep.done == 2
    rep2 = _fetch(p, tmp_path, FakeGetter())
    assert (rep2.cached, rep2.done) == (2, 2)


def _many_raw(tmp_path: Path) -> Path:
    """Single-route raw files whose windows overlap at one boundary minute (a split window)."""
    raw = tmp_path / "raw"
    p = bf.plan(_report(), use_batch=False, max_requests=7)
    _fetch(p, raw, FakeGetter())
    return raw


def test_bulk_load_equals_row_by_row_and_reparse(tmp_path: Path) -> None:
    """Minor 3: the bulk loader gives the same table as the old file-by-file executemany, for every
    batch size (1 row = a flush per file), and reparse equals load."""
    raw = _many_raw(tmp_path)
    q = f"SELECT * FROM {bf.TABLE} ORDER BY ticker, vendor_ts, period_s"
    ref = bf.open_backfill_store(":memory:")
    ph = ",".join("?" for _ in bf._COLS)
    for f in bf._raw_files(raw):
        import gzip

        with gzip.open(f, "rt") as fh:
            blob = json.load(fh)
        rows, _ = bf.parse_raw(blob, str(f))
        ref.execute(f"DELETE FROM {bf.TABLE} WHERE request_id = ?", [blob["request"]["request_id"]])
        ref.executemany(f"INSERT OR REPLACE INTO {bf.TABLE} ({','.join(bf._COLS)}) VALUES ({ph})",
                        rows)  # fmt: skip
    want = ref.execute(q).fetchall()
    assert want
    for size in (1, 3, 10**6):
        con = bf.open_backfill_store(":memory:")
        bf.load_files(bf._raw_files(raw), con, batch_rows=size)
        bf.load_files(bf._raw_files(raw), con, batch_rows=size)  # twice: idempotent
        assert con.execute(q).fetchall() == want
    db = tmp_path / "a_backfill.duckdb"
    bf.load(raw, db)
    other = tmp_path / "b_backfill.duckdb"
    bf.reparse(raw, other)
    a = duckdb.connect(str(db), read_only=True)
    b = duckdb.connect(str(other), read_only=True)
    try:
        assert a.execute(q).fetchall() == b.execute(q).fetchall() == want
    finally:
        a.close()
        b.close()


def test_prices_with_backfill_takes_a_path_with_a_quote(tmp_path: Path) -> None:
    """Minor 5: ATTACH is built from a quoted literal with ' doubled, so a quote in a path works."""
    d = tmp_path / "devin's copy"
    d.mkdir()
    live = d / "live_copy.duckdb"
    _live_store(live).close()
    _raw, db0 = _loaded(tmp_path)
    db = d / "it's_backfill.duckdb"
    db.write_bytes(db0.read_bytes())
    rows = bf.prices_with_backfill(live, db, ["KXNBAGAME-26NOV29MEMWAS-MEM"])
    assert {r["capture_mode"] for r in rows} == {"backfill"}
    assert bf.sql_path_literal("/a/it's") == "'/a/it''s'"
    with pytest.raises(ValueError):
        bf.sql_path_literal("/a/\x00b")


def test_reload_with_fewer_rows_drops_the_stale_ones(tmp_path: Path) -> None:
    """Review m6 (kills mutant L2, the DELETE in ``_flush`` replaced by ``pass``): a request
    loaded with two candles, then re-parsed with one, must leave one row, not two."""
    import gzip

    resp = _fixture("backfill_single_candles.json")
    raw = tmp_path / "raw" / "kalshi_backfill_2026-11-29" / "r.json.gz"
    raw.parent.mkdir(parents=True)

    def write(candles: list[Any]) -> None:
        blob = {
            "request": {"period_interval": 1, "tickers": ["T"], "tier": "live", "request_id": "r"},
            "fetched_at": FETCHED.isoformat(),
            "response": {**resp, "candlesticks": candles},
        }
        with gzip.open(raw, "wt") as fh:
            json.dump(blob, fh)

    write(resp["candlesticks"])
    con = bf.open_backfill_store(":memory:")
    bf.load_files([raw], con)
    assert con.execute(f"SELECT count(*) FROM {bf.TABLE}").fetchone() == (2,)
    write(resp["candlesticks"][:1])
    bf.load_files([raw], con)
    assert con.execute(f"SELECT count(*) FROM {bf.TABLE}").fetchone() == (1,)
