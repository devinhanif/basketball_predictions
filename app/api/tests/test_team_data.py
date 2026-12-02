# ruff: noqa: E501
"""Team markets (game_lines) and how each team plays (team_game_factors): the data module, the two routes, the market_home fill.

Rules pinned here, at the API boundary: an absent table is "not available", never an error; no model chance on spread, total or the halves;
exchange, unknown, placeholder and after-tip rows are never a price; the season-2025 holdout is never read; facts carry n."""

from __future__ import annotations

import json
import re
from datetime import date, datetime
from pathlib import Path
from typing import Any

import duckdb
import pytest
from conftest import EXPORT_DAY, edit_db
from fastapi.testclient import TestClient

from parlayhitters_api.main import create_app, reset_store
from parlayhitters_api.team_data import (
    PLAIN_MARKET_NOTE,
    TeamData,
    read_team_tables,
    second_half_note,
)

T = datetime(2026, 12, 1, 20, 0, 0)
TIP = datetime(2026, 12, 1, 23, 0, 0)
G = {
    "game_id": "g1",
    "date": "2026-12-01",
    "home": {"id": 1, "abbr": "AAA"},
    "away": {"id": 2, "abbr": "BBB"},
}


def _row(**kw: object) -> dict[str, object]:
    base = {
        "game_id": "g1", "tipoff": TIP, "market": "h2h", "period": "game", "market_kind": "moneyline", "book": "draftkings", "book_type": "sportsbook",
        "side": "home", "point": None, "price_american": -150, "p_devig": 0.58, "snapshot_ts": T, "n_books": None,
        "few_books_pregame": False, "unusable": False, "unusable_reason": None,
    }  # fmt: skip
    return {**base, **kw}


def _std(team: int, n: int = 20, **kw: object) -> dict[str, object]:
    base = {
        "row_kind": "season_to_date", "season": 2026, "as_of_date": date(2026, 12, 1), "team_id": team, "n_games": n, "minutes": 240.0 * n,
        "fgm": 40 * n, "fga": 90 * n, "fg3m": 12 * n, "fta": 20 * n, "tov": 13 * n, "oreb": 10 * n, "dreb": 34 * n,
        "poss": 100.0 * n, "opp_poss": 100.0 * n, "pace": 100.0, "efg_pct": 0.5, "tov_pct": 0.12, "oreb_pct": 0.25, "ft_rate": 0.22, "poss_source": "pbp",
    }  # fmt: skip
    return {**base, **kw}


def test_absent_tables_say_so() -> None:
    t = TeamData([], [])
    assert t.consensus_home("g1") is None
    m = t.markets("g1")
    assert m["available"] is False and m["sections"] == [] and m["note"] == PLAIN_MARKET_NOTE
    assert t.factors(G)["available"] is False


def test_absent_or_damaged_tables_are_read_as_empty() -> None:
    con = duckdb.connect(":memory:")
    assert read_team_tables(con, set()) == ([], [])
    con.execute(
        "CREATE TABLE game_lines (x INTEGER)"
    )  # in the list but without the columns the query needs
    assert read_team_tables(con, {"game_lines"})[0] == []


