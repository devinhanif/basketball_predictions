# ruff: noqa: E501
"""GAME_SCRIPTS_FORWARD harness (docs/prereg/GAME_SCRIPTS_FORWARD.md). Read-only everywhere.

Commands
  status  label-free: window counts, stamp coverage, the projected look date, optionally the family-S
          leg count (``--s-legs``). Reads no score value: finals are a boolean computed in SQL.
  dryrun  the whole scoring pipeline on SYNTHETIC games and legs only (no database is opened).
  run     the one look. Real clock only: no command takes a date and no function takes a clock.
          Refuses unless the rule is frozen (``verify_frozen``: the freeze commit is found by its
          message, is an ancestor of HEAD, and its rule text hashes to ``RULE_SHA256``), the scored
          code and pinned inputs are unchanged since the freeze commit, the look is open, and no
          results file exists here or anywhere in git history. Family S is computed only when
          LINE_CAL_LIVE's results file exists; otherwise it is written as DEFERRED and ``run-s``
          computes it later at the same D.
  forecasts  DRAFT ONLY (refuses once ``RULE_SHA256`` is set): the five P(script) on the real stamps of
          season-2026 games already listed, through the served code path (rounding, mu_t, script_prior),
          with the integrity checks. Label-free: it reads earlier games' scores only as the app's mu_t
          input and never a margin or total of a game it forecasts; no outcome, no word.
  run-s   family S at the recorded D, once LINE_CAL_LIVE's results exist. Builds the legs (label-free)
          before it reads any outcome. Refuses a second time.

Guards
  * Only ``season = 2026``, game id prefix ``002``, is ever scored or read as an input to the scored
    number; any other season in a scored frame raises (``refuse_seasons``). The as-of total feature
    reads season-2026 games only, as the app's game-scripts export does (rule 4.4, Devin's O3a as
    re-picked after the adversary's B1). Season 2025 is never read.
  * Every function that reads a score of a window game (outcomes, the as-of total feature, player stats)
    takes a ``LookState`` and raises unless it is open. ``run`` and ``run-s`` get theirs only from
    ``look_state`` on the real clock (``_today_et``); the draft-only ``forecasts`` builds an input-only
    state to read earlier games' totals as the app's ``mu_t`` input, and refuses once the rule is frozen.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import subprocess
import sys
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import duckdb
import numpy as np
import polars as pl
from numpy.typing import NDArray

ET = ZoneInfo("America/New_York")
F64 = NDArray[np.float64]

RULE_ID = "GAME_SCRIPTS_FORWARD"
RULE_DOC = "docs/prereg/GAME_SCRIPTS_FORWARD.md"
MARKER = "=== RESULTS BELOW ==="
RULE_SHA256: str | None = None  # set in the freeze commit itself (rule text sha256)
FREEZE_MSG = (
    "prereg(GAME_SCRIPTS_FORWARD): "  # the freeze commit's subject starts with this + RULE_SHA256
)
CODE_PATHS = ("nba", "research/eval")  # M2 (rev 4): no tracked or untracked change here at the look
OUT_REL = "reports/prereg_game_scripts_forward/results.json"
OUT_S_REL = "reports/prereg_game_scripts_forward/results_s.json"
LINE_CAL_LIVE_RESULTS = "reports/prereg_line_cal_live/results.json"
JOINT_MODEL_REL = "data/parlay/joint_model.json"
COMBO_PARAMS_REL = "nba/parlay/combo_params_v1.json"
JOINT_MODEL_SHA8 = "a2b4c4a9"
COMBO_PARAMS_SHA8 = "1a85bb31"
LINE_CAL_MAP_REL = "nba/parlay/line_cal_map_v1.json"
LINE_CAL_MAP_SHA8 = "c46aef41"

SEASON = 2026
PREFIX = "002"
FOUR = ("blowout", "close", "shootout", "grind")  # the served scripts (``combo.SCRIPTS``)
SCRIPTS = (
    *FOUR,
    "regular",
)  # revision 3: the regular game is the complement of the union of the four
D_SCRIPTS = ("blowout", "close")  # family D (C2 default b: regular is printed, no word)
RELI_SCRIPTS = ("blowout", "close", "regular")  # the scripts whose P varies by game (through mu_m)
S_I_SCRIPTS = (
    FOUR  # regular's conditional is the unconditional number (no shift), so S-i is identically 0
)
S_WORDS = (
    False  # rule line 9 default: family S is DESCRIPTIVE (no word); Devin's alternative sets True
)
STATS = ("pts", "reb", "ast", "fg3m")
N_LOOK = 750
N_MIN = 600
BACKSTOP = date(2027, 3, 28)
FREEZE_DEADLINE = date(2026, 12, 28)  # M3: a later freeze cannot reach N_MIN at 95% coverage
SETTLE_H = 36
B = 2000
SEED = 20261110
TOL_P = 0.05
MISCAL_FLOOR = 0.02
D_FLOOR = -0.002
TOL_S = 0.03
S_MIN_GAMES = 150
S_MIN_LEGS = 2000
UNFORECAST_MAX = 0.05
WIN_MODEL = "rung0_injury_elo"
WIN_VERSION = (
    "v2"  # production version in force at the freeze (asserted then); words use this segment only
)
REL_BINS = {
    "blowout": (0.0, 0.30, 0.35, 0.40, 0.50, 1.0),
    "close": (0.0, 0.20, 0.25, 0.30, 1.0),
    "regular": (
        0.0,
        0.16,
        0.18,
        1.0,
    ),  # S5: from the label-free P range on 303 stamps (0.117-0.190)
}
MU_M_BINS = (0.0, 5.0, 10.0, math.inf)
BLOWOUT_ABS, CLOSE_ABS, TOTAL_DELTA = 15, 5, 12.0


class Refused(RuntimeError):
    """The harness will not do this (rule guard)."""


# ---------------------------------------------------------------- guards


def refuse_seasons(seasons: Sequence[int]) -> None:
    bad = sorted({int(s) for s in seasons} - {SEASON})
    if bad:
        raise Refused(f"only season {SEASON} is scored; got {bad} (season 2025 is the holdout)")


def rule_text_sha(path: Path) -> str:
    text = path.read_text()
    head = text.split("\n" + MARKER + "\n", 1)[0] + "\n"
    return hashlib.sha256(head.encode()).hexdigest()


def _git(repo: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", "-C", str(repo), *args], check=check, capture_output=True, text=True
    )


def verify_frozen(repo: Path) -> str:
    """The freeze commit's sha, or Refused. The commit is found by its message (never a constant set
    after the fact), must be unique and an ancestor of HEAD, and its rule text must hash to
    ``RULE_SHA256``; the working rule text must too, with a FROZEN status line."""
    if RULE_SHA256 is None:
        raise Refused("rule not frozen: RULE_SHA256 unset")
    msg = FREEZE_MSG + RULE_SHA256
    found = _git(
        repo, "log", "--all", "-F", f"--grep={msg}", "--format=%H%x09%s"
    ).stdout.splitlines()
    hits = [ln.split("\t", 1)[0] for ln in found if ln.split("\t", 1)[-1].startswith(msg)]
    if len(hits) != 1:
        raise Refused(f"expected exactly one freeze commit '{msg[:40]}...', found {len(hits)}")
    c = hits[0]
    if _git(repo, "merge-base", "--is-ancestor", c, "HEAD", check=False).returncode != 0:
        raise Refused(f"freeze commit {c[:8]} is not an ancestor of HEAD")
    at = _git(repo, "show", f"{c}:{RULE_DOC}").stdout
    head = at.split("\n" + MARKER + "\n", 1)[0] + "\n"
    if hashlib.sha256(head.encode()).hexdigest() != RULE_SHA256:
        raise Refused(f"rule text at {c[:8]} does not hash to RULE_SHA256")
    doc = repo / RULE_DOC
    got = rule_text_sha(doc)
    if got != RULE_SHA256:
        raise Refused(f"rule text sha {got[:8]} != frozen {RULE_SHA256[:8]}")
    status = next((ln for ln in doc.read_text().splitlines() if ln.startswith("Status:")), "")
    if "FROZEN" not in status:
        raise Refused("status line does not say FROZEN")
    times = _git(repo, "show", "-s", "--format=%cI%x09%P", c).stdout.strip().split("\t")
    own = datetime.fromisoformat(times[0])
    parents = times[1].split() if len(times) > 1 else []
    if parents:
        par = datetime.fromisoformat(
            _git(repo, "show", "-s", "--format=%cI", parents[0]).stdout.strip()
        )
        if own < par:
            raise Refused(
                f"freeze commit {c[:8]} has a committer date before its parent's ({own} < {par})"
            )
    if own.astimezone(ET).date() > FREEZE_DEADLINE:
        raise Refused(
            f"freeze commit dated {own.astimezone(ET).date()} is past the deadline {FREEZE_DEADLINE}"
        )
    return c


def verify_code_unchanged(repo: Path, commit: str) -> None:
    """The look executes the freeze commit itself (rule 4.1, M2): HEAD is the freeze commit, and there is
    no tracked or untracked change under ``nba/`` or ``research/eval/``."""
    head = _git(repo, "rev-parse", "HEAD").stdout.strip()
    if head != commit:
        raise Refused(
            f"HEAD {head[:8]} is not the freeze commit {commit[:8]}: run from a worktree at it"
        )
    dirty = _git(
        repo, "status", "--porcelain", "--untracked-files=all", "--", *CODE_PATHS
    ).stdout.strip()
    if dirty:
        raise Refused(f"tracked or untracked changes under {', '.join(CODE_PATHS)}: {dirty[:200]}")


SERVED_MODULES = (
    "nba.parlay.combo",
    "nba.parlay.combo_hist",
    "nba.parlay.combo_build",
    "nba.parlay.game_model",
    "nba.export.combo_stage",
    "nba.export.build",
)


def verify_served_modules(repo: Path) -> None:
    """The served modules are imported from this repo, not from another tree on ``sys.path``."""
    import importlib

    root = repo.resolve()
    for name in SERVED_MODULES:
        f = getattr(importlib.import_module(name), "__file__", None)
        if f is None or not Path(f).resolve().is_relative_to(root):
            raise Refused(f"{name} is loaded from {f}, not from {root}")


def verify_no_earlier_look(repo: Path, rel: str) -> None:
    if (repo / rel).exists():
        raise Refused(f"{rel} exists: one look only")
    if _git(repo, "log", "--all", "--format=%H", "--", rel).stdout.strip():
        raise Refused(f"{rel} exists in git history: one look only")


def sha8(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def freeze_et_date(root: Path, commit: str) -> date:
    out = subprocess.run(
        ["git", "-C", str(root), "show", "-s", "--format=%cI", commit],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()
    return datetime.fromisoformat(out).astimezone(ET).date()


# ---------------------------------------------------------------- script priors and outcomes


def _phi(x: float) -> float:
    return 0.5 * math.erfc(-x / math.sqrt(2.0))


def _ppf(p: float) -> float:
    from statistics import NormalDist

    return NormalDist().inv_cdf(min(max(p, 1e-12), 1 - 1e-12))


def logit(p: float) -> float:
    p = min(max(p, 1e-6), 1 - 1e-6)
    return math.log(p / (1 - p))


def priors(mu_m: float, mu_t: float, sd_m: float, sd_t: float) -> dict[str, float]:
    """P(script) via the served function (``combo.script_prior``)."""
    from nba.parlay import combo

    shared = {
        "scripts": {
            "definitions": {
                "blowout_abs_margin": BLOWOUT_ABS,
                "close_abs_margin": CLOSE_ABS,
                "total_delta": TOTAL_DELTA,
            }
        }
    }
    game = {"game": {"mu_m": mu_m, "sd_m": sd_m, "mu_t": mu_t, "sd_t": sd_t}}
    out = {s: float(combo.script_prior(s, game, shared)) for s in FOUR}
    out["regular"] = p_regular(out)
    return out


def p_regular(p: dict[str, float]) -> float:
    """P(regular game) = P(neither margin script) x P(neither total script): the margin and the total
    are treated as independent, as the four served chances already are one axis at a time (the served
    margin-total latent correlation, -0.016, moves this by under 1e-4; printed at the gate)."""
    return (1.0 - p["blowout"] - p["close"]) * (1.0 - p["shootout"] - p["grind"])


def closed_form(mu_m: float, mu_t: float, sd_m: float, sd_t: float) -> dict[str, float]:
    t_b, t_c = BLOWOUT_ABS - 0.5, CLOSE_ABS + 0.5
    hi, lo = math.ceil(mu_t + TOTAL_DELTA) - 0.5, math.floor(mu_t - TOTAL_DELTA) + 0.5
    # regular: 6 <= |margin| <= 14 and floor(mu_t - 12) < total < ceil(mu_t + 12), written directly
    mid_m = (_phi((t_b - mu_m) / sd_m) - _phi((t_c - mu_m) / sd_m)) + (
        _phi((-t_c - mu_m) / sd_m) - _phi((-t_b - mu_m) / sd_m)
    )
    mid_t = _phi((hi - mu_t) / sd_t) - _phi((lo - mu_t) / sd_t)
    return {
        "blowout": _phi((-t_b - mu_m) / sd_m) + 1 - _phi((t_b - mu_m) / sd_m),
        "close": _phi((t_c - mu_m) / sd_m) - _phi((-t_c - mu_m) / sd_m),
        "shootout": 1 - _phi((hi - mu_t) / sd_t),
        "grind": _phi((lo - mu_t) / sd_t),
        "regular": mid_m * mid_t,
    }


def realised(margin: int, total: int, mu_t: float) -> dict[str, bool]:
    """The five labels from two numbers (final margin, final total) and the pre-tip ``mu_t``. Blowout
    and close are disjoint, shootout and grind are disjoint, a margin script and a total script can
    combine; regular is exactly the complement of the union of the four, so it overlaps none."""
    out = {
        "blowout": abs(margin) >= BLOWOUT_ABS,
        "close": abs(margin) <= CLOSE_ABS,
        "shootout": total >= math.ceil(mu_t + TOTAL_DELTA),
        "grind": total <= math.floor(mu_t - TOTAL_DELTA),
    }
    out["regular"] = not any(out.values())
    return out


# ---------------------------------------------------------------- statistics (pure)


def boot_means(vals: F64, clusters: Sequence[Any], rng: np.random.Generator, b: int = B) -> F64:
    """Cluster-bootstrap distribution of the row mean (clusters resampled with replacement)."""
    _, inv = np.unique(np.asarray([str(c) for c in clusters]), return_inverse=True)
    k = int(inv.max()) + 1
    sums = np.bincount(inv, weights=vals, minlength=k)
    cnt = np.bincount(inv, minlength=k).astype(float)
    idx = rng.integers(0, k, size=(b, k))
    return np.asarray(sums[idx].sum(1) / cnt[idx].sum(1), dtype=float)


def boot_ratio(
    num: F64, den: F64, clusters: Sequence[Any], rng: np.random.Generator, b: int = B
) -> F64:
    _, inv = np.unique(np.asarray([str(c) for c in clusters]), return_inverse=True)
    k = int(inv.max()) + 1
    sn = np.bincount(inv, weights=num, minlength=k)
    sd = np.bincount(inv, weights=den, minlength=k)
    idx = rng.integers(0, k, size=(b, k))
    return np.asarray(sn[idx].sum(1) / sd[idx].sum(1), dtype=float)


def ci95(bs: F64) -> tuple[float, float]:
    return float(np.quantile(bs, 0.025)), float(np.quantile(bs, 0.975))


def p_two_sided(bs: F64) -> float:
    return float(min(1.0, 2.0 * min(np.mean(bs <= 0.0), np.mean(bs >= 0.0))))


def p_less_than_zero(bs: F64) -> float:
    """One-sided p for H1: statistic < 0."""
    return float(np.mean(bs >= 0.0))


def bh(pvals: Sequence[float]) -> list[float]:
    p = np.asarray(pvals, dtype=float)
    m = len(p)
    order = np.argsort(p)
    adj = np.empty(m)
    prev = 1.0
    for rank in range(m, 0, -1):
        i = order[rank - 1]
        prev = min(prev, p[i] * m / rank)
        adj[i] = prev
    return [float(x) for x in adj]


def rng_for(*key: int) -> np.random.Generator:
    return np.random.default_rng([SEED, *key])


def _logistic_fit(x: F64, y: F64, iters: int = 25) -> tuple[float, float]:
    """Intercept and slope of logit P(y) = a + b x (Newton, small ridge for separation)."""
    w = np.zeros(2)
    xx = np.column_stack([np.ones_like(x), x])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-(xx @ w)))
        g = xx.T @ (y - p) - 1e-6 * w
        h = (xx.T * (p * (1 - p))) @ xx + 1e-6 * np.eye(2)
        w = w + np.linalg.solve(h, g)
    return float(w[0]), float(w[1])


# ---------------------------------------------------------------- families (pure)


def family_p(
    y: dict[str, F64], p: dict[str, F64], dates: Sequence[Any], games: Sequence[Any]
) -> dict[str, Any]:
    """Primary family: gap = realised share - mean P, date CI (binding) and game CI; words with BH."""
    out: dict[str, Any] = {}
    pv: list[float] = []
    for i, s in enumerate(SCRIPTS):
        gap = y[s] - p[s]
        bd = boot_means(gap, dates, rng_for(1, i))
        bg = boot_means(gap, games, rng_for(2, i))
        pv.append(p_two_sided(bd))
        out[s] = {
            "n_games": len(gap),
            "n_dates": len(set(map(str, dates))),
            "realised": int(y[s].sum()),
            "realised_share": float(y[s].mean()),
            "mean_p": float(p[s].mean()),
            "gap": float(gap.mean()),
            "ci_date": ci95(bd),
            "ci_game": ci95(bg),
            "p_two_sided_date": pv[-1],
            "brier": float(np.mean((p[s] - y[s]) ** 2)),
        }
    adj = bh(pv)
    for s, a in zip(SCRIPTS, adj, strict=True):
        r = out[s]
        lo, hi = r["ci_date"]
        cal = lo >= -TOL_P and hi <= TOL_P
        mis = a < 0.05 and abs(r["gap"]) >= MISCAL_FLOOR
        r["p_bh"] = a
        r["word"] = "CALIBRATED" if cal else ("MISCALIBRATED" if mis else "INCONCLUSIVE")
        r["offset_detected"] = bool(cal and mis)
    return out


def family_d(
    y: dict[str, F64], p: dict[str, F64], dates: Sequence[Any], scripts: Sequence[str] = D_SCRIPTS
) -> dict[str, Any]:
    out: dict[str, Any] = {}
    pv: list[float] = []
    for s in scripts:
        c = float(p[s].mean())
        diff = (p[s] - y[s]) ** 2 - (c - y[s]) ** 2
        bd = boot_means(diff, dates, rng_for(3, SCRIPTS.index(s)))
        pv.append(p_less_than_zero(bd))
        out[s] = {
            "dbrier": float(diff.mean()),
            "ci_date": ci95(bd),
            "p_one_sided": pv[-1],
            "constant": c,
        }
    for s, a in zip(scripts, bh(pv), strict=True):
        r = out[s]
        r["p_bh"] = a
        r["word"] = (
            "INFORMATIVE"
            if (r["dbrier"] <= D_FLOOR and r["ci_date"][1] < 0 and a < 0.05)
            else "NOT_SHOWN"
        )
    return out


def cond_p(u: float, mu: float, sigma: float) -> float:
    """P(over | script) for a main-line over leg with calibrated marginal ``u``: the served one-leg
    computation (``combo._evaluate_game_legs_core``: a = Phi^-1(1 - u), shifted and rescaled)."""
    a = _ppf(1.0 - u)
    return 1.0 - _phi((a - mu) / sigma)


def shown_mask(legs: pl.DataFrame, script: str) -> pl.Series:
    """Legs the app shows conditionally under ``script`` (``game_scripts.best_picks``): not above the
    tested range (calibrated P > 0.75, or raw P at the main line >= 0.80) and P(leg | script) <= 0.75."""
    from nba.parlay.combo import TESTED_P_MAX, TESTED_RAW_MAX

    return (
        (legs["u"] <= TESTED_P_MAX)
        & (legs["raw"] < TESTED_RAW_MAX)
        & (legs[f"c_{script}"] <= TESTED_P_MAX)
    )


def family_s(
    legs: pl.DataFrame, realised_by_game: dict[str, dict[str, bool]], mode: str = "shown"
) -> dict[str, Any]:
    """legs: game_id, player_id, stat, y (0/1), u, raw, c_<script>, a_<script>. Per script, on the legs
    of games that realised it. ``mode``: "shown" (the words: legs the app shows, ``shown_mask``),
    "dropped" (the legs the app drops; descriptive, words stripped) or "all" (descriptive)."""
    out: dict[str, Any] = {}
    pv: list[float] = []
    for i, s in enumerate(SCRIPTS):
        keep = pl.Series(
            [realised_by_game.get(g, {}).get(s, False) for g in legs["game_id"].to_list()],
            dtype=pl.Boolean,
        )
        if mode != "all" and legs.height:
            m = shown_mask(legs, s)
            keep = keep & (m if mode == "shown" else ~m)
        d = legs.filter(keep)
        n_games = d["game_id"].n_unique() if d.height else 0
        r: dict[str, Any] = {"legs": d.height, "games": n_games}
        if d.height == 0:
            if s in S_I_SCRIPTS:
                pv.append(1.0)
            r["word"] = "INSUFFICIENT_DATA"
            out[s] = r
            continue
        yv = d["y"].to_numpy().astype(float)
        u = d["u"].to_numpy().astype(float)
        c = d[f"c_{s}"].to_numpy().astype(float)
        g = d["game_id"].to_list()
        db = (c - yv) ** 2 - (u - yv) ** 2
        b1 = boot_means(db, g, rng_for(4, i))
        b2 = boot_means(yv - c, g, rng_for(5, i))
        if s in S_I_SCRIPTS:
            pv.append(p_less_than_zero(b1))
        r.update(
            {
                "realised_over": float(yv.mean()),
                "mean_u": float(u.mean()),
                "mean_c": float(c.mean()),
                "dbrier": float(db.mean()),
                "ci_dbrier": ci95(b1),
                "p_one_sided": p_less_than_zero(b1) if s in S_I_SCRIPTS else None,
                "gap_c": float((yv - c).mean()),
                "ci_gap_c": ci95(b2),
            }
        )
        out[s] = r
    adj = dict(zip(S_I_SCRIPTS, bh(pv), strict=True))  # BH over the four S-i tests only
    for s in SCRIPTS:
        r = out[s]
        r["p_bh"] = adj.get(s)
        if r["games"] < S_MIN_GAMES or r["legs"] < S_MIN_LEGS:
            r["word"] = "INSUFFICIENT_DATA"
            continue
        s_ii = r["ci_gap_c"][0] >= -TOL_S and r["ci_gap_c"][1] <= TOL_S
        r["s_ii"] = bool(s_ii)
        if s not in S_I_SCRIPTS:  # regular: C = U, so only S-ii applies
            r["word"] = "UNSHIFTED_CALIBRATED" if s_ii else "NOT_SHOWN"
            continue
        a = adj[s]
        s_i = r["ci_dbrier"][1] < 0 and a < 0.05
        r["s_i"] = bool(s_i)
        r["word"] = (
            "CONDITIONAL_CALIBRATED"
            if (s_i and s_ii)
            else ("IMPROVES_BUT_OFF" if s_i else "NOT_SHOWN")
        )
    if mode != "shown" or not S_WORDS:
        return strip_words(out)
    return out


def strip_words(block: dict[str, Any]) -> dict[str, Any]:
    """Descriptive copies carry no word (rule 4.1 and 4.3)."""
    return {
        k: (
            {kk: vv for kk, vv in v.items() if kk not in ("word", "s_i", "s_ii")}
            if isinstance(v, dict)
            else v
        )
        for k, v in block.items()
    }


# ---------------------------------------------------------------- descriptives (pure)


def descriptives(df: pl.DataFrame, sd_t: float | None = None) -> dict[str, Any]:
    """df: game_id, et_date, mu_m, mu_t, total, y_<s>, p_<s>. No word depends on these."""
    out: dict[str, Any] = {}
    dates = df["et_date"].to_list()
    rel: dict[str, Any] = {}
    for s in RELI_SCRIPTS:
        p, y = df[f"p_{s}"].to_numpy(), df[f"y_{s}"].to_numpy().astype(float)
        edges = REL_BINS[s]
        rows = []
        for j, (lo, hi) in enumerate(zip(edges[:-1], edges[1:], strict=True)):
            m = (p >= lo) & (p < hi)
            if m.sum():
                bg = boot_means(y[m], df["game_id"].filter(pl.Series(m)).to_list(), rng_for(6, j))
                rows.append(
                    {
                        "bin": [lo, hi],
                        "n": int(m.sum()),
                        "mean_p": float(p[m].mean()),
                        "realised": float(y[m].mean()),
                        "ci_game": ci95(bg),
                    }
                )
        x = np.array([logit(v) for v in p])
        a, b_ = _logistic_fit(x, y)
        ud, inv = np.unique(np.asarray([str(d) for d in dates]), return_inverse=True)
        members = [np.flatnonzero(inv == k) for k in range(len(ud))]
        rng = rng_for(7, RELI_SCRIPTS.index(s))
        slopes = []
        for _ in range(B):
            pick = rng.integers(0, len(ud), len(ud))
            idx = np.concatenate([members[k] for k in pick])
            slopes.append(_logistic_fit(x[idx], y[idx])[1])
        rel[s] = {
            "reliability": rows,
            "intercept": a,
            "slope": b_,
            "slope_ci_date": ci95(np.asarray(slopes)),
        }
    out["reliability"] = rel
    resid = (df["total"] - df["mu_t"]).to_numpy().astype(float)
    bm = boot_means(resid, dates, rng_for(8, 0))
    out["total_minus_mu_t"] = {
        "mean": float(resid.mean()),
        "ci_date": ci95(bm),
        "sd": float(resid.std(ddof=1)),
        "sd_t_frozen": sd_t,
    }
    sl: dict[str, Any] = {}
    month = [str(d)[:7] for d in dates]
    half = np.arange(df.height) >= df.height / 2
    order = np.argsort(np.asarray([str(d) for d in dates]), kind="stable")
    second = np.zeros(df.height, dtype=bool)
    second[order[half]] = True
    absm = np.abs(df["mu_m"].to_numpy())
    for s in SCRIPTS:
        y, p = df[f"y_{s}"].to_numpy().astype(float), df[f"p_{s}"].to_numpy()
        cell: dict[str, Any] = {}
        for mo in sorted(set(month)):
            m = np.array([x == mo for x in month])
            cell[f"month_{mo}"] = {"n": int(m.sum()), "gap": float((y[m] - p[m]).mean())}
        for name, m in (("first_half", ~second), ("second_half", second)):
            cell[name] = {
                "n": int(m.sum()),
                "gap": float((y[m] - p[m]).mean()) if m.sum() else None,
            }
        if s in RELI_SCRIPTS:
            for lo, hi in zip(MU_M_BINS[:-1], MU_M_BINS[1:], strict=True):
                m = (absm >= lo) & (absm < hi)
                cell[f"abs_mu_m_{lo:g}_{hi:g}"] = {
                    "n": int(m.sum()),
                    "gap": float((y[m] - p[m]).mean()) if m.sum() else None,
                }
        sl[s] = cell
    out["slices"] = sl
    # S6: integer support. The served close chance includes the normal's mass on |M| < 0.5, a final margin
    # of 0, which cannot happen (ties go to overtime); printed beside the realised overtime share (run only)
    if "p_m0" in df.columns:
        out["integer_support"] = {"p_margin_zero_mean": float(df["p_m0"].mean())}  # type: ignore[arg-type]
    return out


# ---------------------------------------------------------------- data (read-only)


@dataclass(frozen=True)
class LookState:
    today: date
    freeze: date
    look_date: date | None
    n_at_look: int
    open: bool
    reason: str
    pending: tuple[str, ...] = field(default_factory=tuple)


def window_rows(
    con: duckdb.DuckDBPyConnection,
    facts: duckdb.DuckDBPyConnection | None,
    first: date,
    last: date | None = None,
) -> pl.DataFrame:
    """Label-free: one row per regular-season 2026 game dated in [first, last], with a FINAL flag (a
    boolean, no score value), the schedule tip and the latest pre-tip production win-prob stamp."""
    q = (
        "SELECT g.game_id, g.game_date AS et_date, g.season, g.home_team, g.away_team, "
        "coalesce(g.home_pts > 0 AND g.away_pts > 0, false) AS final "
        "FROM games g WHERE g.season = ? AND g.game_id LIKE '002%' AND g.game_date >= ?"
    )
    args: list[Any] = [SEASON, first]
    if last is not None:
        q += " AND g.game_date <= ?"
        args.append(last)
    g = con.execute(q, args).pl()
    refuse_seasons(g["season"].unique().to_list() if g.height else [])
    st = con.execute(
        "SELECT game_id, made_at, tipoff, version, json_extract(prediction, '$.p_home')::DOUBLE AS p_home "
        "FROM forward_predictions WHERE model_name = ? AND target = 'win_prob_home' AND made_at < tipoff "
        "AND NOT coalesce(json_extract(prediction, '$.comparison_only')::BOOLEAN, false)",
        [WIN_MODEL],
    ).pl()
    st = st.sort(["game_id", "made_at"]).group_by("game_id", maintain_order=True).last()
    out = g.join(st, on="game_id", how="left")
    if facts is not None:
        sch = facts.execute(
            "SELECT substr(subject, 6) AS game_id, arg_max(value_text, known_at) AS tip_txt FROM facts "
            "WHERE predicate = 'tips_at' AND subject LIKE 'game:002%' GROUP BY 1"
        ).pl()
        sch = sch.with_columns(
            pl.col("tip_txt").str.to_datetime(time_unit="us").alias("tip_sched")
        ).drop("tip_txt")
        out = out.join(sch, on="game_id", how="left")
    else:
        out = out.with_columns(pl.col("tipoff").alias("tip_sched"))
    return out.with_columns(pl.col("p_home").is_not_null().alias("stamped"))


def look_state(rows: pl.DataFrame, freeze: date, today: date, now_utc: datetime) -> LookState:
    """Pure, label-free. ``rows`` from ``window_rows``. Opens only when the real date is past D, the
    database itself lists games dated D or later (so a clock moved forward cannot open a look on the
    games that exist today), and every game through D is settled."""
    w = rows.filter(pl.col("et_date") > freeze)
    # M1 (rev 4): D is never later than the backstop, whatever day the run happens
    elig = w.filter(
        pl.col("final")
        & pl.col("stamped")
        & (pl.col("et_date") < today)
        & (pl.col("et_date") <= BACKSTOP)
    )
    per = elig.group_by("et_date").agg(pl.len().alias("n")).sort("et_date")
    cum, d_look, n_look = 0, None, 0
    for d, n in per.iter_rows():
        cum += int(n)
        if cum >= N_LOOK:
            d_look, n_look = d, cum
            break
    if d_look is None:
        if today > BACKSTOP:
            d_look = BACKSTOP
            n_look = int(elig.filter(pl.col("et_date") <= BACKSTOP).height)
        else:
            return LookState(
                today,
                freeze,
                None,
                cum,
                False,
                f"{cum} scored games, need {N_LOOK} (backstop {BACKSTOP})",
            )
    if not (today > d_look and now_utc.astimezone(UTC).date() > d_look):
        return LookState(today, freeze, d_look, n_look, False, "look date not passed")
    listed = [d for d in rows["et_date"].to_list() if d is not None]
    last_listed: date | None = max(listed) if listed else None
    if last_listed is None or last_listed < d_look:
        return LookState(
            today, freeze, d_look, n_look, False, f"database lists games only to {last_listed!s}"
        )
    naive_now = now_utc.astimezone(UTC).replace(tzinfo=None)
    pend = []
    for gid, fin, tip in (
        w.filter(pl.col("et_date") <= d_look).select("game_id", "final", "tip_sched").iter_rows()
    ):
        if fin:
            continue
        if tip is None or naive_now < tip + timedelta(hours=SETTLE_H):
            pend.append(str(gid))
    if pend:
        return LookState(
            today,
            freeze,
            d_look,
            n_look,
            False,
            f"{len(pend)} games through D not settled",
            tuple(sorted(pend)),
        )
    return LookState(today, freeze, d_look, n_look, True, "open")


def _need_open(state: LookState) -> None:
    if not state.open:
        raise Refused(f"look not open: {state.reason}")


def load_scores(
    con: duckdb.DuckDBPyConnection, game_ids: Sequence[str], state: LookState
) -> pl.DataFrame:
    _need_open(state)
    if not game_ids:
        return pl.DataFrame({"game_id": [], "margin": [], "total": []})
    g = con.execute(
        "SELECT game_id, season, home_pts - away_pts AS margin, home_pts + away_pts AS total FROM games "
        "WHERE game_id IN (SELECT unnest(?))",
        [list(game_ids)],
    ).pl()
    refuse_seasons(g["season"].to_list())
    return g.drop("season")


def overtime_share(
    con: duckdb.DuckDBPyConnection, game_ids: Sequence[str], state: LookState
) -> float | None:
    """S6, descriptive: share of games that went to overtime (a team's player minutes above 250, against
    240 in regulation and 265 after one overtime). None when the box table is absent."""
    _need_open(state)
    has = con.execute(
        "SELECT count(*) FROM information_schema.tables WHERE table_name = 'player_game_stats_played'"
    ).fetchone()
    if not game_ids or not has or not has[0]:
        return None
    r = con.execute(
        "SELECT avg(CASE WHEN m > 250 THEN 1.0 ELSE 0.0 END) FROM (SELECT game_id, max(tm) AS m FROM "
        "(SELECT game_id, team_id, sum(minutes) AS tm FROM player_game_stats_played "
        "WHERE game_id IN (SELECT unnest(?)) GROUP BY 1, 2) GROUP BY 1)",
        [list(game_ids)],
    ).fetchone()
    return None if r is None or r[0] is None else float(r[0])


def as_of_mu_t(
    con: duckdb.DuckDBPyConnection, rows: pl.DataFrame, params: Any, state: LookState
) -> dict[str, float]:
    """The app's unrounded ``mu_t``, through the served functions on main: per slate date,
    ``combo_stage.history_rows(src, day, LIVE_SEASON)`` (completed season-2026 games dated before the
    slate; any other season is refused there), ``combo_hist.hist_frame`` and ``combo_hist.game_mu_t``
    (the league fallback when there is no history), exactly as ``combo_stage.build`` computes it."""
    _need_open(state)
    from nba.export import combo_stage
    from nba.parlay import combo_hist

    out: dict[str, float] = {}
    frames: dict[date, Any] = {}
    for gid, d, h, a in rows.select("game_id", "et_date", "home_team", "away_team").iter_rows():
        if d not in frames:
            hr = combo_stage.history_rows(con, d, SEASON)
            frames[d] = combo_hist.hist_frame(hr) if hr else None
        out[str(gid)] = combo_hist.game_mu_t(frames[d], params, int(h), int(a), d)[0]
    return out


def s_legs(src: duckdb.DuckDBPyConnection, odds_db: Path, dates: Sequence[date]) -> pl.DataFrame:
    """Label-free: family-S legs exactly as the export's ``line_cal`` builds them, per slate date."""
    from nba.export import build, line_cal_fields, reader
    from nba.export import rung_cal_fields as rcf

    rows: list[dict[str, Any]] = []
    for day in dates:
        window = reader.Window(day, 0, (SEASON,))
        fwd = reader.forward_predictions(src, window)
        if not fwd.prop_grids:
            continue
        grids = reader.prod_grids(src, (g["game_id"] for g in fwd.games))
        # main a88b4142 (4a): quotes paired through the newest covering pretip run, as the export does
        lines = build._read_lines(fwd.prop_grids, window, odds_db, None)
        if lines.status != "ok":
            raise Refused(f"odds store not readable ({lines.status}): S legs not counted")
        line_cal_fields.attach(fwd.prop_grids, lines.rows, grids)
        for (gid, pid, stat), r in rcf._production_rows(fwd.prop_grids).items():
            lc_ = r.get("line_cal")
            if not lc_ or stat not in STATS or not str(gid).startswith(PREFIX):
                continue
            rows.append(
                {
                    "game_id": str(gid), "player_id": int(pid), "stat": stat, "et_date": day,
                    "line": float(lc_["main_line"]), "u": float(lc_["p_over_cal"]), "raw": float(lc_["p_over_raw"]),
                    "starter_rate": rcf._starter_rate(r),
                }
            )  # fmt: skip
    return (
        pl.DataFrame(rows)
        if rows
        else pl.DataFrame(
            schema={
                "game_id": pl.Utf8,
                "player_id": pl.Int64,
                "stat": pl.Utf8,
                "et_date": pl.Date,
                "line": pl.Float64,
                "u": pl.Float64,
                "raw": pl.Float64,
                "starter_rate": pl.Float64,
            }
        )
    )


