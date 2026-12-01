"""The two additive export tables: ``game_lines`` (team-market quotes) and ``team_game_factors``
(four factors and pace). Fixture DBs only; no network.

Checks: the existing tables are identical with and without the new stage; nothing after tip or
after the export's made_at; de-vig and consensus arithmetic; exchanges never pooled; the Polymarket
placeholder never de-vigged; second-half rows flagged; four-factor formulas against a game computed
by hand; season-to-date rows strictly as of their date; the holdout season never read."""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import duckdb
import pytest

from nba.export import game_lines as gl
from nba.export import team_factors as tf
from nba.export.build import DB_NAME, MANIFEST_NAME, PARLAY_NAME, TABLES, build_export
from tests.export.test_export import DAY, G_HOLD, G_LIVE, G_PREV, TIP
from tests.export.test_export import src as src  # noqa: F401 - the shared fixture DB

HOME, AWAY = 1610612738, 1610612755
NEW_TABLES = ("game_lines", "team_game_factors")
NOW = datetime(2026, 10, 29, 9, 0)  # after TIP: the cutoff is the tip


def _build(src: Path, out: Path, *, now: datetime = NOW, **kw: Any) -> dict[str, Any]:
    kw.setdefault("parlay_dir", out.parent / "no_parlay")
    return build_export(
        src, out, DAY, git=lambda: {"git_sha": "cafe", "git_dirty": False},
        version=lambda: "dv0123456789", now=lambda: now, **kw,
    )  # fmt: skip


def _odds_db(path: Path, quotes: list[tuple[Any, ...]], stamp_tip: datetime | None = None) -> Path:
    """Capture store with the real DDL; quotes: (game, market, book, side, point, price, recv, kind)
    with tipoff = commence_time = TIP (G_LIVE) or TIP - 1 day (G_PREV)."""
    from nba.odds import live_close as lc

    con = duckdb.connect(str(path))
    con.execute(lc.DDL)
    for g, market, book, side, point, price, recv, kind in quotes:
        tip = TIP if g == G_LIVE else TIP - timedelta(days=1)
        tip = stamp_tip or tip  # a store whose own tip/start stamps lie (later than the real tip)
        con.execute(
            "INSERT INTO live_book_odds VALUES ('the_odds_api_live', ?, ?, ?, ?, ?, ?, ?, 'ev', "
            "?, ?, 'N', NULL, NULL, ?, ?, ?, NULL, NULL, NULL, 'raw')",
            [g, DAY, kind, recv, recv, tip, tip, book, market, side, point, price],
        )
    con.close()
    return path


T90, T60, T10 = (TIP - timedelta(minutes=m) for m in (90, 60, 10))
POST = TIP + timedelta(minutes=3)


