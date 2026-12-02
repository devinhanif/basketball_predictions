"""Part B of docs/reviews/minutes_alignment_2026-12-02.md.

Where the minutes error sits. EXPLORATORY, season 2023 only. Classes were fixed in the note
(sha256 d7e23590..., 13:07 CST) before this file computed anything. Reads `nba.duckdb` read-only
with `season <= 2023` in every SQL statement (2022 is history only; 2024, 2025 and 2026 are
never loaded). The schedule is read with `max_season=2023`.

Forecast: production's minutes hurdle (build_minutes_features(use_game_context=False) +
predict_minutes) rebuilt for every as-of roster row from the player's own previous 150 box rows
(an inclusive-window state as of his last game, joined backward strictly before tonight), so
tonight's box membership is never used. Equivalence check: on rows that are in tonight's box the
rebuilt p and mu must equal the production call (reported as the max absolute difference).

Run: PYTHONPATH=<worktree> python research/scratch/minutes_align_part_b.py
"""

from __future__ import annotations

import json
import sys
from datetime import timedelta
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import polars as pl

MAIN = Path("/Users/devin/Downloads/nba-prediction")
OUT = Path(__file__).with_name("minutes_align_part_b.json")
SEASON = 2023
LOOKBACK = 150
ROSTER_N = 10
LEAD = timedelta(minutes=60)
REPS = 1000


def fnum(x: Any) -> float:
    """float() for polars scalars (typed Any)."""
    return float(x)


_STATE_SQL = """
WITH per_player AS (
    SELECT pgs.game_id, pgs.player_id, pgs.team_id, g.game_date, g.season, pgs.minutes,
           CASE WHEN pgs.minutes > 0 THEN 1.0 ELSE 0.0 END AS played,
           CASE WHEN pgs.starter THEN 1.0 ELSE 0.0 END AS started
    FROM player_game_stats pgs JOIN games g USING (game_id)
)
SELECT game_id, player_id, game_date,
    COUNT(*) OVER w AS games_played_prior,
    COALESCE(SUM(played) OVER w, 0.0) AS n_played_prior,
    AVG(played) OVER w AS play_rate_prior,
    AVG(CASE WHEN played = 1.0 THEN minutes END) OVER w AS avg_minutes_given_played_prior,
    STDDEV_SAMP(CASE WHEN played = 1.0 THEN minutes END) OVER w AS std_minutes_given_played_prior,
    AVG(started) OVER w AS starter_rate_prior
FROM per_player
WINDOW w AS (
    PARTITION BY player_id ORDER BY game_date, game_id
    ROWS BETWEEN {pre} PRECEDING AND CURRENT ROW
)
"""


def boot(
    num: np.ndarray, den: np.ndarray | None, g: np.ndarray, seed: int = 11
) -> tuple[float, float, float]:
    """Ratio sum(num)/sum(den) (den None -> count) with a game-clustered percentile bootstrap."""
    ug, inv = np.unique(g, return_inverse=True)
    sn = np.bincount(inv, weights=num, minlength=len(ug))
    sd = np.bincount(inv, weights=(np.ones_like(num) if den is None else den), minlength=len(ug))
    rng = np.random.default_rng(seed)
    est = sn.sum() / sd.sum()
    bs = np.empty(REPS)
    for i in range(REPS):
        idx = rng.integers(0, len(ug), len(ug))
        bs[i] = sn[idx].sum() / sd[idx].sum()
    return (
        round(fnum(est), 4),
        round(fnum(np.quantile(bs, 0.025)), 4),
        round(fnum(np.quantile(bs, 0.975)), 4),
    )


