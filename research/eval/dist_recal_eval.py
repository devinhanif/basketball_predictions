# ruff: noqa: E501
"""DIST_RECAL harness (rule: docs/prereg/DIST_RECAL_DRAFT.md, DRAFT rev 2; renamed DIST_RECAL.md at the freeze).

    M="-m research.eval.dist_recal_eval"
    .venv-1/bin/python -W ignore $M checklist --data-root <main checkout>       # section 16, F1-F9 (label-free)
    .venv-1/bin/python -W ignore $M stage1 --sha <64 hex> --line-cal-live-result <commit>   # refuses until both hold

What it holds (section numbers are the rule's):
- s3 the object: the 2023-24 OOF rows (``reports/odds_history/model_rows_{season}.parquet``), the continuous 199-point grid
  recovered as LINE_CALIBRATION does (``c + s * zq_mid`` per stat x month block), the 19-point ``q_grid`` taken from it, the
  A0' rebuild (19 -> 199 points -> production's ``to_integer_support``), c* and s*, the frozen 14-sportsbook t60 consensus
  anchor (``odds_history_eval.consensus_rows``), the cells from ``starter10`` / ``min10``.
- s3 arms K, M, P and comparators L (LINE_CALIBRATION fit machinery) and R (the pinned T494 arrays).
- s3 walk-forward month blocks, weights 0.5 ** (days before the block's first day / 365), stat-level identity below 3,000 rows.
- s4 the checks with the frozen game bootstrap (B 2,000, seed 0), the guard sizing under synthetic outcomes (R2), the verdict
  words in their fixed order (R4), G1's shuffle (R1).
- s16 the before-freeze checklist F1-F9.

Refusals: no season above 2024 is ever loaded; every function that would fit or score an arm on REAL outcomes goes through
``require_real_outcome_ok``, which refuses unless the rule is frozen (sha matches) AND ``--line-cal-live-result`` names a commit
that exists in git and touches LINE_CAL_LIVE's result. Nothing here opens a DuckDB for writing.
"""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import json
import os
import subprocess
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import polars as pl

ROOT = Path(__file__).resolve().parents[2]
DOC_DRAFT = Path("docs/prereg/DIST_RECAL_DRAFT.md")
DOC_FROZEN = Path("docs/prereg/DIST_RECAL.md")
OUT_DIR = Path("reports/prereg_dist_recal")
MODEL_DIR = Path("reports/odds_history")
PAIRS_DIR = Path("data/ops/model_clv_pairs")
ODDS_DB = Path("data/odds/odds_history.duckdb")
R_ARRAYS = Path("reports/alt_rung_cal/arrays_draftkings.npz")
SIZING_FROZEN = Path("research/eval/frozen/dist_recal_sizing_rev1.py.txt")
LOCK = Path("data/ops/heavy.lock")

MAX_SEASON = 2024
SEASONS: tuple[int, ...] = (2023, 2024)
STATS: tuple[str, ...] = ("pts", "reb", "ast", "fg3m")
#: frozen sportsbook list (rule s3, M2); exchanges are always dropped
SPORTSBOOKS: tuple[str, ...] = (
    "fanduel",
    "draftkings",
    "betonlineag",
    "mybookieag",
    "williamhill_us",
    "betrivers",
    "betmgm",
    "bovada",
    "pinnacle",
    "fanatics",
    "unibet_us",
    "pointsbetus",
    "barstool",
    "wynnbet",
)
EXCHANGES: tuple[str, ...] = (
    "prophetx",
    "novig",
    "polymarket",
    "kalshi",
    "betopenly",
    "circasports",
)
LINE_CAL_LIVE_FREEZE = "bb064e7e"
LINE_CAL_LIVE_PATHS: tuple[str, ...] = (
    "docs/prereg/LINE_CAL_LIVE.md",
    "reports/prereg_line_cal_live",
)

NQ = 199
CRPS_TAUS = (np.arange(1, NQ + 1) - 0.5) / NQ
TAU19 = np.round(np.arange(1, 20) * 0.05, 2)
TAU19_POS = TAU19 * NQ - 0.5  # 0-based positions on the 199 grid (as LINE_CALIBRATION's TAU_POS)
I_Q15, I_Q50, I_Q85 = 2, 9, 16
SPREAD_DEN = 2.073  # z(0.85) - z(0.15) of the standard normal
S_FLOOR = 0.5
ZM_CLIP = 5.0
RIDGE = 1.0
MIN_STAT_ROWS = 3000
HALF_LIFE_DAYS = 365.0
EPS = 0.5 / NQ
N_BOOT = 2000
SEED = 0
N_SHUFFLE = 50
SHUFFLE_SEEDS: tuple[int, ...] = tuple(range(1, N_SHUFFLE + 1))
NULL_SD_MULT = 2.0
FLOOR_BRIER = -0.0015
FLOOR_CRPS = -0.005
REBUILD_TOL = 0.002
REBUILD_SHARE = 0.99
FEAT_TOL = 1e-9
SIZING_DRAWS = 400
SIZING_BAR = 0.90
R_SHA256 = "7ce95b51ef3681bd5563067326042ba6d84e695490ff578d09cc5ef5f0960f30"
R_ROWS = 134_462
R_SEASONS: tuple[int, ...] = (2023, 2024)
CELLS: tuple[str, ...] = ("B<15", "B15", "B25", "S<25", "S25")
C2_EDGES: tuple[float, ...] = (0.6, 0.7)


class RuleError(RuntimeError):
    """A refusal by the rule (holdout, early fit on real outcomes, pin mismatch)."""


# ============================================================================ guards and refusals


def guard_season(season: int) -> None:
    if season > MAX_SEASON:
        raise RuleError("season 2025 is the frozen holdout; season 2026 is read only at stage 2")


def frozen_block(doc: Path) -> str:
    text = doc.read_text()
    marker = "\n=== RESULTS BELOW ===\n"
    if marker not in text:
        raise RuleError(f"{doc} has no results marker")
    return text.split(marker)[0] + "\n"


def rule_sha(doc: Path) -> str:
    return hashlib.sha256(frozen_block(doc).encode()).hexdigest()


def _git_commit_touches(
    commit: str, paths: tuple[str, ...]
) -> bool:  # pragma: no cover - needs git
    try:
        out = subprocess.run(
            ["git", "show", "--name-only", "--format=", commit],
            capture_output=True,
            text=True,
            check=True,
            cwd=ROOT,
        ).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        return False
    return any(line.startswith(p) for line in out.splitlines() for p in paths)


def require_real_outcome_ok(
    sha: str | None,
    line_cal_live_result: str | None,
    doc: Path = DOC_FROZEN,
    commit_ok: Callable[[str, tuple[str, ...]], bool] = _git_commit_touches,
) -> None:
    """Refuse any fit or score on real outcomes unless (1) the rule is frozen and ``sha`` matches its block and (2)
    ``line_cal_live_result`` names a commit that touches LINE_CAL_LIVE's result (its doc or reports)."""
    if not line_cal_live_result:
        raise RuleError(
            "refused: --line-cal-live-result <commit> is required (no fit before LINE_CAL_LIVE's word)"
        )
    if not commit_ok(line_cal_live_result, LINE_CAL_LIVE_PATHS):
        raise RuleError(f"refused: {line_cal_live_result} does not touch LINE_CAL_LIVE's result")
    if not doc.exists():
        raise RuleError(f"refused: {doc} does not exist (the rule is not frozen)")
    if not sha or rule_sha(doc) != sha:
        raise RuleError("refused: --sha does not match the frozen rule block")