def _quotes() -> list[tuple[Any, ...]]:
    return [
        # moneyline: three sportsbooks at T-60, one older T-90 quote, one exchange
        (G_LIVE, "h2h", "draftkings", "home", None, -150, T90, "t90"),
        (G_LIVE, "h2h", "draftkings", "away", None, 130, T90, "t90"),
        (G_LIVE, "h2h", "draftkings", "home", None, -160, T60, "t60"),
        (G_LIVE, "h2h", "draftkings", "away", None, 140, T60, "t60"),
        (G_LIVE, "h2h", "fanduel", "home", None, -150, T60, "t60"),
        (G_LIVE, "h2h", "fanduel", "away", None, 130, T60, "t60"),
        (G_LIVE, "h2h", "pinnacle", "home", None, -145, T60, "t60"),
        (G_LIVE, "h2h", "pinnacle", "away", None, 135, T60, "t60"),
        (G_LIVE, "h2h", "kalshi", "home", None, -300, T60, "t60"),  # exchange, never pooled
        (G_LIVE, "h2h", "kalshi", "away", None, 250, T60, "t60"),
        (G_LIVE, "h2h", "draftkings", "home", None, -900, POST, "close"),  # planted post-tip
        (G_LIVE, "h2h", "draftkings", "away", None, 600, POST, "close"),
        # spreads: home -3.5 at two books, home -4.0 at one
        (G_LIVE, "spreads", "draftkings", "home", -3.5, -110, T60, "t60"),
        (G_LIVE, "spreads", "draftkings", "away", 3.5, -110, T60, "t60"),
        (G_LIVE, "spreads", "fanduel", "home", -3.5, -105, T60, "t60"),
        (G_LIVE, "spreads", "fanduel", "away", 3.5, -115, T60, "t60"),
        (G_LIVE, "spreads", "pinnacle", "home", -4.0, 100, T60, "t60"),
        (G_LIVE, "spreads", "pinnacle", "away", 4.0, -120, T60, "t60"),
        # totals with a Polymarket placeholder under
        (G_LIVE, "totals", "pinnacle", "over", 221.5, -110, T60, "t60"),
        (G_LIVE, "totals", "pinnacle", "under", 221.5, -110, T60, "t60"),
        (G_LIVE, "totals", "polymarket", "over", 221.5, 105, T60, "t60"),
        (G_LIVE, "totals", "polymarket", "under", 221.5, -3500, T60, "t60"),
        # first-half 3-way and second-half moneyline
        (G_LIVE, "h2h_3_way_h1", "fanduel", "home", None, 110, T60, "t60"),
        (G_LIVE, "h2h_3_way_h1", "fanduel", "away", None, 120, T60, "t60"),
        (G_LIVE, "h2h_3_way_h1", "fanduel", "draw", None, 1400, T60, "t60"),
        (G_LIVE, "h2h_h2", "draftkings", "home", None, -120, T60, "t60"),
        (G_LIVE, "h2h_h2", "draftkings", "away", None, 100, T60, "t60"),
        # a T-10 quote: known only to an export made after it
        (G_LIVE, "h2h", "betmgm", "home", None, -155, T10, "t10"),
        (G_LIVE, "h2h", "betmgm", "away", None, 135, T10, "t10"),
        # a market this table does not carry, and a holdout game
        (G_LIVE, "player_points", "draftkings", "over", 20.5, -110, T60, "t60"),
        (G_HOLD, "h2h", "draftkings", "home", None, -110, T60, "t60"),
    ]


def _rows(out: Path, sql: str, params: list[Any] | None = None) -> list[tuple[Any, ...]]:
    con = duckdb.connect(str(out / DB_NAME), read_only=True)
    try:
        return con.execute(sql, params or []).fetchall()
    finally:
        con.close()


# ------------------------------------------------------------------------------ additive only


def _canonical(out: Path) -> dict[str, list[tuple[Any, ...]]]:
    con = duckdb.connect(str(out / DB_NAME), read_only=True)
    try:
        return {
            t: con.execute(f'SELECT * FROM "{t}" ORDER BY ALL').fetchall()  # noqa: S608
            for t in TABLES
            if t not in NEW_TABLES
        }
    finally:
        con.close()


def test_existing_tables_identical_with_and_without_the_new_stage(
    src: Path, tmp_path: Path
) -> None:
    odds = _odds_db(tmp_path / "market_asof.duckdb", _quotes())
    on, off = tmp_path / "on", tmp_path / "off"
    m_on = _build(src, on, odds_db=odds, team_markets=True)
    m_off = _build(src, off, odds_db=odds, team_markets=False)
    assert _canonical(on) == _canonical(off)
    assert (on / PARLAY_NAME).read_bytes() == (off / PARLAY_NAME).read_bytes()
    # the manifest only gains keys: every existing block is unchanged
    new_keys = {"game_lines", "team_game_factors"}
    for k in m_off:
        if k in ("files",):
            continue  # export.duckdb's bytes differ by the new tables' rows
        if k == "row_counts":
            assert {t: n for t, n in m_on[k].items() if t not in NEW_TABLES} == {
                t: n for t, n in m_off[k].items() if t not in NEW_TABLES
            }
            continue
        if k in new_keys:
            continue
        assert m_on[k] == m_off[k], k
    assert m_off["game_lines"]["status"] == "disabled"
    assert m_off["team_game_factors"] == {"status": "disabled"}
    assert m_on["game_lines"]["status"] == "ok" and m_on["row_counts"]["game_lines"] > 0
    assert _rows(off, "SELECT count(*) FROM game_lines") == [(0,)]
    on_manifest = json.loads((on / MANIFEST_NAME).read_text())
    assert on_manifest["files"][PARLAY_NAME] == m_off["files"][PARLAY_NAME]


