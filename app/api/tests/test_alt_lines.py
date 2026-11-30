"""Alt lines (decision 2026-11-30 14:55): rung_cal reaches the game page and the slate key props.

The export's checked chances below the book's line pass through unchanged, and nothing else new
is served: no price or EV per rung, no raw number for a line the export does not list.
"""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

GAME, PLAYER = "0022400001", 1627759  # app/fixtures/add_rung_cal_example.py


def test_the_game_page_carries_rung_cal_exactly_as_exported(client: TestClient) -> None:
    g = client.get(f"/api/games/{GAME}").json()
    pts = next(p for p in g["players"] if p["player_id"] == PLAYER)["props"]["pts"]
    rc = pts["rung_cal"]
    assert rc["map_version"] == "rung_cal_map_v1" and len(rc["lines"]) >= 2
    lines = [r["line"] for r in rc["lines"]]
    assert lines == sorted(lines) and len(set(lines)) == len(lines)
    ps = [r["p_over"] for r in rc["lines"]]
    assert all(a >= b for a, b in zip(ps, ps[1:], strict=False))  # monotone non-increasing in line
    text = str(rc).lower()
    assert "price" not in {k for r in rc["lines"] for k in r}  # no price or EV per rung
    assert "ev" not in {k for r in rc["lines"] for k in r}
    assert "raw" not in text


def test_slate_key_props_carry_rung_cal_where_the_game_page_does(client: TestClient) -> None:
    slate_dates = [s["date"] for s in client.get("/api/slates").json()]
    seen = 0
    for d in slate_dates:
        for gm in client.get(f"/api/slates/{d}").json()["games"]:
            page = client.get(f"/api/games/{gm['game_id']}").json()
            for kp in gm["key_props"]:
                assert "rung_cal" in kp
                pl = next(p for p in page["players"] if p["player_id"] == kp["player_id"])
                want: Any = pl["props"]["pts"].get("rung_cal")
                assert kp["rung_cal"] == want
                seen += want is not None
    assert seen >= 1  # the planted example is a key prop of its game
