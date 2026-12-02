# ruff: noqa: E501
"""'What the forecast is looking at' (round 2b, unit 3): up to three stored facts from a fixed list of templates, built in one function.

Pinned at the API boundary (the route), over the replay store, the small export and the export written by the real exporter:
  * absent when the prop has no checked chance; at most three, in the fixed order, none ranked;
  * no reason carries a percent or a hit count ("N of his last M" about a stat); the one count is games started;
  * the teammate template states a direction only where the export's rule word allows it, never for assists or threes, never a size;
  * no fact known after the forecast's own made-at is shown; no season-2025 game is in an average.
Each guard is shown to bite by the tests that plant what it refuses (and by the revert run recorded in the report).
"""

from __future__ import annotations

import os
import re
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import pytest
from conftest import EXPORT_SMALL, edit_db
from fastapi.testclient import TestClient

from parlayhitters_api import reasons as R
from parlayhitters_api.deps import get_store
from parlayhitters_api.knows import _when
from parlayhitters_api.main import create_app, reset_store

REAL = Path(__file__).resolve().parents[2] / "fixtures" / "export_best_real"
SITS_COLS = (
    "schema_version INTEGER, made_at TIMESTAMP, game_id VARCHAR, team_id BIGINT, sitter_id BIGINT, "
    "sitter_status VARCHAR, player_id BIGINT, stat VARCHAR, base_mean DOUBLE, scn_mean DOUBLE, "
    "delta_mean DOUBLE, base_q10 DOUBLE, base_q50 DOUBLE, base_q90 DOUBLE, scn_q10 DOUBLE, "
    "scn_q50 DOUBLE, scn_q90 DOUBLE, p_play DOUBLE, rule_word VARCHAR"
)
PERCENT = re.compile(r"%|percent", re.I)
# "N of his last M" / "N of the last M" / "hit N of ...": a hit count. The role template is the one allowed count: games started.
HIT_COUNT = re.compile(
    r"\b\d+ of (?:his|her|their|the) (?:last|past|previous|recent) \d+\b|\bhit\b|\bcleared\b|\bwent over\b|\bwent under\b",
    re.I,
)
ROLE = re.compile(r"^Started \d+ of his last \d+ games\.$")
STAT_WORDS = re.compile(r"\b(points|rebounds|assists|threes|line|over|under)\b", re.I)
SIZE = re.compile(r"\d")  # no number in a direction clause


@contextmanager
def checked_everywhere(extra: Any = None) -> Iterator[None]:
    """Give every prop of the loaded store a line_cal chance (as the stored export does where the check covers it), restoring afterwards."""
    store = get_store()
    saved: list[tuple[dict[str, Any], Any]] = []
    for g in store.games.values():
        for pl in g["players"]:
            for pr in pl["props"].values():
                saved.append((pr, pr.get("line_cal")))
                lc = pr.get("line_cal") or {
                    "book": "draftkings", "main_line": float(pr["line"]), "price_at": None, "p_over_raw": 0.5,
                    "p_over_cal": 0.5, "map": "LINE_CALIBRATION", "map_sha8": "00000000", "fit_through": "2024-06-30",
                }  # fmt: skip
                pr["line_cal"] = lc
                pr["book_main_line"] = pr.get("book_main_line") or float(pr["line"])
    try:
        yield
    finally:
        for pr, old in saved:
            pr["line_cal"] = old


@pytest.fixture
def real_client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("APP_EXPORT_DIR", str(REAL))
    reset_store()
    with TestClient(create_app(), client=("127.0.0.1", 50000)) as c:
        yield c
    reset_store()


STORES = ["client", "export_client", "real_client"]


def _props(c: TestClient) -> Iterator[tuple[dict[str, Any], dict[str, Any], str]]:
    for g in get_store().games.values():
        for pl in g["players"]:
            for stat in pl["props"]:
                yield g, pl, stat


def _get(c: TestClient, g: dict[str, Any], pl: dict[str, Any], stat: str) -> dict[str, Any]:
    r = c.get(f"/api/reasons/{g['game_id']}/{pl['player_id']}/{stat}")
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    return body


