"""Script-count EDA follow-up (exploratory, no claim): clustering on expectation-relative features.

Rule: "FOLLOW-UP STEP 0" of docs/reviews/script_count_eda_2026-12-01.md (written before this ran).
Reuses the stages of research/scratch/script_count_eda.py unchanged, with the feature list swapped.
Seasons <= 2024 only; 2025 and 2026 are never read.

    python -m research.scratch.script_count_eda_followup --cache-first <first cache> --cache <new>
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

import duckdb
import polars as pl

from research.scratch import script_count_eda as base

PRIOR_K = 8.0
EDGE_K = 100.0
MIN_TEAM_PRIOR = 3
REL_FEATS = [
    "total_rel", "fav_surprise", "abs_margin_rel", "abs_margin", "pace_rel", "fg3a_rel",
    "ft_rel", "tov_rel", "decided_min", "lead_changes", "n_ot", "garbage_share",
]  # fmt: skip

TEAM_SQL = """
with g as (
  select game_id from games where season <= 2024 and game_id like '002%' and home_pts > 0
), b as (
  select s.game_id, s.team_id, sum(pts)::double as pts, sum(fga)::double as fga,
         sum(fg3a)::double as fg3a, sum(fta)::double as fta, sum(tov)::double as tov
  from player_game_stats s join g using (game_id) group by 1, 2
), p as (
  select p.game_id, p.off_team as team_id, count(*)::double as poss
  from possessions p join g using (game_id) group by 1, 2
)
select b.*, p.poss from b join p using (game_id, team_id)
"""


def team_games(games: pl.DataFrame) -> pl.DataFrame:
    parts = []
    for db in (base.DB_HIST, base.DB_MAIN):
        con = duckdb.connect(str(db), read_only=True)
        df = pl.from_arrow(con.execute(TEAM_SQL).arrow())
        assert isinstance(df, pl.DataFrame)
        con.close()
        parts.append(df)
    tg = pl.concat(parts, how="vertical_relaxed").with_columns(pl.col("team_id").cast(pl.Int64))
    g = games.select(
        "game_id", "season", "game_date", "home_team", "away_team", "n_ot",
        pl.col("home_team").cast(pl.Int64).alias("h"),
        pl.col("away_team").cast(pl.Int64).alias("a"),
    )  # fmt: skip
    tg = tg.join(g, on="game_id", how="inner")
    tg = tg.with_columns(
        is_home=pl.col("team_id") == pl.col("h"),
        opp=pl.when(pl.col("team_id") == pl.col("h")).then(pl.col("a")).otherwise(pl.col("h")),
    )
    opp = tg.select(
        "game_id",
        pl.col("team_id").alias("opp"),
        pl.col("pts").alias("opp_pts"),
        pl.col("fga").alias("opp_fga"),
        pl.col("fg3a").alias("opp_fg3a"),
        pl.col("fta").alias("opp_fta"),
        pl.col("tov").alias("opp_tov"),
        pl.col("poss").alias("opp_poss"),
    )
    tg = tg.join(opp, on=["game_id", "opp"], how="inner")
    mins = 48.0 + 5.0 * pl.col("n_ot")
    return tg.with_columns(
        off=100.0 * pl.col("pts") / pl.col("poss"),
        dfn=100.0 * pl.col("opp_pts") / pl.col("opp_poss"),
        pace=0.5 * (pl.col("poss") + pl.col("opp_poss")) * 48.0 / mins,
        g3=(pl.col("fg3a") + pl.col("opp_fg3a")) / (pl.col("fga") + pl.col("opp_fga")),
        gft=(pl.col("fta") + pl.col("opp_fta")) / (pl.col("fga") + pl.col("opp_fga")),
        gtov=(pl.col("tov") + pl.col("opp_tov")) / (pl.col("poss") + pl.col("opp_poss")),
    )


RATE_COLS = ["off", "dfn", "pace", "g3", "gft", "gtov"]


def asof_expectations(tg: pl.DataFrame) -> pl.DataFrame:
    """Per (game, team): season-to-date means over strictly earlier dates, shrunk to the league's
    season-to-date mean (weight PRIOR_K); plus the league's season-to-date means and home edge."""
    tg = tg.sort("team_id", "season", "game_date", "game_id")
    w = ["team_id", "season"]
    tg = tg.with_columns(
        n_prior=pl.col("off").cum_count().over(w) - 1,
        **{f"cs_{c}": pl.col(c).cum_sum().over(w) - pl.col(c) for c in RATE_COLS},
    )
    # league season-to-date, strictly earlier dates
    day = (
        tg.group_by("season", "game_date")
        .agg(
            pl.len().alias("n"),
            *[pl.col(c).sum().alias(f"s_{c}") for c in RATE_COLS],
            (
                pl.col("off").filter(pl.col("is_home")).sum()
                - pl.col("off").filter(~pl.col("is_home")).sum()
            ).alias("s_edge"),
            pl.col("is_home").sum().alias("n_home"),
        )  # fmt: skip
        .sort("season", "game_date")
    )
    day = day.with_columns(
        L_n=pl.col("n").cum_sum().over("season") - pl.col("n"),
        L_nh=pl.col("n_home").cum_sum().over("season") - pl.col("n_home"),
        L_edge=pl.col("s_edge").cum_sum().over("season") - pl.col("s_edge"),
        **{
            f"L_{c}": pl.col(f"s_{c}").cum_sum().over("season") - pl.col(f"s_{c}")
            for c in RATE_COLS
        },
    ).with_columns(
        **{f"lg_{c}": pl.col(f"L_{c}") / pl.col("L_n") for c in RATE_COLS},
        lg_edge=pl.col("L_edge") / (pl.col("L_nh") + EDGE_K),
    )
    tg = tg.join(
        day.select("season", "game_date", "lg_edge", *[f"lg_{c}" for c in RATE_COLS]),
        on=["season", "game_date"],
    )
    return tg.with_columns(
        **{
            f"e_{c}": (pl.col(f"cs_{c}") + PRIOR_K * pl.col(f"lg_{c}"))
            / (pl.col("n_prior") + PRIOR_K)
            for c in RATE_COLS
        }
    )