def leg_outcomes(
    con: duckdb.DuckDBPyConnection, legs: pl.DataFrame, state: LookState
) -> pl.DataFrame:
    """Played legs only (DNP voided): y = stat >= line + 0.5."""
    _need_open(state)
    st = con.execute(
        "SELECT p.game_id, p.player_id, p.pts, p.reb, p.ast, p.fg3m, g.season FROM player_game_stats_played p "
        "JOIN games g USING (game_id) WHERE p.minutes > 0 AND p.game_id IN (SELECT unnest(?))",
        [legs["game_id"].unique().to_list()],
    ).pl()
    refuse_seasons(st["season"].unique().to_list() if st.height else [])
    long = st.unpivot(
        index=["game_id", "player_id"], on=list(STATS), variable_name="stat", value_name="value"
    )
    j = legs.join(
        long.with_columns(pl.col("player_id").cast(pl.Int64)),
        on=["game_id", "player_id", "stat"],
        how="inner",
    )
    return j.with_columns((pl.col("value") >= pl.col("line") + 0.5).cast(pl.Int8).alias("y"))


def add_conditionals(legs: pl.DataFrame, script_params: Sequence[Sequence[Any]]) -> pl.DataFrame:
    from nba.parlay import combo

    shared = {"scripts": {"params": script_params}}
    roles = [
        "starter" if (sr is not None and sr >= 0.5) else "bench"
        for sr in legs["starter_rate"].to_list()
    ]
    cols: dict[str, list[float]] = {}
    for s in SCRIPTS:
        cs, as_ = [], []
        for u, stat, role in zip(legs["u"].to_list(), legs["stat"].to_list(), roles, strict=True):
            # regular has no served shift: the "if this happens" view of a regular game is the
            # unconditional number (mu 0, sigma 1), so C_regular = U
            mu, sg = (0.0, 1.0) if s == "regular" else combo.script_params(shared, s, stat, role)
            cs.append(float(u) if s == "regular" else cond_p(float(u), mu, sg))
            as_.append((_ppf(1.0 - float(u)) - mu) / sg)
        cols[f"c_{s}"], cols[f"a_{s}"] = cs, as_
    return legs.with_columns(
        [pl.Series(k, v) for k, v in cols.items()] + [pl.Series("role", roles)]
    )


