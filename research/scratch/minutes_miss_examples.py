"""Minutes misses by type (docs/reviews/minutes_miss_examples_2026-12-02.md). HINDSIGHT.

Season 2023 only. Rules are in section 1 of the note (written before any example was picked).
Roster frame rebuilt exactly as `minutes_align_part_b.main` builds `ros` (same loaders, same joins).
Every SQL statement filters `season <= 2023`; the OOF parquet scan pushes `season <= 2023` down.

Run: PYTHONPATH=<worktree> python research/scratch/minutes_miss_examples.py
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
from minutes_align_part_b import (  # noqa: E402
    MAIN,
    ROSTER_N,
    SEASON,
    load,
    minutes_forecast,
    predict_state,
)
from slump_measurement import OOF  # noqa: E402

OUT = Path(__file__).with_name("minutes_miss_examples.json")


def roster_frame() -> pl.DataFrame:
    from nba.features.game_tipoff import build_game_tipoff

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
        pl.col("status").fill_null("not listed"), (pl.col("starts") >= 7).alias("usual_starter")
    )
    k1 = ros.group_by("game_id", "team_id").agg(
        (pl.col("usual_starter") & pl.col("status").is_in(["out", "doubtful"]))
        .sum()
        .alias("n_starters_out")
    )
    ros = ros.join(k1, on=["game_id", "team_id"]).filter(pl.col("status") != "out")
    hist = app.join(tg.select("game_id", "team_id", "game_date"), on=["game_id", "team_id"]).select(
        "player_id", "team_id", "game_date"
    )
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
        )
    )
    st = state.sort("game_date").rename({"game_date": "sd"})
    ros = ros.sort("game_date").join_asof(
        st.drop("game_id"),
        left_on="game_date",
        right_on="sd",
        by="player_id",
        strategy="backward",
        allow_exact_matches=False,
    )
    ros = predict_state(ros.filter(pl.col("sd").is_not_null()))
    # rule adjustment (stated in the note): drop roster rows of a player who has a box row for
    # ANOTHER team dated after his last appearance for this team and on or before tonight
    # (traded or waived and signed: the last-10-team-games roster still lists him here).
    here = (
        ros.select("game_id", "team_id", "player_id", "game_date")
        .join(hist.rename({"game_date": "hd"}), on=["player_id", "team_id"], how="left")
        .filter(pl.col("hd") < pl.col("game_date"))
        .group_by("game_id", "team_id", "player_id")
        .agg(pl.col("hd").max().alias("last_here"))
    )
    allbox = box.join(games.select("game_id", "game_date"), on="game_id").select(
        "player_id", pl.col("team_id").alias("ot"), pl.col("game_date").alias("od")
    )
    moved = (
        ros.select("game_id", "team_id", "player_id", "game_date")
        .join(here, on=["game_id", "team_id", "player_id"], how="left")
        .join(allbox, on="player_id")
        .filter(
            (pl.col("ot") != pl.col("team_id"))
            & (pl.col("od") > pl.col("last_here").fill_null(pl.date(1900, 1, 1)))
            & (pl.col("od") <= pl.col("game_date"))
        )
        .select("game_id", "team_id", "player_id")
        .unique()
    )
    ros = ros.join(moved, on=["game_id", "team_id", "player_id"], how="anti")
    y = box.select("game_id", "team_id", "player_id", pl.col("minutes").alias("y"))
    tmin = y.group_by("game_id", "team_id").agg(pl.col("y").sum().alias("T"))
    ros = (
        ros.join(y, on=["game_id", "team_id", "player_id"], how="left")
        .with_columns(pl.col("y").fill_null(0.0))
        .join(tmin, on=["game_id", "team_id"], how="left")
        .with_columns(
            (pl.col("p") * pl.col("mu")).alias("e"),
            (((pl.col("T") - 240) / 25).round(0).clip(lower_bound=0)).alias("n_ot"),
        )
    )
    # new-role runs from the player's played sequence (all seasons <= 2023, strictly earlier rows)
    pseq = (
        app.join(tg.select("game_id", "team_id", "game_date"), on=["game_id", "team_id"])
        .sort(["player_id", "game_date", "game_id"])
        .with_columns(pl.col("starter").cast(pl.Int64).alias("s"))
        .with_columns(
            (pl.col("s") != pl.col("s").shift(1).over("player_id"))
            .fill_null(True)
            .cast(pl.Int64)
            .cum_sum()
            .over("player_id")
            .alias("_run")
        )
        .with_columns(
            pl.int_range(1, pl.len() + 1).over(["player_id", "_run"]).alias("run_len"),
            pl.col("s").rolling_sum(15, min_samples=15).shift(1).over("player_id").alias("st15"),
        )
        .with_columns(
            (
                (pl.col("s") == 1)
                & (pl.col("run_len") <= 5)
                & ((pl.col("st15") - (pl.col("run_len") - 1)) <= 2)
            ).alias("new_starter"),
            (
                (pl.col("s") == 0)
                & (pl.col("run_len") <= 5)
                & (pl.col("st15") >= 15 - (pl.col("run_len") - 1) - 2)
            ).alias("lost_job"),
        )
        .select("game_id", "player_id", "new_starter", "lost_job", "starter")
    )
    ros = ros.join(pseq, on=["game_id", "player_id"], how="left").with_columns(
        pl.col("new_starter").fill_null(False), pl.col("lost_job").fill_null(False)
    )
    out: pl.DataFrame = ros
    return out


def extras() -> tuple[pl.DataFrame, pl.DataFrame, pl.DataFrame]:
    con = duckdb.connect(str(MAIN / "nba.duckdb"), read_only=True)
    try:
        bx = con.execute(
            f"""SELECT s.game_id, s.player_id, s.team_id, s.pts, s.pf FROM player_game_stats s
                JOIN games g USING (game_id) WHERE g.season <= {SEASON} AND g.season = {SEASON}"""
        ).pl()
        last = con.execute(
            f"""SELECT st.game_id, p AS player_id, max(st.period) AS last_period
                FROM (SELECT game_id, period, unnest(players) AS p FROM stints) st
                JOIN games g USING (game_id) WHERE g.season <= {SEASON} AND g.season = {SEASON}
                GROUP BY 1, 2"""
        ).pl()
        gm = con.execute(
            f"SELECT game_id, game_date, home_team, away_team FROM games WHERE season <= {SEASON}"
            f" AND season = {SEASON}"
        ).pl()
    finally:
        con.close()
    return bx, last, gm


def boot_mean(x: np.ndarray, pid: np.ndarray) -> list[float]:
    ug, inv = np.unique(pid, return_inverse=True)
    s = np.bincount(inv, weights=x, minlength=len(ug))
    n = np.bincount(inv, minlength=len(ug)).astype(float)
    rng = np.random.default_rng(3)
    bs = []
    for _ in range(1000):
        ix = rng.integers(0, len(ug), len(ug))
        bs.append(s[ix].sum() / n[ix].sum())
    return [round(float(np.quantile(bs, 0.025)), 2), round(float(np.quantile(bs, 0.975)), 2)]


def main() -> int:
    ros = roster_frame()
    bx, last, gm = extras()
    bx = bx.with_columns(pl.col("player_id").cast(pl.Int64), pl.col("team_id").cast(pl.Int64))
    tp = bx.group_by("game_id", "team_id").agg(pl.col("pts").sum().alias("tp"))
    op = tp.rename({"team_id": "opp", "tp": "op"})
    mg = (
        tp.join(op, on="game_id")
        .filter(pl.col("opp") != pl.col("team_id"))
        .select("game_id", "team_id", (pl.col("tp") - pl.col("op")).alias("margin"))
    )
    oof = (
        pl.scan_parquet(OOF)
        .filter(pl.col("season") <= SEASON)
        .filter((pl.col("season") == SEASON) & (pl.col("target") == "pts"))
        .select(
            "game_id",
            pl.col("player_id").cast(pl.Int64),
            pl.col("q_grid").list.get(9).alias("q50_pts"),
        )
        .collect()
    )
    d = (
        ros.join(
            bx.select("game_id", "player_id", "pts", "pf"), on=["game_id", "player_id"], how="left"
        )
        .join(mg, on=["game_id", "team_id"], how="left")
        .join(
            last.with_columns(pl.col("player_id").cast(pl.Int64)),
            on=["game_id", "player_id"],
            how="left",
        )
        .join(oof, on=["game_id", "player_id"], how="left")
        .join(gm.select("game_id", "home_team", "away_team"), on="game_id", how="left")
        .with_columns(
            (pl.col("y") - pl.col("e")).alias("miss"),
            (pl.col("y") > 0).alias("played"),
            pl.col("margin").abs().alias("am"),
        )
    )
    played, us = pl.col("played"), pl.col("usual_starter")
    types: dict[str, pl.Expr] = {
        "1a_late_scratch_untagged": (pl.col("p") >= 0.6)
        & ~played
        & (pl.col("status") == "not listed"),
        "1b_late_scratch_q_or_better": (pl.col("p") >= 0.6)
        & ~played
        & pl.col("status").is_in(["questionable", "probable", "available"]),
        "12_doubtful_dnp": (pl.col("status") == "doubtful") & ~played,
        "2a_return_dnp": pl.col("returning") & ~played,
        "2b_return_limit": pl.col("returning") & played & (pl.col("y") <= pl.col("mu") - 8),
        "3_fringe_phantom": (pl.col("role") == "fringe") & (pl.col("e") >= 5) & (pl.col("y") < 3),
        "3r_fringe_phantom_regular": (pl.col("role") == "fringe")
        & (pl.col("apps") >= 5)
        & (pl.col("e") >= 5)
        & (pl.col("y") < 3),
        "4_shorthanded_starter": (pl.col("n_starters_out") >= 2)
        & us
        & played
        & (pl.col("y") >= pl.col("mu") + 6),
        "5a_new_starter": pl.col("new_starter") & (pl.col("miss") > 0),
        "5b_lost_job": pl.col("lost_job") & (pl.col("miss") < 0),
        "6_new_team": pl.col("new_team"),
        "7_blowout": (pl.col("am") >= 20)
        & ((us & (pl.col("miss") < 0)) | ((pl.col("role") == "fringe") & (pl.col("miss") > 0))),
        "8_overtime": (pl.col("n_ot") >= 1) & played & (pl.col("miss") > 0),
        "9_fouls_or_exit": us
        & played
        & (pl.col("y") <= pl.col("mu") - 8)
        & ((pl.col("pf") >= 5) | ((pl.col("last_period") <= 3) & (pl.col("am") < 20))),
        "10_b2b_rest": pl.col("b2b") & us & ~played & (pl.col("status") == "not listed"),
    }
    d = d.with_columns(*[e.fill_null(False).alias(k) for k, e in types.items()])
    anyt = pl.any_horizontal(*[pl.col(k) for k in types])
    d = d.with_columns(((pl.col("miss").abs() >= 10) & ~anyt).alias("11_unexplained"))
    sse = float((d["miss"] ** 2).sum())
    ng = d["game_id"].n_unique()
    from nba_api.stats.static import players, teams

    names = {int(p["id"]): p["full_name"] for p in players.get_players()}
    abbr = {int(t["id"]): t["abbreviation"] for t in teams.get_teams()}
    out: dict[str, Any] = {
        "rows": d.height,
        "games": ng,
        "sse": round(sse, 1),
        "rmse": round(float(np.sqrt(sse / d.height)), 3),
        "large_miss_rows": int((d["miss"].abs() >= 10).sum()),
        "large_miss_sse_share": round(
            float((d.filter(pl.col("miss").abs() >= 10)["miss"] ** 2).sum()) / sse, 4
        ),
        "types": {},
    }
    for k in [*types, "11_unexplained"]:
        t = d.filter(pl.col(k))
        if t.height == 0:
            out["types"][k] = {"rows": 0}
            continue
        pool = t.filter(pl.col("e") >= 5) if k.startswith("3") else t.filter(pl.col("mu") >= 15)
        ex = pool.with_columns(pl.col("miss").abs().alias("_a")).sort("_a", descending=True).head(3)
        out["types"][k] = {
            "rows": t.height,
            "games": t["game_id"].n_unique(),
            "share_rows": round(t.height / d.height, 4),
            "share_sse": round(float((t["miss"] ** 2).sum()) / sse, 4),
            "mean_miss": round(float(t["miss"].to_numpy().mean()), 2),
            "ci": boot_mean(t["miss"].to_numpy(), t["player_id"].to_numpy()),
            "status_counts": dict(t["status"].value_counts().iter_rows())
            if k.startswith("1")
            else None,
            "examples": [
                {
                    "date": str(r["game_date"]),
                    "game": f"{abbr.get(int(r['away_team']))} at {abbr.get(int(r['home_team']))}",
                    "team": abbr.get(int(r["team_id"]), r["team_id"]),
                    "player": names.get(int(r["player_id"]), str(r["player_id"])),
                    "mu": round(r["mu"], 1),
                    "p": round(r["p"], 2),
                    "e": round(r["e"], 1),
                    "y": round(r["y"], 1),
                    "status_t60": r["status"],
                    "started": r["starter"],
                    "pf": r["pf"],
                    "margin": r["margin"],
                    "n_ot": r["n_ot"],
                    "last_period": r["last_period"],
                    "gap": r["gap"],
                    "starters_out": r["n_starters_out"],
                    "q50_pts": None if r["q50_pts"] is None else round(r["q50_pts"], 1),
                    "pts": r["pts"],
                }
                for r in ex.iter_rows(named=True)
            ],
        }
    OUT.write_text(json.dumps(out, indent=1, default=str))
    print(json.dumps(out, indent=1, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