def test_consensus_fill_and_no_model_chance_on_spread_or_total() -> None:
    rows = [
        _row(book="consensus", book_type="consensus", n_books=9),
        _row(market="spreads", market_kind="spread", point=-3.5, book="consensus", book_type="consensus", n_books=8),
        _row(market="spreads", market_kind="spread", point=-3.5, price_american=-110, p_devig=0.5),
        _row(market="spreads", market_kind="spread", point=-3.5, price_american=-110, p_devig=0.5, book="polymarket", book_type="exchange", unusable=True, unusable_reason="polymarket_placeholder"),
        _row(market="spreads", market_kind="spread", point=-3.5, price_american=-110, p_devig=0.5, book="kalshi", book_type="exchange"),
        _row(market="spreads", market_kind="spread", point=-3.5, book="mystery", book_type="unknown"),
        _row(market="spreads_h2", period="h2", market_kind="spread", point=-1.5, few_books_pregame=True),
    ]  # fmt: skip
    t = TeamData(rows, [])
    c = t.consensus_home("g1")
    assert c is not None and c["p"] == 0.58 and c["n_books"] == 9
    m = t.markets("g1")
    spread = next(s for s in m["sections"] if s["market"] == "spreads")
    assert [b["book"] for b in spread["books"]] == [
        "draftkings"
    ]  # exchange, placeholder and unknown book never shown
    assert (
        "kalshi" not in json.dumps(m)
        and "polymarket" not in json.dumps(m)
        and "mystery" not in json.dumps(m)
    )
    assert "model" not in repr(m).lower().replace(PLAIN_MARKET_NOTE.lower(), "")
    h2 = next(s for s in m["sections"] if s["market"] == "spreads_h2")
    assert (
        h2["few_books_note"] == "pre-game price; 1 book posts this market"
    )  # the real count (m-1), not a fixed 2
    assert next(s for s in m["sections"] if s["market"] == "h2h")["few_books_note"] is None


def test_known_at_a_quote_at_or_after_tip_is_never_shown() -> None:
    t = TeamData(
        [_row(snapshot_ts=TIP), _row(book="fanduel", snapshot_ts=datetime(2026, 12, 2))], []
    )
    assert t.markets("g1")["available"] is False


def test_only_the_stores_games_are_kept() -> None:
    t = TeamData([_row(game_id="holdout-game")], [_std(1)], game_ids={"g1"})
    assert t.markets("holdout-game")["available"] is False


def test_the_holdout_season_is_never_read() -> None:
    t = TeamData([], [_std(1, season=2025), _std(2, season=2025)])
    assert t.has_factors is False and t.factors(G)["available"] is False
    con = duckdb.connect(":memory:")
    con.execute("CREATE TABLE team_game_factors (season INTEGER, team_id INTEGER)")
    con.execute("INSERT INTO team_game_factors VALUES (2025, 1), (2026, 2)")
    assert read_team_tables(con, {"team_game_factors"})[1] == [{"season": 2026, "team_id": 2}]


def test_factors_season_rows_league_value_and_count_of_games() -> None:
    a, b, c = _std(1, 20, efg_pct=0.55), _std(2, 3, efg_pct=0.48), _std(3, 20)
    t = TeamData([], [a, b, c])
    f = t.factors(G)
    assert (
        f["available"]
        and f["before_date"] == "2026-12-01"
        and f["final"] is False
        and f["played"] == []
    )
    assert [x["team"]["abbr"] for x in f["season"]] == ["AAA", "BBB"] and [
        x["n_games"] for x in f["season"]
    ] == [20, 3]  # the few-game team keeps its count
    lg = f["league"]
    assert lg["n_teams"] == 3
    # league = rate of summed counts: efg = (sum fgm + 0.5 sum fg3m) / sum fga, never a mean of team rates
    assert lg["efg_pct"] == pytest.approx((43 * 40 + 0.5 * 43 * 12) / (43 * 90))
    assert lg["ft_rate"] == pytest.approx(20 / 90)
    assert lg["pace"] == pytest.approx(
        100.0
    )  # 48 x (mean of the two sides' possessions) / (player-minutes / 5)
    assert (
        "chance" not in json.dumps(f).lower()
        and "edge" not in json.dumps(f).lower()
        and "expected" not in json.dumps(f).lower()
    )


def test_factors_use_the_row_for_the_game_date_not_a_later_one() -> None:
    t = TeamData(
        [],
        [
            _std(1, 20),
            _std(2, 21),
            _std(1, 30, as_of_date=date(2026, 12, 2)),
            _std(2, 31, as_of_date=date(2026, 12, 2)),
        ],
    )
    assert [x["n_games"] for x in t.factors(G)["season"]] == [20, 21]


