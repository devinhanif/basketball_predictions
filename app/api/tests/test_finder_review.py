# ruff: noqa: E501
"""Finder review fixes (adversary 2026-12-01): B-B no hit count beside a chance, M-A the fit range is pinned at the API."""

from __future__ import annotations

import copy
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from parlayhitters_api import forecast
from parlayhitters_api.deps import get_store
from parlayhitters_api.forecast import FIT_MIN_LINE, FIT_R_RANGE, in_fit_range

GAME, PLAYER = "0022400001", 1627759  # app/fixtures/add_rung_cal_example.py
ALT_TS = Path(__file__).resolve().parents[2] / "web" / "src" / "altLines.ts"
REAL = Path(__file__).resolve().parents[2] / "fixtures" / "export_best_real"
PCT = re.compile(r"\d\s?%")
COUNT = re.compile(r"\b\d+ of (?:his|her|their) last \d+\b", re.I)


def _strings(x: Any) -> Iterator[str]:
    if isinstance(x, str):
        yield x
    elif isinstance(x, dict):
        for v in x.values():
            yield from _strings(v)
    elif isinstance(x, list):
        for v in x:
            yield from _strings(v)


def _no_pairing(body: Any, where: str) -> None:
    for s in _strings(body):
        assert not (PCT.search(s) and COUNT.search(s)), (where, s)


@pytest.fixture
def disagreeing(client: TestClient) -> Iterator[tuple[str, int]]:
    """m-10 (adversary 2026-12-01): plant, in the store the walk crawls, a points prop whose checked (line_cal) chance is 25+ points
    away from its last-10 rate: the shape the old heads-up wrote "N of his last M, but our model gives X%" for. Without this the walk
    had no prop that could trip the old function and passed with it restored."""
    prop = next(p for p in get_store().games[GAME]["players"] if p["player_id"] == PLAYER)["props"][
        "pts"
    ]
    saved = copy.deepcopy(prop["line_cal"])
    prop["line_cal"] = {**saved, "p_over_raw": 0.25, "p_over_cal": 0.25}
    try:
        yield GAME, PLAYER
    finally:
        prop["line_cal"] = saved


def _walk(c: TestClient) -> tuple[int, int]:
    n, disagree = 0, 0
    slate = c.get("/api/slates").json()[0]["date"]
    for gm in c.get(f"/api/slates/{slate}").json()["games"][:2]:
        for pl in c.get(f"/api/games/{gm['game_id']}").json()["players"][:6]:
            for stat in pl["props"]:
                r = c.get(f"/api/breakdown/{gm['game_id']}/{pl['player_id']}/{stat}")
                assert r.status_code == 200
                body = r.json()
                _no_pairing(body, f"{gm['game_id']}/{pl['player_id']}/{stat}")
                assert body["heads_up"] is None
                p, rate = body["model"]["p_hit"], body["last10"]["rate"]
                if p is not None and rate is not None and abs(rate - p) > 0.25:
                    disagree += 1  # a prop that CAN trip the old heads-up
                n += 1
    return n, disagree


def test_no_string_field_of_a_breakdown_pairs_a_percent_with_a_last_n_count(
    client: TestClient, disagreeing: tuple[str, int]
) -> None:
    """The store here is the fixture replay (the export is not configured), so the planted prop is in the store this walk crawls."""
    n, disagree = _walk(client)
    assert n > 10
    assert disagree >= 1, (
        "the walk must contain a prop whose checked chance and last-10 rate disagree"
    )
    gid, pid = disagreeing
    b = client.get(f"/api/breakdown/{gid}/{pid}/pts").json()
    assert (
        b["model"]["p_source"] == "line_cal"
        and b["last10"]["hits"] is not None
        and b["heads_up"] is None
    )


def test_the_small_export_has_no_pairing_either(export_client: TestClient) -> None:
    n, _ = _walk(export_client)
    assert n > 10


def test_the_real_exporter_fixture_has_no_pairing_either(monkeypatch: pytest.MonkeyPatch) -> None:
    from parlayhitters_api.main import create_app, reset_store

    monkeypatch.setenv("APP_EXPORT_DIR", str(REAL))
    reset_store()
    try:
        with TestClient(create_app()) as c:
            slate = c.get("/api/slates").json()[0]["date"]
            n = 0
            for gm in c.get(f"/api/slates/{slate}").json()["games"]:
                for pl in c.get(f"/api/games/{gm['game_id']}").json()["players"][:8]:
                    for stat in pl["props"]:
                        _no_pairing(
                            c.get(
                                f"/api/breakdown/{gm['game_id']}/{pl['player_id']}/{stat}"
                            ).json(),
                            stat,
                        )
                        n += 1
            assert n > 10
    finally:
        reset_store()


# ------------------------------------------------------------------ M-A: the fit range at the API