def test_tables_exist_with_the_contract_schema(src: Path, tmp_path: Path) -> None:
    out = tmp_path / "out"
    _build(src, out)
    con = duckdb.connect(str(out / DB_NAME), read_only=True)
    for t, cols in ((n, TABLES[n]) for n in NEW_TABLES):
        assert [r[0] for r in con.execute(f'DESCRIBE "{t}"').fetchall()] == [c for c, _ in cols]
    con.close()


# ---------------------------------------------------------------------------------- as-of


def test_nothing_after_tip_or_after_made_at(src: Path, tmp_path: Path) -> None:
    odds = _odds_db(tmp_path / "market_asof.duckdb", _quotes())
    out = tmp_path / "out"
    m = _build(src, out, odds_db=odds)
    prices = {r[0] for r in _rows(out, "SELECT price_american FROM game_lines")}
    assert -900 not in prices and 600 not in prices  # the planted post-tip quotes
    assert m["game_lines"]["excluded_post_tip"] == 2
    assert _rows(
        out, "SELECT bool_and(snapshot_ts < tipoff AND snapshot_ts <= paired_through) "
        "FROM game_lines"
    ) == [(True,)]  # fmt: skip
    assert _rows(out, "SELECT DISTINCT game_id FROM game_lines") == [(G_LIVE,)]  # no holdout game
    assert {r[0] for r in _rows(out, "SELECT DISTINCT market FROM game_lines")} <= set(gl.MARKETS)
    # an export made at T-30 cannot see the T-10 quote; one made after tip can
    early = tmp_path / "early"
    _build(src, early, odds_db=odds, now=TIP - timedelta(minutes=30))
    assert _rows(early, "SELECT count(*) FROM game_lines WHERE book = 'betmgm'") == [(0,)]
    assert _rows(out, "SELECT count(*) FROM game_lines WHERE book = 'betmgm'") == [(2,)]
    assert _rows(
        early, "SELECT max(snapshot_ts) <= ? FROM game_lines", [TIP - timedelta(minutes=30)]
    ) == [(True,)]


def test_is_latest_marks_each_books_newest_snapshot(src: Path, tmp_path: Path) -> None:
    odds = _odds_db(tmp_path / "market_asof.duckdb", _quotes())
    out = tmp_path / "out"
    _build(src, out, odds_db=odds)
    dk = _rows(
        out, "SELECT snapshot_kind, side, price_american, is_latest FROM game_lines "
        "WHERE market = 'h2h' AND book = 'draftkings' ORDER BY snapshot_ts, side"
    )  # fmt: skip
    assert dk == [
        ("t90", "away", 130, False), ("t90", "home", -150, False),
        ("t60", "away", 140, True), ("t60", "home", -160, True),
    ]  # fmt: skip


# ------------------------------------------------------------------------------- de-vig


