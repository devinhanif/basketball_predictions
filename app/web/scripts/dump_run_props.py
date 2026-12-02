"""Dump every prop the API shows (game page view plus the stored whole-number table) as JSON, for the Run-1,000-nights tests.

Read-only: the API is driven in-process (TestClient, GET only) over the committed fixtures, or over an export when APP_EXPORT_DIR is set.
Nothing is written but the output file. Run from app/api so its venv is used:

    cd app/api && PYTHONPATH=src uv run python ../web/scripts/dump_run_props.py OUT.json            # fixtures (what is committed under src/runProps.fixture.json)
    cd app/api && PYTHONPATH=src APP_EXPORT_DIR=<export dir> uv run python ../web/scripts/dump_run_props.py OUT.json   # a real export
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from parlayhitters_api.main import create_app, reset_store

STATS = ("pts", "reb", "ast", "fg3m")


def main(out: Path) -> int:
    reset_store()
    rows: list[dict] = []
    with TestClient(create_app()) as c:
        dates = [s["date"] for s in c.get("/api/slates").json()]
        for d in dates:
            for g in c.get(f"/api/slates/{d}").json()["games"]:
                gid = g["game_id"]
                detail = c.get(f"/api/games/{gid}").json()
                for pv in detail.get("players", []):
                    for stat in STATS:
                        prop = pv.get("props", {}).get(stat)
                        if prop is None:
                            continue
                        dist = c.get(f"/api/distribution/{gid}/{pv['player_id']}/{stat}")
                        full = dist.json().get("p_ge_full") if dist.status_code == 200 else None
                        keep = ("stat", "line", "line_source", "model_p_over", "model_p_under", "model_p_source", "rung_cal", "q", "taus", "extrapolated")
                        rows.append(
                            {
                                "date": d,
                                "game_id": gid,
                                "player_id": pv["player_id"],
                                "name": pv["name"],
                                "stat": stat,
                                "view": {k: prop.get(k) for k in keep},
                                "table": None if not full else {"n": full["n"], "counts": full["counts"]},
                            }
                        )
    out.write_text(json.dumps({"n": len(rows), "rows": rows}, separators=(",", ":")))
    print(f"wrote {len(rows)} props to {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1])))