@pytest.mark.parametrize("which", STORES)
def test_no_percent_no_hit_count_at_most_three_in_the_fixed_order(
    which: str, request: pytest.FixtureRequest
) -> None:
    c: TestClient = request.getfixturevalue(which)
    seen = 0
    with checked_everywhere():
        for g, pl, stat in _props(c):
            b = _get(c, g, pl, stat)
            assert b["heading"] == "What the forecast is looking at" and b["note"] == R.NOTE
            assert len(b["items"]) <= 3
            assert b["available"] == bool(b["items"])
            kinds = [i["kind"] for i in b["items"]]
            assert kinds == [k for k in R.ORDER if k in kinds], (
                kinds
            )  # the fixed order, nothing ranked
            for i in b["items"]:
                seen += 1
                assert set(i) == {"kind", "text", "known_at", "source"}
                assert not PERCENT.search(i["text"]), i
                if i["kind"] == "role":
                    assert ROLE.match(i["text"]) and not STAT_WORDS.search(i["text"]), i
                else:
                    assert not HIT_COUNT.search(i["text"]), i
                assert i["known_at"] and i["source"]
    assert seen > 0, "no store served any reason: the checks above would pass on nothing"


@pytest.mark.parametrize("which", STORES)
def test_absent_when_the_prop_has_no_checked_chance(
    which: str, request: pytest.FixtureRequest
) -> None:
    c: TestClient = request.getfixturevalue(which)
    n = 0
    for g, pl, stat in _props(
        c
    ):  # as stored: only the replay store's one planted prop has a checked chance
        if R.has_checked_chance(pl["props"][stat], stat):
            continue
        b = _get(c, g, pl, stat)
        assert b["available"] is False and b["items"] == []
        n += 1
    assert n > 100


@pytest.mark.parametrize("which", STORES)
def test_present_where_it_has_one_and_absent_again_when_it_does_not(
    which: str, request: pytest.FixtureRequest
) -> None:
    c: TestClient = request.getfixturevalue(which)
    g, pl, stat = next(x for x in _props(c))
    prop = pl["props"][stat]
    assert _get(c, g, pl, stat)["available"] is False
    with checked_everywhere():
        before = _get(c, g, pl, stat)
        prop["line_cal"] = None
        prop["line_cal_null_reason"] = "no_book_line"
        prop.pop("rung_cal", None)
        gone = _get(c, g, pl, stat)
    assert before["available"] is True, "a prop with a checked chance gets a block"
    assert gone["available"] is False and gone["items"] == []


def test_unknown_game_player_and_stat_are_refused_by_name(client: TestClient) -> None:
    r = client.get("/api/reasons/0099999999/1/pts")
    assert r.status_code == 404 and r.json()["field"] == "game_id"
    g = next(iter(get_store().games.values()))
    r = client.get(f"/api/reasons/{g['game_id']}/1/pts")
    assert r.status_code == 404 and r.json()["field"] == "player_id"
    assert client.get(f"/api/reasons/{g['game_id']}/1/zzz").status_code in (400, 404, 422)


# ----------------------------------------------------------------------------- the teammate template, on the small export with planted rows

GAME, TEAM, SITTER = (
    "0022400015",
    1610612738,
    990002,
)  # 990002 is listed OUT on this game's report in the small export


def _teammate(store_games: dict[str, Any]) -> int:
    g = store_games[GAME]
    return next(
        int(p["player_id"])
        for p in g["players"]
        if p["side"] == ("home" if int(g["home"]["id"]) == TEAM else "away")
        and p["player_id"] != SITTER
    )


def _plant(
    export_dir: Path, rows: list[tuple[int, str, float, str]], report_hour_et: int | None = 12
) -> None:
    """Move the report before the forecast was made (it is after, in the small export) and add `teammate_sits` rows: (player, stat, delta, rule_word)."""
    stmts = [f"CREATE TABLE teammate_sits ({SITS_COLS})"]
    for pid, stat, delta, word in rows:
        stmts.append(
            f"INSERT INTO teammate_sits VALUES (1, TIMESTAMP '2024-11-05 18:00:00', '{GAME}', {TEAM}, {SITTER}, 'out', {pid}, '{stat}', 10.0, {10.0 + delta}, {delta}, 5.0, 10.0, 15.0, 5.0, 10.0, 15.0, 0.95, '{word}')"
        )
    if report_hour_et is not None:
        stmts.append(
            f"UPDATE injury_report SET report_as_of_et = TIMESTAMP '2024-11-05 {report_hour_et:02d}:15:00' WHERE game_id = '{GAME}'"
        )
    edit_db(export_dir, *stmts)


