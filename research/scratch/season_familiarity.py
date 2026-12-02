"""Season time and familiarity splits, season 2023 (EXPLORATORY, no rule, no claim).

Definitions fixed before any number: research/scratch/season_familiarity_definitions.md
(sha256 7e9f25a3..., 15:17:43 CST 2026-12-02).

Walls: every SQL statement filters `season <= 2023`; the OOF parquet scan pushes `season <= 2023`
down. No 2024, 2025 or 2026 row is read. Regular season only (game_id prefix 002).

Run: PYTHONPATH=<worktree> python research/scratch/season_familiarity.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import polars as pl
import yaml

sys.path.insert(0, str(Path(__file__).parent))
from minutes_align_part_b import MAIN, SEASON  # noqa: E402
from slump_measurement import OOF, played_frame  # noqa: E402

OUT = Path(__file__).with_name("season_familiarity.json")
STATS = ("pts", "reb", "ast", "fg3m")
REPS = 1000
SEED = 20261202
NBA = 1610612700
DIVS = {
    "Atlantic": (38, 51, 52, 55, 61),
    "Central": (41, 39, 65, 54, 49),
    "Southeast": (37, 66, 48, 53, 64),
    "Northwest": (43, 50, 60, 57, 62),
    "Pacific": (44, 46, 47, 56, 58),
    "Southwest": (42, 45, 63, 40, 59),
}
EAST = {"Atlantic", "Central", "Southeast"}
DIV_OF = {NBA + k: d for d, ks in DIVS.items() for k in ks}
BANDS = ((1, 10), (11, 20), (21, 41), (42, 60), (61, 82))


def band(x: int) -> str:
    for lo, hi in BANDS:
        if lo <= x <= hi:
            return f"{lo}-{hi}"
    return "83+"


def meet_cell(x: int) -> str:
    return "3+" if x >= 3 else str(x)


def relation(a: int, b: int) -> str:
    da, db = DIV_OF[a], DIV_OF[b]
    if da == db:
        return "division"
    if (da in EAST) == (db in EAST):
        return "conference"
    return "other_conf"


def schedule() -> pl.DataFrame:
    con = duckdb.connect(str(MAIN / "nba.duckdb"), read_only=True)
    try:
        g = con.execute(
            "SELECT game_id, game_date, season, home_team, away_team, home_pts, away_pts "
            "FROM games "
            f"WHERE season <= {SEASON} AND home_pts IS NOT NULL ORDER BY game_date, game_id"
        ).pl()
    finally:
        con.close()
    return g


def game_keys(g: pl.DataFrame) -> tuple[pl.DataFrame, pl.DataFrame]:
    """Per 2023 regular-season game: team game numbers, relation, earlier meetings."""
    rs = g.filter((pl.col("season") == SEASON) & pl.col("game_id").str.starts_with("002"))
    long = pl.concat(
        [
            rs.select("game_id", "game_date", pl.col("home_team").alias("team_id")),
            rs.select("game_id", "game_date", pl.col("away_team").alias("team_id")),
        ]
    ).sort(["team_id", "game_date", "game_id"])
    long = long.with_columns((pl.int_range(pl.len()).over("team_id") + 1).alias("tgn"))
    rs = rs.with_columns(
        pl.min_horizontal("home_team", "away_team").alias("_a"),
        pl.max_horizontal("home_team", "away_team").alias("_b"),
    )
    meet: list[int] = []
    seen: dict[tuple[int, int], list[Any]] = {}
    for a, b, d in rs.select("_a", "_b", "game_date").iter_rows():
        prior = seen.setdefault((a, b), [])
        meet.append(sum(1 for x in prior if x < d))
        prior.append(d)
    rs = rs.with_columns(pl.Series("meetings", meet))
    rel = [relation(h, a) for h, a in rs.select("home_team", "away_team").iter_rows()]
    rs = rs.with_columns(pl.Series("relation", rel))
    th = long.rename({"team_id": "home_team", "tgn": "tgn_home"}).drop("game_date")
    ta = long.rename({"team_id": "away_team", "tgn": "tgn_away"}).drop("game_date")
    rs = rs.join(th, on=["game_id", "home_team"]).join(ta, on=["game_id", "away_team"])
    return rs, long


def cluster_cells(
    values: np.ndarray, cells: np.ndarray, games: np.ndarray, rng: np.random.Generator
) -> dict[str, Any]:
    ug, ginv = np.unique(games, return_inverse=True)
    out: dict[str, Any] = {}
    tot_s = np.bincount(ginv, weights=values, minlength=len(ug))
    tot_n = np.bincount(ginv, minlength=len(ug)).astype(float)
    idx = rng.integers(0, len(ug), size=(REPS, len(ug)))
    for c in sorted(set(cells.tolist())):
        m = cells == c
        cs = np.bincount(ginv[m], weights=values[m], minlength=len(ug))
        cn = np.bincount(ginv[m], minlength=len(ug)).astype(float)
        os_, on = tot_s - cs, tot_n - cn
        est = cs.sum() / cn.sum()
        dif = est - os_.sum() / on.sum()
        bc = cs[idx].sum(1) / cn[idx].sum(1)
        bd = bc - os_[idx].sum(1) / on[idx].sum(1)
        out[str(c)] = {
            "n": int(m.sum()),
            "games": int((cn > 0).sum()),
            "mean": round(float(est), 4),
            "ci": [round(float(np.quantile(bc, q)), 4) for q in (0.025, 0.975)],
            "diff_vs_rest": round(float(dif), 4),
            "diff_ci": [round(float(np.quantile(bd, q)), 4) for q in (0.025, 0.975)],
        }
    return out


def props(keys: pl.DataFrame, long: pl.DataFrame) -> dict[str, Any]:
    pr, meta = played_frame()
    pr = pr.filter(pl.col("game_id").str.starts_with("002"))
    oof = (
        pl.scan_parquet(OOF)
        .filter(pl.col("season") <= SEASON)
        .filter(pl.col("season") == SEASON)
        .select(
            "game_id",
            pl.col("player_id").cast(pl.Int64),
            "target",
            "mean",
            pl.col("q_grid").list.get(1).alias("q10"),
            pl.col("q_grid").list.get(9).alias("q50"),
            pl.col("q_grid").list.get(17).alias("q90"),
        )
        .collect()
        .pivot(on="target", index=["game_id", "player_id"], values=["mean", "q10", "q50", "q90"])
    )
    con = duckdb.connect(str(MAIN / "nba.duckdb"), read_only=True)
    try:
        ys = con.execute(
            f"""SELECT s.game_id, s.player_id, s.pts, s.reb, s.ast, s.fg3m FROM player_game_stats s
                JOIN games g USING (game_id) WHERE g.season <= {SEASON} AND g.season = {SEASON}
                AND s.minutes > 0"""
        ).pl()
    finally:
        con.close()
    df = (
        pr.select("game_id", "player_id", "team_id", "minutes", "mu")
        .join(oof, on=["game_id", "player_id"], how="inner")
        .join(ys.with_columns(pl.col("player_id").cast(pl.Int64)), on=["game_id", "player_id"])
        .join(keys.select("game_id", "relation", "meetings"), on="game_id")
        .join(
            long.select("game_id", pl.col("team_id").cast(pl.Int64), "tgn"),
            on=["game_id", "team_id"],
        )
    )
    meta["rows"] = int(df.height)
    meta["games"] = int(df["game_id"].n_unique())
    cells = {
        "a_team_game_band": np.array([band(int(x)) for x in df["tgn"].to_list()]),
        "b_relation": df["relation"].to_numpy(),
        "c_meetings": np.array([meet_cell(int(x)) for x in df["meetings"]]),
    }
    games = df["game_id"].to_numpy()
    res: dict[str, Any] = {"meta": meta}
    rng = np.random.default_rng(SEED)
    for s in STATS:
        y = df[s].to_numpy().astype(float)
        mean = df[f"mean_{s}"].to_numpy()
        q10, q50, q90 = (df[f"{q}_{s}"].to_numpy() for q in ("q10", "q50", "q90"))
        wid = q90 - q10
        ok = wid > 0
        series = {
            "bias": y - mean,
            "abs_err": np.abs(y - q50),
            "cover80": ((y >= q10) & (y <= q90)).astype(float),
        }
        res[s] = {"overall": {k: round(float(v.mean()), 4) for k, v in series.items()}}
        res[s]["scaled_dropped"] = int((~ok).sum())
        for split, c in cells.items():
            res[s][split] = {k: cluster_cells(v, c, games, rng) for k, v in series.items()}
            res[s][split]["scaled_abs_err"] = cluster_cells(
                np.abs(y - q50)[ok] / wid[ok], c[ok], games[ok], rng
            )
    m = df["minutes"].to_numpy() - df["mu"].to_numpy()
    res["minutes"] = {"overall": {"bias": round(float(m.mean()), 4)}}
    for split, c in cells.items():
        res["minutes"][split] = {
            "bias": cluster_cells(m, c, games, rng),
            "abs_err": cluster_cells(np.abs(m), c, games, rng),
        }
    return res


def game_model(g: pl.DataFrame, keys: pl.DataFrame) -> dict[str, Any]:
    from nba.models.injury_elo import sequential_elo_logits

    params = yaml.safe_load((MAIN / "configs/mov_elo_tuned.yaml").read_text())
    logit = sequential_elo_logits(g, {k: float(v) for k, v in params.items()})
    p = 1.0 / (1.0 + np.exp(-logit))
    g = g.with_columns(pl.Series("p", p))
    d = keys.join(g.select("game_id", "p"), on="game_id")
    y = (d["home_pts"] > d["away_pts"]).cast(pl.Float64).to_numpy()
    pp = np.clip(d["p"].to_numpy(), 1e-6, 1 - 1e-6)
    ll = -(y * np.log(pp) + (1 - y) * np.log(1 - pp))
    cal = y - pp
    tgn = ((d["tgn_home"] + d["tgn_away"]) // 2).to_list()
    cells = {
        "a_team_game_band": np.array([band(int(x)) for x in tgn]),
        "b_relation": d["relation"].to_numpy(),
        "c_meetings": np.array([meet_cell(int(x)) for x in d["meetings"]]),
    }
    games = d["game_id"].to_numpy()
    rng = np.random.default_rng(SEED + 1)
    out: dict[str, Any] = {
        "n_games": int(d.height),
        "overall": {"log_loss": round(float(ll.mean()), 4), "cal": round(float(cal.mean()), 4)},
    }
    for split, c in cells.items():
        out[split] = {
            "log_loss": cluster_cells(ll, c, games, rng),
            "cal": cluster_cells(cal, c, games, rng),
        }
    return out


def main() -> int:
    g = schedule()
    keys, long = game_keys(g)
    res = {"definitions_sha256": "7e9f25a3", "game_model": game_model(g, keys)}
    res["props"] = props(keys, long)
    OUT.write_text(json.dumps(res, indent=1))
    print("wrote", OUT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