def test_devig_arithmetic_two_and_three_way() -> None:
    assert gl.american_to_prob(-110) == pytest.approx(110 / 210)
    assert gl.american_to_prob(150) == pytest.approx(0.4)
    two = gl.devig([gl.american_to_prob(-150), gl.american_to_prob(130)])
    assert two is not None
    assert two[0] == pytest.approx(0.6 / (0.6 + 100 / 230))
    assert sum(two) == pytest.approx(1.0)
    three = gl.devig([100 / 210, 100 / 220, 100 / 1500])
    assert three is not None and sum(three) == pytest.approx(1.0)
    assert three[2] == pytest.approx((100 / 1500) / (100 / 210 + 100 / 220 + 100 / 1500))
    assert gl.devig([0.0, 0.0]) is None
    assert gl.pair_point("spread", "home", -3.5) == -3.5
    assert gl.pair_point("spread", "away", 3.5) == -3.5
    assert gl.pair_point("total", "under", 221.5) == 221.5
    assert gl.pair_point("moneyline", "home", None) is None


def test_book_rows_are_devigged_within_book_and_snapshot(src: Path, tmp_path: Path) -> None:
    odds = _odds_db(tmp_path / "market_asof.duckdb", _quotes())
    out = tmp_path / "out"
    _build(src, out, odds_db=odds)
    got = dict(
        ((r[0], r[1]), (r[2], r[3]))
        for r in _rows(
            out,
            "SELECT book, side, p_devig, devig_outcomes FROM game_lines "
            "WHERE market = 'h2h' AND is_latest AND book <> 'consensus'",
        )  # fmt: skip
    )
    h, a = gl.american_to_prob(-160), gl.american_to_prob(140)
    assert got[("draftkings", "home")][0] == pytest.approx(h / (h + a))
    assert got[("draftkings", "home")][1] == 2
    # three-way first half
    tw = _rows(
        out, "SELECT side, p_devig, devig_outcomes FROM game_lines "
        "WHERE market = 'h2h_3_way_h1' AND book = 'fanduel' ORDER BY side"
    )  # fmt: skip
    raw = {"home": 100 / 210, "away": 100 / 220, "draw": 100 / 1500}
    s = sum(raw.values())
    assert [(r[0], round(r[1], 12), r[2]) for r in tw] == [
        (k, round(raw[k] / s, 12), 3) for k in ("away", "draw", "home")
    ]
    # the Polymarket placeholder under is kept, flagged, and blocks its pair's de-vig
    pm = _rows(
        out, "SELECT side, unusable, unusable_reason, p_devig FROM game_lines "
        "WHERE book = 'polymarket' ORDER BY side"
    )  # fmt: skip
    assert pm == [("over", True, gl.PARTNER_PM, None), ("under", True, gl.UNUSABLE_PM, None)]
    assert _rows(
        out, "SELECT DISTINCT book_type FROM game_lines WHERE book IN ('kalshi', 'polymarket')"
    ) == [("exchange",)]


def test_consensus_is_sportsbooks_only_most_books_point_median_then_devig(
    src: Path, tmp_path: Path
) -> None:
    odds = _odds_db(tmp_path / "market_asof.duckdb", _quotes())
    out = tmp_path / "out"
    _build(src, out, odds_db=odds)
    ml = {
        r[0]: r[1:]
        for r in _rows(
            out,
            "SELECT side, implied_prob_raw, p_devig, n_books, point FROM game_lines "
            "WHERE market = 'h2h' AND book = 'consensus'",
        )  # fmt: skip
    }
    # latest snapshot per sportsbook: dk -160/+140, fd -150/+130, pin -145/+135, betmgm -155/+135
    # (T-10, known after tip); kalshi is an exchange and never pooled
    homes = sorted(gl.american_to_prob(p) for p in (-160, -150, -145, -155))
    aways = sorted(gl.american_to_prob(p) for p in (140, 130, 135, 135))
    mh, ma = (homes[1] + homes[2]) / 2, (aways[1] + aways[2]) / 2
    assert ml["home"][0] == pytest.approx(mh) and ml["away"][0] == pytest.approx(ma)
    assert ml["home"][1] == pytest.approx(mh / (mh + ma))
    assert ml["home"][2] == 4 and ml["home"][3] is None
    # spreads: -3.5 has two books, -4.0 one: the consensus point is home -3.5 / away +3.5
    sp = {
        r[0]: r[1:]
        for r in _rows(
            out,
            "SELECT side, point, pair_point, n_books, implied_prob_raw FROM game_lines "
            "WHERE market = 'spreads' AND book = 'consensus'",
        )  # fmt: skip
    }
    assert sp["home"][:3] == (-3.5, -3.5, 2) and sp["away"][:3] == (3.5, -3.5, 2)
    assert sp["home"][3] == pytest.approx(
        (gl.american_to_prob(-110) + gl.american_to_prob(-105)) / 2
    )
    # totals: only pinnacle is a usable sportsbook (polymarket is an exchange)
    assert _rows(
        out, "SELECT n_books FROM game_lines WHERE market = 'totals' AND book = 'consensus' "
        "AND side = 'over'"
    ) == [(1,)]  # fmt: skip


