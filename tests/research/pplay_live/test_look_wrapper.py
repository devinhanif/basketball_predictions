"""Verdict arithmetic and cutoff of the PPLAY_INTO_PROPS_LIVE look wrapper (pure, no database)."""

from __future__ import annotations

import datetime as dt
from collections.abc import Mapping

import numpy as np

from research.eval.pplay_into_props_live_look import (
    sunday_cutoff_utc,
    verdict_final,
    verdict_interim,
)


def _ds(delta: float, lo: float, hi: float, p: float = 0.001) -> dict[str, float]:
    return {"delta": delta, "ci_lo": lo, "ci_hi": hi, "p": p, "mde": (hi - lo) / 2}


def _score(main: dict[str, float], **kw: Mapping[str, object]) -> dict[str, object]:
    sl: dict[str, object] = {"n": 500, **_ds(-0.01, -0.02, -0.001)}
    return {
        "R_minus_prod": main,
        "R_minus_prev_p_placebo": kw.get("placebo", _ds(-0.005, -0.008, -0.002)),
        "shuffled_R_minus_prod": kw.get("shuffle", _ds(0.03, 0.02, 0.04)),
        "bench": kw.get("bench", sl),
        "low_p": sl,
        "second_night": sl,
    }


def test_cutoff_is_sunday_night_central_in_utc() -> None:
    assert sunday_cutoff_utc(dt.date(2026, 10, 25)) == np.datetime64("2026-10-26T04:59:59")  # CDT
    assert sunday_cutoff_utc(dt.date(2026, 11, 1)) == np.datetime64("2026-11-02T05:59:59")  # CST


def test_pass_needs_every_condition() -> None:
    v = verdict_final(_score(_ds(-0.01, -0.013, -0.007, p=0.0005)))
    assert v["verdict"] == "PASS"


def test_bh_pending_and_failing_bounds() -> None:
    pending = verdict_final(_score(_ds(-0.01, -0.013, -0.007, p=0.03)))
    assert pending["conditions"]["bh_p_le_0.05"] is None
    assert pending["verdict"].startswith("PASS on every condition except BH")
    failing = verdict_final(_score(_ds(-0.01, -0.013, -0.007, p=0.2)))
    assert failing["conditions"]["bh_p_le_0.05"] is False
    assert failing["verdict"] == "FAIL"  # half-width 0.003 <= 0.005


def test_fail_vs_inconclusive_by_half_width() -> None:
    assert verdict_final(_score(_ds(-0.002, -0.004, 0.0)))["verdict"] == "FAIL"
    assert verdict_final(_score(_ds(-0.002, -0.01, 0.006)))["verdict"] == "INCONCLUSIVE"


def test_guards_block_pass() -> None:
    main = _ds(-0.01, -0.013, -0.007, p=0.0005)
    assert verdict_final(_score(main, placebo=_ds(-0.001, -0.003, 0.001)))["verdict"] == "FAIL"
    assert verdict_final(_score(main, shuffle=_ds(0.01, -0.001, 0.02)))["verdict"] == "FAIL"
    bad = {"n": 300, **_ds(0.006, 0.001, 0.011)}
    assert verdict_final(_score(main, bench=bad))["verdict"] == "FAIL"
    small = {"n": 299, "note": "under 300 rows"}
    assert verdict_final(_score(main, bench=small))["verdict"] == "PASS"


def test_interim_kills_only_on_clear_harm() -> None:
    assert verdict_interim(_score(_ds(0.004, 0.001, 0.007)))["verdict"] == "KILL"
    assert verdict_interim(_score(_ds(0.004, -0.001, 0.009)))["verdict"] == "CONTINUE"
    assert verdict_interim(_score(_ds(-0.02, -0.03, -0.01)))["verdict"] == "CONTINUE"
