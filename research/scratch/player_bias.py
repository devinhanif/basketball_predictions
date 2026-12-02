"""Player bias (docs/reviews/player_bias_2026-12-02.md). EXPLORATORY, season 2023 only.

Definitions fixed before any number: research/scratch/player_bias_definitions.md
(sha256 0fc48b7c..., 14:26:51 CST). No rule, no fit, no claim.

Walls: every SQL statement filters `season <= 2023`; the OOF parquet scan pushes `season <= 2023`
down. No 2024, 2025 or 2026 row is read.

Run: PYTHONPATH=<worktree> python research/scratch/player_bias.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import polars as pl

sys.path.insert(0, str(Path(__file__).parent))
from minutes_align_part_b import MAIN, SEASON  # noqa: E402
from slump_measurement import OOF, played_frame  # noqa: E402

OUT = Path(__file__).with_name("player_bias.json")
STATS = ("pts", "reb", "ast", "fg3m")
SERIES = (*STATS, "min")
REPS = 1000


def q(a: np.ndarray) -> list[float]:
    return [round(float(np.quantile(a, 0.025)), 4), round(float(np.quantile(a, 0.975)), 4)]


def player_sums(x: np.ndarray, y: np.ndarray, pid: np.ndarray) -> tuple[list[np.ndarray], int]:
    ug, inv = np.unique(pid, return_inverse=True)
    w = [np.ones_like(x), x, y, x * x, y * y, x * y]
    return [np.bincount(inv, weights=v, minlength=len(ug)) for v in w], len(ug)


def reg_stats(parts: list[np.ndarray], ix: np.ndarray) -> tuple[float, float, float]:
    n, sx, sy, sxx, syy, sxy = (p[ix].sum() for p in parts)
    cxy = sxy / n - sx / n * sy / n
    vx = sxx / n - (sx / n) ** 2
    vy = syy / n - (sy / n) ** 2
    r = cxy / np.sqrt(vx * vy)
    return float(cxy / vx), float(r), float(r * r)


def q1_running(x: np.ndarray, y: np.ndarray, pid: np.ndarray) -> dict[str, Any]:
    parts, g = player_sums(x, y, pid)
    est = reg_stats(parts, np.arange(g))
    rng = np.random.default_rng(11)
    bs = np.array([reg_stats(parts, rng.integers(0, g, g)) for _ in range(REPS)])
    return {
        "n": len(x),
        "players": g,
        "slope": round(est[0], 4),
        "slope_ci": q(bs[:, 0]),
        "r": round(est[1], 4),
        "r_ci": q(bs[:, 1]),
        "r2": round(est[2], 5),
        "r2_ci": q(bs[:, 2]),
    }


def split_half(d: pl.DataFrame, col: str) -> dict[str, Any]:
    h = (
        d.filter(pl.col(col).is_not_null() & pl.col(col).is_finite())
        .with_columns(
            pl.int_range(pl.len()).over("player_id").alias("_i"),
            pl.len().over("player_id").alias("_n"),
        )
        .filter(pl.col("_n") >= 20)
        .group_by("player_id")
        .agg(
            pl.col(col).filter(pl.col("_i") < pl.col("_n") // 2).mean().alias("a"),
            pl.col(col).filter(pl.col("_i") >= pl.col("_n") // 2).mean().alias("b"),
        )
    )
    a, b = h["a"].to_numpy(), h["b"].to_numpy()
    rng = np.random.default_rng(12)
    bs = []
    for _ in range(REPS):
        ix = rng.integers(0, len(a), len(a))
        bs.append(np.corrcoef(a[ix], b[ix])[0, 1])
    return {"players": len(a), "r": round(float(np.corrcoef(a, b)[0, 1]), 4), "ci": q(np.array(bs))}


def mom(d: pl.DataFrame, col: str) -> dict[str, Any]:
    g = (
        d.filter(pl.col(col).is_not_null() & pl.col(col).is_finite())
        .group_by("player_id")
        .agg(pl.col(col).mean().alias("m"), pl.col(col).var().alias("v"), pl.len().alias("n"))
        .filter(pl.col("n") >= 10)
    )
    m, v, n = g["m"].to_numpy(), g["v"].to_numpy(), g["n"].to_numpy().astype(float)

    def est(ix: np.ndarray) -> tuple[float, float]:
        sw = float(((n[ix] - 1) * v[ix]).sum() / (n[ix] - 1).sum())
        tau2 = float(np.var(m[ix], ddof=1) - np.mean(sw / n[ix]))
        return tau2, tau2 / (tau2 + sw)

    t, s = est(np.arange(len(m)))
    rng = np.random.default_rng(14)
    bs = np.array([est(rng.integers(0, len(m), len(m))) for _ in range(REPS)])
    return {
        "players": len(m),
        "rows": int(n.sum()),
        "tau": round(float(np.sqrt(max(t, 0.0))), 4),
        "tau2": round(t, 5),
        "share": round(s, 4),
        "share_ci": q(bs[:, 1]),
    }


def r2_groups(y: np.ndarray, x: np.ndarray) -> float:
    beta, *_ = np.linalg.lstsq(x, y, rcond=None)
    res = y - x @ beta
    return float(1.0 - res.var() / y.var())


def onehot(lab: np.ndarray) -> np.ndarray:
    u = np.unique(lab)
    out: np.ndarray = np.equal(lab[:, None], u[None, :]).astype(float)
    return out


def covariates() -> pl.DataFrame:
    con = duckdb.connect(str(MAIN / "nba.duckdb"), read_only=True)
    try:
        box = con.execute(
            f"""SELECT s.game_id, s.player_id, s.team_id, s.minutes, s.starter, s.fga, s.fta, s.tov,
                       g.game_date, g.season
                FROM player_game_stats s JOIN games g USING (game_id) WHERE g.season <= {SEASON}"""
        ).pl()
        static = con.execute(
            "SELECT player_id, position, birth_date, first_season FROM players_static"
        ).pl()
    finally:
        con.close()
    box = box.with_columns(
        pl.col("player_id").cast(pl.Int64),
        pl.col("minutes").fill_null(0.0).cast(pl.Float64),
        pl.col("starter").fill_null(False).cast(pl.Float64),
    ).sort(["player_id", "game_date", "game_id"])
    tc = box.with_columns(
        (pl.col("team_id") != pl.col("team_id").shift(1).over("player_id"))
        .fill_null(False)
        .cast(pl.Int64)
        .alias("_chg")
    ).with_columns(
        (pl.col("_chg").rolling_sum(20, min_samples=1).over("player_id") > 0).alias("team_change")
    )
    pl_ = box.filter(pl.col("minutes") > 0).with_columns(
        (pl.col("fga") + 0.44 * pl.col("fta") + pl.col("tov")).cast(pl.Float64).alias("_use")
    )
    o = "player_id"
    pl_ = pl_.with_columns(
        (
            pl.col("minutes").rolling_mean(5, min_samples=5).shift(1).over(o)
            - pl.col("minutes").rolling_mean(20, min_samples=20).shift(1).over(o)
        ).alias("min_trend"),
        pl.col("starter").rolling_sum(15, min_samples=15).shift(1).over(o).alias("st_now"),
        pl.col("starter").rolling_sum(15, min_samples=15).shift(16).over(o).alias("st_before"),
        (
            pl.col("_use").rolling_sum(20, min_samples=10).shift(1).over(o)
            / pl.col("minutes").rolling_sum(20, min_samples=10).shift(1).over(o)
        ).alias("usage"),
    )
    out = pl_.select("game_id", "player_id", "min_trend", "st_now", "st_before", "usage").join(
        tc.select("game_id", "player_id", "team_change"), on=["game_id", "player_id"], how="left"
    )
    static = static.with_columns(pl.col("player_id").cast(pl.Int64))
    return out.join(static, on="player_id", how="left")


def bins(x: np.ndarray, k: int) -> np.ndarray:
    ok = np.isfinite(x)
    lab = np.full(len(x), "unknown", dtype=object)
    edges = np.quantile(x[ok], np.linspace(0, 1, k + 1)[1:-1])
    lab[ok] = np.array([f"b{int(i)}" for i in np.searchsorted(edges, x[ok])])
    return lab.astype(str)


def main() -> int:
    pr, meta = played_frame()
    oof = (
        pl.scan_parquet(OOF)
        .filter(pl.col("season") <= SEASON)
        .filter(pl.col("season") == SEASON)
        .select(
            "game_id",
            pl.col("player_id").cast(pl.Int64),
            "target",
            pl.col("q_grid").list.get(9).alias("q50"),
            (pl.col("q_grid").list.get(17) - pl.col("q_grid").list.get(1)).alias("sc"),
        )
        .collect()
        .pivot(on="target", index=["game_id", "player_id"], values=["q50", "sc"])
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
        pr.join(oof, on=["game_id", "player_id"], how="inner")
        .join(ys.with_columns(pl.col("player_id").cast(pl.Int64)), on=["game_id", "player_id"])
        .sort(["player_id", "game_date", "game_id"])
    )
    sd = pl.col("std_minutes_given_played_prior")
    df = df.with_columns(
        *[((pl.col(s) - pl.col(f"q50_{s}")) / pl.col(f"sc_{s}")).alias(f"z_{s}") for s in STATS],
        pl.when(sd > 0).then((pl.col("minutes") - pl.col("mu")) / sd).alias("z_min"),
        (pl.col("pts") - pl.col("q50_pts")).alias("r_pts_raw"),
    )
    # running bias: prior rows only (a player never has two rows on one date; asserted)
    assert df.select(pl.struct("player_id", "game_date").is_duplicated().any()).item() is False
    for s in SERIES:
        z = pl.col(f"z_{s}")
        ok = z.is_not_null() & z.is_finite()
        df = df.with_columns(
            pl.when(ok).then(z).otherwise(0.0).cum_sum().shift(1).over("player_id").alias("_cs"),
            ok.cast(pl.Int64).cum_sum().shift(1).over("player_id").alias(f"k_{s}"),
        ).with_columns((pl.col("_cs") / pl.col(f"k_{s}")).alias(f"rb_{s}"))
    df = df.drop("_cs")
    meta["rows"] = df.height
    meta["players"] = df["player_id"].n_unique()
    out: dict[str, Any] = {"meta": meta, "q1": {}, "split_half": {}, "q2": {}, "q3": {}}
    for s in SERIES:
        e = df.filter(
            (pl.col(f"k_{s}") >= 10) & pl.col(f"z_{s}").is_not_null() & pl.col(f"z_{s}").is_finite()
        )
        out["q1"][s] = q1_running(
            e[f"rb_{s}"].to_numpy(), e[f"z_{s}"].to_numpy(), e["player_id"].to_numpy()
        )
        out["split_half"][s] = split_half(df, f"z_{s}")
        out["q2"][s] = mom(df, f"z_{s}")
    out["q2"]["median_scale_pts"] = round(float(df["sc_pts"].median() or 0.0), 3)
    # Q3
    cov = covariates()
    d3 = df.join(cov, on=["game_id", "player_id"], how="left")
    d3 = d3.with_columns(
        pl.int_range(pl.len()).over("player_id").alias("_seq"),
        pl.when(pl.col("returning")).then(pl.int_range(pl.len()).over("player_id")).alias("_ret"),
    ).with_columns(pl.col("_ret").forward_fill().over("player_id"))
    d3 = d3.with_columns(
        ((pl.col("_seq") - pl.col("_ret")) < 5).fill_null(False).alias("ret_stretch"),
        pl.when(pl.col("st_now").is_null() | pl.col("st_before").is_null())
        .then(pl.lit("unknown"))
        .when((pl.col("st_now") >= 8) & (pl.col("st_before") < 8))
        .then(pl.lit("became_starter"))
        .when((pl.col("st_now") < 8) & (pl.col("st_before") >= 8))
        .then(pl.lit("lost_job"))
        .otherwise(pl.lit("stable"))
        .alias("role_change"),
        pl.when(pl.col("first_season").is_null())
        .then(pl.lit("unknown"))
        .when(pl.col("season") - pl.col("first_season") <= 0)
        .then(pl.lit("rookie"))
        .when(pl.col("season") - pl.col("first_season") == 1)
        .then(pl.lit("second"))
        .otherwise(pl.lit("third_plus"))
        .alias("experience"),
        ((pl.col("game_date") - pl.col("birth_date")).dt.total_days() / 365.25).alias("age"),
        pl.col("position").fill_null("?").str.slice(0, 1).alias("pos1"),
    )
    age = d3["age"].to_numpy().astype(float)
    age_lab = np.where(
        ~np.isfinite(age),
        "unknown",
        np.select(
            [age < 23, age < 26, age < 29, age < 32], ["<23", "23-25", "26-28", "29-31"], "32+"
        ),
    )
    labs = {
        "min_trend": bins(d3["min_trend"].to_numpy().astype(float), 5),
        "role_change": d3["role_change"].to_numpy().astype(str),
        "team_change": d3["team_change"].fill_null(False).to_numpy().astype(str),
        "experience": d3["experience"].to_numpy().astype(str),
        "age": age_lab.astype(str),
        "position": d3["pos1"].to_numpy().astype(str),
        "usage": bins(d3["usage"].to_numpy().astype(float), 5),
        "returning": d3["ret_stretch"].to_numpy().astype(str),
    }
    for s in SERIES:
        m = ((d3[f"k_{s}"] >= 10) & d3[f"rb_{s}"].is_finite()).fill_null(False).to_numpy()
        y = d3[f"rb_{s}"].to_numpy()[m]
        pid = d3["player_id"].to_numpy()[m]
        res: dict[str, Any] = {"n": int(m.sum())}
        xs = {k: onehot(v[m]) for k, v in labs.items()}
        xs["joint"] = np.hstack([np.ones((len(y), 1))] + [x[:, 1:] for x in xs.values()])
        for k, x in xs.items():
            res[k] = {"r2": round(r2_groups(y, x), 4)}
            if k != "joint":
                res[k]["levels"] = {
                    str(lv): [
                        round(float(y[labs[k][m] == lv].mean()), 4),
                        int((labs[k][m] == lv).sum()),
                    ]
                    for lv in np.unique(labs[k][m])
                }
        if s == "pts":
            ug, inv = np.unique(pid, return_inverse=True)
            rows_of = [np.flatnonzero(inv == i) for i in range(len(ug))]
            rng = np.random.default_rng(13)
            bs: dict[str, list[float]] = {k: [] for k in xs}
            for _ in range(200):
                ix = np.concatenate([rows_of[i] for i in rng.integers(0, len(ug), len(ug))])
                for k, x in xs.items():
                    bs[k].append(r2_groups(y[ix], x[ix]))
            for k in xs:
                res[k]["r2_ci"] = q(np.array(bs[k]))
        out["q3"][s] = res
    # Q4
    pp = (
        d3.group_by("player_id")
        .agg(
            pl.len().alias("n"),
            pl.col("r_pts_raw").mean().alias("mean_resid_pts"),
            pl.col("z_pts").mean().alias("mean_z"),
            pl.col("age").mean().alias("age"),
            pl.col("experience").first(),
            pl.col("minutes").mean().alias("min23"),
            pl.col("min_trend").mean().alias("min_trend"),
            pl.col("q50_pts").mean().alias("q50"),
        )
        .filter(pl.col("n") >= 20)
    )
    con = duckdb.connect(str(MAIN / "nba.duckdb"), read_only=True)
    try:
        m22 = con.execute(
            """SELECT s.player_id, avg(s.minutes) AS min22 FROM player_game_stats s
               JOIN games g USING (game_id) WHERE g.season <= 2023 AND g.season = 2022
               AND s.minutes > 0 GROUP BY 1"""
        ).pl()
    finally:
        con.close()
    pp = pp.join(m22.with_columns(pl.col("player_id").cast(pl.Int64)), on="player_id", how="left")
    from nba_api.stats.static import players

    names = {int(p["id"]): p["full_name"] for p in players.get_players()}
    pp = pp.with_columns(
        pl.col("player_id")
        .map_elements(lambda i: names.get(i, str(i)), return_dtype=pl.Utf8)
        .alias("name"),
        (pl.col("min23") - pl.col("min22")).alias("min_change"),
    ).sort("mean_resid_pts")
    cols = ["name", "n", "mean_resid_pts", "mean_z", "age", "experience", "min_change", "q50"]
    out["q4_over"] = pp.head(10).select(cols).to_dicts()
    out["q4_under"] = pp.tail(10).reverse().select(cols).to_dicts()
    out["q4_corr"] = {}
    for c in ("age", "min_change"):
        sub = pp.filter(pl.col(c).is_not_null() & pl.col(c).is_finite())
        a, b = sub["mean_z"].to_numpy(), sub[c].to_numpy().astype(float)
        rng = np.random.default_rng(15)
        bsr = []
        for _ in range(REPS):
            ix = rng.integers(0, len(a), len(a))
            bsr.append(np.corrcoef(a[ix], b[ix])[0, 1])
        out["q4_corr"][c] = {
            "players": len(a),
            "r": round(float(np.corrcoef(a, b)[0, 1]), 4),
            "ci": q(np.array(bsr)),
        }
    out["q4_by_experience"] = (
        pp.group_by("experience").agg(pl.col("mean_z").mean(), pl.len().alias("players")).to_dicts()
    )
    OUT.write_text(json.dumps(out, indent=1, default=str))
    print(json.dumps(out, indent=1, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