@contextlib.contextmanager
def heavy_lock(lock: Path, retry_s: float = 120.0) -> Iterator[None]:
    while True:
        try:
            lock.mkdir(parents=False)
            break
        except FileExistsError:
            print(f"heavy.lock held; retry in {retry_s:.0f} s", flush=True)
            time.sleep(retry_s)
    try:
        yield
    finally:
        with contextlib.suppress(OSError):
            lock.rmdir()


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ============================================================================ s3: grids


def block_zq_mid(c: np.ndarray, s: np.ndarray, pge: list[Any]) -> np.ndarray:
    """LINE_CALIBRATION's identification of one stat x month block's sorted standardized grid (199 values)."""
    from research.eval.line_calibration_eval import block_zq

    return np.asarray(block_zq(c, s, pge)["mid"])


def hist_q199(c: np.ndarray, s: np.ndarray, zq_mid: np.ndarray) -> np.ndarray:
    """The continuous 199-point grid of stored OOF rows: cummax(max(c + s * zq, 0))."""
    q = np.maximum(c[:, None] + s[:, None] * zq_mid[None, :], 0.0)
    return np.asarray(np.maximum.accumulate(q, axis=1))


def q19_from_q199(q199: np.ndarray) -> np.ndarray:
    """The 19-point q_grid read from a continuous 199-point grid at 0-based positions tau * 199 - 0.5 (linear)."""
    i = np.floor(TAU19_POS).astype(int)
    f = TAU19_POS - i
    j = np.minimum(i + 1, q199.shape[1] - 1)
    return np.asarray(q199[:, i] * (1 - f) + q199[:, j] * f)


def q199_from_q19(q19: np.ndarray) -> np.ndarray:
    """A0' rebuild: piecewise-linear in tau through the 19 points, linear extrapolation of the end segments, floor 0, cummax."""
    t = TAU19
    out = np.empty((q19.shape[0], NQ))
    for j, tau in enumerate(CRPS_TAUS):
        k = int(np.clip(np.searchsorted(t, tau) - 1, 0, len(t) - 2))
        w = (tau - t[k]) / (t[k + 1] - t[k])
        out[:, j] = q19[:, k] * (1 - w) + q19[:, k + 1] * w
    out = np.maximum(out, 0.0)
    return np.asarray(np.maximum.accumulate(out, axis=1))


def integer_q(q199: np.ndarray) -> np.ndarray:
    from nba.props.context_residual import to_integer_support

    return np.asarray(to_integer_support(q199))


def survival(q199: np.ndarray, kmax: int) -> np.ndarray:
    """P(Y >= k), k = 1..kmax, from a continuous 199 grid (== integer grid: ceil(q - 0.5) >= k iff q > k - 0.5)."""
    out = np.empty((q199.shape[0], kmax))
    for k in range(1, kmax + 1):  # one threshold at a time: memory n x 199, never n x 199 x kmax
        out[:, k - 1] = (q199 > k - 0.5).mean(axis=1)
    return out


def p_ge(q199: np.ndarray, k: np.ndarray) -> np.ndarray:
    """Row-wise P(Y >= k_i) for one threshold per row."""
    return np.asarray((q199 > (np.asarray(k, dtype=float) - 0.5)[:, None]).mean(axis=1))