@pytest.fixture
def planted_client(export_dir: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[Any, int]]:
    """(start, pid): `start(rows, **kw)` plants teammate_sits rows (player 0 means pid) in a private copy of the small export, loads it and returns its client."""
    monkeypatch.setenv("APP_EXPORT_DIR", str(export_dir))
    reset_store()
    with TestClient(create_app(), client=("127.0.0.1", 50000)):
        pid = _teammate(get_store().games)
    reset_store()
    opened: list[TestClient] = []

    def start(rows: list[tuple[int, str, float, str]], **kw: Any) -> TestClient:
        _plant(export_dir, [(pid if p == 0 else p, s, d, w) for p, s, d, w in rows], **kw)
        reset_store()
        c = TestClient(create_app(), client=("127.0.0.1", 50000))
        c.__enter__()
        opened.append(c)
        return c

    try:
        yield start, pid
    finally:
        for c in opened:
            c.__exit__(None, None, None)
        reset_store()


def _line_for(c: TestClient, pid: int, stat: str) -> dict[str, Any]:
    g = get_store().games[GAME]
    pl = next(p for p in g["players"] if p["player_id"] == pid)
    return _get(c, g, pl, stat)


def _teammate_text(b: dict[str, Any]) -> str | None:
    return next((i["text"] for i in b["items"] if i["kind"] == "teammate_out"), None)


def test_a_teammate_out_is_a_fact_alone_when_the_table_has_no_row(planted_client: Any) -> None:
    start, pid = planted_client
    c = start([])
    with checked_everywhere():
        t = _teammate_text(_line_for(c, pid, "pts"))
    assert (
        t is not None
        and t.endswith("out tonight, per the 12:15 pm ET report.")
        and " is out tonight" in t
    )
    assert "forecast" not in t and not SIZE.search(t.split("per the")[1].replace("12:15", ""))


def test_direction_only_where_the_rule_word_allows_it_and_never_a_size(planted_client: Any) -> None:
    start, pid = planted_client
    c = start(
        [
            (0, "pts", 1.4, "HELPS"),
            (0, "reb", -0.9, "HELPS"),
            (0, "ast", 1.2, "HELPS"),
            (0, "fg3m", 0.7, "HELPS"),
        ]
    )
    with checked_everywhere():
        pts, reb = (
            _teammate_text(_line_for(c, pid, "pts")),
            _teammate_text(_line_for(c, pid, "reb")),
        )
        ast, fg3m = (
            _teammate_text(_line_for(c, pid, "ast")),
            _teammate_text(_line_for(c, pid, "fg3m")),
        )
    assert pts is not None and "the model's points forecast for him is higher." in pts
    assert (
        reb is not None
        and "the model's rebounds forecast for him is lower (uncertain size)." in reb
    )
    for t in (ast, fg3m):  # nothing for assists or threes, whatever a table holds
        assert t is not None and "forecast" not in t and "model" not in t
    for t in (
        pts,
        reb,
    ):  # a direction, not a size: no number in the clause (the fixture's sitter name carries an id, so it is cut out)
        clause = t.split("report.")[1].replace("Unnamed player (id 990002)", "X")
        assert not SIZE.search(clause), t
        assert "1.4" not in t and "0.9" not in t


def test_no_direction_for_a_rule_word_that_does_not_allow_one(planted_client: Any) -> None:
    start, pid = planted_client
    c = start([(0, "pts", 1.4, "CLOSED_TIE"), (0, "reb", 1.4, "UNTESTED")])
    with checked_everywhere():
        for stat in ("pts", "reb"):
            t = _teammate_text(_line_for(c, pid, stat))
            assert t is not None and "forecast" not in t and "model" not in t, (stat, t)


def test_a_direction_is_not_said_for_a_pair_the_table_does_not_hold(planted_client: Any) -> None:
    start, pid = planted_client
    c = start([(1, "pts", 1.4, "HELPS")])  # a row for another player: not his pair
    with checked_everywhere():
        t = _teammate_text(_line_for(c, pid, "pts"))
    assert t is not None and "forecast" not in t


def test_a_report_published_after_the_forecast_was_made_is_not_shown(planted_client: Any) -> None:
    start, pid = planted_client
    c = start(
        [], report_hour_et=None
    )  # the small export's own report is at 5 pm ET, after the 21:30 UTC forecast
    with checked_everywhere():
        b = _line_for(c, pid, "pts")
    assert _teammate_text(b) is None
    assert all(R.known_by(i["known_at"], _when(b["made_at"])) for i in b["items"])


def test_at_most_three_when_all_four_templates_can_be_filled(planted_client: Any) -> None:
    start, pid = planted_client
    c = start([(0, "pts", 1.4, "HELPS")])
    with checked_everywhere():
        b = _line_for(c, pid, "pts")
        all_four = R.ORDER
    kinds = [i["kind"] for i in b["items"]]
    assert (
        len(all_four) == 4 and len(kinds) == 3 and kinds == ["minutes", "role", "teammate_out"]
    ), kinds
    assert "pace" not in kinds  # cut by the cap, not by a ranking: the fixed order decides