def test_second_half_rows_carry_the_few_books_flag(src: Path, tmp_path: Path) -> None:
    odds = _odds_db(tmp_path / "market_asof.duckdb", _quotes())
    out = tmp_path / "out"
    m = _build(src, out, odds_db=odds)
    flags = dict(_rows(out, "SELECT period, bool_and(few_books_pregame) FROM game_lines "
                            "GROUP BY 1"))  # fmt: skip
    assert flags == {"game": False, "h1": False, "h2": True}
    assert m["game_lines"]["markets"]["h2h_h2"] == {"games": 1, "books": 1, "consensus_games": 1}


def test_absent_store_and_no_table(src: Path, tmp_path: Path) -> None:
    m = _build(src, tmp_path / "a", odds_db=tmp_path / "nope.duckdb")
    assert m["game_lines"]["status"] == "absent"
    empty = tmp_path / "empty.duckdb"
    duckdb.connect(str(empty)).close()
    m = _build(src, tmp_path / "b", odds_db=empty)
    assert m["game_lines"]["status"] == "no_table"
    m = _build(src, tmp_path / "c")
    assert m["game_lines"]["status"] == "not_requested"


def test_no_model_number_and_no_execution_surface() -> None:
    text = Path(gl.__file__).read_text() + Path(tf.__file__).read_text()
    for word in ("/orders", "/portfolio", "create_order", "place_order", "api_key", "apiKey",
                 "Authorization", "ACCESS-KEY", "requests.", "httpx"):  # fmt: skip
        assert word not in text, word


# --------------------------------------------------------------------------- four factors

H_PLAYERS = [  # (pid, minutes, fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, tov, pts)
    (1000, 120.0, 20, 40, 5, 15, 10, 12, 5, 20, 7, 55),
    (1001, 120.0, 20, 45, 5, 15, 5, 8, 6, 15, 6, 50),
]
A_PLAYERS = [(2000, 240.0, 38, 90, 12, 36, 12, 16, 12, 30, 15, 100)]


def _box(src: Path, poss: tuple[int, int] | None = (100, 99)) -> None:
    con = duckdb.connect(str(src))
    con.execute("DELETE FROM player_game_stats WHERE game_id = ?", [G_PREV])
    for team, players in ((HOME, H_PLAYERS), (AWAY, A_PLAYERS)):
        for pid, mn, fgm, fga, f3m, f3a, ftm, fta, orb, drb, tov, pts in players:
            con.execute(
                "INSERT INTO player_game_stats (game_id, player_id, team_id, minutes, pts, reb, "
                "ast, fg3m, stl, blk, tov, starter, fgm, fga, fg3a, ftm, fta, oreb, dreb, pf) "
                "VALUES (?,?,?,?,?,?,0,?,0,0,?,true,?,?,?,?,?,?,?,0)",
                [G_PREV, pid, team, mn, pts, orb + drb, f3m, tov, fgm, fga, f3a, ftm, fta, orb,
                 drb],
            )  # fmt: skip
    if poss is not None:
        i = 0
        for team, opp, n in ((HOME, AWAY, poss[0]), (AWAY, HOME, poss[1])):
            for _ in range(n):
                con.execute(
                    "INSERT INTO possessions (game_id, poss_idx, period, off_team, def_team) "
                    "VALUES (?, ?, 1, ?, ?)",
                    [G_PREV, i, team, opp],
                )
                i += 1
    con.close()