def centre_scale(q19: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    c = q19[:, I_Q50]
    s = np.maximum((q19[:, I_Q85] - q19[:, I_Q15]) / SPREAD_DEN, S_FLOOR)
    return np.asarray(c), np.asarray(s)


def cells(starter10: np.ndarray, min10: np.ndarray) -> np.ndarray:
    """Index into CELLS: B<15, B15, B25, S<25, S25 (starter <15 merges into S<25)."""
    st = np.nan_to_num(starter10, nan=0.0) >= 0.5
    m = np.nan_to_num(min10, nan=0.0)
    return np.where(
        st, np.where(m >= 25, 4, 3), np.where(m < 15, 0, np.where(m < 25, 1, 2))
    ).astype(int)


# ============================================================================ s3: anchor


def sportsbook_only(quotes: pl.DataFrame) -> pl.DataFrame:
    return quotes.filter(pl.col("book").is_in(list(SPORTSBOOKS)))


def newest_pretip(live: pl.DataFrame) -> pl.DataFrame:
    """Live rows (``live_book_odds``): snapshot t60, received before tip, newest quote per (game, player, market, book, side, point)."""
    k = ["game_id", "player_id", "market", "book", "side", "point"]
    return (
        live.filter((pl.col("snapshot_kind") == "t60") & (pl.col("received_at") < pl.col("tipoff")))
        .sort([*k, "received_at"])
        .unique(subset=k, keep="last", maintain_order=True)
        .rename({"received_at": "snapshot_ts"})
    )


def consensus_anchor(quotes: pl.DataFrame) -> pl.DataFrame:
    """Frozen anchor: odds_history_eval.consensus_rows over the 14 sportsbooks, t60, x.5 points only."""
    from research.eval.odds_history_eval import build_lines, consensus_rows, main_lines

    q = sportsbook_only(quotes).filter(pl.col("snapshot_kind") == "t60")
    built = build_lines(q)
    good = built["good"]
    cons = consensus_rows(good, main_lines(good))
    return cons.filter(
        ((pl.col("line") * 2.0).round(0) % 2 == 1)
        & ((pl.col("line") * 2.0 - (pl.col("line") * 2.0).round(0)).abs() < 1e-9)
    )


# ============================================================================ s3: walk-forward


def month_start(d: np.ndarray) -> np.ndarray:
    return np.asarray(d.astype("datetime64[M]").astype("datetime64[D]"))


def window_mask(dates: np.ndarray, block_start: np.datetime64) -> np.ndarray:
    """Fit rows strictly before the scored block's first day."""
    return np.asarray(dates < np.datetime64(block_start, "D"))


def weights(dates: np.ndarray, block_start: np.datetime64) -> np.ndarray:
    age = (np.datetime64(block_start, "D") - dates.astype("datetime64[D]")).astype(np.float64)
    if np.any(age <= 0):
        raise RuleError("a fit row on or after the block start")
    return np.asarray(0.5 ** (age / HALF_LIFE_DAYS))


# ============================================================================ s3: arms


def pinball_crps(qi: np.ndarray, y: np.ndarray) -> np.ndarray:
    """Integer CRPS per row = 2 x mean pinball over the 199 taus of the integer quantiles (production route)."""
    d = y[:, None] - qi
    return np.asarray(
        2.0 * np.mean(np.maximum(CRPS_TAUS[None, :] * d, (CRPS_TAUS[None, :] - 1.0) * d), axis=1)
    )


@dataclass
class KParams:
    a_mean: float = 0.0
    a_dev: np.ndarray = field(default_factory=lambda: np.zeros(len(CELLS)))
    a1: float = 0.0
    b_mean: float = 0.0
    b_dev: np.ndarray = field(default_factory=lambda: np.zeros(len(CELLS)))
    b1: float = 0.0

    def vec(self) -> np.ndarray:
        return np.concatenate(
            [[self.a_mean], self.a_dev, [self.a1, self.b_mean], self.b_dev, [self.b1]]
        )

    @staticmethod
    def from_vec(v: np.ndarray) -> KParams:
        n = len(CELLS)
        return KParams(
            float(v[0]),
            np.array(v[1 : 1 + n]),
            float(v[1 + n]),
            float(v[2 + n]),
            np.array(v[3 + n : 3 + 2 * n]),
            float(v[3 + 2 * n]),
        )


def apply_k(
    q199: np.ndarray,
    cstar: np.ndarray,
    sstar: np.ndarray,
    cell: np.ndarray,
    zm: np.ndarray,
    p: KParams,
) -> np.ndarray:
    """K: q' = c* + a s* + exp(b) (q - c*), a = a0[cell] + a1 zm, b = b0[cell] + b1 |zm|; rows without an anchor (zm NaN) use a0, b0."""
    z = np.where(np.isfinite(zm), np.clip(zm, -ZM_CLIP, ZM_CLIP), 0.0)
    a = p.a_mean + p.a_dev[cell] + p.a1 * z
    b = p.b_mean + p.b_dev[cell] + p.b1 * np.abs(z)
    # algebraically c* + a s* + exp(b) (q - c*), written so that a = b = 0 returns q bit for bit (F1)
    q = q199 + (a * sstar)[:, None] + np.expm1(b)[:, None] * (q199 - cstar[:, None])
    q = np.maximum(q, 0.0)
    return np.asarray(np.maximum.accumulate(q, axis=1))


def k_penalty(v: np.ndarray, use_zm: bool = True) -> float:
    n = len(CELLS)
    pen = np.sum(v[1 : 1 + n] ** 2) + np.sum(v[3 + n : 3 + 2 * n] ** 2)
    if use_zm:
        pen += v[1 + n] ** 2 + v[3 + 2 * n] ** 2
    return float(RIDGE * pen)


def fit_k(
    q199: np.ndarray,
    cstar: np.ndarray,
    sstar: np.ndarray,
    cell: np.ndarray,
    zm: np.ndarray,
    y: np.ndarray,
    w: np.ndarray,
    use_zm: bool = True,
    maxiter: int = 200,
) -> KParams:
    """Weighted sum of integer CRPS + ridge 1.0 (on a1, b1 and the cell deviations), L-BFGS-B, tol 1e-9 (rule s3).

    NOTE (harness finding, docs/reviews/dist_recal_harness_2026-12-01.md): integer CRPS is piecewise constant in the
    parameters, so L-BFGS runs on a finite-difference gradient of a step function. This implements the frozen text."""
    from scipy.optimize import minimize

    def obj(v: np.ndarray) -> float:
        if not use_zm:
            v = v.copy()
            v[1 + len(CELLS)] = 0.0
            v[3 + 2 * len(CELLS)] = 0.0
        qi = integer_q(apply_k(q199, cstar, sstar, cell, zm, KParams.from_vec(v)))
        return float(np.sum(w * pinball_crps(qi, y)) + k_penalty(v, use_zm))

    res = minimize(
        obj, KParams().vec(), method="L-BFGS-B", options={"maxiter": maxiter, "ftol": 1e-9}
    )
    v = np.asarray(res.x)
    if not use_zm:
        v[1 + len(CELLS)] = 0.0
        v[3 + 2 * len(CELLS)] = 0.0
    return KParams.from_vec(v)


def randomised_pit(surv: np.ndarray, y: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """PIT = F(y-1) + U (F(y) - F(y-1)) on the integer grid; surv[:, k-1] = P(Y >= k). Row order is the caller's (fixed)."""
    kmax = surv.shape[1]
    yi = np.clip(y.astype(int), 0, kmax)
    cdf = np.concatenate(
        [np.zeros((len(y), 1)), 1.0 - surv], axis=1
    )  # cdf[:, k] = P(Y <= k-1) = F(k-1)
    cdf = np.concatenate([cdf, np.ones((len(y), 1))], axis=1)
    lo = cdf[np.arange(len(y)), yi]  # F(y-1)
    hi = cdf[np.arange(len(y)), yi + 1]  # F(y)
    return np.asarray(lo + rng.random(len(y)) * (hi - lo))


def fit_m(pit: np.ndarray, w: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Weighted empirical CDF G of the PIT (monotone, so already isotonic), clipped; returned as (u knots, G(u))."""
    o = np.argsort(pit, kind="stable")
    u = pit[o]
    g = np.cumsum(w[o]) / np.sum(w)
    return u, np.clip(g, EPS, 1 - EPS)


def apply_m(q199: np.ndarray, knots: tuple[np.ndarray, np.ndarray] | None) -> np.ndarray:
    """q'(tau) = q_A0'(G^-1(tau)); identity when knots is None."""
    if knots is None:
        return q199
    u, g = knots
    ginv = np.interp(CRPS_TAUS, g, u)  # G^-1 at the 199 taus
    pos = np.clip(ginv * NQ - 0.5, 0.0, NQ - 1.0)
    i = np.floor(pos).astype(int)
    f = pos - i
    j = np.minimum(i + 1, NQ - 1)
    q = q199[:, i] * (1 - f) + q199[:, j] * f
    return np.asarray(np.maximum.accumulate(np.maximum(q, 0.0), axis=1))


def fit_p(p_over: np.ndarray, over: np.ndarray, w: np.ndarray) -> np.ndarray:
    """P: Platt per (stat, side): sigmoid(p0 + p1 logit P_A0'(over)); LINE_CALIBRATION's ridge IRLS."""
    from nba.parlay.line_cal import fit_logistic

    x = np.log(np.clip(p_over, EPS, 1 - EPS) / (1 - np.clip(p_over, EPS, 1 - EPS)))
    return np.asarray(fit_logistic(np.column_stack([np.ones_like(x), x]), over, w=w))


def apply_p(p_over: np.ndarray, beta: np.ndarray) -> np.ndarray:
    x = np.log(np.clip(p_over, EPS, 1 - EPS) / (1 - np.clip(p_over, EPS, 1 - EPS)))
    return np.asarray(1.0 / (1.0 + np.exp(-(beta[0] + beta[1] * x))))


def shuffle_within(u: np.ndarray, groups: np.ndarray, seed: int) -> np.ndarray:
    """G1 (R1): permute u within each (date, stat) group; groups is an integer label per row."""
    rng = np.random.default_rng(seed)
    out = u.copy()
    order = np.argsort(groups, kind="stable")
    g = groups[order]
    cuts = np.flatnonzero(np.diff(g)) + 1
    for idx in np.split(order, cuts):
        out[idx] = u[rng.permutation(idx)]
    return out


# ============================================================================ s4: scoring


class GameBoot:
    """Paired percentile bootstrap over games (B 2,000, seed 0): multinomial game weights, shared by every contrast."""

    def __init__(self, game: np.ndarray, B: int = N_BOOT, seed: int = SEED) -> None:
        _, self.gi = np.unique(game, return_inverse=True)
        self.G = int(self.gi.max()) + 1 if len(self.gi) else 0
        self.W = (
            np.random.default_rng(seed)
            .multinomial(self.G, np.full(self.G, 1.0 / max(self.G, 1)), size=B)
            .astype(float)
        )

    def mean(
        self, v: np.ndarray, mask: np.ndarray | None = None, level: float = 95.0
    ) -> dict[str, float]:
        m = np.ones(len(v), bool) if mask is None else mask
        sv = np.bincount(self.gi[m], weights=v[m], minlength=self.G)
        sn = np.bincount(self.gi[m], minlength=self.G).astype(float)
        bm = (self.W @ sv) / np.maximum(self.W @ sn, 1e-12)
        a = (100.0 - level) / 2.0
        lo, hi = np.percentile(bm, [a, 100.0 - a])
        n = int(m.sum())
        return {
            "mean": float(v[m].mean()) if n else float("nan"),
            "lo": float(lo),
            "hi": float(hi),
            "n": n,
            "games": int((sn > 0).sum()),
        }


def brier(p: np.ndarray, o: np.ndarray) -> np.ndarray:
    return np.asarray((p - o) ** 2)


def lean_side(p_over: np.ndarray) -> np.ndarray:
    return np.asarray((p_over >= 0.5).astype(int))  # 1 = over-lean (side fixed by A0')


def c2_bin(p_lean: np.ndarray) -> np.ndarray:
    return np.asarray(np.digitize(p_lean, C2_EDGES))


def ci_inside(r: dict[str, float], band: float) -> bool:
    return bool(r["lo"] >= -band and r["hi"] <= band)


def point_within(r: dict[str, float], band: float) -> bool:
    return bool(abs(r["mean"]) <= band)


def pit_coverage(pit: np.ndarray) -> np.ndarray:
    return np.asarray((pit[:, None] < TAU19[None, :]).mean(axis=0))


@dataclass
class LineLegs:
    """Scored legs at the anchor line for one arm (stage 1 or 2). ``p_arm`` / ``p_base`` = P(over) of the arm and of A0'."""

    game: np.ndarray
    stat: np.ndarray
    side: np.ndarray  # 1 = over-lean, fixed by A0'
    role: np.ndarray  # 1 = starter
    cell: np.ndarray
    p_arm: np.ndarray
    p_base: np.ndarray
    over: np.ndarray


def check_c1(legs: LineLegs, boot: GameBoot, stage: int) -> tuple[bool, dict[str, Any]]:
    r = legs.over - legs.p_arm
    if stage == 1:
        cells_ = {
            f"{s}|{d}": boot.mean(r, (legs.stat == s) & (legs.side == d))
            for s in STATS
            for d in (0, 1)
        }
        return all(ci_inside(v, 0.03) for v in cells_.values()), cells_
    sides = {str(d): boot.mean(r, legs.side == d) for d in (0, 1)}
    ok = all(point_within(v, 0.03) and ci_inside(v, 0.035) for v in sides.values())
    return ok, sides


def check_c2(
    legs: LineLegs, boot: GameBoot, stage: int, labelled_bins: set[int] | None = None
) -> tuple[bool, dict[str, Any]]:
    """Bins of the arm's own lean-side chance, pooled over sides and stats; bins re-sized below 0.90 are labels."""
    lean_arm = np.where(legs.p_arm >= 0.5, legs.p_arm, 1 - legs.p_arm)
    hit = np.where(legs.p_arm >= 0.5, legs.over, 1 - legs.over)
    b = c2_bin(lean_arm)
    res = {str(k): boot.mean(hit - lean_arm, b == k) for k in range(3)}
    lab = labelled_bins or set()
    if stage == 1:
        ok = all(ci_inside(res[str(k)], 0.03) for k in range(3) if k not in lab)
    else:
        ok = all(point_within(res[str(k)], 0.03) for k in range(3) if k not in lab)
    return ok, res


def check_brier_floor(delta: np.ndarray, boot: GameBoot) -> tuple[bool, dict[str, Any]]:
    r = boot.mean(delta)
    return bool(r["mean"] <= FLOOR_BRIER and r["hi"] < 0), r


def check_no_loss(delta: np.ndarray, boot: GameBoot) -> tuple[bool, dict[str, Any]]:
    """G2 / G2b: point <= +0.001 and CI lower <= 0 (arm minus comparator)."""
    r = boot.mean(delta)
    return bool(r["mean"] <= 0.001 and r["lo"] <= 0), r


def check_d1(
    crps_delta: np.ndarray, stat: np.ndarray, boot: GameBoot
) -> tuple[bool, dict[str, Any]]:
    res = {s: boot.mean(crps_delta, stat == s, level=99.0) for s in STATS}
    return all(v["lo"] <= 0 for v in res.values()), res


def check_d3(pit: np.ndarray, stat: np.ndarray, stage: int) -> tuple[bool, dict[str, Any]]:
    band = 0.02 if stage == 1 else 0.03
    res = {s: float(np.abs(pit_coverage(pit[stat == s]) - TAU19).max()) for s in STATS}
    return all(v <= band for v in res.values()), res


def check_g3(legs: LineLegs, boot: GameBoot, stage: int) -> tuple[bool, dict[str, Any]]:
    r = legs.over - legs.p_arm
    key = legs.cell if stage == 1 else legs.role
    res = {
        f"{k}|{d}": boot.mean(r, (key == k) & (legs.side == d))
        for k in np.unique(key)
        for d in (0, 1)
    }
    return all(point_within(v, 0.05) for v in res.values() if v["n"] > 0), res


def check_g4(
    arm_brier: np.ndarray, base_rate_brier: np.ndarray, boot: GameBoot, stage: int
) -> tuple[bool, dict[str, Any]]:
    r = boot.mean(arm_brier - base_rate_brier)
    return (bool(r["hi"] < 0) if stage == 1 else bool(r["mean"] <= 0)), r


def check_g6(legs: LineLegs, boot: GameBoot) -> tuple[bool, dict[str, Any]]:
    r = legs.over - legs.p_arm
    res = {
        f"{s}|{d}": boot.mean(r, (legs.stat == s) & (legs.side == d)) for s in STATS for d in (0, 1)
    }
    return all(point_within(v, 0.06) for v in res.values() if v["n"] > 0), res


def check_g1(real_c3: float, null_c3: np.ndarray) -> tuple[bool, dict[str, Any]]:
    """R1: real K beats its season's null mean by >= 2 null sd and by >= 0.0015 (C3 pooled, lower is better)."""
    if len(null_c3) != N_SHUFFLE:
        raise RuleError("G1 needs exactly 50 shuffles")
    mu, sd = float(np.mean(null_c3)), float(np.std(null_c3, ddof=1))
    gap = real_c3 - mu
    return bool(gap <= -NULL_SD_MULT * sd and gap <= FLOOR_BRIER), {
        "null_mean": mu,
        "null_sd": sd,
        "gap": gap,
    }


def comparator_l(
    D: dict[str, Any],
    block_start: np.datetime64,
    books: tuple[str, ...] = ("pinnacle", "draftkings"),
) -> list[Any]:
    """L: LINE_CALIBRATION's own month-block fit (its harness arrays ``D``), strictly before ``block_start``."""
    from nba.parlay.line_cal import fit_cells

    return list(fit_cells(D, block_start, books, STATS))


# ============================================================================ s4: verdict words (R4, fixed order)

STAGE1_BINDING: tuple[str, ...] = ("C1", "C2", "C3", "D1", "D3", "D4", "G1", "G2", "G3", "G4", "G5")
STAGE2_BINDING: tuple[str, ...] = ("C1", "C2", "C3", "D1", "D3", "D4", "G3", "G4", "G6")
K_ONLY: tuple[str, ...] = ("G1", "G5")


def verdict(
    passed: dict[str, bool],
    stage: int,
    arm: str,
    invalid: set[str] | None = None,
    positive_control_passed: bool = False,
    d2_passed: bool = False,
    g6_kept: bool = True,
) -> str:
    """Rule s4 verdict words, applied in order: INVALID, NOT_FIXED, LINE_ONLY, NOT_HONEST, HONEST_DIST(_SHARPER).
    ``passed`` maps each binding check id to pass/fail; ``invalid`` lists checks whose P(pass | calibrated) < 0.90."""
    binding = list(STAGE1_BINDING if stage == 1 else STAGE2_BINDING)
    if arm != "K":
        binding = [c for c in binding if c not in K_ONLY]
    if stage == 2 and not g6_kept:
        binding = [c for c in binding if c != "G6"]
    missing = [c for c in binding if c not in passed]
    if missing:
        raise RuleError(f"verdict needs every binding check: missing {missing}")
    failed = {c for c in binding if not passed[c]}
    if positive_control_passed or (failed & (invalid or set())):
        return "INVALID"
    if "C3" in failed:
        return "NOT_FIXED"
    if not ({"C1", "C2", "C3"} & failed) and (
        ({"D1", "D3", "D4"} & failed) or (arm == "K" and "G5" in failed)
    ):
        return "LINE_ONLY"
    if failed:
        return "NOT_HONEST"
    return "HONEST_DIST_SHARPER" if (stage == 1 and d2_passed) else "HONEST_DIST"


# ============================================================================ R2 guard sizing (synthetic outcomes only)


def sized_pass_rate(
    p_arm: np.ndarray,
    game: np.ndarray,
    check: Callable[[np.ndarray, GameBoot], bool],
    draws: int = SIZING_DRAWS,
    seed: int = SEED,
) -> float:
    """P(pass | the arm is calibrated): y ~ Bernoulli(the arm's own stated P) on the real legs and games (R2).
    Uses a light bootstrap (B 200) inside each draw; never a real outcome."""
    rng = np.random.default_rng(seed)
    boot = GameBoot(game, B=200, seed=seed)
    ok = 0
    for _ in range(draws):
        y = (rng.random(len(p_arm)) < p_arm).astype(float)
        ok += bool(check(y, boot))
    return ok / draws


# ============================================================================ data loading (label-free unless refused)

GRID_COLS = [
    "game_id",
    "player_id",
    "game_date",
    "season",
    "stat",
    "c",
    "s",
    "p_ge",
    "starter10",
    "min10",
]


def load_oof(season: int, root: Path) -> pl.DataFrame:
    """Stored 2023-24 OOF rows WITHOUT the outcome column (label-free)."""
    guard_season(season)
    g = pl.read_parquet(root / MODEL_DIR / f"model_rows_{season}.parquet", columns=GRID_COLS)
    assert g["season"].n_unique() == 1 and int(g["season"][0]) == season
    return g.with_columns(
        pl.col("player_id").cast(pl.Int64), pl.col("game_date").dt.strftime("%Y-%m").alias("mo")
    )


def rebuild_block(gb: pl.DataFrame) -> dict[str, np.ndarray]:
    """One stat x month block: stored survival A0, continuous grid, q19, A0' rebuild, c*, s*."""
    c, s = gb["c"].to_numpy(), gb["s"].to_numpy()
    pge = gb["p_ge"].to_list()
    zq = block_zq_mid(c, s, pge)
    q199 = hist_q199(c, s, zq)
    q19 = q19_from_q199(q199)
    a0p = q199_from_q19(q19)
    kmax = max(len(p) for p in pge)
    a0 = np.zeros((len(pge), kmax))
    for i, p in enumerate(pge):
        a0[i, : len(p)] = p
    cs, ss = centre_scale(q19)
    return {"q199": q199, "q19": q19, "a0p": a0p, "a0": a0, "cstar": cs, "sstar": ss}


def load_r_arrays(root: Path) -> dict[str, np.ndarray]:
    path = root / R_ARRAYS
    if file_sha256(path) != R_SHA256:
        raise RuleError("R arrays sha256 differs from the pin")
    z = np.load(path, allow_pickle=False)
    keep = ("game", "player", "stat", "point", "season", "bench", "pm", "CAL_rung", "A0")
    out = {k: z[k] for k in keep}  # 'hit' (an outcome) is never read here
    if len(out["game"]) != R_ROWS or tuple(sorted(set(out["season"].tolist()))) != R_SEASONS:
        raise RuleError("R arrays row count or season set differs from the pin")
    return out


# ============================================================================ s16 checklist F1-F9 (label-free)


def f1_identity(root: Path) -> dict[str, Any]:
    """K with a = b = 0 and M with G = identity reproduce A0' exactly, every stat-season (survival vectors)."""
    worst = 0.0
    n = 0
    for season in SEASONS:
        g = load_oof(season, root)
        for (_stat, _mo), gb in g.group_by(["stat", "mo"], maintain_order=True):
            b = rebuild_block(gb)
            kmax = b["a0"].shape[1] + 5
            base = survival(b["a0p"], kmax)
            zm = np.full(len(gb), np.nan)
            cell = cells(gb["starter10"].to_numpy(), gb["min10"].to_numpy())
            k_id = survival(apply_k(b["a0p"], b["cstar"], b["sstar"], cell, zm, KParams()), kmax)
            m_id = survival(apply_m(b["a0p"], None), kmax)
            worst = max(worst, float(np.abs(k_id - base).max()), float(np.abs(m_id - base).max()))
            n += len(gb)
    return {"max_abs_diff": worst, "rows": n, "pass": worst == 0.0}


def f2_planted_future(root: Path, maxiter: int = 5) -> dict[str, Any]:
    """Synthetic labels drawn from A0' (never real). Every block: the fit window holds no row on or after the block start,
    and garbage planted on those rows leaves the window inputs byte-identical. First and last mapped block of each
    (season, stat): K and M fitted on the synthetic window are identical with and without the planted garbage, and a
    positive control (garbage inside the window) moves both fits."""
    rng = np.random.default_rng(SEED)
    probes: list[dict[str, Any]] = []
    window_ok = True
    for season in SEASONS:
        g = load_oof(season, root).sort(["stat", "game_date", "game_id", "player_id"])
        for stat in STATS:
            gs = g.filter(pl.col("stat") == stat)
            parts = [
                rebuild_block(gb)
                | {
                    "date": gb["game_date"].to_numpy().astype("datetime64[D]"),
                    "cell": cells(gb["starter10"].to_numpy(), gb["min10"].to_numpy()),
                }
                for _, gb in gs.group_by("mo", maintain_order=True)
            ]
            q = np.vstack([p["a0p"] for p in parts])
            cs = np.concatenate([p["cstar"] for p in parts])
            ss = np.concatenate([p["sstar"] for p in parts])
            dates = np.concatenate([p["date"] for p in parts])
            cell = np.concatenate([p["cell"] for p in parts])
            u = rng.random(len(cs))
            idx = np.clip((u * NQ).astype(int), 0, NQ - 1)
            y = np.ceil(q[np.arange(len(u)), idx] - 0.5).clip(
                0
            )  # synthetic: a draw from each row's own A0' grid
            starts = sorted({np.datetime64(d, "M").astype("datetime64[D]") for d in dates})
            mapped = [s0 for s0 in starts if window_mask(dates, s0).sum() >= MIN_STAT_ROWS]
            for s0 in starts:
                wm = window_mask(dates, s0)
                y_g = y.copy()
                y_g[~wm] = 1e6
                window_ok &= bool(
                    np.array_equal(y[wm], y_g[wm])
                    and dates[wm].max(initial=np.datetime64("1900-01-01")) < s0
                )
            for s0 in [mapped[0], mapped[-1]] if mapped else []:
                wm = window_mask(dates, s0)
                w = weights(dates[wm], s0)
                zm = np.full(int(wm.sum()), np.nan)
                y_plant = y.copy()
                y_plant[~wm] = 1e6
                y_pos = y.copy()
                y_pos[np.flatnonzero(wm)[: max(1, int(wm.sum()) // 10)]] = 1e3
                kf = [
                    fit_k(q[wm], cs[wm], ss[wm], cell[wm], zm, yy[wm], w, maxiter=maxiter).vec()
                    for yy in (y, y_plant, y_pos)
                ]
                surv = survival(q[wm], int(np.ceil(q[wm].max())) + 2)
                mf = [
                    fit_m(randomised_pit(surv, yy[wm], np.random.default_rng(SEED)), w)[1]
                    for yy in (y, y_plant, y_pos)
                ]
                probes.append(
                    {
                        "season": season,
                        "stat": stat,
                        "block": str(s0),
                        "fit_rows": int(wm.sum()),
                        "K_planted_identical": bool(np.array_equal(kf[0], kf[1])),
                        "K_positive_moves": bool(not np.array_equal(kf[0], kf[2])),
                        "M_planted_identical": bool(np.array_equal(mf[0], mf[1])),
                        "M_positive_moves": bool(not np.array_equal(mf[0], mf[2])),
                    }
                )
                print(f"F2 {season} {stat} {s0} n={int(wm.sum())}", flush=True)
    ok = window_ok and all(
        p["K_planted_identical"]
        and p["K_positive_moves"]
        and p["M_planted_identical"]
        and p["M_positive_moves"]
        for p in probes
    )
    return {"every_block_window_clean": window_ok, "probes": probes, "pass": ok}


def rebuild_bar(a0p_surv: np.ndarray, a0_surv: np.ndarray) -> dict[str, Any]:
    d = np.abs(a0p_surv - a0_surv)
    share = float((d <= REBUILD_TOL).mean()) if d.size else float("nan")
    one, two = (float((d <= k / NQ + 1e-12).mean()) if d.size else float("nan") for k in (1, 2))
    return {
        "pairs": int(d.size),
        "share_within": share,
        "share_within_1_sample": one,  # descriptive: one of 199 grid samples = 0.00503
        "share_within_2_samples": two,
        "max": float(d.max()) if d.size else float("nan"),
        "pass": bool(share >= REBUILD_SHARE),
    }


def f3_rebuild(
    root: Path, anchors: dict[int, pl.DataFrame], r: dict[str, np.ndarray]
) -> dict[str, Any]:
    """|P_A0'(Y >= k) - P_A0(Y >= k)| <= 0.002 on >= 99%: (i) at the anchor, (ii) every integer k within +-3 s*, (iii) every R rung."""
    out: dict[str, Any] = {}
    at_a, at_b, band_a, band_b, rung_a, rung_b = ([] for _ in range(6))
    rkey = pl.DataFrame(
        {
            "game_id": r["game"].astype(str),
            "player_id": r["player"].astype(np.int64),
            "stat": r["stat"].astype(str),
            "point": r["point"],
        }
    )
    for season in SEASONS:
        g = load_oof(season, root)
        an = anchors[season].select("game_id", pl.col("player_id").cast(pl.Int64), "stat", "line")
        for (_stat, _mo), gb in g.group_by(["stat", "mo"], maintain_order=True):
            b = rebuild_block(gb)
            kmax = b["a0"].shape[1]
            sp = survival(b["a0p"], kmax)
            keys = gb.select("game_id", "player_id", "stat").with_row_index("i")
            j = keys.join(an, on=["game_id", "player_id", "stat"], how="inner")
            if j.height:
                i = j["i"].to_numpy()
                k = np.ceil(j["line"].to_numpy()).astype(int)  # P(Y > x.5) = P(Y >= x.5 + 0.5)
                ok = k <= kmax
                at_a.append(p_ge(b["a0p"][i[ok]], k[ok]))
                at_b.append(b["a0"][i[ok], k[ok] - 1])
                for ii, kk, ss in zip(i, k, b["sstar"][i], strict=True):
                    ks = np.arange(
                        max(1, int(np.ceil(kk - 3 * ss))), min(kmax, int(np.floor(kk + 3 * ss))) + 1
                    )
                    if ks.size:
                        band_a.append(sp[ii, ks - 1])
                        band_b.append(b["a0"][ii, ks - 1])
            jr = keys.join(rkey, on=["game_id", "player_id", "stat"], how="inner")
            if jr.height:
                i = jr["i"].to_numpy()
                k = np.ceil(jr["point"].to_numpy()).astype(int)
                ok = (k >= 1) & (k <= kmax)
                rung_a.append(p_ge(b["a0p"][i[ok]], k[ok]))
                rung_b.append(b["a0"][i[ok], k[ok] - 1])
        print(f"F3 {season} done", flush=True)
    for name, a, bb in (
        ("anchor", at_a, at_b),
        ("band_pm3s", band_a, band_b),
        ("r_rungs", rung_a, rung_b),
    ):
        out[name] = (
            rebuild_bar(np.concatenate(a), np.concatenate(bb)) if a else {"pairs": 0, "pass": False}
        )
    out["pass"] = all(out[k]["pass"] for k in ("anchor", "band_pm3s", "r_rungs"))
    return out


def f7_pin(root: Path) -> dict[str, Any]:
    path = root / R_ARRAYS
    sha = file_sha256(path)
    z = np.load(path, allow_pickle=False)
    seasons = sorted({int(x) for x in z["season"].tolist()})
    rows = len(z["season"])
    return {
        "sha256": sha,
        "rows": rows,
        "seasons": seasons,
        "pass": bool(sha == R_SHA256 and rows == R_ROWS and tuple(seasons) == R_SEASONS),
    }


def f8_anchor(root: Path) -> tuple[dict[str, Any], dict[int, pl.DataFrame]]:
    """Rebuild 2023-24 consensus with the frozen list; count anchors that differ from the stored pairs' consensus."""
    import duckdb

    from research.eval.odds_history_eval import MARKET_STAT

    def load_quotes(season: int, db: Path) -> pl.DataFrame:
        """odds_history t60 prop quotes of one season (the ODDS_HISTORY loader's columns; t60 filtered at the source)."""
        guard_season(season)
        con = duckdb.connect(str(db), read_only=True)
        try:
            markets = ",".join(f"'{m}'" for m in MARKET_STAT)
            return con.execute(
                "SELECT game_id, snapshot_kind, snapshot_ts, requested_at, book, market, player_name, player_id, side, "
                f"point, price_american FROM odds_history WHERE season = {int(season)} AND snapshot_kind = 't60' "
                f"AND market IN ({markets})"
            ).pl()
        finally:
            con.close()

    out: dict[str, Any] = {}
    anchors: dict[int, pl.DataFrame] = {}
    for season in SEASONS:
        q = load_quotes(season, root / ODDS_DB)
        books = sorted(set(q["book"].unique().to_list()))
        cons = consensus_anchor(q)
        anchors[season] = cons
        stored = (
            pl.read_parquet(
                root / PAIRS_DIR / f"pairs_{season}.parquet",
                columns=["game_id", "player_id", "stat", "book", "snapshot_kind", "line"],
            )
            .filter((pl.col("book") == "consensus") & (pl.col("snapshot_kind") == "t60"))
            .select(
                "game_id",
                pl.col("player_id").cast(pl.Int64),
                "stat",
                pl.col("line").alias("stored_line"),
            )
        )
        j = cons.select("game_id", pl.col("player_id").cast(pl.Int64), "stat", "line").join(
            stored, on=["game_id", "player_id", "stat"], how="full", coalesce=True
        )
        both = j.filter(pl.col("line").is_not_null() & pl.col("stored_line").is_not_null())
        out[str(season)] = {
            "books_in_history": books,
            "exchanges_dropped": sorted(set(books) & set(EXCHANGES)),
            "rebuilt_anchors_x5": int(cons.height),
            "stored_consensus_rows": int(stored.height),
            "both": int(both.height),
            "changed_point": int((both["line"] - both["stored_line"]).abs().gt(1e-9).sum()),
            "only_rebuilt": int(j.filter(pl.col("stored_line").is_null()).height),
            "only_stored": int(j.filter(pl.col("line").is_null()).height),
        }
        print(f"F8 {season}: {json.dumps(out[str(season)])}", flush=True)
        del q
    out["pass"] = all(out[str(s)]["rebuilt_anchors_x5"] > 0 for s in SEASONS)
    return out, anchors


def build_feats_2024(db_path: str) -> pl.DataFrame:
    """Production's feature frame (season <= 2024), read-only; the function the OOF rows came from."""
    import yaml

    from nba.eval.context_residual_eval import load_inputs
    from nba.props.context_residual import (
        ContextResidualConfig,
        build_features,
        flagged_from_availability,
    )

    elo = {
        k: float(v)
        for k, v in yaml.safe_load((ROOT / "configs/mov_elo_tuned.yaml").read_text()).items()
    }
    cfg = ContextResidualConfig(
        **yaml.safe_load((ROOT / "configs/context_residual.yaml").read_text()).get("model", {})
    )
    games, pgs, static, avail = load_inputs(db_path, None)
    assert int(games["season"].max()) <= MAX_SEASON  # type: ignore[arg-type]
    flagged, _ = flagged_from_availability(avail, games, cfg.report, max_season=MAX_SEASON)
    return build_features(games, pgs, static, flagged, elo)


def f4_features(root: Path, feats: pl.DataFrame) -> dict[str, Any]:
    g = (
        load_oof(2024, root)
        .filter(pl.col("stat") == "pts")
        .select("game_id", "player_id", "min10", "starter10")
    )
    f = feats.select(
        "game_id",
        pl.col("player_id").cast(pl.Int64),
        pl.col("min10").alias("f_min10"),
        pl.col("starter10").alias("f_starter10"),
    )
    j = g.join(f, on=["game_id", "player_id"], how="left")
    miss = int(j["f_min10"].null_count())
    d1 = (j["min10"] - j["f_min10"]).abs()
    d2 = (j["starter10"] - j["f_starter10"]).abs()
    bad1 = int((d1 > FEAT_TOL).sum())
    bad2 = int((d2 > FEAT_TOL).sum())
    return {
        "rows": j.height,
        "missing": miss,
        "min10_rows_over_tol": bad1,
        "starter10_rows_over_tol": bad2,
        "min10_max_abs": float(d1.max() or 0.0),  # type: ignore[arg-type]
        "starter10_max_abs": float(d2.max() or 0.0),  # type: ignore[arg-type]
        "pass": bool(miss == 0 and bad1 == 0 and bad2 == 0),
    }


def f5_f6_production(root: Path, feats: pl.DataFrame, month: str = "2024-11") -> dict[str, Any]:
    """F5: current production code refit for one 2024 month block (train strictly before it; the scored month's outcomes
    are not read) reproduces the stored grid within the R5 bar on every row. F6: production's live q_grid path
    (``ContextResidualModel.predict`` at the 19 taus, nba/props/forward.py) vs the history rebuild (19 points read off the
    identified 199 grid), on the same rows."""
    import yaml

    from nba.props.context_residual import (
        ContextResidualConfig,
        ContextResidualModel,
        stat_feature_names,
        stat_frame,
    )
    from research.eval.odds_history_eval import _raw_quantiles

    cfg = ContextResidualConfig(
        **yaml.safe_load((ROOT / "configs/context_residual.yaml").read_text()).get("model", {})
    )
    start = np.datetime64(f"{month}-01")
    stored = load_oof(2024, root).filter(pl.col("mo") == month)
    f5: dict[str, Any] = {}
    f6: dict[str, Any] = {}
    for stat in STATS:
        sf = stat_frame(feats, stat)
        names = stat_feature_names(stat)
        train = sf.filter(pl.col("game_date") < start.astype(object)).sort(
            ["game_date", "game_id", "player_id"]
        )
        nxt = (start.astype("datetime64[M]") + 1).astype("datetime64[D]")
        block = sf.filter(
            (pl.col("game_date") >= start.astype(object))
            & (pl.col("game_date") < nxt.astype(object))
            & (pl.col("season") == 2024)
        ).drop("y", strict=False)
        model = ContextResidualModel(stat, cfg, names).fit(train)
        c, s = model.predict_components(block)
        assert model.z_sorted is not None
        q = _raw_quantiles()(
            c, s, model.z_sorted, CRPS_TAUS
        )  # production's 199 grid (as the OOF builder)
        st = stored.filter(pl.col("stat") == stat)
        keys = block.select("game_id", pl.col("player_id").cast(pl.Int64)).with_row_index("i")
        j = (
            st.select("game_id", "player_id", "p_ge", "c", "s")
            .with_row_index("k")
            .join(keys, on=["game_id", "player_id"], how="inner")
        )
        i = j["i"].to_numpy()
        pg = j["p_ge"].to_list()
        kmax = max(len(p) for p in pg)
        a0 = np.zeros((len(pg), kmax))
        for r, p in enumerate(pg):
            a0[r, : len(p)] = p
        cur = survival(q[i], kmax)
        d = np.abs(cur - a0)
        rows_ok = (d <= REBUILD_TOL).all(axis=1)
        f5[stat] = {
            "rows_stored": st.height,
            "rows_matched": int(len(i)),
            "rows_within_bar": int(rows_ok.sum()),
            "max_abs": float(d.max()),
            "max_abs_dc": float(np.abs(c[i] - j["c"].to_numpy()).max()),
            "max_abs_ds": float(np.abs(s[i] - j["s"].to_numpy()).max()),
        }
        # F6, function equality on the SAME model and rows (data and refit differences removed):
        # (a) the live writer: ContextResidualModel.predict at the 19 taus (nba/props/forward.py:_ctx_row's q_grid);
        # (b) the history rebuild's function: the 199-point production grid read at tau * 199 - 0.5.
        _, live19 = model.predict(block, TAU19)
        hist19 = q19_from_q199(q)
        dl = np.abs(live19 - hist19)
        # (c) descriptive: the stored OOF rows' identified grid vs the refit's, same rows (data-version and refit drift)
        sub = st.join(keys, on=["game_id", "player_id"], how="inner")
        zq = block_zq_mid(sub["c"].to_numpy(), sub["s"].to_numpy(), sub["p_ge"].to_list())
        stored19 = q19_from_q199(hist_q199(sub["c"].to_numpy(), sub["s"].to_numpy(), zq))
        ds = np.abs(live19[sub["i"].to_numpy()] - stored19)
        f6[stat] = {
            "rows": int(len(dl)),
            "max_abs_q19_same_model": float(dl.max()),
            "p99_abs_q19_same_model": float(np.percentile(dl, 99)),
            "max_abs_q19_vs_stored_oof": float(ds.max()),
            "p99_abs_q19_vs_stored_oof": float(np.percentile(ds, 99)),
        }
        print(f"F5/F6 {stat}: {json.dumps(f5[stat])} {json.dumps(f6[stat])}", flush=True)
    f5["pass"] = all(f5[s]["rows_within_bar"] == f5[s]["rows_stored"] for s in STATS)
    f6["writer"] = (
        "nba/props/forward.py:_ctx_row <- predict_rows(models, feats, stat, QUANTILE_TAUS) -> ContextResidualModel.predict"
    )
    f6["bar"] = FEAT_TOL
    f6["pass"] = all(f6[s]["max_abs_q19_same_model"] <= FEAT_TOL for s in STATS)
    return {"F5": f5, "F6": f6}


#: section 7 of the rule (rev 2), the values F9 must reproduce within +-0.03
SECTION7: dict[str, float] = {
    "stage1_2023.C1_cells_ci03": 0.925,
    "stage1_2024.C1_cells_ci03": 0.945,
    "stage1_2023.C2_pooled_ci03": 1.00,
    "stage1_2024.C2_pooled_ci03": 1.00,
    "stage1_2023.C2_by_side_ci03": 0.30,
    "stage1_2024.C2_by_side_ci03": 0.56,
    "stage1_2023.G3_cell_side_pt05_pooledstats": 0.95,
    "stage1_2024.G3_cell_side_pt05_pooledstats": 0.975,
    "stage1_2023.G3_role_side_pt05": 1.00,
    "stage1_2024.G3_role_side_pt05": 1.00,
    "stage1_2023.D3_max02": 1.00,
    "stage1_2024.D3_max02": 1.00,
    "live_proxy_200_games.C1_pooled_side_ci035": 0.98,
    "live_proxy_200_games.C1_pooled_side_ci03": 0.895,
    "live_proxy_200_games.C1_pooled_side_pt03": 1.00,
    "live_proxy_200_games.C2_pooled_pt03": 0.96,
    "live_proxy_200_games.C2_pooled_ci03": 0.12,
    "live_proxy_200_games.G3_cell_side_pt05": 0.47,
    "live_proxy_200_games.G3_role_side_pt05": 1.00,
    "live_proxy_200_games.D3_max02": 0.85,
    "live_proxy_200_games.D3_max03": 0.9975,
    "live_proxy_200_games.C1_cells_pt05": 0.98,
}


def f9_sizing(python: str) -> dict[str, Any]:
    path = ROOT / SIZING_FROZEN
    sha = file_sha256(path)
    t0 = time.time()
    out = subprocess.run(
        [python, "-I", str(path)], capture_output=True, text=True, check=True, cwd=ROOT
    ).stdout
    res = json.loads(out)
    rows = []
    for key, want in SECTION7.items():
        top, chk = key.split(".")
        got = float(res[top]["pass_rate"][chk])
        rows.append(
            {"check": key, "section7": want, "reproduced": got, "ok": abs(got - want) <= 0.03}
        )
    return {
        "sha256": sha,
        "seconds": round(time.time() - t0, 1),
        "rows": rows,
        "pass": all(r["ok"] for r in rows),
    }


def checklist(
    root: Path, db_path: str, python: str, only: set[str] | None = None
) -> dict[str, Any]:
    res: dict[str, Any] = {"started": time.strftime("%Y-%m-%d %H:%M:%S %Z"), "root": str(root)}
    want = only or {f"F{i}" for i in range(1, 10)}
    if "F7" in want:
        res["F7"] = f7_pin(root)
    if "F1" in want:
        res["F1"] = f1_identity(root)
    anchors: dict[int, pl.DataFrame] = {}
    with heavy_lock(root / LOCK):
        if want & {"F8", "F3"}:
            res["F8"], anchors = f8_anchor(root)
        if "F3" in want:
            res["F3"] = f3_rebuild(root, anchors, load_r_arrays(root))
        if want & {"F4", "F5", "F6"}:
            feats = build_feats_2024(db_path)
            print(f"features built: {feats.height} rows", flush=True)
            if "F4" in want:
                res["F4"] = f4_features(root, feats)
            if want & {"F5", "F6"}:
                res.update(f5_f6_production(root, feats))
            del feats
    if "F2" in want:
        res["F2"] = f2_planted_future(root)
    if "F9" in want:
        res["F9"] = f9_sizing(python)
    res["finished"] = time.strftime("%Y-%m-%d %H:%M:%S %Z")
    return res


def main(argv: list[str] | None = None) -> int:  # pragma: no cover - CLI
    ap = argparse.ArgumentParser(prog="dist_recal_eval")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("checklist")
    c.add_argument("--data-root", default=str(ROOT))
    c.add_argument("--db", default="data/backups/nba_20261201.duckdb")
    c.add_argument("--only", default="")
    c.add_argument("--out", default=str(OUT_DIR / "checklist.json"))
    s1 = sub.add_parser("stage1")
    s1.add_argument("--sha")
    s1.add_argument("--line-cal-live-result")
    a = ap.parse_args(argv)
    if a.cmd == "checklist":
        root = Path(a.data_root)
        os.environ.setdefault("POLARS_MAX_THREADS", "4")
        only = {x.strip() for x in a.only.split(",") if x.strip()} or None
        res = checklist(root, str(root / a.db), os.environ.get("PYTHON_FOR_SIZING", "python"), only)
        out = Path(a.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(res, indent=2, default=str))
        print(
            json.dumps(
                {k: v.get("pass") if isinstance(v, dict) else v for k, v in res.items()}, indent=1
            )
        )
        return 0
    require_real_outcome_ok(a.sha, a.line_cal_live_result)
    raise RuleError("stage 1 scoring is written after the freeze review of this harness; refusing")


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
