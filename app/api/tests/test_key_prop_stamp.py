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
