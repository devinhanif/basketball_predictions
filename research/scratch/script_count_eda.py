"""Script-count EDA (exploratory, no claim): how many ways does a game play out, and do the app's
four game scripts separate player outcomes enough? Rule and criteria: STEP 0 of
docs/reviews/script_count_eda_2026-12-01.md (written before this ran).

Seasons <= 2024 only. Season 2025 (holdout) and 2026 (GAME_SCRIPTS_FORWARD window) are never read.
Reads a read-only backup copy of nba.duckdb, never the live file.

    python research/scratch/script_count_eda.py --stage all

Stages cache to --cache (scratch, not the repo); small tables go to --out.
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import polars as pl
from numpy.typing import NDArray
from sklearn.cluster import KMeans
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import adjusted_rand_score
from sklearn.mixture import GaussianMixture

from nba.parlay.game_model import GameModelParams, asof_total_features

ROOT = Path(__file__).resolve().parents[2]
DB_MAIN = ROOT / "data/backups/nba_20261201.duckdb"
DB_HIST = ROOT / "data/history/nba_history.duckdb"
DB_ODDS = ROOT / "data/odds/odds_history.duckdb"
ELO_OOF = ROOT / "data/injury_elo_v2/oof_predictions.parquet"
JOINT = ROOT / "data/parlay/joint_model.json"

SEED = 20261201
KS = list(range(2, 13))
SELECT = list(range(2013, 2024))
SHIFT_SEASONS = [2022, 2023]
JUDGE = 2024
STATS = ["pts", "reb", "ast", "fg3m"]
FEATS = [
    "pace", "total", "abs_margin", "decided_min", "lead_changes", "max_lead",
    "fg3a_rate", "ft_rate", "tov_rate", "n_ot", "garbage_share", "bench_share",
]  # fmt: skip
B_STAB = 20
B_CI = 2000
STABLE_ARI = 0.70
U_TIE = 0.002
U_FLOOR = 0.005
CELL_PG_MIN = 2000
CELL_GAMES_MIN = 100

Arr = NDArray[np.float64]


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


# ---------------------------------------------------------------- stage 1: frames

GAME_SQL = """
with g as (
  select game_id, game_date, season, home_team, away_team, home_pts, away_pts
  from games where season <= 2024 and game_id like '002%' and home_pts > 0 and away_pts > 0
), p as (
  select p.game_id, p.poss_idx, p.period, p.clock_start, p.clock_end,
         case when p.off_team = g.home_team then coalesce(p.pts, 0)
              else -coalesce(p.pts, 0) end as hp
  from possessions p join g using (game_id)
), q as (
  select *,
    sum(hp) over (partition by game_id order by poss_idx rows unbounded preceding) as m_after,
    coalesce(sum(hp) over (partition by game_id order by poss_idx
             rows between unbounded preceding and 1 preceding), 0) as m_before,
    case when period <= 4 then (period - 1) * 720 + (720 - clock_end)
         else 2880 + (period - 5) * 300 + (300 - clock_end) end as t_end,
    greatest(clock_start - clock_end, 0) as dur
  from p
), lc as (
  select game_id, sum(case when s <> ps then 1 else 0 end) as lead_changes from (
    select game_id, sign(m_after) as s,
           lag(sign(m_after)) over (partition by game_id order by poss_idx) as ps
    from q where m_after <> 0) group by 1
), agg as (
  select game_id, count(*) as n_poss, max(period) as maxp, max(abs(m_after)) as max_lead,
         arg_max(m_after, poss_idx) as path_final,
         max(case when abs(m_after) <= 5 then t_end end) / 60.0 as decided_min,
         sum(case when period = 4 and abs(m_before) >= 20 then dur else 0 end) / 2880.0
           as garbage_share
  from q group by 1
), bx as (
  select s.game_id, sum(fga)::double as fga, sum(fg3a)::double as fg3a, sum(fta)::double as fta,
         sum(tov)::double as tov,
         sum(minutes)::double as mins,
         sum(case when not starter then minutes else 0 end)::double as bench_mins,
         count(*) as n_rows
  from player_game_stats s join g using (game_id) group by 1
)
select g.*, agg.n_poss, agg.maxp, agg.max_lead, agg.path_final, agg.decided_min, agg.garbage_share,
       coalesce(lc.lead_changes, 0) as lead_changes, bx.fga, bx.fg3a, bx.fta, bx.tov, bx.mins,
       bx.bench_mins, {bubble} as bubble