def same_player_ratio(
    legs: pl.DataFrame, realised_by_game: dict[str, dict[str, bool]], corr: Sequence[Sequence[Any]]
) -> dict[str, Any]:
    """Descriptive only: realised / copula joint for same-player pairs (different stats) under s."""
    from nba.parlay import combo

    out: dict[str, Any] = {}
    for i, s in enumerate(SCRIPTS):
        num, den, cl = [], [], []
        for (gid, _pid), grp in legs.group_by(["game_id", "player_id"]):
            if not realised_by_game.get(str(gid), {}).get(s, False) or grp.height < 2:
                continue
            r = grp.to_dicts()
            for x in range(len(r)):
                for z in range(x + 1, len(r)):
                    rho = combo.corr_lookup(corr, "same_player", r[x]["stat"], r[z]["stat"])
                    den.append(
                        combo.bivariate_rect(
                            r[x][f"a_{s}"], math.inf, r[z][f"a_{s}"], math.inf, rho
                        )
                    )
                    num.append(float(r[x]["y"] * r[z]["y"]))
                    cl.append(str(gid))
        if not den:
            out[s] = {"pairs": 0}
            continue
        bs = boot_ratio(np.asarray(num), np.asarray(den), cl, rng_for(9, i))
        out[s] = {
            "pairs": len(den),
            "games": len(set(cl)),
            "ratio": float(sum(num) / sum(den)),
            "ci_game": ci95(bs),
        }
    return out