def test_four_factors_match_a_game_computed_by_hand(src: Path, tmp_path: Path) -> None:
    _box(src)
    out = tmp_path / "out"
    m = _build(src, out)
    rows = _rows(
        out, "SELECT team_id, opp_team_id, is_home, minutes, fga, fta, oreb, opp_dreb, poss, "
        "opp_poss, poss_source, pace, efg_pct, tov_pct, oreb_pct, ft_rate, ftm_per_fga, "
        "opp_efg_pct, opp_tov_pct, opp_oreb_pct, opp_ft_rate FROM team_game_factors "
        "WHERE row_kind = 'game' ORDER BY team_id"
    )  # fmt: skip
    assert [r[:3] for r in rows] == [(HOME, AWAY, True), (AWAY, HOME, False)]
    h, a = rows
    # home: FGM 40, 3PM 10, FGA 85, FTM 15, FTA 20, OREB 11, DREB 35, TOV 13
    # away: FGM 38, 3PM 12, FGA 90, FTM 12, FTA 16, OREB 12, DREB 30, TOV 15
    assert h[3:8] == (240.0, 85, 20, 11, 30)
    assert h[8:11] == (100.0, 99.0, "pbp")
    assert h[11] == pytest.approx(48 * (100 + 99) / 2 / (240 / 5))  # 99.5
    assert h[12] == pytest.approx(45 / 85)  # (40 + 0.5 * 10) / 85
    assert h[13] == pytest.approx(13 / (85 + 0.44 * 20 + 13))
    assert h[14] == pytest.approx(11 / (11 + 30))
    assert h[15] == pytest.approx(20 / 85)
    assert h[16] == pytest.approx(15 / 85)
    assert h[17] == pytest.approx(44 / 90)  # opponent eFG: (38 + 6) / 90
    assert h[18] == pytest.approx(15 / (90 + 0.44 * 16 + 15))
    assert h[19] == pytest.approx(12 / (12 + 35))
    assert h[20] == pytest.approx(16 / 90)
    # the away row mirrors the home row
    assert a[12] == pytest.approx(h[17]) and a[17] == pytest.approx(h[12])
    assert a[14] == pytest.approx(h[19]) and a[11] == pytest.approx(h[11])
    assert m["team_game_factors"]["status"] == "ok" and m["team_game_factors"]["games"] == 1


def test_box_estimate_when_no_play_by_play(src: Path, tmp_path: Path) -> None:
    _box(src, poss=None)
    out = tmp_path / "out"
    _build(src, out)
    h = _rows(
        out, "SELECT poss, opp_poss, poss_source FROM team_game_factors "
        "WHERE row_kind = 'game' AND team_id = ?", [HOME]
    )[0]  # fmt: skip
    assert h[0] == pytest.approx(85 + 0.44 * 20 - 11 + 13)
    assert h[1] == pytest.approx(90 + 0.44 * 16 - 12 + 15)
    assert h[2] == "box_estimate"


def test_season_to_date_is_strictly_as_of_its_date(src: Path, tmp_path: Path) -> None:
    _box(src)
    out = tmp_path / "out"
    _build(src, out)
    std = _rows(
        out, "SELECT as_of_date, team_id, n_games, fga, efg_pct FROM team_game_factors "
        "WHERE row_kind = 'season_to_date' ORDER BY as_of_date, team_id"
    )  # fmt: skip
    # G_PREV is dated 2026-10-27: no row as of 10-27 (strictly before), one per team as of 10-28
    assert [r[:3] for r in std] == [(date(2026, 10, 28), HOME, 1), (date(2026, 10, 28), AWAY, 1)]
    assert std[0][3] == 85 and std[0][4] == pytest.approx(45 / 85)