def test_factors_final_game_adds_its_own_rows_and_keeps_the_season_rows() -> None:
    gm = {
        "row_kind": "game",
        "season": 2026,
        "game_id": "g1",
        "team_id": 1,
        "n_games": 1,
        "pace": 95.0,
    }
    gm2 = {**gm, "team_id": 2, "pace": 97.0}
    t = TeamData([], [_std(1), _std(2), gm, gm2])
    f = t.factors({**G, "final": True})
    assert [x["pace"] for x in f["played"]] == [95.0, 97.0] and len(f["season"]) == 2
    assert t.factors(G)["played"] == []  # a game not yet played never carries game rows
    only_one = TeamData([], [_std(1), _std(2), gm])
    assert only_one.factors({**G, "final": True})["played"] == []  # half a pair is not shown


# ------------------------------------------------------------------ the routes, on both stores


@pytest.mark.parametrize("which", ["client", "export_client"])
def test_routes_on_both_stores(which: str, request: pytest.FixtureRequest) -> None:
    c: TestClient = request.getfixturevalue(which)
    gid = "0022400001" if which == "client" else "0022400023"
    f = c.get(f"/api/games/{gid}/factors").json()
    m = c.get(f"/api/games/{gid}/markets").json()
    assert f["available"] and len(f["season"]) == 2 and f["league"]["n_teams"] >= 2
    assert all(x["n_games"] > 0 and x["efg_pct"] and x["pace"] for x in f["season"])
    assert m["available"] and m["note"] == PLAIN_MARKET_NOTE
    blob = json.dumps(m).lower()
    for banned in (
        "kalshi",
        "polymarket",
        "mystery_book",
        "999",
    ):  # exchange, placeholder, unknown book, the planted after-tip price
        assert banned not in blob, banned
    assert "model" not in blob.replace(PLAIN_MARKET_NOTE.lower(), "")
    assert all("model" not in k for s in m["sections"] for k in s)
    titles = {s["market"] for s in m["sections"]}
    assert {"h2h", "spreads", "totals", "h2h_h1", "h2h_h2"} <= titles
    h2 = [s for s in m["sections"] if s["period"] == "h2"]
    assert h2 and all(
        s["few_books_note"] == f"pre-game price; {len(s['books'])} books post this market"
        and len(s["books"]) == 2
        for s in h2
    )
    for s in m["sections"]:
        assert (
            s["consensus"] is not None
            and s["consensus"]["n_books"]
            and s["consensus"]["snapshot_utc"]
        )
        for b in s["books"]:
            assert b["snapshot_utc"] and all(x["price_american"] is not None for x in b["sides"])


@pytest.mark.parametrize("which", ["client", "export_client"])
def test_unknown_game_is_refused_by_name(which: str, request: pytest.FixtureRequest) -> None:
    c: TestClient = request.getfixturevalue(which)
    for tail in ("factors", "markets"):
        r = c.get(f"/api/games/0099999999/{tail}")
        assert r.status_code == 404 and r.json()["field"] == "game_id"


def test_market_home_is_filled_from_the_consensus_moneyline(
    export_client: TestClient, export_dir: Path
) -> None:
    con = duckdb.connect(str(export_dir / "export.duckdb"), read_only=True)
    want = {
        r[0]: (r[1], r[2])
        for r in con.execute(
            "SELECT game_id, p_devig, n_books FROM game_lines WHERE market='h2h' AND book='consensus' AND side='home'"
        ).fetchall()
    }
    con.close()
    for gid in ("0022400023", "0022400024"):
        wp = export_client.get(f"/api/games/{gid}").json()["win_probability"]
        assert wp["market_home"] == pytest.approx(want[gid][0])
        assert wp["market_name"] == f"Sportsbooks (consensus of {want[gid][1]}, de-vigged)"
        assert wp["market_snapshot_utc"].endswith("Z")
        assert wp["model_home"] is not None  # our own number is still the existing one
    assert (
        export_client.get("/api/games/0022400023/markets").json()["sections"][0]["market"] == "h2h"
    )