# ---------------------------------------------------------------- the scored frame


def game_params(p_home: float, mu_t: float, params: Any) -> tuple[float, float, float, float]:
    """(mu_m, mu_t, sd_m, sd_t) exactly as the app's payload carries them: ``combo_build.build_game_payload``
    rounds every game parameter to 2 decimals, and the app's P(script) and script thresholds read those."""
    return (
        round(params.margin_mu(float(p_home)), 2),
        round(float(mu_t), 2),
        round(float(params.margin_sd), 2),
        round(float(params.total_sd), 2),
    )


def _game_records(
    sc: pl.DataFrame, mu_t: dict[str, float], params: Any
) -> tuple[list[dict[str, Any]], float]:
    recs, max_dev = [], 0.0
    for r in sc.iter_rows(named=True):
        mm, mt, sdm, sdt = game_params(r["p_home"], mu_t[str(r["game_id"])], params)
        pr = priors(mm, mt, sdm, sdt)
        cf = closed_form(mm, mt, sdm, sdt)
        max_dev = max(max_dev, max(abs(pr[s] - cf[s]) for s in SCRIPTS))
        yy = realised(int(r["margin"]), int(r["total"]), mt)
        recs.append(
            {"game_id": str(r["game_id"]), "et_date": r["et_date"], "mu_m": mm, "mu_t": mt, "total": int(r["total"]),
             "p_m0": _phi((0.5 - mm) / sdm) - _phi((-0.5 - mm) / sdm),
             **{f"p_{s}": pr[s] for s in SCRIPTS}, **{f"y_{s}": int(yy[s]) for s in SCRIPTS}}
        )  # fmt: skip
    return recs, max_dev