def test_the_api_and_web_fit_constants_are_the_same_numbers() -> None:
    ts = ALT_TS.read_text()
    m = re.search(r"FIT_MIN_LINE[^=]*=\s*\{([^}]*)\}", ts)
    assert m is not None
    web_min = {k: float(v) for k, v in re.findall(r"(\w+):\s*([\d.]+)", m.group(1))}
    assert web_min == FIT_MIN_LINE
    r = re.search(r"FIT_R_RANGE[^=]*=\s*\{(.*?)\n\};", ts, re.S)
    assert r is not None
    web_r = {
        k: (float(a), float(b))
        for k, a, b in re.findall(r"(\w+):\s*\[\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\]", r.group(1))
    }
    assert web_r == FIT_R_RANGE


@pytest.fixture
def planted(client: TestClient) -> Iterator[tuple[Any, float, float]]:
    """The fixture star's points prop with two extra rungs listed: 4.5 (below the floor) and one far past the r range."""
    store = get_store()
    g = store.games[GAME]
    prop = next(p for p in g["players"] if p["player_id"] == PLAYER)["props"]["pts"]
    saved = copy.deepcopy(prop["rung_cal"])
    main = float(saved["main_line"])
    q = prop["forecast"]["q"]
    far = (
        main + 6 * max((q[14] - q[4]) / 1.349, 0.5) + 0.0
    )  # r = +6 spread: outside every stat's range
    far = round(far - 0.5) + 0.5
    prop["rung_cal"] = {
        **saved,
        "lines": [{"line": 4.5, "p_over": 0.999}, *saved["lines"], {"line": far, "p_over": 0.001}],
    }
    try:
        yield prop, 4.5, far
    finally:
        prop["rung_cal"] = saved


def test_a_planted_out_of_range_rung_is_served_by_no_route(
    client: TestClient, planted: tuple[Any, float, float]
) -> None:
    prop, low, far = planted
    original = {
        r["line"]: r["p_over"] for r in prop["rung_cal"]["lines"] if r["line"] not in (low, far)
    }
    assert not in_fit_range(
        {**prop, "stat": "pts"}, low, float(prop["rung_cal"]["main_line"]), "pts"
    )
    assert not in_fit_range(
        {**prop, "stat": "pts"}, far, float(prop["rung_cal"]["main_line"]), "pts"
    )
    g = client.get(f"/api/games/{GAME}").json()
    served = next(p for p in g["players"] if p["player_id"] == PLAYER)["props"]["pts"]["rung_cal"][
        "lines"
    ]
    assert {
        r["line"]: r["p_over"] for r in served
    } == original  # every in-range rung unchanged, both planted ones gone
    card = client.get(f"/api/card/{GAME}/{PLAYER}/pts").json()
    assert low not in _lines_in(card) and far not in _lines_in(card)
    bd = client.get(f"/api/breakdown/{GAME}/{PLAYER}/pts").json()
    for row in bd["ladder"]:
        if row["line"] in (low, far):
            assert row["model_over"] is None, row
    for r in client.get(f"/api/slates/{g['date']}").json()["games"]:
        for kp in r["key_props"]:
            if kp["player_id"] == PLAYER and kp.get("rung_cal"):
                assert low not in [x["line"] for x in kp["rung_cal"]["lines"]]
    assert forecast.shown_probs({**prop, "stat": "pts"}, low, "pts").source != "rung_cal"
    assert forecast.shown_probs({**prop, "stat": "pts"}, far, "pts").source != "rung_cal"


def _lines_in(card: Any) -> set[float]:
    out: set[float] = set()
    for k, v in card.items() if isinstance(card, dict) else []:
        if k == "rung_cal" and isinstance(v, dict):
            out |= {float(r["line"]) for r in v.get("lines", [])}
        elif isinstance(v, dict):
            out |= _lines_in(v)
        elif isinstance(v, list):
            for x in v:
                out |= _lines_in(x)
    return out


def test_the_schema1_export_serves_every_line_from_the_exact_stored_table(
    v1_client: TestClient,
) -> None:
    """Schema 1 has no rung map, so no line is refused: each is the stored count (test_export_store pins the value).
    Which lines are refused is asserted, not skipped: none."""
    s = v1_client.get("/api/slates").json()[0]["date"]
    gid = v1_client.get(f"/api/slates/{s}").json()["games"][0]["game_id"]
    star = next(
        p
        for p in v1_client.get(f"/api/games/{gid}").json()["players"]
        if p["name"] == "Unnamed player (id 990001)"
    )
    refused = [
        line
        for line in (0.5, 4.5, 10.5, 20.5, 25.5, 30.5, 99.5)
        if v1_client.get(f"/api/props/{gid}/{star['player_id']}/pts", params={"line": line}).json()[
            "p_over"
        ]
        is None
    ]
    assert refused == []


def test_m1_the_game_page_note_names_where_a_line_and_its_price_come_from(
    export_client: TestClient,
) -> None:
    day = export_client.get("/api/slates").json()[0]["date"]
    gid = export_client.get(f"/api/slates/{day}").json()["games"][0]["game_id"]
    notes = export_client.get(f"/api/games/{gid}").json()["notes"]
    assert any(
        "Lines are DraftKings' main line before tip" in n
        and "every book's quote is on the breakdown page" in n
        for n in notes
    ), notes
