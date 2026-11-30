"""The slate's key props carry the stored forecast stamp (the info icon reads when it was made)."""

from fastapi.testclient import TestClient


def test_key_props_carry_the_stored_stamp(client: TestClient) -> None:
    nights = client.get("/api/slates").json()
    date = nights[0]["date"]
    assert date < "2025-01-01"
    games = client.get(f"/api/slates/{date}").json()["games"]
    props = [p for g in games for p in g["key_props"]]
    assert props
    for p in props:
        assert isinstance(p["forecast_stamp"], str)
        assert p["forecast_stamp"] != ""


def test_season_log_is_real_games_only(client: TestClient) -> None:
    date = client.get("/api/slates").json()[-1]["date"]
    game = client.get(f"/api/slates/{date}").json()["games"][0]
    detail = client.get(f"/api/games/{game['game_id']}").json()
    pid = detail["players"][0]["player_id"]
    body = client.get(f"/api/season-log/{game['game_id']}/{pid}").json()
    assert set(body) == {"game_id", "player_id", "season", "n", "games"}
    assert body["n"] == len(body["games"])
    assert all(g["date"] < detail["date"] and g["minutes"] > 0 for g in body["games"])
    for g in body["games"]:
        assert set(g) == {"date", "opp", "minutes", "pts", "reb", "ast", "fg3m"}
