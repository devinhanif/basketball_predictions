"""Turn a stored 19-point quantile grid into probabilities at a betting line.

The stored grid is the model's out-of-fold quantile function at taus 0.05, 0.10, ..., 0.95.
Between grid points the CDF is interpolated linearly; outside [q05, q95] it is clamped to
0.05 / 0.95 and the result is flagged `extrapolated` (the tail is not stored, so we do not
invent it). Counts are integers, so a line is converted with a continuity correction:

    over  L  means  X >= floor(L) + 1   ->  1 - F(floor(L) + 0.5)
    under L  means  X <= ceil(L) - 1    ->  F(ceil(L) - 0.5)

For a half-point line both thresholds equal L; for a whole-number line the remainder is the
push mass. The grid comes from a continuous fit, so this is an approximation, labelled as such.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

TAUS: tuple[float, ...] = tuple(round(0.05 * i, 2) for i in range(1, 20))


@dataclass(frozen=True)
class LineProbs:
    p_over: float
    p_under: float
    p_push: float
    extrapolated: bool


def cdf(q: Sequence[float], x: float, taus: Sequence[float] = TAUS) -> tuple[float, bool]:
    """P(X <= x) from quantiles, plus whether x fell outside the stored range."""
    if len(q) != len(taus):
        raise ValueError("quantile grid length does not match taus")
    if any(b < a for a, b in zip(q, q[1:], strict=False)):
        raise ValueError("quantile grid must be non-decreasing")
    if x < q[0]:
        return taus[0], True
    if x >= q[-1]:
        return taus[-1], x > q[-1]
    i = max(k for k in range(len(q) - 1) if q[k] <= x)  # last grid point at or below x
    lo, hi = q[i], q[i + 1]
    frac = (x - lo) / (hi - lo)  # hi > lo here: q[i+1] > x >= q[i]
    return taus[i] + (taus[i + 1] - taus[i]) * frac, False


def line_probs(q: Sequence[float], line: float) -> LineProbs:
    over_t = math.floor(line) + 0.5
    under_t = math.ceil(line) - 0.5
    f_over, ex1 = cdf(q, over_t)
    f_under, ex2 = cdf(q, under_t)
    p_over = 1.0 - f_over
    p_under = f_under
    return LineProbs(
        p_over=p_over,
        p_under=p_under,
        p_push=max(0.0, 1.0 - p_over - p_under),
        extrapolated=ex1 or ex2,
    )


TAIL_EPS = 1e-3  # the stored table is complete when its last P(Y >= k) is at most this


def surv_complete(counts: Sequence[int], n: int) -> bool:
    """True when the stored table reaches the tail: its last entry is within TAIL_EPS of zero."""
    return n > 0 and len(counts) > 0 and counts[-1] / n <= TAIL_EPS


def _p_ge(counts: Sequence[int], n: int, k: int) -> float:
    """P(Y >= k) from the stored table c_k / n (k = 1..K); 1 at k <= 0, 0 beyond the table."""
    if k <= 0:
        return 1.0
    return counts[k - 1] / n if k - 1 < len(counts) else 0.0


def surv_probs(counts: Sequence[int], n: int, line: float) -> LineProbs:
    """Exact probabilities on integer support from the stored full-support table.

    over L means Y >= floor(L) + 1; under L means Y <= ceil(L) - 1; the rest is the push mass.
    Nothing is interpolated, so nothing is flagged as extrapolated.
    """
    p_over = _p_ge(counts, n, math.floor(line) + 1)
    p_under = 1.0 - _p_ge(counts, n, math.ceil(line))
    return LineProbs(
        p_over=p_over,
        p_under=p_under,
        p_push=max(0.0, 1.0 - p_over - p_under),
        extrapolated=False,
    )


def forecast_probs(forecast: dict[str, Any], line: float) -> LineProbs:
    """P(over / under / push) at a line from a stored forecast: the exact full-support table when
    the export carries a complete one, else the interpolated quantile grid (fixtures)."""
    surv = forecast.get("surv")
    if surv and surv_complete(surv["c"], int(surv["n"])):
        return surv_probs(surv["c"], int(surv["n"]), line)
    return line_probs([float(v) for v in forecast["q"]], line)


@dataclass(frozen=True)
class ShownProbs:
    """The chance a screen shows for a prop line: the calibrated number where the export has one."""

    p_over: float
    p_under: float
    p_push: float
    extrapolated: bool
    source: str  # "line_cal" | "rung_cal" | "model" (model = no calibrated number exists)


#: Where the rung map was fit (ALT_RUNG_CAL, map rung_cal_map_v1): the same numbers as
#: web/src/altLines.ts (FIT_MIN_LINE, FIT_R_RANGE). A rung
#: below the stat's floor, or at a distance from the book's main line the fit never saw, is
#: extrapolation and is never shown as a checked chance,
#: even when the export lists it. Applied here so no screen (the leg page, Swipe, Explore, the
#: player card) can offer or print one.
FIT_MIN_LINE = {"pts": 5.5, "reb": 1.5, "ast": 1.5, "fg3m": 0.5}
FIT_R_RANGE = {
    "pts": (-2.26, 0.92),
    "reb": (-2.03, 0.91),
    "ast": (-1.9, 0.81),
    "fg3m": (-2.07, 0.76),
}
_IQR_TO_SD = 1.349
_SPREAD_MIN = 0.5


def in_fit_range(prop: dict[str, Any], line: float, main: float, stat: str | None = None) -> bool:
    stat = stat or prop.get("stat")
    if stat not in FIT_MIN_LINE:
        return True  # no stat named: nothing to judge by (every real prop names its stat)
    if line < FIT_MIN_LINE[str(stat)]:
        return False
    q = (prop.get("forecast") or {}).get("q")
    if not isinstance(q, list) or len(q) != 19:
        return True
    spread = max((float(q[14]) - float(q[4])) / _IQR_TO_SD, _SPREAD_MIN)
    lo, hi = FIT_R_RANGE[str(stat)]
    return lo <= (line - main) / spread <= hi


def shown_probs(prop: dict[str, Any], line: float, stat: str | None = None) -> ShownProbs:
    """P(over) to display at a line for a stored prop. Same rules as the web slider (slider.ts):
    line_cal at its own main line; else a rung_cal entry only where that exact line is listed;
    where the export gives a known reason for no line_cal (at the main line, or when there is no
    rung map) the model's own number; otherwise the model's own number, labelled model only.
    Calibrated lines are half-points, so there is no push; the under side is 1 - over."""
    fc = prop["forecast"]
    raw = forecast_probs(fc, line)
    lc = clean_line_cal(prop.get("line_cal"))
    rc = clean_rung_cal(prop.get("rung_cal"))
    reason = clean_null_reason(prop.get("line_cal_null_reason"))
    bm = prop.get("book_main_line")
    main = lc["main_line"] if lc is not None else (None if bm is None else float(bm))
    at_main = main is not None and abs(line - main) < 1e-9
    if lc is not None and at_main:
        p = float(lc["p_over_cal"])
        return ShownProbs(p, 1.0 - p, 0.0, False, "line_cal")
    if reason is not None and (at_main or rc is None):
        return ShownProbs(raw.p_over, raw.p_under, raw.p_push, raw.extrapolated, "model")
    if rc is not None and in_fit_range(prop, line, rc["main_line"], stat):
        for r in rc["lines"]:
            if abs(r["line"] - line) < 1e-9:
                p = float(r["p_over"])
                return ShownProbs(p, 1.0 - p, 0.0, False, "rung_cal")
    return ShownProbs(raw.p_over, raw.p_under, raw.p_push, raw.extrapolated, "model")


def has_calibrated(prop: dict[str, Any]) -> bool:
    """Whether the export gives this prop a calibrated number anywhere (line_cal or rung_cal)."""
    if clean_line_cal(prop.get("line_cal")) is not None:
        return True
    rc = clean_rung_cal(prop.get("rung_cal"))
    return rc is not None and len(rc["lines"]) > 0


def no_cal_here(prop: dict[str, Any], shown: ShownProbs) -> bool:
    """True where a screen says "no calibrated number at this line" instead of printing a chance:
    the prop has a calibrated number somewhere, but not at this line. A model-only percentage beside
    a calibrated one is on a different scale (the two cannot be ordered against each other), so it
    is not shown. Props with no calibrated number anywhere keep their model-only chances."""
    return shown.source == "model" and has_calibrated(prop)


def forecast_method(forecast: dict[str, Any]) -> str:
    surv = forecast.get("surv")
    if surv and surv_complete(surv["c"], int(surv["n"])):
        return (
            f"Read from the stored full-support table (denominator {int(surv['n'])}): the share "
            "of the stored forecast above the line. Exact on whole-number counts."
        )
    return (
        "Linear interpolation of the stored 19 quantiles (0.05..0.95) with a continuity "
        "correction for integer counts. Approximate; tails beyond 5%/95% are clamped."
    )


def reference_line(forecast: dict[str, Any]) -> float:
    """A half-point starting line at the middle of the stored forecast (its 50% quantile).

    It is a place to start the slider, never a sportsbook line."""
    return math.floor(float(forecast["q"][9])) + 0.5


def american_to_raw_prob(price: int) -> float:
    if price == 0 or -100 < price < 100:
        raise ValueError(f"not an American price: {price}")
    return 100 / (price + 100) if price > 0 else -price / (-price + 100)


def devig_over(over_price: int, under_price: int) -> float:
    """Multiplicative de-vig of a two-sided quote; returns P(over) implied by the book."""
    po = american_to_raw_prob(over_price)
    pu = american_to_raw_prob(under_price)
    return po / (po + pu)


def clean_rung_cal(raw: Any) -> dict[str, Any] | None:
    """The export's rung_cal field (a dict or its JSON text), or None when it is absent or does
    not meet the contract: lines on the half-point grid, ascending and unique, p_over in [0, 1]
    and non-increasing in line. A violation drops the whole field; nothing is repaired."""
    import json

    if raw is None:
        return None
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            return None
    if not isinstance(raw, dict):
        return None
    try:
        if not all(isinstance(raw[k], str) for k in ("book", "map_version", "map_sha8")):
            return None
        lines = [(float(r["line"]), float(r["p_over"])) for r in raw["lines"]]
        out = {
            "book": str(raw["book"]),
            "main_line": float(raw["main_line"]),
            "price_at": None if raw.get("price_at") is None else str(raw["price_at"]),
            "map_version": str(raw["map_version"]),
            "map_sha8": str(raw["map_sha8"]),
        }
    except (KeyError, TypeError, ValueError):
        return None
    if not lines or any(not math.isfinite(x) or not math.isfinite(p) for x, p in lines):
        return None
    if any(abs(x * 2 - round(x * 2)) > 1e-9 or x % 1 != 0.5 for x, _ in lines):
        return None
    if any(b[0] <= a[0] or b[1] > a[1] + 1e-12 for a, b in zip(lines, lines[1:], strict=False)):
        return None
    if any(not 0.0 <= p <= 1.0 for _, p in lines):
        return None
    out["lines"] = [{"line": x, "p_over": p} for x, p in lines]
    return out


NULL_REASONS = frozenset(
    {
        "no_book_line",
        "ambiguous_main_line",
        "no_production_row",
        "no_production_grid",
        "grid_mismatch",
        "no_survival",
        "no_starter_rate",
        "map_unavailable",
        "no_quartiles",
        "whole_number_line",
    }
)


def clean_null_reason(raw: Any) -> str | None:
    """line_cal_null_reason if it is a contract code; anything else (or no column) is None."""
    return raw if isinstance(raw, str) and raw in NULL_REASONS else None


def clean_line_cal(raw: Any) -> dict[str, Any] | None:
    """The export's line_cal field (a dict or its JSON text), or None when it is absent or does not
    meet the contract: strings where strings belong, finite probabilities in [0, 1], a half-point
    main line. A violation drops the whole field; nothing is repaired."""
    import json

    if raw is None:
        return None
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            return None
    if not isinstance(raw, dict):
        return None
    try:
        if not all(isinstance(raw[k], str) for k in ("book", "map", "map_sha8")):
            return None
        out = {
            "book": raw["book"],
            "main_line": float(raw["main_line"]),
            "price_at": None if raw.get("price_at") is None else str(raw["price_at"]),
            "p_over_raw": float(raw["p_over_raw"]),
            "p_over_cal": float(raw["p_over_cal"]),
            "map": raw["map"],
            "map_sha8": raw["map_sha8"],
            "fit_through": None if raw.get("fit_through") is None else str(raw["fit_through"]),
        }
    except (KeyError, TypeError, ValueError):
        return None
    if any(not math.isfinite(out[k]) for k in ("main_line", "p_over_raw", "p_over_cal")):
        return None
    if not (0.0 <= out["p_over_raw"] <= 1.0 and 0.0 <= out["p_over_cal"] <= 1.0):
        return None
    if out["main_line"] % 1 != 0.5:
        return None
    return out


def dist_grid(forecast: dict[str, Any]) -> dict[str, Any]:
    """P(Y >= k), k = 0..K, from the stored forecast: the full-support table when complete,
    else the interpolated quantile grid (rougher; its range stops at the 95th percentile)."""
    surv = forecast.get("surv")
    mean = forecast.get("mean")
    if surv and surv_complete(surv["c"], int(surv["n"])):
        n = int(surv["n"])
        c = [int(v) for v in surv["c"]]
        p_ge = [1.0] + [v / n for v in c]
        return {"method": "exact", "n": n, "p_ge": p_ge, "line_min": 0.5,
                "line_max": len(c) - 0.5 if len(c) > 1 else 0.5, "mean": mean}  # fmt: skip
    q = [float(v) for v in forecast["q"]]
    hi_k = max(1, math.floor(q[-1]))
    p_ge = [1.0] + [1.0 - cdf(q, k - 0.5)[0] for k in range(1, hi_k + 1)]
    lo = max(0.5, math.floor(q[0]) + 0.5)
    return {"method": "quantile", "n": None, "p_ge": p_ge, "line_min": lo,
            "line_max": max(lo, hi_k - 0.5), "mean": mean}  # fmt: skip