def test_unfinished_dnp_shooting_and_holdout_games_are_not_rows(src: Path, tmp_path: Path) -> None:
    # the fixture's own G_PREV rows have no shooting counts: no game row, no failure
    out = tmp_path / "out"
    m = _build(src, out)
    assert _rows(out, "SELECT count(*) FROM team_game_factors") == [(0,)]
    assert m["team_game_factors"]["status"] == "ok"
    _box(src)
    out2 = tmp_path / "out2"
    _build(src, out2)
    gids = {r[0] for r in _rows(out2, "SELECT DISTINCT game_id FROM team_game_factors")}
    assert G_HOLD not in gids and G_LIVE not in gids  # holdout never read; G_LIVE not final
    assert _rows(out2, "SELECT DISTINCT season FROM team_game_factors") == [(2026,)]


def test_season_rows_sum_counts_not_rates() -> None:
    g1 = {"team_id": 1, "game_date": date(2026, 10, 21), "minutes": 240.0, "poss": 100.0,
          "opp_poss": 100.0, "poss_source": "pbp",
          **{k: 0 for k in tf.COUNTS}, **{f"opp_{k}": 0 for k in tf.COUNTS}}  # fmt: skip
    g1.update(fgm=10, fga=10, fg3m=0)
    g2 = dict(g1, game_date=date(2026, 10, 22), fgm=0, fga=90, poss_source="box_estimate")
    rows = tf.season_rows([g1, g2], [date(2026, 10, 23)], 2026)
    assert len(rows) == 1 and rows[0]["n_games"] == 2
    assert rows[0]["efg_pct"] == pytest.approx(10 / 100)  # not the mean of 1.0 and 0.0
    assert rows[0]["poss_source"] == "mixed"


# ------------------------------------------------------------------- after review (2026-12-01)


