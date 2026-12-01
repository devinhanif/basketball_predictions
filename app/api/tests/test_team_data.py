# ruff: noqa: E501
"""WIP, not wired to a route yet: the team markets and four-factors module (team_data.py). Absent tables, no model chance on spread or total,
placeholders never shown as prices, the consensus fill for market_home."""

from __future__ import annotations

from datetime import datetime

from parlayhitters_api.team_data import PLAIN_MARKET_NOTE, TeamData, kalshi_contracts, kalshi_rungs

T = datetime(2026, 12, 1, 20, 0, 0)


def _row(**kw: object) -> dict[str, object]:
    base = {
        "game_id": "g1", "market": "h2h", "period": "game", "market_kind": "moneyline", "book": "draftkings", "book_type": "sportsbook",
        "side": "home", "point": None, "price_american": -150, "p_devig": 0.58, "snapshot_ts": T, "n_books": None,
        "few_books_pregame": False, "unusable": False, "unusable_reason": None,
    }  # fmt: skip
    return {**base, **kw}


def test_absent_tables_say_so() -> None:
    t = TeamData([], [])
    assert t.consensus_home("g1") is None
    m = t.markets("g1", [])
    assert m["available"] is False and m["sections"] == [] and m["note"] == PLAIN_MARKET_NOTE
    g = {
        "game_id": "g1",
        "date": "2026-12-01",
        "home": {"id": 1, "abbr": "AAA"},
        "away": {"id": 2, "abbr": "BBB"},
    }
    assert t.factors(g)["available"] is False


def test_consensus_fill_and_no_model_chance_on_spread_or_total() -> None:
    rows = [
        _row(book="consensus", book_type="consensus", n_books=9),
        _row(market="spreads", period="game", market_kind="spread", point=-3.5, book="consensus", book_type="consensus", n_books=8),
        _row(market="spreads", market_kind="spread", point=-3.5, price_american=-110, p_devig=0.5),
        _row(market="spreads", market_kind="spread", point=-3.5, price_american=-110, p_devig=0.5, book="polymarket", book_type="exchange", unusable=True, unusable_reason="polymarket_placeholder"),
        _row(market="spreads", market_kind="spread", point=-3.5, book="mystery", book_type="unknown"),
        _row(market="spreads_h2", period="h2", market_kind="spread", point=-1.5, few_books_pregame=True),
    ]  # fmt: skip
    t = TeamData(rows, [])
    c = t.consensus_home("g1")
    assert c is not None and c["p"] == 0.58 and c["n_books"] == 9
    m = t.markets("g1", [])
    spread = next(s for s in m["sections"] if s["market"] == "spreads")
    assert [b["book"] for b in spread["books"]] == ["draftkings"] and spread[
        "exchanges"
    ] == []  # placeholder and unknown book never shown
    blob = repr(m).lower()
    assert "model" not in blob
    h2 = next(s for s in m["sections"] if s["market"] == "spreads_h2")
    assert h2["few_books_note"] == "pre-game price, 2 books"


def test_factors_use_the_season_row_for_the_game_date_and_game_rows_when_final() -> None:
    std = {
        "row_kind": "season_to_date",
        "as_of_date": datetime(2026, 12, 1).date(),
        "team_id": 1,
        "n_games": 20,
        "pace": 99.1,
        "efg_pct": 0.55,
        "poss_source": "pbp",
    }
    gm = {"row_kind": "game", "game_id": "g1", "team_id": 1, "n_games": 1, "pace": 95.0}
    t = TeamData([], [std, gm])
    g = {
        "game_id": "g1",
        "date": "2026-12-01",
        "home": {"id": 1, "abbr": "AAA"},
        "away": {"id": 2, "abbr": "BBB"},
    }
    f = t.factors(g)
    assert (
        f["available"]
        and f["kind"] == "season"
        and f["teams"][0]["n_games"] == 20
        and len(f["teams"]) == 1
    )
    assert t.factors({**g, "final": True})["kind"] == "game"


def test_kalshi_contracts_carry_no_model_number() -> None:
    rec = {
        "ticker": "KXNBASPREAD-X",
        "side": "yes",
        "price": 0.52,
        "spread": 0.02,
        "fees": 0.02,
        "title": "A wins by over 3.5",
        "model_prob": 0.5,
        "legs": [{"game_id": "g1"}],
        "price_ts": "t",
    }
    out = kalshi_contracts([rec], "g1")
    assert out and "model_prob" not in out[0] and out[0]["ask"] == 0.52
    prop = {
        "ticker": "KXNBAPTS-1",
        "side": "yes",
        "price": 0.7,
        "spread": 0.01,
        "legs": [{"game_id": "g1", "player_id": 5, "stat": "pts", "threshold": 15.0}],
        "price_ts": "t",
    }
    assert kalshi_rungs([prop], "g1", 5, "pts") == [
        {"threshold": 15.0, "ask": 0.7, "width": 0.01, "as_of": "t"}
    ]