def build(cache_first: Path, cache: Path) -> None:
    games = pl.read_parquet(cache_first / "games.parquet")
    tg = asof_expectations(team_games(games))
    e = tg.select(
        "game_id", "team_id", "is_home", "n_prior", "lg_edge",
        *[f"e_{c}" for c in RATE_COLS], *[f"lg_{c}" for c in RATE_COLS],
    )  # fmt: skip
    hh = e.filter(pl.col("is_home")).drop("is_home", "team_id")
    aa = e.filter(~pl.col("is_home")).select(
        "game_id", *[pl.col(c).alias(f"{c}_a") for c in ["n_prior", *[f"e_{x}" for x in RATE_COLS]]]
    )
    x = games.join(hh, on="game_id").join(aa, on="game_id")
    x = x.filter((pl.col("n_prior") >= MIN_TEAM_PRIOR) & (pl.col("n_prior_a") >= MIN_TEAM_PRIOR))
    x = x.with_columns(
        exp_pace=pl.col("e_pace") + pl.col("e_pace_a") - pl.col("lg_pace"),
        ppp_h=pl.col("e_off") + pl.col("e_dfn_a") - pl.col("lg_off") + pl.col("lg_edge") / 2,
        ppp_a=pl.col("e_off_a") + pl.col("e_dfn") - pl.col("lg_off") - pl.col("lg_edge") / 2,
    ).with_columns(
        exp_h=pl.col("exp_pace") * pl.col("ppp_h") / 100.0,
        exp_a=pl.col("exp_pace") * pl.col("ppp_a") / 100.0,
    )
    x = x.with_columns(
        exp_total=pl.col("exp_h") + pl.col("exp_a"),
        exp_margin=pl.col("exp_h") - pl.col("exp_a"),
    ).with_columns(
        total_rel=pl.col("total") - pl.col("exp_total"),
        fav_surprise=(pl.col("margin") - pl.col("exp_margin"))
        * pl.when(pl.col("exp_margin") >= 0).then(1.0).otherwise(-1.0),
        abs_margin_rel=(pl.col("margin") - pl.col("exp_margin")).abs(),
        pace_rel=pl.col("pace") - pl.col("exp_pace"),
        fg3a_rel=pl.col("fg3a_rate") - 0.5 * (pl.col("e_g3") + pl.col("e_g3_a")),
        ft_rel=pl.col("ft_rate") - 0.5 * (pl.col("e_gft") + pl.col("e_gft_a")),
        tov_rel=pl.col("tov_rate") - 0.5 * (pl.col("e_gtov") + pl.col("e_gtov_a")),
    )
    x = x.drop_nulls(REL_FEATS).filter(~pl.any_horizontal([pl.col(f).is_nan() for f in REL_FEATS]))
    assert x.filter(pl.col("season") > 2024).height == 0
    base.log(f"follow-up games kept {x.height} of {games.height}")
    chk = x.group_by("season").agg(
        pl.len(),
        pl.col("total_rel").mean().round(2).alias("total_rel_mean"),
        pl.col("total_rel").std().round(2).alias("total_rel_sd"),
        (pl.col("margin") - pl.col("exp_margin")).std().round(2).alias("margin_rel_sd"),
        pl.corr("exp_total", "total").round(3).alias("corr_exp_total"),
        pl.corr("exp_margin", "margin").round(3).alias("corr_exp_margin"),
    )
    base.log(str(chk.sort("season")))
    x.write_parquet(cache / "games.parquet")
    for f in ("player_games.parquet", "pregame.parquet"):
        shutil.copy(cache_first / f, cache / f)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache-first", type=Path, required=True)
    ap.add_argument("--cache", type=Path, required=True)
    ap.add_argument(
        "--out", type=Path, default=base.ROOT / "reports/script_count_eda_2026-12-01/followup"
    )
    a = ap.parse_args()
    a.cache.mkdir(parents=True, exist_ok=True)
    a.out.mkdir(parents=True, exist_ok=True)
    base.FEATS = REL_FEATS  # the only change to the first run's stages
    build(a.cache_first, a.cache)
    pl.read_parquet(a.cache / "games.parquet").group_by("season").agg(
        pl.len().alias("games"),
        pl.col("exp_total").mean().round(2),
        pl.col("total").mean().round(2),
        pl.corr("exp_total", "total").round(3).alias("corr_total"),
        pl.corr("exp_margin", "margin").round(3).alias("corr_margin"),
    ).sort("season").write_csv(a.out / "expectation_check.csv")
    base.cluster_stage(a.cache, a.out)
    ctx = base.usefulness_stage(a.cache, a.out)
    rec, chosen, info = base.choose(a.out)
    base.log(f"choice: {info}")
    if rec is not None:
        base.pregame_stage(a.cache, a.out, ctx, chosen)
        for lab in chosen:
            base.examples(a.cache, a.out, lab)
    (a.out / "summary.json").write_text(json.dumps(info, indent=1, default=str))


if __name__ == "__main__":
    main()