def test_an_export_without_the_tables_still_serves(
    export_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    edit_db(export_dir, "DROP TABLE game_lines", "DROP TABLE team_game_factors")
    monkeypatch.setenv("APP_EXPORT_DIR", str(export_dir))
    reset_store()
    with TestClient(create_app()) as c:
        g = c.get("/api/games/0022400023")
        assert g.status_code == 200 and g.json()["win_probability"]["market_home"] is None
        assert g.json()["win_probability"]["market_name"] == "no market price in this export"
        assert c.get("/api/games/0022400023/factors").json()["available"] is False
        assert c.get("/api/games/0022400023/markets").json() == {
            "game_id": "0022400023", "available": False, "note": PLAIN_MARKET_NOTE, "sections": [],
        }  # fmt: skip
    reset_store()


def test_a_holdout_season_factor_row_in_the_export_is_not_served(
    export_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    edit_db(export_dir, "UPDATE team_game_factors SET season = 2025")
    monkeypatch.setenv("APP_EXPORT_DIR", str(export_dir))
    reset_store()
    with TestClient(create_app()) as c:
        assert c.get("/api/games/0022400023/factors").json()["available"] is False
    reset_store()


def test_final_game_of_the_export_has_its_own_rows(export_client: TestClient) -> None:
    f: dict[str, Any] = export_client.get("/api/games/0022400021/factors").json()
    assert f["final"] is True and len(f["played"]) == 2 and f["played"][0]["n_games"] == 1
    tonight = export_client.get("/api/games/0022400023/factors").json()
    assert tonight["final"] is False and tonight["played"] == []
    assert EXPORT_DAY == tonight["before_date"]


@pytest.mark.parametrize("which", ["client", "export_client"])
def test_the_winner_section_and_the_bar_say_the_same_market_number_on_the_export(
    which: str, request: pytest.FixtureRequest
) -> None:
    """On the export the bar's market_home IS the consensus home chance of the winner section; on the replay it is the fixture's own."""
    c: TestClient = request.getfixturevalue(which)
    gid = "0022400023" if which == "export_client" else "0022400001"
    wp = c.get(f"/api/games/{gid}").json()["win_probability"]
    h2h = next(
        s for s in c.get(f"/api/games/{gid}/markets").json()["sections"] if s["market"] == "h2h"
    )
    home = next(x for x in h2h["consensus"]["sides"] if x["side"] == "home")["p"]
    assert abs(home - wp["market_home"]) < (1e-9 if which == "export_client" else 1e-3)


# ------------------------------------------------------------------ B-1: no API string says a game-level chance is checked


def _strings(x: Any) -> list[str]:
    if isinstance(x, str):
        return [x]
    if isinstance(x, dict):
        return [t for v in x.values() for t in _strings(v)]
    if isinstance(x, list):
        return [t for v in x for t in _strings(v)]
    return []


#: the review's pattern and its near neighbours
CHECKED_WINNER = re.compile(
    r"checked (win|game)\b|checked (chance|probability|number) (for|of|that|on) (the )?(game|team|winner|win)"
    r"|(game )?winner'?s? (chance |number |probability )?(is|are) checked|we have a checked chance",
    re.I,
)
#: the one negation allowed to carry the word, pinned exactly
THE_NEGATION = "which is not checked against results"


@pytest.mark.parametrize("which", ["client", "export_client"])
def test_no_string_about_a_game_market_says_a_chance_is_checked(
    which: str, request: pytest.FixtureRequest
) -> None:
    c: TestClient = request.getfixturevalue(which)
    gid = "0022400001" if which == "client" else "0022400023"
    n = 0
    for path in (f"/api/games/{gid}/markets", f"/api/games/{gid}", f"/api/games/{gid}/factors"):
        for text in _strings(c.get(path).json()):
            n += 1
            assert not CHECKED_WINNER.search(text), (path, text)
            if "checked" in text.lower():
                assert (
                    text.count(THE_NEGATION) == 1
                    and "checked" not in text.replace(THE_NEGATION, "").lower()
                ), (path, text)
    assert n > 30
    note = c.get(f"/api/games/{gid}/markets").json()["note"]
    assert THE_NEGATION in note and note == PLAIN_MARKET_NOTE


def test_the_pattern_bites_on_the_first_draft() -> None:
    assert CHECKED_WINNER.search(
        "We have a checked chance for the game winner only: for the spread"
    )
    assert CHECKED_WINNER.search("the winner's chance is checked")
    assert not CHECKED_WINNER.search(PLAIN_MARKET_NOTE)


# ------------------------------------------------------------------ m-11: the two data filters, each with a plant that only it removes


def _served(export_dir: Path, monkeypatch: pytest.MonkeyPatch, *statements: str) -> dict[str, Any]:
    edit_db(export_dir, *statements)
    monkeypatch.setenv("APP_EXPORT_DIR", str(export_dir))
    reset_store()
    try:
        with TestClient(create_app()) as c:
            r = c.get("/api/games/0022400023/markets")
            assert r.status_code == 200
            out: dict[str, Any] = r.json()
            return out
    finally:
        reset_store()


def _book(m: dict[str, Any], market: str, book: str) -> dict[str, Any] | None:
    sec = next(s for s in m["sections"] if s["market"] == market)
    return next((b for b in sec["books"] if b["book"] == book), None)


def test_only_the_latest_snapshot_of_a_book_is_its_price(
    export_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The fixture holds an older (21:00, not latest) DraftKings winner price of +131/-166 beside the latest +141/-156. Reading every snapshot
    (no ``WHERE is_latest``) would list four sides for the book; reading the older one would show 131."""
    m = _served(export_dir, monkeypatch)
    dk = _book(m, "h2h", "draftkings")
    assert dk is not None
    assert [(x["side"], x["price_american"]) for x in dk["sides"]] == [
        ("home", 141),
        ("away", -156),
    ]
    h2h = next(s for s in m["sections"] if s["market"] == "h2h")
    prices = {x["price_american"] for b in h2h["books"] for x in b["sides"]}
    assert 131 not in prices and -166 not in prices
    assert dk["snapshot_utc"] == "2024-11-12T23:00:00Z"


def test_the_loader_query_itself_leaves_out_a_snapshot_that_is_not_latest() -> None:
    con = duckdb.connect(":memory:")
    con.execute(
        "CREATE TABLE game_lines (game_id VARCHAR, price_american INTEGER, is_latest BOOLEAN)"
    )
    con.execute("INSERT INTO game_lines VALUES ('g1', -150, true), ('g1', -999, false)")
    lines, _ = read_team_tables(con, {"game_lines"})
    assert [r["price_american"] for r in lines] == [-150]


def test_a_flagged_sportsbook_row_is_never_a_price_and_a_flagged_consensus_is_none(
    export_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Two plants, each removed only by the ``_usable`` filter: a sportsbook row flagged unusable (with a reason, and with a reason alone) and a
    flagged consensus. The ``book_type`` filter does not touch them (they are sportsbooks)."""
    before = _served(export_dir, monkeypatch)
    assert (
        _book(before, "spreads", "fanduel") is not None
        and _book(before, "totals", "betmgm") is not None
    )
    assert (
        next(s for s in before["sections"] if s["market"] == "spreads_h1")["consensus"] is not None
    )
    m = _served(
        export_dir,
        monkeypatch,
        "UPDATE game_lines SET unusable = true, unusable_reason = 'planted_flag' WHERE game_id = '0022400023' AND market = 'spreads' AND book = 'fanduel'",
        "UPDATE game_lines SET unusable_reason = 'planted_reason_only' WHERE game_id = '0022400023' AND market = 'totals' AND book = 'betmgm'",
        "UPDATE game_lines SET unusable = true, unusable_reason = 'planted_flag' WHERE game_id = '0022400023' AND market = 'spreads_h1' AND book = 'consensus'",
    )
    assert _book(m, "spreads", "fanduel") is None
    assert _book(m, "totals", "betmgm") is None
    assert _book(m, "spreads", "draftkings") is not None  # the others stay
    assert next(s for s in m["sections"] if s["market"] == "spreads_h1")["consensus"] is None
    assert "planted" not in json.dumps(m)


def test_second_half_note_counts_books_and_is_singular_for_one() -> None:
    assert second_half_note(1) == "pre-game price; 1 book posts this market"
    assert second_half_note(2) == "pre-game price; 2 books post this market"