def load() -> dict[str, pl.DataFrame]:
    con = duckdb.connect(str(MAIN / "nba.duckdb"), read_only=True)
    try:
        games = con.execute(
            "SELECT game_id, game_date, season, home_team, away_team FROM games "
            f"WHERE season <= {SEASON}"
        ).pl()
        box = con.execute(
            f"""SELECT s.game_id, s.player_id, s.team_id, s.minutes, s.starter
                FROM player_game_stats s JOIN games g USING (game_id) WHERE g.season <= {SEASON}"""
        ).pl()
        avail = con.execute(
            f"""SELECT a.game_id, a.player_id, a.status, a.as_of FROM player_availability a
                JOIN games g USING (game_id)
                WHERE g.season <= {SEASON} AND a.source = 'nba_official_report'"""
        ).pl()
    finally:
        con.close()
    return {"games": games, "box": box, "avail": avail}


def minutes_forecast(
    games: pl.DataFrame, box: pl.DataFrame
) -> tuple[pl.DataFrame, pl.DataFrame, float]:
    from nba.props.minutes import build_minutes_features, predict_minutes

    sc = duckdb.connect(":memory:")
    sc.register("_g", games)
    sc.execute("CREATE TABLE games AS SELECT * FROM _g")
    sc.register("_b", box)
    sc.execute("CREATE TABLE player_game_stats AS SELECT * FROM _b")
    prod = build_minutes_features(sc, lookback_games=LOOKBACK, use_game_context=False)
    d = predict_minutes(prod)
    prod = prod.select("game_id", "player_id", "game_date").with_columns(
        pl.Series("p_prod", [x.p_play for x in d]), pl.Series("mu_prod", [x.mu for x in d])
    )
    state = sc.execute(_STATE_SQL.format(pre=LOOKBACK - 1)).pl()
    sc.close()
    st = state.with_columns(pl.col("player_id").cast(pl.Int64))
    return prod, st, 0.0


def predict_state(rows: pl.DataFrame) -> pl.DataFrame:
    from nba.props.minutes import predict_minutes

    d = predict_minutes(rows)
    return rows.with_columns(
        pl.Series("p", [x.p_play for x in d]), pl.Series("mu", [x.mu for x in d])
    )