def test_known_at_never_after_the_forecast_was_made_on_any_store(
    request: pytest.FixtureRequest,
) -> None:
    for which in ("client", "export_client", "real_client"):
        c: TestClient = request.getfixturevalue(which)
        with checked_everywhere():
            for g, pl, stat in _props(c):
                b = _get(c, g, pl, stat)
                made = _when(b["made_at"]) if b["made_at"] else None
                for i in b["items"]:
                    assert R.known_by(i["known_at"], made), (which, i)


# ----------------------------------------------------------------------------- season 2025 and the lock


def test_no_season_2025_game_is_in_the_average() -> None:
    from parlayhitters_api.breakdown import Context
    from parlayhitters_api.history import History, Row

    rows = [
        Row(
            game_id=f"g{i}",
            date=f"2025-12-{i + 1:02d}",
            season=2025,
            team=1,
            opp=2,
            home=True,
            minutes=40.0,
            starter=True,
            base=(0,) * 6,
        )
        for i in range(10)
    ]
    rows += [
        Row(
            game_id=f"h{i}",
            date=f"2026-11-{i + 1:02d}",
            season=2026,
            team=1,
            opp=2,
            home=True,
            minutes=20.0,
            starter=False,
            base=(0,) * 6,
        )
        for i in range(6)
    ]
    ctx = Context.__new__(Context)
    ctx.all_prior, ctx.season = rows, 2026
    got = R.recent_rows(ctx)
    assert [r.season for r in got] == [2026] * 6
    ctx.season = 2025  # even if a 2025 game were asked about, the holdout season is refused by name
    assert R.recent_rows(ctx) == []
    assert History is not None


def test_the_real_export_if_present() -> None:
    """Run with APP_REAL_EXPORT_DIR=<an export> to read a real one (read-only); skipped otherwise."""
    d = os.environ.get("APP_REAL_EXPORT_DIR")
    if not d or not Path(d).exists():
        pytest.skip("APP_REAL_EXPORT_DIR is not set")
    from parlayhitters_api.export_store import ExportStore

    store = ExportStore(Path(d))
    n = 0
    for g in store.games.values():
        for pl in g["players"]:
            for stat in pl["props"]:
                b = R.build_reasons(store, g, pl, stat)
                assert len(b.items) <= 3
                for i in b.items:
                    n += 1
                    assert not PERCENT.search(i.text) and (
                        ROLE.match(i.text) or not HIT_COUNT.search(i.text)
                    )
    assert n > 0
    assert EXPORT_SMALL.exists()


# ----------------------------------------------------------------------------- the known-at guard on its own


def test_known_by_reads_instants_and_dates() -> None:
    made = _when("2024-11-05T21:30:00Z")
    assert R.known_by("2024-11-05T21:30:00+00:00", made)
    assert not R.known_by(
        "2024-11-05T22:00:00+00:00", made
    )  # published after the forecast was made
    assert R.known_by("2024-11-04", made)  # games through Nov 4 (Eastern) were over by then
    assert not R.known_by("2024-11-05", made)  # games on the day itself were not
    assert not R.known_by("not a time", made) and not R.known_by("2024-13-45", made)
    assert R.known_by("2024-11-05", None)  # no made-at on record: nothing to compare against


def test_a_fact_known_after_the_forecast_was_made_is_dropped(
    export_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Make the shown forecast older than the games behind the role fact and the pace row: they were not known to it, so they are not shown."""
    monkeypatch.setenv("APP_EXPORT_DIR", str(export_dir))
    reset_store()
    with TestClient(create_app(), client=("127.0.0.1", 50000)) as c:
        g = get_store().games[GAME]
        pl = next(p for p in g["players"] if p["side"] == "away" and p["props"])
        stat = next(iter(pl["props"]))
        with checked_everywhere():
            now = {i["kind"] for i in _get(c, g, pl, stat)["items"]}
    reset_store()
    edit_db(export_dir, "UPDATE prop_grids SET made_at = TIMESTAMP '2024-10-25 12:00:00'")
    with TestClient(create_app(), client=("127.0.0.1", 50000)) as c:
        g = get_store().games[GAME]
        pl = next(p for p in g["players"] if p["player_id"] == pl["player_id"])
        with checked_everywhere():
            early = _get(c, g, pl, stat)
    assert {"role", "pace"} <= now, now
    assert early["made_at"].startswith("2024-10-25")
    assert not {"role", "pace"} & {i["kind"] for i in early["items"]}, early["items"]