def scored_frame(
    rows: pl.DataFrame, scores: pl.DataFrame, mu_t: dict[str, float], params: Any
) -> tuple[pl.DataFrame, dict[str, Any]]:
    """Join, integrity checks, P(script) and outcomes on the ``WIN_VERSION`` segment. Returns
    (frame, integrity); the other-version segment rides in ``integrity["other_version_frame"]``."""
    fin = rows.filter(pl.col("final"))
    unforecast = fin.filter(~pl.col("stamped"))
    sc = fin.filter(pl.col("stamped"))
    bad_tip = sc.filter(
        pl.col("tip_sched").is_null()
        | (pl.col("tipoff") != pl.col("tip_sched"))
        | (pl.col("made_at") >= pl.col("tipoff"))
    )
    versions = {str(k): int(v) for k, v in sc.group_by("version").agg(pl.len()).iter_rows()}
    sc = sc.join(scores, on="game_id", how="inner")
    recs, dev1 = _game_records(sc.filter(pl.col("version") == WIN_VERSION), mu_t, params)
    other, dev2 = _game_records(sc.filter(pl.col("version") != WIN_VERSION), mu_t, params)
    max_dev = max(dev1, dev2)
    frame = pl.DataFrame(recs) if recs else pl.DataFrame()
    n_fin = fin.height
    share = (unforecast.height / n_fin) if n_fin else 0.0
    integ: dict[str, Any] = {
        "final_games": n_fin,
        "unforecast": unforecast.height,
        "unforecast_ids": sorted(unforecast["game_id"].to_list()),
        "unforecast_share": share,
        "bad_tip_or_stamp": bad_tip.height,
        "bad_tip_or_stamp_ids": sorted(bad_tip["game_id"].to_list()),
        "unplayed_or_postponed_ids": sorted(rows.filter(~pl.col("final"))["game_id"].to_list()),
        "win_model_versions": versions,
        "closed_form_max_dev": max_dev,
        "other_version_frame": pl.DataFrame(other) if other else None,
    }
    integ["fail"] = bool(share > UNFORECAST_MAX or bad_tip.height > 0 or max_dev > 1e-9)
    return frame, integ