def test_one_open_of_the_store_lines_and_game_lines_lock_together(
    src: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """M1: the capture store is opened once; a lock leaves BOTH reads 'locked'."""
    import nba.export.build as build_mod

    odds = _odds_db(tmp_path / "market_asof.duckdb", _quotes())
    real = build_mod.reader.open_odds_read_only
    calls: list[Any] = []

    def counting(*a: Any, **k: Any) -> Any:
        calls.append(a)
        return real(*a, **k)

    monkeypatch.setattr(build_mod.reader, "open_odds_read_only", counting)
    m = _build(src, tmp_path / "ok", odds_db=odds)
    assert len(calls) == 1
    assert m["lines"]["status"] == "ok" and m["game_lines"]["status"] == "ok"

    def locked(*a: Any, **k: Any) -> Any:
        raise duckdb.IOException("IO Error: Could not set lock on file: Conflicting lock")

    monkeypatch.setattr(build_mod.reader, "open_odds_read_only", locked)
    m = _build(src, tmp_path / "locked", odds_db=odds)
    assert m["lines"]["status"] == "locked" and m["game_lines"]["status"] == "locked"
    assert m["row_counts"]["prop_lines"] == 0 and m["row_counts"]["game_lines"] == 0


@pytest.mark.parametrize(
    ("target", "attr", "status_key"),
    [
        (gl, "fetch_raw", "game_lines"),
        (gl, "build_rows", "game_lines"),
        (tf, "read", "team_game_factors"),
    ],
)
def test_a_raising_new_step_never_fails_the_export(
    src: Path,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    target: Any,
    attr: str,
    status_key: str,
) -> None:
    """M1 test: each new step raising leaves the export complete, its table empty, the manifest
    saying error:RuntimeError, and every other table (prop_lines included) as before."""
    _box(src)
    odds = _odds_db(tmp_path / "market_asof.duckdb", _quotes())
    base = tmp_path / "base"
    m0 = _build(src, base, odds_db=odds)

    def boom(*a: Any, **k: Any) -> Any:
        raise RuntimeError("planted")

    monkeypatch.setattr(target, attr, boom)
    out = tmp_path / "boom"
    m = _build(src, out, odds_db=odds)
    assert m[status_key]["status"] == "error:RuntimeError"
    table = "game_lines" if status_key == "game_lines" else "team_game_factors"
    assert m["row_counts"][table] == 0
    assert m["lines"] == m0["lines"]
    keep = [t for t in TABLES if t != table]
    a, b = _canonical_all(base, keep), _canonical_all(out, keep)
    assert a == b


def _canonical_all(out: Path, tables: list[str]) -> dict[str, list[tuple[Any, ...]]]:
    con = duckdb.connect(str(out / DB_NAME), read_only=True)
    try:
        return {
            t: con.execute(f'SELECT * FROM "{t}" ORDER BY ALL').fetchall()  # noqa: S608
            for t in tables
        }
    finally:
        con.close()


def test_unknown_books_fail_closed(src: Path, tmp_path: Path) -> None:
    """m2: a key on neither list is kept as 'unknown', never pooled, counted in the manifest."""
    extra = [
        (G_LIVE, "h2h", "newbook_xx", "home", None, -900, T60, "t60"),
        (G_LIVE, "h2h", "newbook_xx", "away", None, 600, T60, "t60"),
    ]
    odds = _odds_db(tmp_path / "market_asof.duckdb", _quotes() + extra)
    out = tmp_path / "out"
    m = _build(src, out, odds_db=odds)
    assert _rows(out, "SELECT DISTINCT book_type FROM game_lines WHERE book = 'newbook_xx'") == [
        ("unknown",)
    ]
    assert _rows(
        out, "SELECT n_books FROM game_lines WHERE market = 'h2h' AND book = 'consensus' "
        "AND side = 'home'"
    ) == [(4,)]  # fmt: skip
    assert m["game_lines"]["unknown_books"] == {"newbook_xx": 2}
    assert gl.book_type("pinnacle") == "sportsbook" and gl.book_type("kalshi") == "exchange"
    assert len(gl.SPORTSBOOKS) == 33 and not gl.SPORTSBOOKS & gl.EXCHANGES


def test_excluded_counters_cover_every_gate(src: Path, tmp_path: Path) -> None:
    """m4: excluded_post_tip = capture-stamp drops + our own tip gate; after_made_at separate."""
    lying = [  # stamps say tip is 3 h later; the quote arrived 30 min after the real tip
        (G_LIVE, "h2h", "fanduel", "home", None, -700, TIP + timedelta(minutes=30), "t60"),
    ]
    odds = _odds_db(tmp_path / "a.duckdb", _quotes())
    _odds_lying = _odds_db(tmp_path / "b.duckdb", lying, stamp_tip=TIP + timedelta(hours=3))
    con = duckdb.connect(str(odds))
    con.execute(f"ATTACH '{_odds_lying}' AS b (READ_ONLY)")
    con.execute("INSERT INTO live_book_odds SELECT * FROM b.live_book_odds")
    con.close()
    m = _build(src, tmp_path / "late", odds_db=odds)
    assert m["game_lines"]["excluded_post_tip"] == 3  # 2 by the capture's stamps + 1 by our tip
    assert m["game_lines"]["excluded_after_made_at"] == 0
    assert -700 not in {r[0] for r in _rows(tmp_path / "late", "SELECT price_american "
                                                                 "FROM game_lines")}  # fmt: skip
    m = _build(src, tmp_path / "early", odds_db=odds, now=TIP - timedelta(minutes=30))
    assert m["game_lines"]["excluded_after_made_at"] == 2  # the betmgm T-10 pair
