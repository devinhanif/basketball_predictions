"""Part A of docs/reviews/minutes_alignment_2026-12-02.md.

Team vs player disagreement, season 2026, FORECASTS ONLY. Reads stored pre-tip forecasts
(nba.duckdb forward_predictions / forward_pplay_shadow) and sportsbook prices
(data/markets/market_asof.duckdb live_book_odds). No 2026 outcome column is selected anywhere:
`games` is read for (game_id, season, game_date, home_team, away_team) only; no box score,
settled score or final score table is opened. Also counts overtime frequency in seasons
2019-2024 (team minutes from box scores, counts only) and the overtime rate by pre-tip |spread|
for 2022-2024 from data/odds/odds_history.duckdb (season <= 2024 in SQL).

Scratch, not on the nightly path.
Run: PYTHONPATH=<worktree> python research/scratch/minutes_align_part_a.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import polars as pl

MAIN = Path("/Users/devin/Downloads/nba-prediction")
OUT = Path(__file__).with_name("minutes_align_part_a.json")
STATS = ("pts", "reb", "ast", "fg3m")
LEAD_MIN = 60
MIN_TEAM_ROWS = 8


def q(x: np.ndarray) -> dict[str, float]:
    if len(x) == 0:
        return {"n": 0}
    return {
        "n": int(len(x)),
        "mean": round(float(np.mean(x)), 2),
        "median": round(float(np.median(x)), 2),
        "p10": round(float(np.quantile(x, 0.1)), 2),
        "p90": round(float(np.quantile(x, 0.9)), 2),
        "share_within_5": round(float(np.mean(np.abs(x) <= 5)), 3),
    }


def game_boot_mean(x: np.ndarray, g: np.ndarray, reps: int = 1000, seed: int = 7) -> list[float]:
    """Mean with a game-clustered percentile bootstrap (resample games)."""
    ug, inv = np.unique(g, return_inverse=True)
    sums = np.bincount(inv, weights=x, minlength=len(ug))
    cnts = np.bincount(inv, minlength=len(ug)).astype(float)
    rng = np.random.default_rng(seed)
    out = []
    for _ in range(reps):
        idx = rng.integers(0, len(ug), len(ug))
        out.append(sums[idx].sum() / cnts[idx].sum())
    return [round(float(np.quantile(out, 0.025)), 2), round(float(np.quantile(out, 0.975)), 2)]


def load_forecasts() -> tuple[pl.DataFrame, pl.DataFrame, pl.DataFrame]:
    con = duckdb.connect(str(MAIN / "nba.duckdb"), read_only=True)
    try:
        g = con.execute(
            "SELECT game_id, season, game_date, home_team, away_team FROM games WHERE season = 2026"
        ).pl()
        fp = con.execute(
            f"""SELECT f.run_id, f.made_at, f.game_id, f.tipoff, f.target, f.player_id, f.prediction
                FROM forward_predictions f JOIN games g USING (game_id)
                WHERE g.season = 2026 AND f.model_name = 'props_context_residual'
                  AND f.made_at <= f.tipoff - INTERVAL {LEAD_MIN} MINUTE"""
        ).pl()
        sh = con.execute(
            """SELECT s.run_id, s.game_id, s.player_id, s.team_id, s.in_prod_log,
                      s.prod_drop_reason,
                      s.p_play_prod, s.p_play_r, s.proj_minutes
               FROM forward_pplay_shadow s JOIN games g USING (game_id) WHERE g.season = 2026"""
        ).pl()
    finally:
        con.close()
    rows = []
    for r in fp.iter_rows(named=True):
        d = json.loads(r["prediction"])
        rows.append(
            {
                "run_id": r["run_id"],
                "made_at": r["made_at"],
                "game_id": r["game_id"],
                "tipoff": r["tipoff"],
                "stat": r["target"],
                "player_id": int(r["player_id"]),
                "mean": float(d["mean"]),
                "p_play": float(d.get("p_play") or np.nan),
                "proj_minutes": float(d.get("proj_minutes") or np.nan),
            }
        )
    f = pl.DataFrame(rows)
    team_by_run = sh.select("run_id", "game_id", "player_id", pl.col("team_id").alias("t1")).unique(
        ["run_id", "game_id", "player_id"]
    )
    team_any = sh.select("game_id", "player_id", pl.col("team_id").alias("t2")).unique(
        ["game_id", "player_id"]
    )
    f = (
        f.join(team_by_run, on=["run_id", "game_id", "player_id"], how="left")
        .join(team_any, on=["game_id", "player_id"], how="left")
        .with_columns(pl.coalesce("t1", "t2").alias("team_id"))
        .drop("t1", "t2")
        .join(g, on="game_id")
    )
    # per (game, team): the latest run at least 60 min before tip that covers at least
    # MIN_TEAM_ROWS players of that team (runs are per slate and sometimes partial:
    # one-player amendments); count what is skipped.
    cov = (
        f.filter(pl.col("stat") == "pts")
        .group_by("game_id", "team_id", "run_id", "made_at")
        .agg(pl.len().alias("_n"))
    )
    ok = cov.filter(pl.col("_n") >= MIN_TEAM_ROWS)
    pick = (
        ok.sort("made_at")
        .group_by("game_id", "team_id")
        .last()
        .select("game_id", "team_id", "run_id")
    )
    skipped = cov.join(pick, on=["game_id", "team_id"], how="left", suffix="_p").filter(
        pl.col("_n") < MIN_TEAM_ROWS
    )
    f = f.join(pick, on=["game_id", "team_id", "run_id"], how="inner")
    f = f.with_columns(pl.lit(int(skipped.height)).alias("_n_partial_runs_skipped"))
    return f, sh, g


def market_totals(g: pl.DataFrame) -> pl.DataFrame:
    """Consensus (median across books) home spread and total at t60; direct team totals too."""
    con = duckdb.connect(str(MAIN / "data/markets/market_asof.duckdb"), read_only=True)
    try:
        lo = con.execute(
            """SELECT game_id, book, market, outcome_name, side, point, requested_at, tipoff
               FROM live_book_odds
               WHERE market IN ('spreads','totals','team_totals') AND snapshot_kind = 't60'
                 AND requested_at <= tipoff"""
        ).pl()
    finally:
        con.close()
    names = duckdb.connect(str(MAIN / "data/export/latest/export.duckdb"), read_only=True)
    try:
        teams = names.execute("SELECT team_id, full_name FROM teams").pl()
    finally:
        names.close()
    tot = (
        lo.filter((pl.col("market") == "totals") & (pl.col("side") == "over"))
        .group_by("game_id")
        .agg(
            pl.col("point").median().alias("total"), pl.col("book").n_unique().alias("n_books_tot")
        )
    )
    spr = (
        lo.filter((pl.col("market") == "spreads") & (pl.col("side") == "home"))
        .group_by("game_id")
        .agg(
            pl.col("point").median().alias("home_spread"),
            pl.col("book").n_unique().alias("n_books_spr"),
        )
    )
    tt = (
        lo.filter((pl.col("market") == "team_totals") & (pl.col("side") == "over"))
        .with_columns(pl.col("outcome_name").str.extract(r"\((.*)\)").alias("full_name"))
        .join(teams, on="full_name", how="left")
        .group_by("game_id", "team_id")
        .agg(pl.col("point").median().alias("tt_direct"))
    )
    m = tot.join(spr, on="game_id").join(
        g.select("game_id", "home_team", "away_team"), on="game_id"
    )
    # home spread s (negative = home favoured): home total = total/2 - s/2
    long = pl.concat(
        [
            m.select(
                "game_id",
                pl.col("home_team").alias("team_id"),
                (pl.col("total") / 2 - pl.col("home_spread") / 2).alias("tt_mkt"),
            ),
            m.select(
                "game_id",
                pl.col("away_team").alias("team_id"),
                (pl.col("total") / 2 + pl.col("home_spread") / 2).alias("tt_mkt"),
            ),
        ]
    )
    return long.join(tt, on=["game_id", "team_id"], how="left")


def ot_history() -> dict[str, object]:
    """Counts only: games by length 2019-2024; OT rate by pre-tip |spread| 2022-2024."""
    res: dict[str, Any] = {}
    lens = []
    for path, lo, hi in (
        (MAIN / "data/history/nba_history.duckdb", 2019, 2021),
        (MAIN / "nba.duckdb", 2022, 2024),
    ):
        con = duckdb.connect(str(path), read_only=True)
        try:
            df = con.execute(
                f"""SELECT g.season, s.game_id, s.team_id, SUM(COALESCE(s.minutes,0)) AS tm
                    FROM player_game_stats s JOIN games g USING (game_id)
                    WHERE g.season BETWEEN {lo} AND {hi} AND g.season <= 2024
                    GROUP BY 1,2,3"""
            ).pl()
        finally:
            con.close()
        lens.append(df)
    d = pl.concat(lens)
    gm = d.group_by("season", "game_id").agg(pl.col("tm").max().alias("tm"))
    gm = gm.with_columns(
        ((pl.col("tm") - 240) / 25).round(0).clip(lower_bound=0).cast(pl.Int32).alias("n_ot")
    )
    by = gm.group_by("season", "n_ot").len().sort(["season", "n_ot"])
    res["by_season"] = by.to_dicts()
    tot = gm.group_by("n_ot").len().sort("n_ot")
    n = int(gm.height)
    res["pooled"] = {int(r["n_ot"]): int(r["len"]) for r in tot.iter_rows(named=True)}
    res["n_games"] = n
    sh = {k: v / n for k, v in res["pooled"].items()}
    res["expected_team_minutes"] = round(240 + 25 * sum(k * v for k, v in sh.items()), 2)
    res["share_ot"] = round(1 - sh.get(0, 0.0), 4)
    res["team_minutes_off_grid_games"] = int(
        gm.filter((pl.col("tm") - 240 - 25 * pl.col("n_ot")).abs() > 3).height
    )
    # OT by |spread| from history odds, t60 snapshot, 2022-2024 (season <= 2024 in SQL)
    con = duckdb.connect(str(MAIN / "data/odds/odds_history.duckdb"), read_only=True)
    try:
        sp = con.execute(
            """SELECT season, game_id, median(abs(point)) AS abs_spread FROM odds_history
               WHERE season <= 2024 AND market = 'spreads' AND snapshot_kind = 't60'
               GROUP BY 1,2"""
        ).pl()
    finally:
        con.close()
    j = sp.join(gm.select("game_id", "n_ot"), on="game_id")
    j = j.with_columns(
        pl.when(pl.col("abs_spread") <= 3)
        .then(pl.lit("0-3"))
        .when(pl.col("abs_spread") <= 6)
        .then(pl.lit("3.5-6"))
        .when(pl.col("abs_spread") <= 10)
        .then(pl.lit("6.5-10"))
        .otherwise(pl.lit(">10"))
        .alias("bucket")
    )
    res["ot_by_abs_spread_2022_2024"] = (
        j.group_by("bucket")
        .agg(pl.len().alias("n"), (pl.col("n_ot") > 0).mean().round(4).alias("p_ot"))
        .sort("bucket")
        .to_dicts()
    )
    res["n_games_with_spread"] = int(j.height)
    return res


def main() -> int:
    f, sh, g = load_forecasts()
    out: dict[str, Any] = {}
    pts = f.filter(pl.col("stat") == "pts")
    out["n_games_with_forecast"] = int(pts["game_id"].n_unique())
    out["n_games_season_2026_schedule"] = int(g.height)
    out["partial_team_runs_skipped"] = int(pts["_n_partial_runs_skipped"][0])
    out["missing_team_id_rows"] = int(pts.filter(pl.col("team_id").is_null()).height)
    out["lead_minutes"] = q(
        pts.unique(["game_id", "team_id"])
        .select(((pl.col("tipoff") - pl.col("made_at")).dt.total_seconds() / 60).alias("x"))["x"]
        .to_numpy()
    )
    tm = (
        pts.filter(pl.col("team_id").is_not_null())
        .group_by("game_id", "team_id", "game_date")
        .agg(
            pl.len().alias("n_players"),
            pl.col("proj_minutes").sum().alias("sum_cond"),
            (pl.col("p_play") * pl.col("proj_minutes")).sum().alias("sum_exp"),
            (pl.col("p_play") * pl.col("mean")).sum().alias("pts_exp"),
            pl.col("mean").sum().alias("pts_cond"),
        )
        .with_columns(
            (pl.col("sum_cond") - 240).alias("d_cond"),
            (pl.col("sum_exp") - 240).alias("d_exp"),
        )
    )
    out["n_team_games"] = int(tm.height)
    out["minutes_sum_minus_240_conditional"] = q(tm["d_cond"].to_numpy())
    out["minutes_sum_minus_240_expected"] = q(tm["d_exp"].to_numpy())
    out["minutes_ci_expected_mean"] = game_boot_mean(
        tm["d_exp"].to_numpy(), tm["game_id"].to_numpy()
    )
    out["minutes_ci_conditional_mean"] = game_boot_mean(
        tm["d_cond"].to_numpy(), tm["game_id"].to_numpy()
    )
    byn = []
    for lo, hi, lab in (
        (0, 9, "<=9"),
        (10, 10, "10"),
        (11, 11, "11"),
        (12, 12, "12"),
        (13, 99, ">=13"),
    ):
        s = tm.filter(pl.col("n_players").is_between(lo, hi))
        byn.append(
            {
                "n_players": lab,
                "expected": q(s["d_exp"].to_numpy()),
                "conditional": q(s["d_cond"].to_numpy()),
            }
        )
    out["minutes_by_n_players"] = byn
    since = tm.filter(pl.col("game_date") >= pl.date(2026, 12, 1))
    before = tm.filter(pl.col("game_date") < pl.date(2026, 12, 1))
    out["roster_source_split"] = {
        "before_2026_12_01": {
            "expected": q(before["d_exp"].to_numpy()),
            "n_players_mean": round(float(before["n_players"].to_numpy().mean()), 2),
        },
        "since_2026_12_01": {
            "expected": q(since["d_exp"].to_numpy()),
            "n_players_mean": round(
                float(since["n_players"].to_numpy().mean()) if since.height else float("nan"), 2
            ),
        },
    }
    # P(play) eligibility: what the dropped candidates would add (shadow table, same runs)
    runs = pts.select("run_id").unique()
    drop = sh.join(runs, on="run_id").filter(~pl.col("in_prod_log"))
    out["dropped_candidates_in_used_runs"] = {
        "n_rows": int(drop.height),
        "reasons": drop.group_by("prod_drop_reason").len().to_dicts(),
        "expected_minutes_added_per_team_game": round(
            float((drop["p_play_prod"] * drop["proj_minutes"]).sum()) / max(tm.height, 1), 2
        ),
    }
    # market comparison
    mk = market_totals(g)
    j = tm.join(mk, on=["game_id", "team_id"], how="inner")
    out["n_team_games_with_market"] = int(j.height)
    out["n_games_with_market"] = int(j["game_id"].n_unique())
    j = j.with_columns(
        (pl.col("pts_exp") - pl.col("tt_mkt")).alias("d_pts"),
        (pl.col("pts_exp") * 240 / pl.col("sum_exp") - pl.col("tt_mkt")).alias("d_pts_scaled240"),
        (pl.col("pts_cond") - pl.col("tt_mkt")).alias("d_pts_cond"),
        (pl.col("tt_mkt") - pl.col("tt_direct")).alias("derived_minus_direct"),
    )
    out["pts_sum_minus_market_tt"] = q(j["d_pts"].to_numpy())
    out["pts_sum_minus_market_tt_ci"] = game_boot_mean(
        j["d_pts"].to_numpy(), j["game_id"].to_numpy()
    )
    out["pts_sum_scaled_240_minus_market_tt"] = q(j["d_pts_scaled240"].to_numpy())
    out["pts_sum_scaled_240_ci"] = game_boot_mean(
        j["d_pts_scaled240"].to_numpy(), j["game_id"].to_numpy()
    )
    out["pts_sum_conditional_minus_market_tt"] = q(j["d_pts_cond"].to_numpy())
    dd = j.filter(pl.col("tt_direct").is_not_null())
    out["derived_minus_direct_team_total"] = q(dd["derived_minus_direct"].to_numpy())
    out["corr_ours_vs_market_tt"] = round(float(np.corrcoef(j["pts_exp"], j["tt_mkt"])[0, 1]), 3)
    out["corr_scaled_vs_market_tt"] = round(
        float(np.corrcoef(j["pts_exp"] * 240 / j["sum_exp"], j["tt_mkt"])[0, 1]), 3
    )
    # label-free TEAM_TOTAL_ANCHOR factor on live forecasts and prices (no outcome)
    k = (j["tt_mkt"] / j["pts_exp"]).to_numpy()
    out["anchor_factor_k"] = {
        "n": int(len(k)),
        "sd_unclipped": round(float(np.std(k)), 4),
        "sd_clipped": round(float(np.std(np.clip(k, 0.85, 1.15))), 4),
        "p10": round(float(np.quantile(k, 0.1)), 3),
        "p90": round(float(np.quantile(k, 0.9)), 3),
        "share_clipped": round(float(np.mean((k < 0.85) | (k > 1.15))), 3),
    }
    out["ot_history"] = ot_history()
    OUT.write_text(json.dumps(out, indent=1, default=str))
    print(json.dumps(out, indent=1, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