def score_games(frame: pl.DataFrame, sd_t: float | None = None) -> dict[str, Any]:
    dates, games = frame["et_date"].to_list(), frame["game_id"].to_list()
    y = {s: frame[f"y_{s}"].to_numpy().astype(float) for s in SCRIPTS}
    p = {s: frame[f"p_{s}"].to_numpy().astype(float) for s in SCRIPTS}
    fp = family_p(y, p, dates, games)
    fd = family_d(y, p, dates)
    reg = strip_words(family_d(y, p, dates, ("regular",)))["regular"]  # C2 (b): printed, no word
    if frame.height < N_MIN:
        for r in fp.values():
            r["word"] = "INSUFFICIENT_DATA"
        for r in fd.values():
            r["word"] = "INSUFFICIENT_DATA"
    desc = descriptives(frame, sd_t)
    desc["regular_dbrier"] = {k: v for k, v in reg.items() if k != "p_bh"}
    return {"P": fp, "D": fd, "descriptive": desc}


def printed_only(res: dict[str, Any]) -> dict[str, Any]:
    """A scored block with every word removed (INTEGRITY_FAIL, PRE_FREEZE, other-version segment)."""
    return {
        k: (strip_words(v) if k in ("P", "D") and isinstance(v, dict) else v)
        for k, v in res.items()
    }


# ---------------------------------------------------------------- commands


def _params(root: Path) -> Any:
    from nba.parlay.game_model import GameModelParams

    return GameModelParams.from_json(
        json.dumps(json.loads((root / JOINT_MODEL_REL).read_text())["params"])
    )


def _check_pins(root: Path, repo: Path) -> None:
    got = (
        sha8(root / JOINT_MODEL_REL),
        sha8(repo / COMBO_PARAMS_REL),
        sha8(repo / LINE_CAL_MAP_REL),
    )
    want = (JOINT_MODEL_SHA8, COMBO_PARAMS_SHA8, LINE_CAL_MAP_SHA8)
    if got != want:
        raise Refused(f"pinned inputs changed: {got} != {want}")