def main() -> int:
    from nba.features.game_tipoff import build_game_tipoff

    w = load()
    games, box, avail = w["games"], w["box"], w["avail"]
    box = box.with_columns(
        pl.col("minutes").fill_null(0.0).cast(pl.Float64),
        pl.col("starter").fill_null(False),
        pl.col("player_id").cast(pl.Int64),
        pl.col("team_id").cast(pl.Int64),
    )
    out: dict[str, Any] = {}
    prod, state, _ = minutes_forecast(games, box)
    # team-game index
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
        .with_columns(
            (
                (pl.col("game_date") - pl.col("game_date").shift(1).over("team_id")).dt.total_days()
                == 1
            )
            .fill_null(False)
            .alias("b2b")
        )
    )
    app = box.filter(pl.col("minutes") > 0).join(
        tg.select("game_id", "team_id", "_k"), on=["game_id", "team_id"]
    )
    exp = (
        app.with_columns(pl.int_ranges(pl.col("_k") + 1, pl.col("_k") + ROSTER_N + 1).alias("_t"))
        .explode("_t")
        .group_by("team_id", "_t", "player_id")
        .agg(
            pl.len().alias("apps"),
            pl.col("minutes").mean().alias("mean_min"),
            pl.col("starter").cast(pl.Int64).sum().alias("starts"),
            pl.col("_k").max().alias("last_k"),
        )
    )
    ros = tg.join(exp, left_on=["team_id", "_k"], right_on=["team_id", "_t"], how="inner")
    ros = ros.filter(pl.col("season") == SEASON).with_columns(
        (pl.col("_k") - pl.col("last_k") - 1).alias("gap")
    )
    # real tips and T-60 report status
    tips = build_game_tipoff(schedule_dir=MAIN / "data/schedule", max_season=SEASON)
    g23 = games.filter(pl.col("season") == SEASON).join(
        tips.select("game_id", "tip_et"), on="game_id", how="left"
    )
    out["n_games"] = int(g23.height)
    out["n_games_proxy_tip"] = int(g23.filter(pl.col("tip_et").is_null()).height)
    g23 = g23.with_columns(
        pl.coalesce(
            pl.col("tip_et"), pl.col("game_date").cast(pl.Datetime("us")) + pl.duration(hours=19)
        ).alias("tip")
    )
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
    ros = ros.join(av, on=["game_id", "player_id"], how="left").with_columns(
        pl.col("status").fill_null("not listed")
    )
    # K1 usual starters out/doubtful
    ros = ros.with_columns((pl.col("starts") >= 7).alias("usual_starter"))
    k1 = ros.group_by("game_id", "team_id").agg(
        (pl.col("usual_starter") & pl.col("status").is_in(["out", "doubtful"]))
        .sum()
        .alias("n_starters_out")
    )
    ros = ros.join(k1, on=["game_id", "team_id"])
    n_out_removed = int(ros.filter(pl.col("status") == "out").height)
    ros = ros.filter(pl.col("status") != "out")
    out["n_roster_rows_out_removed"] = n_out_removed
    # K4 new team: earlier appearances with this team and with any other team
    # (strictly before tonight)
    hist = app.join(tg.select("game_id", "team_id", "game_date"), on=["game_id", "team_id"]).select(
        "player_id", "team_id", "game_date"
    )
    ros = ros.with_columns(pl.col("player_id").cast(pl.Int64))
    same = (
        ros.select("game_id", "team_id", "player_id", "game_date")
        .join(hist.rename({"game_date": "hd"}), on=["player_id", "team_id"], how="left")
        .filter(pl.col("hd") < pl.col("game_date"))
        .group_by("game_id", "team_id", "player_id")
        .agg(pl.len().alias("apps_team"))
    )
    other = (
        ros.select("game_id", "team_id", "player_id", "game_date")
        .join(hist.rename({"game_date": "hd", "team_id": "ht"}), on="player_id", how="left")
        .filter((pl.col("hd") < pl.col("game_date")) & (pl.col("ht") != pl.col("team_id")))
        .group_by("game_id", "team_id", "player_id")
        .agg(pl.len().alias("apps_other"))
    )
    ros = (
        ros.join(same, on=["game_id", "team_id", "player_id"], how="left")
        .join(other, on=["game_id", "team_id", "player_id"], how="left")
        .with_columns(pl.col("apps_team").fill_null(0), pl.col("apps_other").fill_null(0))
        .with_columns(
            ((pl.col("apps_team") < 5) & (pl.col("apps_other") > 0)).alias("new_team"),
            (pl.col("gap") >= 3).alias("returning"),
            pl.when(pl.col("starts") >= 7)
            .then(pl.lit("starter"))
            .when((pl.col("apps") >= 5) & (pl.col("mean_min") >= 15))
            .then(pl.lit("rotation"))
            .otherwise(pl.lit("fringe"))
            .alias("role"),
            pl.when(pl.col("n_starters_out") >= 2)
            .then(pl.lit("2+"))
            .otherwise(pl.col("n_starters_out").cast(pl.Utf8))
            .alias("k1"),
        )
    )
    # forecast: inclusive state as of the player's last box row strictly before tonight
    st = state.sort("game_date").rename({"game_date": "sd"})
    ros = ros.sort("game_date").join_asof(
        st.drop("game_id"),
        left_on="game_date",
        right_on="sd",
        by="player_id",
        strategy="backward",
        allow_exact_matches=False,
    )
    out["roster_rows_without_state"] = int(ros.filter(pl.col("sd").is_null()).height)
    ros = predict_state(ros)
    # equivalence on rows in tonight's box: rebuilt (p, mu) vs production call
    eq = ros.join(
        prod.with_columns(pl.col("player_id").cast(pl.Int64)),
        on=["game_id", "player_id"],
        how="inner",
    )
    out["equivalence_rows"] = int(eq.height)
    out["equivalence_max_abs_diff_p"] = fnum((eq["p"] - eq["p_prod"]).abs().max())
    out["equivalence_max_abs_diff_mu"] = fnum((eq["mu"] - eq["mu_prod"]).abs().max())
    # targets
    y = box.select("game_id", "team_id", "player_id", pl.col("minutes").alias("y"))
    tmin = y.group_by("game_id", "team_id").agg(pl.col("y").sum().alias("T"))
    ros = (
        ros.join(y, on=["game_id", "team_id", "player_id"], how="left")
        .with_columns(pl.col("y").fill_null(0.0))
        .join(tmin, on=["game_id", "team_id"], how="left")
        .with_columns(
            (pl.col("p") * pl.col("mu")).alias("e"),
            (pl.col("y") > 0).cast(pl.Float64).alias("played"),
            (((pl.col("T") - 240) / 25).round(0).clip(lower_bound=0)).alias("n_ot"),
        )
        .with_columns((240 + 25 * pl.col("n_ot")).alias("L"))
    )
    out["n_roster_rows"] = int(ros.height)
    out["n_team_games"] = int(ros.select("game_id", "team_id").unique().height)
    # off-roster players who played
    off = (
        y.join(games.filter(pl.col("season") == SEASON).select("game_id"), on="game_id")
        .filter(pl.col("y") > 0)
        .join(
            ros.select("game_id", "team_id", "player_id"),
            on=["game_id", "team_id", "player_id"],
            how="anti",
        )
    )
    out["off_roster_played_rows"] = int(off.height)
    out["off_roster_minutes_per_team_game"] = round(fnum(off["y"].sum()) / out["n_team_games"], 2)
    tot_played_min = fnum(ros["y"].sum()) + fnum(off["y"].sum())
    out["off_roster_share_of_played_minutes"] = round(fnum(off["y"].sum()) / tot_played_min, 4)

    gid = ros["game_id"].to_numpy()
    # 1. play miss (Brier) and 2. conditional minutes error, by class
    pl_ = ros.filter(pl.col("played") > 0).with_columns(
        (pl.col("mu") - pl.col("y")).alias("err"),
        (pl.col("mu") - pl.col("y") * 240 / pl.col("L")).alias("err_len"),
    )
    sse_total = fnum((pl_["err"] ** 2).sum())
    out["played_rows"] = int(pl_.height)
    out["overall"] = {
        "bias_mu_minus_y": boot(pl_["err"].to_numpy(), None, pl_["game_id"].to_numpy()),
        "mae": boot(pl_["err"].abs().to_numpy(), None, pl_["game_id"].to_numpy()),
        "rmse_sq": boot((pl_["err"] ** 2).to_numpy(), None, pl_["game_id"].to_numpy()),
        "brier_play": boot(((ros["p"] - ros["played"]) ** 2).to_numpy(), None, gid),
        "play_rate": round(fnum(ros["played"].mean()), 4),
        "mean_p": round(fnum(ros["p"].mean()), 4),
    }
    # 3. game length (HINDSIGHT)
    sse_len = fnum((pl_["err_len"] ** 2).sum())
    out["game_length_hindsight"] = {
        "sse_reduction_share": boot(
            ((pl_["err"] ** 2) - (pl_["err_len"] ** 2)).to_numpy(),
            (pl_["err"] ** 2).to_numpy(),
            pl_["game_id"].to_numpy(),
        ),
        "rows_in_ot_games": int(pl_.filter(pl.col("n_ot") > 0).height),
        "sse_total": round(sse_total, 0),
        "sse_after": round(sse_len, 0),
    }
    classes = {
        "k1_starters_out": "k1",
        "k2_returning": "returning",
        "k3_b2b": "b2b",
        "k4_new_team": "new_team",
        "k5_status": "status",
        "k6_role": "role",
    }
    by: dict[str, list[dict[str, object]]] = {}
    for name, col in classes.items():
        rows = []
        for val in sorted(ros[col].unique().to_list(), key=str):
            s_all = ros.filter(pl.col(col) == val)
            s = pl_.filter(pl.col(col) == val)
            if s.height == 0:
                continue
            rows.append(
                {
                    "value": str(val),
                    "n_rows": int(s_all.height),
                    "n_played": int(s.height),
                    "n_games": int(s_all["game_id"].n_unique()),
                    "play_rate": round(fnum(s_all["played"].mean()), 3),
                    "mean_p": round(fnum(s_all["p"].mean()), 3),
                    "brier": boot(
                        ((s_all["p"] - s_all["played"]) ** 2).to_numpy(),
                        None,
                        s_all["game_id"].to_numpy(),
                    ),
                    "bias": boot(s["err"].to_numpy(), None, s["game_id"].to_numpy()),
                    "mae": boot(s["err"].abs().to_numpy(), None, s["game_id"].to_numpy()),
                    "share_sse": boot(
                        np.where(pl_[col].to_numpy() == val, (pl_["err"] ** 2).to_numpy(), 0.0),
                        (pl_["err"] ** 2).to_numpy(),
                        pl_["game_id"].to_numpy(),
                    ),
                    "share_rows_played": round(s.height / pl_.height, 4),
                }
            )
        by[name] = rows
    out["by_class"] = by
    # 4. who vs how much (expected minutes, roster + off-roster with e = 0)
    team = ros.group_by("game_id", "team_id").agg(
        pl.col("e").sum().alias("S"), pl.col("T").first(), pl.col("L").first()
    )
    allr = pl.concat(
        [
            ros.select("game_id", "team_id", "player_id", "e", "y"),
            off.select("game_id", "team_id", "player_id", pl.lit(0.0).alias("e"), "y"),
        ]
    ).join(team, on=["game_id", "team_id"], how="left")
    allr = allr.with_columns(
        (pl.col("e") * pl.col("T") / pl.col("S")).alias("e_hind"),
        (pl.col("e") * 240 / pl.col("S")).alias("e_240"),
        (pl.col("e") * 241.5 / pl.col("S")).alias("e_2415"),
    )
    g2 = allr["game_id"].to_numpy()
    base = ((allr["e"] - allr["y"]) ** 2).to_numpy()
    wvh = {}
    for c in ("e_hind", "e_240", "e_2415"):
        sq = ((allr[c] - allr["y"]) ** 2).to_numpy()
        wvh[c] = {"sse_ratio_after_over_before": boot(sq, base, g2)}
    out["who_vs_how_much"] = wvh
    out["team_sum_e_minus_T"] = {
        "mean": round(fnum((team["S"] - team["T"]).mean()), 2),
        "p10": round(fnum((team["S"] - team["T"]).quantile(0.1)), 2),
        "p90": round(fnum((team["S"] - team["T"]).quantile(0.9)), 2),
        "mean_S_minus_240": round(fnum((team["S"] - 240).mean()), 2),
        "n": int(team.height),
    }
    # how much of the expected-minutes SSE sits in roster DNPs vs played vs off-roster
    parts = {
        "roster_dnp": fnum(((ros.filter(pl.col("played") == 0)["e"]) ** 2).sum()),
        "roster_played": fnum(
            (
                (ros.filter(pl.col("played") > 0)["e"] - ros.filter(pl.col("played") > 0)["y"]) ** 2
            ).sum()
        ),
        "off_roster": fnum((off["y"] ** 2).sum()),
    }
    tot = sum(parts.values())
    out["expected_minutes_sse_parts"] = {k: round(v / tot, 4) for k, v in parts.items()}
    OUT.write_text(json.dumps(out, indent=1, default=str))
    print(json.dumps(out, indent=1, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
