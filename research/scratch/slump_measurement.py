"""Slump measurement (docs/reviews/slump_measurement_2026-12-02.md). EXPLORATORY, season 2023 only.

Definitions fixed before any number: research/scratch/slump_measurement_definitions.md
(sha256 f1a6f16c..., 14:14:52 CST). No rule, no fit, no claim.

Walls: every SQL statement filters `season <= 2023` (via minutes_align_part_b.load); the OOF
parquet is scanned with `season <= 2023` pushed down. No 2024, 2025 or 2026 row is read.

Run: PYTHONPATH=<worktree> python research/scratch/slump_measurement.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
import polars as pl

sys.path.insert(0, str(Path(__file__).parent))
from minutes_align_part_b import (  # noqa: E402
    MAIN,
    SEASON,
    load,
    minutes_forecast,
    predict_state,
)

OUT = Path(__file__).with_name("slump_measurement.json")
OOF = MAIN / "reports/context_residual_realtip/oof_context_residual.parquet"
STATS = ("pts", "reb", "ast", "fg3m")
REPS = 1000
MIN_N, MIN_PLAYERS = 200, 30


def boot_diff(x: np.ndarray, cond: np.ndarray, player: np.ndarray, seed: int = 7) -> dict[str, Any]:
    """Mean of x where cond, minus mean of x over all rows; player-clustered bootstrap."""
    ug, inv = np.unique(player, return_inverse=True)
    s_all = np.bincount(inv, weights=x, minlength=len(ug))
    n_all = np.bincount(inv, minlength=len(ug)).astype(float)
    s_c = np.bincount(inv, weights=x * cond, minlength=len(ug))
    n_c = np.bincount(inv, weights=cond.astype(float), minlength=len(ug))
    n_cond, n_pl = int(cond.sum()), int((n_c > 0).sum())
    if n_cond < MIN_N or n_pl < MIN_PLAYERS:
        return {"n": n_cond, "players": n_pl, "note": "n too small"}
    rng = np.random.default_rng(seed)
    bs = np.empty(REPS)
    for i in range(REPS):
        idx = rng.integers(0, len(ug), len(ug))
        bs[i] = s_c[idx].sum() / n_c[idx].sum() - s_all[idx].sum() / n_all[idx].sum()
    c, b = s_c.sum() / n_c.sum(), s_all.sum() / n_all.sum()
    return {
        "n": n_cond,
        "players": n_pl,
        "cond": round(float(c), 4),
        "base": round(float(b), 4),
        "diff": round(float(c - b), 4),
        "ci": [round(float(np.quantile(bs, 0.025)), 4), round(float(np.quantile(bs, 0.975)), 4)],
    }


def boot_corr(a: np.ndarray, b: np.ndarray, player: np.ndarray, seed: int = 5) -> dict[str, Any]:
    """Pooled Pearson correlation with a player-clustered bootstrap (sums per player)."""
    ug, inv = np.unique(player, return_inverse=True)
    parts = [np.bincount(inv, weights=w, minlength=len(ug)) for w in (a, b, a * a, b * b, a * b)]
    n = np.bincount(inv, minlength=len(ug)).astype(float)

    def r(ix: np.ndarray) -> float:
        sa, sb, saa, sbb, sab = (p[ix].sum() for p in parts)
        m = n[ix].sum()
        cov = sab / m - sa / m * sb / m
        return float(cov / np.sqrt((saa / m - (sa / m) ** 2) * (sbb / m - (sb / m) ** 2)))

    rng = np.random.default_rng(seed)
    bs = [r(rng.integers(0, len(ug), len(ug))) for _ in range(REPS)]
    est = r(np.arange(len(ug)))
    return {
        "n_pairs": int(len(a)),
        "players": len(ug),
        "r": round(est, 4),
        "ci": [round(float(np.quantile(bs, 0.025)), 4), round(float(np.quantile(bs, 0.975)), 4)],
    }


def played_frame() -> tuple[pl.DataFrame, dict[str, Any]]:
    from nba.features.game_tipoff import build_game_tipoff

    meta: dict[str, Any] = {}
    w = load()
    games, box, avail = w["games"], w["box"], w["avail"]
    box = box.with_columns(
        pl.col("minutes").fill_null(0.0).cast(pl.Float64),
        pl.col("starter").fill_null(False),
        pl.col("player_id").cast(pl.Int64),
        pl.col("team_id").cast(pl.Int64),
    )
    _, state, _ = minutes_forecast(games, box)
    tg = (
        pl.concat(
            [
                games.select(
                    "game_id", "game_date", "season", pl.col("home_team").alias("team_id")
                ),
                games.select(
                    "game_id", "game_date", "season", pl.col("away_team").alias("team_id")
                ),
            ]
        )
        .with_columns(pl.col("team_id").cast(pl.Int64))
        .sort(["team_id", "game_date", "game_id"])
        .with_columns(pl.int_range(pl.len()).over("team_id").alias("_k"))
    )
    app = box.filter(pl.col("minutes") > 0).join(
        tg.select("game_id", "team_id", "_k"), on=["game_id", "team_id"]
    )
    exp = (
        app.with_columns(pl.int_ranges(pl.col("_k") + 1, pl.col("_k") + 11).alias("_t"))
        .explode("_t")
        .group_by("team_id", "_t", "player_id")
        .agg(
            pl.len().alias("apps"),
            pl.col("minutes").mean().alias("mean_min"),
            pl.col("starter").cast(pl.Int64).sum().alias("starts"),
            pl.col("_k").max().alias("last_k"),
        )
    )
    pr = (
        app.join(tg.select("game_id", "team_id", "game_date", "season"), on=["game_id", "team_id"])
        .filter(pl.col("season") == SEASON)
        .join(
            exp,
            left_on=["team_id", "_k", "player_id"],
            right_on=["team_id", "_t", "player_id"],
            how="left",
        )
        .with_columns(
            pl.when(pl.col("starts") >= 7)
            .then(pl.lit("starter"))
            .when((pl.col("apps") >= 5) & (pl.col("mean_min") >= 15))
            .then(pl.lit("rotation"))
            .otherwise(pl.lit("fringe"))
            .alias("role"),
            ((pl.col("_k") - pl.col("last_k") - 1).fill_null(99) >= 3).alias("returning"),
        )
    )
    tips = build_game_tipoff(schedule_dir=MAIN / "data/schedule", max_season=SEASON)
    g23 = (
        games.filter(pl.col("season") == SEASON)
        .join(tips.select("game_id", "tip_et"), on="game_id", how="left")
        .with_columns(
            pl.coalesce(
                pl.col("tip_et"),
                pl.col("game_date").cast(pl.Datetime("us")) + pl.duration(hours=19),
            ).alias("tip")
        )
    )
    meta["n_games_proxy_tip"] = int(g23.filter(pl.col("tip_et").is_null()).height)
    av = (
        avail.with_columns(
            pl.col("as_of").cast(pl.Datetime("us")), pl.col("player_id").cast(pl.Int64)
        )
        .join(g23.select("game_id", "tip"), on="game_id")
        .filter(pl.col("as_of") <= pl.col("tip") - pl.duration(minutes=60))
        .sort("as_of")
        .group_by("game_id", "player_id")
        .last()
        .select("game_id", "player_id", "status")
    )
    pr = pr.join(av, on=["game_id", "player_id"], how="left").with_columns(
        pl.col("status").fill_null("not listed")
    )
    st = state.sort("game_date").rename({"game_date": "sd"})
    pr = pr.sort("game_date").join_asof(
        st.drop("game_id"),
        left_on="game_date",
        right_on="sd",
        by="player_id",
        strategy="backward",
        allow_exact_matches=False,
    )
    meta["played_rows_box_2023"] = int(pr.height)
    meta["played_rows_without_state"] = int(pr.filter(pl.col("sd").is_null()).height)
    pr = predict_state(pr.filter(pl.col("sd").is_not_null()))
    return pr, meta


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
    meta["oof_rows_2023"] = int(oof.height)
    meta["box_played_not_in_oof"] = int(
        pr.join(oof, on=["game_id", "player_id"], how="anti").height
    )
    meta["oof_not_in_box_played"] = int(
        oof.join(pr, on=["game_id", "player_id"], how="anti").height
    )
    import duckdb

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
    meta["analysis_rows"] = int(df.height)
    meta["analysis_players"] = int(df["player_id"].n_unique())
    rate = pl.col("q50_pts") / pl.col("mu")
    df = df.with_columns(
        (pl.col("minutes") - pl.col("mu")).alias("r_min"),
        (pl.col("pts") - rate * pl.col("minutes")).alias("r_ppm"),
        (rate * (pl.col("minutes") - pl.col("mu"))).alias("r_ptsmin"),
        *[(pl.col(s) - pl.col(f"q50_{s}")).alias(f"r_{s}") for s in STATS],
    )
    series = {s: f"r_{s}" for s in STATS} | {"min": "r_min", "pts_per_min": "r_ppm"}
    out: dict[str, Any] = {"meta": meta, "tie_share": {}, "cold": {}, "hot": {}, "mean_resid": {}}
    pid = df["player_id"].to_numpy()
    for s in STATS:
        out["tie_share"][s] = round(float(np.mean(df[f"r_{s}"].to_numpy() == 0)), 4)
    df = df.with_columns(pl.int_range(pl.len()).over("player_id").alias("seq"))
    seq = df["seq"].to_numpy()
    c3 = np.zeros(df.height, bool)
    for name, col in series.items():
        r = df[col].to_numpy()
        below, above = (r < 0).astype(float), (r > 0).astype(float)
        out["cold"][name], out["hot"][name], out["mean_resid"][name] = {}, {}, {}
        for k in (2, 3, 4):
            elig = seq >= k
            cold = np.ones(len(r), bool)
            hot = np.ones(len(r), bool)
            for j in range(1, k + 1):
                prev_b = np.roll(below, j).astype(bool)
                prev_a = np.roll(above, j).astype(bool)
                cold &= prev_b
                hot &= prev_a
            cold &= elig
            hot &= elig
            e = elig
            out["cold"][name][k] = boot_diff(below[e], cold[e], pid[e])
            out["hot"][name][k] = boot_diff(above[e], hot[e], pid[e])
            out["mean_resid"][name][k] = boot_diff(r[e], cold[e], pid[e])
            if name == "pts" and k == 3:
                c3 = cold
    # points split: minutes part vs per-minute part, conditional on a points cold streak k=3
    e3 = seq >= 3
    out["pts_split_cold3"] = {
        "pts_resid": out["mean_resid"]["pts"][3],
        "minutes_part": boot_diff(df["r_ptsmin"].to_numpy()[e3], c3[e3], pid[e3]),
        "per_minute_part": boot_diff(df["r_ppm"].to_numpy()[e3], c3[e3], pid[e3]),
    }
    # n_played_prior >= 20
    vet = df["n_played_prior"].to_numpy() >= 20
    out["cold_vet20"] = {}
    for name, col in series.items():
        r = df[col].to_numpy()
        below = (r < 0).astype(float)
        cold = np.ones(len(r), bool)
        for j in range(1, 4):
            cold &= np.roll(below, j).astype(bool)
        e = (seq >= 3) & vet
        out["cold_vet20"][name] = boot_diff(below[e], (cold & e)[e], pid[e])
    # slices for points cold k=3
    rb = (df["r_pts"].to_numpy() < 0).astype(float)
    slices = {
        "role": df["role"].to_numpy(),
        "tag": np.where(
            df["status"].is_in(["questionable", "doubtful"]).to_numpy(), "q_or_d", "other"
        ),
        "returning": df["returning"].to_numpy().astype(str),
    }
    out["pts_cold3_slices"] = {}
    for sname, lab in slices.items():
        for v in sorted(set(lab.tolist())):
            m = e3 & (lab == v)
            out["pts_cold3_slices"][f"{sname}={v}"] = boot_diff(rb[m], c3[m], pid[m])
    # POST-HOC (added after the first table, not in the definitions file; descriptive, uses the
    # player's whole season, so NOT as-of): is the cold-streak excess a dynamic slump or a
    # persistent per-player forecast bias? Compare the k=3 cold rows' next-game below rate with the
    # same player's season below rate excluding the target game and the 3 streak games.
    out["posthoc_player_bias_k3"] = {}
    pser = pl.Series(pid)
    for name, col in series.items():
        r = df[col].to_numpy()
        below = (r < 0).astype(float)
        cold = np.ones(len(r), bool)
        for j in range(1, 4):
            cold &= np.roll(below, j).astype(bool)
        cold &= seq >= 3
        tot = (
            pl.DataFrame({"p": pser, "b": below})
            .group_by("p")
            .agg(pl.col("b").sum().alias("sb"), pl.len().alias("n"))
        )
        jj = pl.DataFrame({"p": pser}).join(tot, on="p", how="left")
        sb, nn = jj["sb"].to_numpy(), jj["n"].to_numpy().astype(float)
        loo = (sb - below - 3.0) / np.maximum(nn - 4.0, 1.0)
        ok = cold & (nn >= 10)
        out["posthoc_player_bias_k3"][name] = boot_diff(
            np.concatenate([below[ok], loo[ok]]),
            np.concatenate([np.ones(ok.sum(), bool), np.zeros(ok.sum(), bool)]),
            np.concatenate([pid[ok], pid[ok]]),
        )
    # lag correlations of standardised residuals
    stdz = {s: df[f"r_{s}"] / df[f"sc_{s}"] for s in STATS} | {
        "min": df["r_min"] / df["std_minutes_given_played_prior"]
    }
    out["lag_corr"] = {}
    for name, z in stdz.items():
        zz = z.to_numpy()
        out["lag_corr"][name] = {}
        for lag in (1, 2):
            prev = np.roll(zz, lag)
            ok = (seq >= lag) & np.isfinite(zz) & np.isfinite(prev)
            out["lag_corr"][name][lag] = boot_corr(prev[ok], zz[ok], pid[ok])
    OUT.write_text(json.dumps(out, indent=1, default=str))
    print(json.dumps(out, indent=1, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