def _open(root: Path) -> tuple[duckdb.DuckDBPyConnection, duckdb.DuckDBPyConnection]:
    return (
        duckdb.connect(str(root / "nba.duckdb"), read_only=True),
        duckdb.connect(str(root / "data/facts/facts.duckdb"), read_only=True),
    )


def _today_et() -> tuple[date, datetime]:
    now = datetime.now(UTC)
    return now.astimezone(ET).date(), now


def cmd_status(root: Path, repo: Path, assume_freeze: date | None, with_s: bool) -> dict[str, Any]:
    freeze = assume_freeze
    if freeze is None:
        if RULE_SHA256 is None:
            raise Refused("no freeze commit yet: pass --assume-freeze for a projection")
        freeze = freeze_et_date(repo, verify_frozen(repo))
    today, now = _today_et()
    con, facts = _open(root)
    try:
        rows = window_rows(con, facts, date(2026, 10, 20))
    finally:
        facts.close()
    st = look_state(rows, freeze, today, now)
    w = rows.filter(pl.col("et_date") > freeze)
    out: dict[str, Any] = {
        "label_free": True, "today_et": today.isoformat(), "freeze_et_date": freeze.isoformat(),
        "window_games_listed": w.height, "window_final": int(w["final"].sum()) if w.height else 0,
        "window_final_and_stamped": int((w["final"] & w["stamped"]).sum()) if w.height else 0,
        "look_date": st.look_date.isoformat() if st.look_date else None, "look_open": st.open, "reason": st.reason,
        "pending_through_look": list(st.pending),
    }  # fmt: skip
    try:
        if with_s:
            dates = sorted(set(w.filter(pl.col("et_date") < today)["et_date"].to_list()))
            legs = s_legs(con, root / "data/markets/market_asof.duckdb", dates)
            out["s_legs"] = legs.height
            out["s_legs_games"] = legs["game_id"].n_unique() if legs.height else 0
    finally:
        con.close()
    return out


def _preflight(root: Path, repo: Path) -> tuple[str, date]:
    """Every refusal that needs no database: frozen rule, unchanged code, pinned inputs."""
    commit = verify_frozen(repo)
    verify_code_unchanged(repo, commit)
    verify_served_modules(repo)
    _check_pins(root, repo)
    return commit, freeze_et_date(repo, commit)


def cmd_forecasts(root: Path) -> dict[str, Any]:
    """Draft-only, label-free end-to-end run of the forecast side on real stamps (see module doc)."""
    if RULE_SHA256 is not None:
        raise Refused("forecasts is a draft-only check; the rule is frozen")
    today, now = _today_et()
    con, facts = _open(root)
    try:
        rows = window_rows(con, facts, date(2026, 10, 20))
        rows = rows.filter(pl.col("stamped") & (pl.col("et_date") < today))
        # the input-only state: mu_t reads earlier games' totals exactly as the nightly export does
        st = LookState(today, today, None, 0, True, "draft forecasts: inputs only")
        mu_t = as_of_mu_t(con, rows, _params(root), st) if rows.height else {}
    finally:
        con.close()
        facts.close()
    params = _params(root)
    recs, max_dev = [], 0.0
    for r in rows.iter_rows(named=True):
        mm, mt, sdm, sdt = game_params(r["p_home"], mu_t[str(r["game_id"])], params)
        pr, cf = priors(mm, mt, sdm, sdt), closed_form(mm, mt, sdm, sdt)
        max_dev = max(max_dev, max(abs(pr[s] - cf[s]) for s in SCRIPTS))
        recs.append({"game_id": r["game_id"], "et_date": r["et_date"], "final": r["final"], **pr})
    bad_tip = rows.filter(
        pl.col("tip_sched").is_null()
        | (pl.col("tipoff") != pl.col("tip_sched"))
        | (pl.col("made_at") >= pl.col("tipoff"))
    ).height
    out: dict[str, Any] = {
        "label_free": True, "games_stamped": rows.height, "games_stamped_final": int(rows["final"].sum()) if rows.height else 0,
        "first_date": str(rows["et_date"].min()) if rows.height else None, "last_date": str(rows["et_date"].max()) if rows.height else None,
        "bad_tip_or_stamp": bad_tip, "closed_form_max_dev": max_dev,
        "win_model_versions": {str(k): int(v) for k, v in rows.group_by("version").agg(pl.len()).iter_rows()} if rows.height else {},
    }  # fmt: skip
    if recs:
        f = pl.DataFrame(recs)
        out["p"] = {
            s: {
                "mean": round(float(f[s].mean()), 4),  # type: ignore[arg-type]
                "min": round(float(f[s].min()), 4),  # type: ignore[arg-type]
                "p10": round(float(f[s].quantile(0.1)), 4),  # type: ignore[arg-type]
                "p50": round(float(f[s].median()), 4),  # type: ignore[arg-type]
                "p90": round(float(f[s].quantile(0.9)), 4),  # type: ignore[arg-type]
                "max": round(float(f[s].max()), 4),  # type: ignore[arg-type]
            }
            for s in SCRIPTS
        }
    return out


def cmd_run(root: Path, repo: Path) -> dict[str, Any]:
    commit, freeze = _preflight(root, repo)
    verify_no_earlier_look(repo, OUT_REL)
    today, now = _today_et()
    con, facts = _open(root)
    try:
        rows = window_rows(con, facts, date(2026, 10, 20))
        st = look_state(rows, freeze, today, now)
        _need_open(st)
        params = _params(root)
        res = _score_window(con, rows, freeze, st, params)
    finally:
        con.close()
        facts.close()
    res.update({"freeze_commit": commit, "run_at_utc": now.isoformat(timespec="seconds")})
    res["freeze_commit_times"] = _git(  # S7: committer time of the freeze and of its first parent
        repo, "show", "-s", "--format=%cI", commit, f"{commit}^", check=False
    ).stdout.split()
    s_ready = (repo / LINE_CAL_LIVE_RESULTS).exists()
    res["S"] = "COMPUTE_WITH_run-s" if s_ready else "DEFERRED_LINE_CAL_LIVE"
    out_p = repo / OUT_REL
    out_p.parent.mkdir(parents=True, exist_ok=True)
    out_p.write_text(json.dumps(res, indent=1, sort_keys=True, default=str) + "\n")
    return res


def _score_window(
    con: duckdb.DuckDBPyConnection, rows: pl.DataFrame, freeze: date, st: LookState, params: Any
) -> dict[str, Any]:
    assert st.look_date is not None
    win = rows.filter((pl.col("et_date") > freeze) & (pl.col("et_date") <= st.look_date))
    pre = rows.filter(pl.col("et_date") <= freeze)
    both = pl.concat([pre, win])
    scores = load_scores(con, both.filter(pl.col("final"))["game_id"].to_list(), st)
    mu_t = as_of_mu_t(con, both.filter(pl.col("final") & pl.col("stamped")), params, st)
    frame, integ = scored_frame(win, scores, mu_t, params)
    other = integ.pop("other_version_frame")
    res: dict[str, Any] = {
        "rule": RULE_ID, "rule_sha256": RULE_SHA256,
        "freeze_et_date": freeze.isoformat(), "look_date": st.look_date.isoformat(), "run_et_date": st.today.isoformat(),
        "integrity": integ,
    }  # fmt: skip
    if integ["fail"]:
        res["verdict"] = "INTEGRITY_FAIL"
        res["printed"] = printed_only(score_games(frame, params.total_sd)) if frame.height else None
    else:
        res.update(score_games(frame, params.total_sd))
        if frame.height:
            ot = overtime_share(con, frame["game_id"].to_list(), st)
            res["descriptive"].setdefault("integer_support", {})["realised_overtime_share"] = ot
    if other is not None:
        res["OTHER_WIN_VERSION"] = {
            "label": "printed, no word",
            **printed_only(score_games(other, params.total_sd)),
        }
    pf, pinteg = scored_frame(pre, scores, mu_t, params)
    pinteg.pop("other_version_frame")
    res["PRE_FREEZE"] = {
        "label": "PRE_FREEZE, no word",
        **(printed_only(score_games(pf, params.total_sd)) if pf.height else {}),
    }
    return res