from g join agg using (game_id) join bx using (game_id) left join lc using (game_id)
{bubble_join}
"""

PLAYER_SQL = """
with g as (
  select game_id, game_date, season from games
  where season <= 2024 and season >= 2022 and game_id like '002%' and home_pts > 0
), s as (
  select s.game_id, g.game_date, g.season, s.player_id, s.team_id, s.minutes,
         s.pts, s.reb, s.ast, s.fg3m, case when s.starter then 1.0 else 0.0 end as st
  from player_game_stats s join g using (game_id) where s.minutes > 0
)
select *,
  count(*) over w20 as n_prior,
  avg(pts) over w20 as b_pts, avg(reb) over w20 as b_reb, avg(ast) over w20 as b_ast,
  avg(fg3m) over w20 as b_fg3m,
  avg(st) over wall as st_rate
from s
window w20 as (partition by player_id, season order by game_date, game_id
               rows between 20 preceding and 1 preceding),
       wall as (partition by player_id, season order by game_date, game_id
               rows between unbounded preceding and 1 preceding)
"""


def build_frames(cache: Path) -> None:
    parts = []
    for db, bubble_col, join in (
        (DB_HIST, "coalesce(f.covid_bubble, false)", "left join game_era_flags f using (game_id)"),
        (DB_MAIN, "coalesce(f.covid_bubble, false)", "left join game_era_flags f using (game_id)"),
    ):
        con = duckdb.connect(str(db), read_only=True)
        sql = GAME_SQL.format(bubble=bubble_col, bubble_join=join)
        df = pl.from_arrow(con.execute(sql).arrow())
        assert isinstance(df, pl.DataFrame)
        con.close()
        log(f"games from {db.name}: {df.height}")
        parts.append(df)
    games = pl.concat(parts, how="vertical_relaxed")
    assert games.filter(pl.col("season") > 2024).height == 0
    games = games.with_columns(
        total=(pl.col("home_pts") + pl.col("away_pts")).cast(pl.Float64),
        margin=(pl.col("home_pts") - pl.col("away_pts")).cast(pl.Float64),
        n_ot=(pl.col("maxp") - 4).clip(lower_bound=0).cast(pl.Float64),
    ).with_columns(
        abs_margin=pl.col("margin").abs(),
        pace=(pl.col("n_poss") / 2.0) * 48.0 / (48.0 + 5.0 * pl.col("n_ot")),
        fg3a_rate=pl.col("fg3a") / pl.col("fga"),
        ft_rate=pl.col("fta") / pl.col("fga"),
        tov_rate=pl.col("tov") / pl.col("n_poss"),
        bench_share=pl.col("bench_mins") / pl.col("mins"),
        path_ok=(pl.col("path_final") == pl.col("margin")),
    )
    n_all = games.height
    log(
        f"path reconciles with the final margin on {games['path_ok'].sum()} / {n_all} games; "
        f"bubble games {games['bubble'].sum()}"
    )
    games = games.filter(~pl.col("bubble"))
    games = games.with_columns([pl.col(f).cast(pl.Float64) for f in FEATS]).drop_nulls(FEATS)
    games = games.filter(~pl.any_horizontal([pl.col(f).is_nan() for f in FEATS]))
    log(f"games kept {games.height} (dropped {n_all - games.height})")
    # app mu_t (season-only as-of feature, joint_model params), 2 dp, and the four flags
    gm = GameModelParams.from_json(json.dumps(json.loads(JOINT.read_text())["params"]))
    mus = []
    for season in sorted(games["season"].unique().to_list()):
        gs = games.filter(pl.col("season") == season).select(
            "game_id", "game_date", "home_team", "away_team", "home_pts", "away_pts"
        )
        f = asof_total_features(gs, gm.halflife, gm.prior_k)
        mus.append(
            f.with_columns(
                mu_t=pl.col("total_feat").map_elements(
                    lambda x: round(gm.total_mu(x), 2), return_dtype=pl.Float64
                )
            ).select("game_id", "mu_t")
        )
    games = games.join(pl.concat(mus), on="game_id", how="left")
    games = games.with_columns(
        blowout=pl.col("abs_margin") >= 15,
        close=pl.col("abs_margin") <= 5,
        shootout=pl.col("total") >= (pl.col("mu_t") + 12).ceil(),
        grind=pl.col("total") <= (pl.col("mu_t") - 12).floor(),
    )
    games.write_parquet(cache / "games.parquet")
    con = duckdb.connect(str(DB_MAIN), read_only=True)
    pg = pl.from_arrow(con.execute(PLAYER_SQL).arrow())
    assert isinstance(pg, pl.DataFrame)
    con.close()
    assert pg.filter(pl.col("season") > 2024).height == 0
    pg.write_parquet(cache / "player_games.parquet")
    log(f"player-games (played, 2022-24): {pg.height}")
    # pre-game inputs, seasons 2022-2024 only
    oc = duckdb.connect(str(DB_ODDS), read_only=True)
    lines = pl.from_arrow(
        oc.execute(
            """
        select game_id,
          median(case when market = 'totals' and side = 'over' then point end) as total_line,
          median(case when market = 'spreads' and side = 'home' then point end) as home_spread
        from odds_history
        where season in (2022, 2023, 2024) and snapshot_kind = 't60'
          and market in ('totals', 'spreads') and point is not null
        group by 1"""
        ).arrow()
    )
    assert isinstance(lines, pl.DataFrame)
    oc.close()
    elo = (
        pl.read_parquet(ELO_OOF)
        .filter((pl.col("model") == "rung0_injury_elo") & (pl.col("season") <= 2024))
        .select("game_id", pl.col("p").alias("p_home"))
    )
    pre = lines.join(elo, on="game_id", how="full", coalesce=True)
    pre.write_parquet(cache / "pregame.parquet")
    log(f"pregame rows {pre.height}")


# ---------------------------------------------------------------- stage 2: clustering


def zscore_by_season(games: pl.DataFrame) -> Arr:
    exprs = [
        ((pl.col(f) - pl.col(f).mean().over("season")) / pl.col(f).std().over("season")).alias(f)
        for f in FEATS
    ]
    return games.select(exprs).to_numpy().astype(np.float64)


def fit_model(method: str, k: int, x: Arr, seed: int, n_init: int | None = None) -> Any:
    if method == "gmm":
        m: Any = GaussianMixture(
            k, covariance_type="full", n_init=n_init or 5, random_state=seed, reg_covar=1e-4
        )
    else:
        m = KMeans(k, n_init=n_init or 10, random_state=seed)
    return m.fit(x)


def prediction_strength(km_sel: Any, x_test: Arr, k: int, seed: int) -> float:
    km_test = KMeans(k, n_init=10, random_state=seed).fit(x_test)
    lt, ls = km_test.labels_, km_sel.predict(x_test)
    worst = 1.0
    for c in range(k):
        idx = np.where(lt == c)[0]
        n = len(idx)
        if n < 2:
            continue
        _, counts = np.unique(ls[idx], return_counts=True)
        same = float((counts * (counts - 1)).sum()) / (n * (n - 1))
        worst = min(worst, same)
    return worst


def cluster_stage(cache: Path, out: Path) -> None:
    games = pl.read_parquet(cache / "games.parquet").sort("game_date", "game_id")
    z = zscore_by_season(games)
    season = games["season"].to_numpy()
    sel = np.isin(season, SELECT)
    test = season == JUDGE
    keep = np.isin(season, [*SHIFT_SEASONS, JUDGE])
    log(f"select games {sel.sum()}, judge games {test.sum()}")
    rng = np.random.default_rng(SEED)
    boots = [rng.integers(0, sel.sum(), sel.sum()) for _ in range(B_STAB)]
    xs, xt = z[sel], z[test]
    labels: dict[str, NDArray[np.int64]] = {}
    rows: list[dict[str, Any]] = []
    for method in ("gmm", "kmeans"):
        for k in KS:
            t0 = time.time()
            m = fit_model(method, k, xs, SEED)
            lab_t = m.predict(xt)
            labels[f"{method}_{k}"] = m.predict(z[keep])
            r: dict[str, Any] = {"method": method, "k": k}
            if method == "gmm":
                r["ll_test"] = float(m.score(xt))
                r["ll_select"] = float(m.score(xs))
                r["bic_select"] = float(m.bic(xs))

                r["ps"] = None
            else:
                r["ll_test"] = r["ll_select"] = r["bic_select"] = None
                r["ps"] = prediction_strength(m, xt, k, SEED)
                r["inertia_test"] = float(-m.score(xt)) / len(xt)
            aris = []
            for b, idx in enumerate(boots):
                mb = fit_model(method, k, xs[idx], SEED + 1 + b, n_init=2 if method == "gmm" else 5)
                aris.append(adjusted_rand_score(lab_t, mb.predict(xt)))
            r["ari_mean"] = float(np.mean(aris))
            r["ari_p05"] = float(np.quantile(aris, 0.05))
            r["min_share_test"] = float(np.bincount(lab_t, minlength=k).min() / len(lab_t))
            rows.append(r)
            log(
                f"{method} k={k} ll_test={r['ll_test']} ps={r['ps']} ari={r['ari_mean']:.3f} "
                f"({time.time() - t0:.1f}s)"
            )
    pl.DataFrame(rows).write_csv(out / "fit_stability.csv")
    kg = games.filter(pl.col("season").is_in([*SHIFT_SEASONS, JUDGE])).select("game_id")
    lab_df = kg.with_columns([pl.Series(n, v) for n, v in labels.items()])
    lab_df.write_parquet(cache / "labels.parquet")
    # cluster profiles on the judge season (raw units) for every labelling, for the note
    prof = []
    g_keep = games.filter(pl.col("season").is_in([*SHIFT_SEASONS, JUDGE])).join(
        lab_df, on="game_id"
    )
    for name in labels:
        p = (
            g_keep.filter(pl.col("season") == JUDGE)
            .group_by(name)
            .agg(
                pl.len().alias("n_games"),
                *[pl.col(f).mean().round(3) for f in FEATS],
                pl.col("blowout").mean().round(3),
                pl.col("close").mean().round(3),
                pl.col("shootout").mean().round(3),
                pl.col("grind").mean().round(3),
            )
            .rename({name: "cluster"})
            .with_columns(pl.col("cluster").cast(pl.Int64))
            .with_columns(pl.lit(name).alias("labelling"))
            .sort("cluster")
        )
        prof.append(p)
    pl.concat(prof, how="diagonal").write_csv(out / "cluster_profiles_2024.csv")


# ---------------------------------------------------------------- stage 3: usefulness


def comparator_labels(games: pl.DataFrame) -> pl.DataFrame:
    mcls = (
        pl.when(pl.col("close")).then(0).when(pl.col("blowout")).then(2).otherwise(1).cast(pl.Int64)
    )
    tcls = (
        pl.when(pl.col("grind"))
        .then(0)
        .when(pl.col("shootout"))
        .then(2)
        .otherwise(1)
        .cast(pl.Int64)
    )
    return games.select(
        "game_id",
        (mcls * 3 + tcls).alias("C9"),
        mcls.alias("C3_margin"),
        tcls.alias("C3_total"),
        pl.col("blowout").cast(pl.Int64).alias("F_blowout"),
        pl.col("close").cast(pl.Int64).alias("F_close"),
        pl.col("shootout").cast(pl.Int64).alias("F_shootout"),
        pl.col("grind").cast(pl.Int64).alias("F_grind"),
    )


def player_frame(cache: Path) -> pl.DataFrame:
    pg = pl.read_parquet(cache / "player_games.parquet").filter(pl.col("n_prior") >= 5)
    pg = pg.with_columns(
        role=pl.when(pl.col("st_rate") >= 0.5).then(pl.lit("starter")).otherwise(pl.lit("bench"))
    )
    pg = pg.with_columns([(pl.col(s) - pl.col(f"b_{s}")).alias(f"r_{s}") for s in STATS])
    fit = pg.filter(pl.col("season").is_in(SHIFT_SEASONS))
    sds = fit.group_by("role").agg([pl.col(f"r_{s}").std().alias(f"sd_{s}") for s in STATS])
    pg = pg.join(sds, on="role").with_columns(
        [(pl.col(f"r_{s}") / pl.col(f"sd_{s}")).alias(f"z_{s}") for s in STATS]
    )
    return pg


def game_sums(
    pg: pl.DataFrame, lab: str, mix: tuple[Arr, list[str]] | None = None
) -> dict[str, Arr]:
    """Per 2024 game: SSE under base and under script shifts, and log-score gain, per stat.

    ``mix``: (probability matrix in the 2024 game order, game ids) for the pre-game mixture."""
    fit = pg.filter(pl.col("season").is_in(SHIFT_SEASONS))
    test = pg.filter(pl.col("season") == JUDGE).sort("game_id")
    gids = test["game_id"].unique(maintain_order=True)
    gidx = {g: i for i, g in enumerate(gids.to_list())}
    rows_g = np.array([gidx[g] for g in test["game_id"].to_list()])
    out: dict[str, Arr] = {"n_rows": np.bincount(rows_g, minlength=len(gids)).astype(float)}
    for s in STATS:
        zc = f"z_{s}"
        base = fit.group_by("role").agg(pl.col(zc).mean().alias("m0"), pl.col(zc).std().alias("s0"))
        cell = fit.group_by(lab, "role").agg(
            pl.col(zc).mean().alias("m1"), pl.col(zc).std().alias("s1"), pl.len().alias("n1")
        )
        t = test.join(base, on="role", how="left").join(cell, on=[lab, "role"], how="left")
        t = t.with_columns(
            m1=pl.when(pl.col("n1") >= 30).then(pl.col("m1")).otherwise(pl.col("m0")),
            s1=pl.when(pl.col("n1") >= 30).then(pl.col("s1")).otherwise(pl.col("s0")),
        )
        zz = t[zc].to_numpy()
        m0, s0 = t["m0"].to_numpy(), t["s0"].to_numpy()
        if mix is None:
            m1, s1 = t["m1"].to_numpy(), t["s1"].to_numpy()
        else:
            pmat, mix_ids = mix
            cm = {(r[0], r[1]): r[2] for r in cell.select(lab, "role", "m1").iter_rows()}
            pos = {g: i for i, g in enumerate(mix_ids)}
            kk = pmat.shape[1]
            m1 = np.empty(len(zz))
            for i, (g, role, mm0) in enumerate(
                zip(t["game_id"].to_list(), t["role"].to_list(), m0, strict=True)
            ):
                pr = pmat[pos[g]]
                m1[i] = sum(pr[c] * cm.get((c, role), mm0) for c in range(kk))
            s1 = s0
        e0, e1 = (zz - m0) ** 2, (zz - m1) ** 2
        ls = (-0.5 * e1 / s1**2 - np.log(s1)) - (-0.5 * e0 / s0**2 - np.log(s0))
        out[f"sse0_{s}"] = np.bincount(rows_g, weights=e0, minlength=len(gids))
        out[f"sse1_{s}"] = np.bincount(rows_g, weights=e1, minlength=len(gids))
        out[f"ls_{s}"] = np.bincount(rows_g, weights=ls, minlength=len(gids))
    return out


def u_from(gs: dict[str, Arr], w: Arr) -> tuple[Arr, Arr]:
    """U and log-score gain per row, for weight matrix w (B x G)."""
    us, lss = [], []
    for s in STATS:
        us.append(1.0 - (w @ gs[f"sse1_{s}"]) / (w @ gs[f"sse0_{s}"]))
        lss.append((w @ gs[f"ls_{s}"]) / (w @ gs["n_rows"]))
    return np.mean(us, axis=0), np.mean(lss, axis=0)


def bh(p: list[float]) -> list[float]:
    n = len(p)
    order = np.argsort(p)
    adj = np.empty(n)
    run = 1.0
    for rank in range(n, 0, -1):
        i = order[rank - 1]
        run = min(run, p[i] * n / rank)
        adj[i] = run
    return adj.tolist()


def usefulness_stage(cache: Path, out: Path) -> dict[str, Any]:
    games = pl.read_parquet(cache / "games.parquet")
    labs = pl.read_parquet(cache / "labels.parquet").join(
        comparator_labels(games), on="game_id", how="left"
    )
    pg = player_frame(cache).join(labs, on="game_id", how="inner")
    names = [c for c in labs.columns if c != "game_id"]
    test_ids = pg.filter(pl.col("season") == JUDGE)["game_id"].unique().sort()
    n_g = len(test_ids)
    rng = np.random.default_rng(SEED)
    w = rng.multinomial(n_g, np.full(n_g, 1.0 / n_g), size=B_CI).astype(float)
    ones = np.ones((1, n_g))
    sums = {n: game_sums(pg, n) for n in names}
    log(f"usefulness: {n_g} judge games, {int(sums['C9']['n_rows'].sum())} player-games")
    u_c9, _ = u_from(sums["C9"], w)
    rows: list[dict[str, Any]] = []
    for n in names:
        u_pt, ls_pt = u_from(sums[n], ones)
        u_b, ls_b = u_from(sums[n], w)
        d = u_b - u_c9
        d_pt = float(u_pt[0] - u_from(sums["C9"], ones)[0][0])
        per_stat = {
            f"U_{s}": float(1.0 - sums[n][f"sse1_{s}"].sum() / sums[n][f"sse0_{s}"].sum())
            for s in STATS
        }
        rows.append({
            "labelling": n, "U": float(u_pt[0]),
            "U_lo": float(np.quantile(u_b, 0.025)), "U_hi": float(np.quantile(u_b, 0.975)),
            "dU_vs_C9": d_pt, "dU_lo": float(np.quantile(d, 0.025)),
            "dU_hi": float(np.quantile(d, 0.975)),
            "p_one_sided": float((np.sum(d <= 0) + 1) / (B_CI + 1)),
            "logscore_gain": float(ls_pt[0]), "ls_lo": float(np.quantile(ls_b, 0.025)),
            "ls_hi": float(np.quantile(ls_b, 0.975)), **per_stat,
        })  # fmt: skip
    fam = [i for i, r in enumerate(rows) if r["labelling"].startswith(("gmm_", "kmeans_"))]
    adj = bh([rows[i]["p_one_sided"] for i in fam])
    for i, a in zip(fam, adj, strict=True):
        rows[i]["p_bh"] = a
    df = pl.DataFrame(rows, infer_schema_length=None)
    df.write_csv(out / "usefulness_2024.csv")
    # cell sizes
    cells = []
    for n in names:
        for seasons, tag in ((SHIFT_SEASONS, "2022-23"), ([JUDGE], "2024")):
            sub = pg.filter(pl.col("season").is_in(seasons))
            c = sub.group_by(n, "role").agg(
                pl.len().alias("player_games"), pl.col("game_id").n_unique().alias("games")
            )
            cells.append(
                c.rename({n: "cluster"})
                .with_columns(pl.col("cluster").cast(pl.Int64))
                .with_columns(pl.lit(n).alias("labelling"), pl.lit(tag).alias("window"))
            )
    pl.concat(cells, how="diagonal").sort("labelling", "window", "cluster", "role").write_csv(
        out / "cell_sizes.csv"
    )
    cg = pl.read_csv(out / "cell_sizes.csv").filter(pl.col("window") == "2022-23")
    cg.group_by("labelling").agg(
        pl.col("cluster").n_unique().alias("k"),
        pl.col("player_games").min().alias("min_pg_cell"),
        pl.col("player_games").median().alias("median_pg_cell"),
        (pl.col("games").min() / 2).alias("min_games_per_season"),
        (pl.col("player_games") < CELL_PG_MIN).sum().alias("cells_below_2000"),
    ).sort("labelling").write_csv(out / "cell_gate_summary.csv")
    # raw-unit shifts (points etc.) per cluster x role, 2022-23, for the note
    shifts = []
    for n in names:
        s = (
            pg.filter(pl.col("season").is_in(SHIFT_SEASONS))
            .group_by(n, "role")
            .agg(
                pl.len().alias("n"),
                pl.col("minutes").mean().round(2).alias("min_mean"),
                *[pl.col(f"r_{s}").mean().round(3).alias(f"d_{s}") for s in STATS],
            )
            .rename({n: "cluster"})
            .with_columns(pl.col("cluster").cast(pl.Int64))
            .with_columns(pl.lit(n).alias("labelling"))
        )
        shifts.append(s)
    pl.concat(shifts, how="diagonal").sort("labelling", "cluster", "role").write_csv(
        out / "shifts_2022_23_raw_units.csv"
    )
    return {"w": w, "pg": pg, "labs": labs, "test_ids": test_ids.to_list(), "u_c9": u_c9}


# ---------------------------------------------------------------- stage 4: pre-game


def pregame_stage(cache: Path, out: Path, ctx: dict[str, Any], chosen: list[str]) -> None:
    games = pl.read_parquet(cache / "games.parquet").filter(
        pl.col("season").is_in([*SHIFT_SEASONS, JUDGE])
    )
    pre = pl.read_parquet(cache / "pregame.parquet")
    g = games.join(pre, on="game_id", how="left").join(ctx["labs"], on="game_id", how="left")
    g = g.with_columns(
        abs_spread=pl.col("home_spread").abs(),
        elo_conf=(pl.col("p_home") - 0.5).abs(),
    )
    xcols = ["total_line", "abs_spread", "elo_conf", "mu_t"]
    ok = g.drop_nulls(xcols)
    log(f"pre-game: {ok.height} of {g.height} games have every input")
    fit = ok.filter(pl.col("season").is_in(SHIFT_SEASONS))
    tst = ok.filter(pl.col("season") == JUDGE).sort("game_id")
    mu = fit.select(xcols).to_numpy().mean(axis=0)
    sd = fit.select(xcols).to_numpy().std(axis=0)
    xf = (fit.select(xcols).to_numpy() - mu) / sd
    xt = (tst.select(xcols).to_numpy() - mu) / sd
    rng = np.random.default_rng(SEED + 7)
    n_t = tst.height
    w = rng.multinomial(n_t, np.full(n_t, 1.0 / n_t), size=B_CI).astype(float)
    rows: list[dict[str, Any]] = []
    mix_probs: dict[str, tuple[Arr, list[str]]] = {}
    comps = ["C9", "C3_margin", "C3_total", "F_blowout", "F_close", "F_shootout", "F_grind"]
    targets = [*chosen, *comps]
    for n in dict.fromkeys(targets):
        yf, yt = fit[n].to_numpy(), tst[n].to_numpy()
        kk = int(max(yf.max(), yt.max())) + 1
        base = np.bincount(yf, minlength=kk).astype(float) + 0.5
        base /= base.sum()
        clf = LogisticRegression(max_iter=2000, C=1.0).fit(xf, yf)
        pt = np.full((n_t, kk), 1e-9)
        pt[:, clf.classes_] = clf.predict_proba(xt)
        pt /= pt.sum(axis=1, keepdims=True)
        ll_m = -np.log(np.clip(pt[np.arange(n_t), yt], 1e-12, None))
        ll_b = -np.log(base[yt])
        d = ll_m - ll_b
        db = (w @ d) / n_t
        rows.append({
            "labelling": n, "k": kk, "n_test_games": n_t, "ll_model": float(ll_m.mean()),
            "ll_base": float(ll_b.mean()), "d_ll": float(d.mean()),
            "d_lo": float(np.quantile(db, 0.025)), "d_hi": float(np.quantile(db, 0.975)),
            "base_rates": json.dumps([round(float(x), 3) for x in base]),
            "coef_abs_spread": json.dumps(
                [round(float(c), 3) for c in clf.coef_[:, xcols.index("abs_spread")]]
            ),
        })  # fmt: skip
        # mixture probs for every 2024 judge game; games without inputs get base rates
        ids_all = ctx["test_ids"]
        pos = {gid: i for i, gid in enumerate(tst["game_id"].to_list())}
        pm = np.tile(base, (len(ids_all), 1))
        for i, gid in enumerate(ids_all):
            if gid in pos:
                pm[i] = pt[pos[gid]]
        mix_probs[n] = (pm, ids_all)
        lo, hi = rows[-1]["d_lo"], rows[-1]["d_hi"]
        log(f"pre-game {n}: d_ll {d.mean():+.4f} [{lo:+.4f}, {hi:+.4f}]")
    pl.DataFrame(rows).write_csv(out / "pregame_2024.csv")
    # c': usefulness of the pre-game mixture of shifts, and the base-rate mixture
    pg, wg = ctx["pg"], ctx["w"]
    ones = np.ones((1, wg.shape[1]))
    crows = []
    c9_pre = game_sums(pg, "C9", mix_probs["C9"])
    u_c9_pre, _ = u_from(c9_pre, wg)
    for n in dict.fromkeys([*chosen, "C9", "C3_margin"]):
        gs = game_sums(pg, n, mix_probs[n])
        u_pt, _ = u_from(gs, ones)
        u_b, _ = u_from(gs, wg)
        d = u_b - u_c9_pre
        crows.append({
            "labelling": n, "U_pregame": float(u_pt[0]),
            "lo": float(np.quantile(u_b, 0.025)), "hi": float(np.quantile(u_b, 0.975)),
            "dU_vs_C9_pregame": float(u_pt[0] - u_from(c9_pre, ones)[0][0]),
            "d_lo": float(np.quantile(d, 0.025)), "d_hi": float(np.quantile(d, 0.975)),
        })  # fmt: skip
    pl.DataFrame(crows).write_csv(out / "usefulness_pregame_2024.csv")


def choose(out: Path) -> tuple[str | None, list[str], dict[str, Any]]:
    fs = pl.read_csv(out / "fit_stability.csv")
    us = pl.read_csv(out / "usefulness_2024.csv")
    j = fs.with_columns((pl.col("method") + "_" + pl.col("k").cast(pl.Utf8)).alias("labelling"))
    j = j.join(us, on="labelling")
    elig = j.filter(pl.col("ari_mean") >= STABLE_ARI)
    if elig.height == 0:
        return None, [], {"reason": "no stable k"}
    best_u = float(elig["U"].cast(pl.Float64).max() or 0.0)  # type: ignore[arg-type]
    near = elig.filter(pl.col("U") >= best_u - U_TIE).with_columns(
        (pl.col("method") == "kmeans").cast(pl.Int64).alias("pref")
    )
    pick = near.sort("k", "pref").row(0, named=True)
    earns = (
        pick["dU_vs_C9"] >= U_FLOOR
        and pick["dU_lo"] > 0
        and pick.get("p_bh", 1.0) is not None
        and float(pick.get("p_bh", 1.0)) < 0.05
    )
    best_row = elig.sort("U", descending=True).row(0, named=True)
    info = {
        "recommended": pick["labelling"],
        "best_stable_U": best_u,
        "best_stable": best_row["labelling"],
        "earns_keep_over_C9": bool(earns),
        "n_stable": elig.height,
    }
    chosen = list(dict.fromkeys([pick["labelling"], best_row["labelling"], "gmm_4", "kmeans_4"]))
    return pick["labelling"], chosen, info


def examples(cache: Path, out: Path, lab: str) -> None:
    games = pl.read_parquet(cache / "games.parquet").filter(pl.col("season") == JUDGE)
    labs = pl.read_parquet(cache / "labels.parquet").select("game_id", lab)
    g = games.join(labs, on="game_id")
    x = zscore_by_season(pl.read_parquet(cache / "games.parquet"))
    allg = pl.read_parquet(cache / "games.parquet")
    zj = x[(allg["season"] == JUDGE).to_numpy()]
    zid = allg.filter(pl.col("season") == JUDGE)["game_id"].to_list()
    zmap = {gid: zj[i] for i, gid in enumerate(zid)}
    oc = duckdb.connect(str(DB_ODDS), read_only=True)
    names = pl.from_arrow(
        oc.execute(
            """select game_id, max(case when side='home' then outcome_name end) as home,
                      max(case when side='away' then outcome_name end) as away
               from odds_history where season = 2024 and market = 'spreads' group by 1"""
        ).arrow()
    )
    assert isinstance(names, pl.DataFrame)
    oc.close()
    rows: list[dict[str, Any]] = []
    for c in sorted(g[lab].unique().to_list()):
        sub = g.filter(pl.col(lab) == c)
        zs = np.stack([zmap[gid] for gid in sub["game_id"].to_list()])
        cen = zs.mean(axis=0)
        i = int(np.argmin(((zs - cen) ** 2).sum(axis=1)))
        r = sub.row(i, named=True)
        rows.append({
            "cluster": c, "game_id": r["game_id"], "date": str(r["game_date"]),
            "home_pts": r["home_pts"], "away_pts": r["away_pts"], "pace": round(r["pace"], 1),
            "decided_min": round(r["decided_min"], 1), "lead_changes": r["lead_changes"],
            "garbage_share": round(r["garbage_share"], 3), "n_ot": r["n_ot"],
        })  # fmt: skip
    ex = pl.DataFrame(rows).join(names, on="game_id", how="left")
    ex.write_csv(out / f"examples_{lab}.csv")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stage", default="all", choices=["frames", "cluster", "use", "all"])
    ap.add_argument("--cache", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=ROOT / "reports/script_count_eda_2026-12-01")
    a = ap.parse_args()
    a.cache.mkdir(parents=True, exist_ok=True)
    a.out.mkdir(parents=True, exist_ok=True)
    if a.stage in ("frames", "all"):
        build_frames(a.cache)
    if a.stage in ("cluster", "all"):
        cluster_stage(a.cache, a.out)
    if a.stage in ("use", "all"):
        ctx = usefulness_stage(a.cache, a.out)
        rec, chosen, info = choose(a.out)
        log(f"choice: {info}")
        if rec is not None:
            pregame_stage(a.cache, a.out, ctx, chosen)
            for lab in chosen:
                examples(a.cache, a.out, lab)
        (a.out / "summary.json").write_text(json.dumps(info, indent=1, default=str))


if __name__ == "__main__":
    main()