def cmd_run_s(root: Path, repo: Path) -> dict[str, Any]:
    _commit, freeze = _preflight(root, repo)
    p_path = repo / OUT_REL
    if not p_path.exists():
        raise Refused("run the primary look first")
    verify_no_earlier_look(repo, OUT_S_REL)
    if not (repo / LINE_CAL_LIVE_RESULTS).exists():
        raise Refused("LINE_CAL_LIVE's look is not recorded: family S stays deferred")
    prim = json.loads(p_path.read_text())
    today, now = _today_et()
    con, facts = _open(root)
    try:
        rows = window_rows(con, facts, date(2026, 10, 20))
        st = look_state(rows, freeze, today, now)
        _need_open(st)
        if st.look_date is None or st.look_date.isoformat() != prim["look_date"]:
            raise Refused("look date moved since the primary run")
        params = _params(root)
        win = rows.filter(
            (pl.col("et_date") > freeze)
            & (pl.col("et_date") <= st.look_date)
            & pl.col("final")
            & pl.col("stamped")
            & (pl.col("version") == WIN_VERSION)
        )
        # label-free first: a crash here leaves no outcome read
        legs = s_legs(
            con, root / "data/markets/market_asof.duckdb", sorted(set(win["et_date"].to_list()))
        )
        scores = load_scores(con, win["game_id"].to_list(), st)
        mu_t = as_of_mu_t(con, win, params, st)
        p_home = dict(zip(win["game_id"].to_list(), win["p_home"].to_list(), strict=True))
        realised_by_game = {
            str(g): realised(int(m), int(t), game_params(p_home[g], mu_t[str(g)], params)[1])
            for g, m, t in scores.select("game_id", "margin", "total").iter_rows()
        }
        legs = leg_outcomes(con, legs, st)
    finally:
        con.close()
        facts.close()
    res = score_legs(legs, realised_by_game)
    res.update(
        {
            "rule": RULE_ID,
            "look_date": prim["look_date"],
            "run_et_date": today.isoformat(),
            "run_at_utc": now.isoformat(timespec="seconds"),
        }
    )
    (repo / OUT_S_REL).write_text(json.dumps(res, indent=1, sort_keys=True, default=str) + "\n")
    return res


def score_legs(legs: pl.DataFrame, realised_by_game: dict[str, dict[str, bool]]) -> dict[str, Any]:
    cp = json.loads((Path(__file__).resolve().parents[2] / COMBO_PARAMS_REL).read_text())
    legs = add_conditionals(legs, cp["script_params"])
    out: dict[str, Any] = {"S": family_s(legs, realised_by_game)}
    out["same_player_ratio"] = same_player_ratio(legs, realised_by_game, cp["corr"])
    # legs the app drops (above the tested range, or P(leg | s) > 0.75): out of the words, printed here
    out["dropped_by_app_slice"] = family_s(legs, realised_by_game, mode="dropped")
    cells: dict[str, Any] = {}
    for stat in STATS:
        for role in ("starter", "bench"):
            d = legs.filter((pl.col("stat") == stat) & (pl.col("role") == role))
            cells[f"{stat}_{role}"] = strip_words(family_s(d, realised_by_game)) if d.height else {}
    out["by_stat_role"] = cells
    yv, u = legs["y"].to_numpy().astype(float), legs["u"].to_numpy().astype(float)
    out["all_window_legs_gap_u"] = float((yv - u).mean()) if legs.height else None
    return out


# ---------------------------------------------------------------- synthetic dry run


def synthetic(
    n_games: int = 800, n_dates: int = 120, gap: float = 0.0, seed: int = 7
) -> tuple[pl.DataFrame, pl.DataFrame, dict[str, dict[str, bool]]]:
    """Synthetic games (outcomes drawn from P + ``gap``) and legs; no database."""
    rng = np.random.default_rng(seed)
    d0 = date(2026, 11, 13)
    recs, legs, real = [], [], {}
    for i in range(n_games):
        gid = f"00226{i:05d}"
        d = d0 + timedelta(days=int(i * n_dates / n_games))
        mm, mt = float(rng.normal(0.6, 6.0)), float(rng.normal(228.0, 6.0))
        pr = closed_form(mm, mt, 13.63, 18.82)
        yy = {s: bool(rng.random() < min(1.0, max(0.0, pr[s] + gap))) for s in SCRIPTS}
        real[gid] = yy
        recs.append({"game_id": gid, "et_date": d, "mu_m": mm, "mu_t": mt, "total": int(round(mt + rng.normal(0, 18.82))),
                     "p_m0": _phi((0.5 - mm) / 13.63) - _phi((-0.5 - mm) / 13.63),
                     **{f"p_{s}": pr[s] for s in SCRIPTS}, **{f"y_{s}": int(yy[s]) for s in SCRIPTS}})  # fmt: skip
        for j in range(16):
            u = float(rng.uniform(0.3, 0.7))
            legs.append({"game_id": gid, "player_id": j // 3, "stat": STATS[j % 4], "et_date": d, "line": 10.5,
                         "u": u, "raw": u, "starter_rate": 0.8 if j < 8 else 0.1, "y": int(rng.random() < u)})  # fmt: skip
    return pl.DataFrame(recs), pl.DataFrame(legs), real


def cmd_dryrun(n_games: int, gap: float) -> dict[str, Any]:
    frame, legs, real = synthetic(n_games=n_games, gap=gap)
    res = score_games(frame, 18.82)
    res.update(score_legs(legs, real))
    res["SYNTHETIC"] = True
    return res


def _words(res: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for fam in ("P", "D", "S"):
        if isinstance(res.get(fam), dict):
            out[fam] = {k: v.get("word") for k, v in res[fam].items()}
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="game_scripts_forward_eval")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s1 = sub.add_parser("status")
    s1.add_argument("--data-root", required=True)
    s1.add_argument(
        "--assume-freeze", default=None, help="projection only, before the freeze exists"
    )
    s1.add_argument("--s-legs", action="store_true")
    s4 = sub.add_parser("forecasts")
    s4.add_argument("--data-root", required=True)
    s2 = sub.add_parser("dryrun")
    s2.add_argument("--games", type=int, default=800)
    s2.add_argument("--gap", type=float, default=0.0)
    s2.add_argument("--out", default=None)
    for name in ("run", "run-s"):
        sp = sub.add_parser(name)
        sp.add_argument("--data-root", required=True)
    a = ap.parse_args(argv)
    repo = Path(__file__).resolve().parents[2]
    try:
        if a.cmd == "status":
            res = cmd_status(
                Path(a.data_root),
                repo,
                date.fromisoformat(a.assume_freeze) if a.assume_freeze else None,
                a.s_legs,
            )
            print(json.dumps(res, indent=1, default=str))
        elif a.cmd == "forecasts":
            print(json.dumps(cmd_forecasts(Path(a.data_root)), indent=1, default=str))
        elif a.cmd == "dryrun":
            res = cmd_dryrun(a.games, a.gap)
            if a.out:
                Path(a.out).write_text(
                    json.dumps(res, indent=1, sort_keys=True, default=str) + "\n"
                )
            print(json.dumps(_words(res), indent=1))
        elif a.cmd == "run":
            print(json.dumps(_words(cmd_run(Path(a.data_root), repo)), indent=1))
        else:
            print(json.dumps(cmd_run_s(Path(a.data_root), repo), indent=1, default=str)[:4000])
    except Refused as exc:
        print(f"REFUSED: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
