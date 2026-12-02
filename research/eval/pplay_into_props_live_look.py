# ruff: noqa: E501
"""One look of PPLAY_INTO_PROPS_LIVE (docs/prereg/PPLAY_INTO_PROPS_LIVE.md, frozen 4d8a1c7b) for one stat.

A thin wrapper around the frozen scorer (``load_live``, ``score_live``, ``stamp_and_shadow_gates`` in
``research.eval.pplay_into_props_live``, unchanged since the freeze). It adds only the look's population
cut: the eligible rows SETTLED by the look's Sunday night (``forward_pplay_scores.scored_at``, insert-once,
UTC, <= Sunday 23:59:59 America/Chicago), the verdict arithmetic of rule items 4-5, and the two gate ratios
the frozen gate function does not return (late-only pairs over all shadow pairs; ``p_play_r`` coverage
among rows whose ``r_reason`` is not ``out_on_report`` or ``n_played_prior<5``).

    .venv/bin/python -W ignore -m research.eval.pplay_into_props_live_look --db <copy> --stat fg3m \
        --look final --sunday 2026-11-01 --out reports/prereg_pplay_into_props_live/look_fg3m_2026-12-02.json

``--count-only`` loads and cuts the population and prints counts; it computes no outcome-bearing number.
Season 2026 (the live forward log) only; the shadow tables hold no other season (asserted).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import duckdb
import numpy as np

from research.eval.pplay_into_props_live import load_live, score_live, stamp_and_shadow_gates

RULE_SHA = "3a3054828afe71e464820d6dffac785fb096eae7cceb380a586266c105ca138e"
FREEZE_COMMIT = "4d8a1c7b"
N_MIN = {"pts": 138_000, "reb": 29_700, "ast": 7_400, "fg3m": 2_200}
HALF_N = {"pts": 14_000, "reb": 14_000, "ast": 3_700, "fg3m": 1_100}
FLOOR = -0.005
PLACEBO_FLOOR = -0.0025
SLICE_HARM = 0.005
HALF_WIDTH_MAX = 0.005
N_FAMILY = 4
ALPHA = 0.05
CT = ZoneInfo("America/Chicago")


def sunday_cutoff_utc(sunday: dt.date) -> np.datetime64:
    """Sunday 23:59:59 America/Chicago as a naive UTC datetime64 (the tables store naive UTC)."""
    end = dt.datetime.combine(sunday, dt.time(23, 59, 59), tzinfo=CT)
    return np.datetime64(end.astimezone(dt.UTC).replace(tzinfo=None), "s")


def settled_mask(con: Any, rows: dict[str, np.ndarray], cutoff: np.datetime64) -> np.ndarray:
    """True where the (game, player) row was first settled (scored) at or before ``cutoff``."""
    sa = con.execute(
        "SELECT game_id, player_id, count(*), min(scored_at) FROM forward_pplay_scores "
        "WHERE status = 'scored' GROUP BY 1, 2"
    ).fetchall()
    if any(r[2] > 1 for r in sa):
        raise SystemExit("duplicate scored rows per (game, player): settle is not insert-once")
    smap = {(str(g), int(p)): s for g, p, _, s in sa}
    sc = np.array(
        [
            np.datetime64(smap[(g, int(p))], "s")
            for g, p in zip(rows["gid"], rows["pid"], strict=True)
        ]
    )
    return np.asarray(sc <= cutoff)


def subset(rows: dict[str, np.ndarray], m: np.ndarray) -> dict[str, np.ndarray]:
    return {k: (v if k == "dropped" else v[m]) for k, v in rows.items()}


def gate_ratios(con: Any) -> dict[str, Any]:
    pairs = con.execute(
        "SELECT count(*) FROM (SELECT DISTINCT game_id, player_id FROM forward_pplay_shadow)"
    ).fetchone()[0]
    cov = con.execute(
        "SELECT count(*), count(p_play_r) FROM forward_pplay_shadow "
        "WHERE r_reason IS NULL OR r_reason NOT IN ('out_on_report', 'n_played_prior<5')"
    ).fetchone()
    seasons = con.execute(
        "SELECT DISTINCT g.season FROM forward_pplay_shadow s JOIN games g USING (game_id)"
    ).fetchall()
    return {
        "shadow_pairs": int(pairs),
        "coverage_rows": int(cov[0]),
        "coverage_with_p_r": int(cov[1]),
        "seasons_in_shadow": sorted(int(s[0]) for s in seasons),
    }


def gates_ok(g: dict[str, Any]) -> tuple[bool, list[str]]:
    fails: list[str] = []
    if g["rows_after_tip"] != 0:
        fails.append(f"rows_after_tip={g['rows_after_tip']} (must be 0)")
    if g["late_only_pairs"] > 0.02 * g["shadow_pairs"]:
        fails.append(f"late_only_pairs {g['late_only_pairs']} > 2% of {g['shadow_pairs']}")
    if g["prod_p_compared"] > 0 and g["prod_p_mismatch"] != 0:
        fails.append(f"prod_p_mismatch={g['prod_p_mismatch']} of {g['prod_p_compared']}")
    if g["coverage_rows"] and g["coverage_with_p_r"] < 0.98 * g["coverage_rows"]:
        fails.append(f"p_play_r coverage {g['coverage_with_p_r']}/{g['coverage_rows']} < 98%")
    # dropped_no_grid_or_box is counted and reported (rule: dropped from both arms), not a gate
    return (not fails, fails)


def verdict_final(s: dict[str, Any]) -> dict[str, Any]:
    m = s["R_minus_prod"]
    pl, sh = s["R_minus_prev_p_placebo"], s["shuffled_R_minus_prod"]
    p_raw = float(m["p"])
    bonf = min(1.0, N_FAMILY * p_raw)
    if p_raw > ALPHA:
        bh = "fails (BH-adjusted p >= raw p > 0.05, whatever the other three stats give)"
        bh_ok: bool | None = False
    elif bonf <= ALPHA:
        bh = "met (BH-adjusted p <= 4 x raw p <= 0.05, whatever the other three stats give)"
        bh_ok = True
    else:
        bh = "pending: depends on the other stats' final p (rule: corrected when all four have a final look)"
        bh_ok = None
    slices_bad = [
        k
        for k in ("bench", "low_p", "second_night")
        if s[k]["n"] >= 300 and float(s[k]["delta"]) > SLICE_HARM
    ]
    cond = {
        "delta_le_floor_and_ci_hi_lt_0": bool(m["delta"] <= FLOOR and m["ci_hi"] < 0),
        "bh_p_le_0.05": bh_ok,
        "placebo_le_-0.0025_and_ci_hi_lt_0": bool(pl["delta"] <= PLACEBO_FLOOR and pl["ci_hi"] < 0),
        "shuffle_worse_than_prod_ci_lo_gt_0": bool(sh["ci_lo"] > 0),
        "no_slice_n300_worse_than_+0.005": not slices_bad,
    }
    half = float(m["mde"])
    others = [v for k, v in cond.items() if k != "bh_p_le_0.05"]
    if all(others) and bh_ok is True:
        v = "PASS"
    elif all(others) and bh_ok is None:
        v = "PASS on every condition except BH, which is pending the other stats' finals"
    else:
        v = "INCONCLUSIVE" if half > HALF_WIDTH_MAX else "FAIL"
    return {
        "conditions": cond,
        "bh_note": bh,
        "p_raw": p_raw,
        "bonferroni_bound": bonf,
        "slices_worse": slices_bad,
        "half_width": half,
        "verdict": v,
    }


def verdict_interim(s: dict[str, Any]) -> dict[str, Any]:
    m = s["R_minus_prod"]
    kill = bool(m["delta"] > 0 and m["ci_lo"] > 0)
    return {
        "kill_condition_delta_gt_0_and_ci_lo_gt_0": kill,
        "verdict": "KILL" if kill else "CONTINUE",
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True)
    ap.add_argument("--stat", required=True, choices=["fg3m", "ast"])
    ap.add_argument("--look", required=True, choices=["final", "interim"])
    ap.add_argument("--sunday", required=True, help="the look's Sunday (YYYY-MM-DD)")
    ap.add_argument("--out")
    ap.add_argument("--count-only", action="store_true")
    a = ap.parse_args()
    sha = subprocess.run(
        ["git", "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    con = duckdb.connect(a.db, read_only=True)
    ratios = gate_ratios(con)
    if ratios["seasons_in_shadow"] != [2026]:
        raise SystemExit(
            f"shadow table holds seasons {ratios['seasons_in_shadow']}, expected [2026]"
        )
    sunday = dt.date.fromisoformat(a.sunday)
    cutoff = sunday_cutoff_utc(sunday)
    allrows = load_live(con, a.stat)
    m = settled_mask(con, allrows, cutoff)
    rows = subset(allrows, m)
    n = int(m.sum())
    need = N_MIN[a.stat] if a.look == "final" else HALF_N[a.stat]
    counts = {
        "eligible_rows_today": int(len(allrows["p_r"])),
        "eligible_rows_settled_by_cutoff": n,
        "games_settled_by_cutoff": int(len(np.unique(rows["gid"]))),
        "max_game_date_in_population": str(rows["day"].max()) if n else None,
        "cutoff_utc": str(cutoff),
        "required_rows_for_look": need,
    }
    print(json.dumps({"stat": a.stat, "look": a.look, **counts}), flush=True)
    if n < need:
        raise SystemExit(f"population {n} < {need}: this look is not due at {a.sunday}")
    if a.count_only:
        return
    gates = {
        **stamp_and_shadow_gates(con),
        **ratios,
        "dropped_no_grid_or_box": int(allrows["dropped"][0]),
        "n_population": n,
    }
    ok, fails = gates_ok(gates)
    out: dict[str, Any] = {
        "rule": "PPLAY_INTO_PROPS_LIVE",
        "rule_sha256": RULE_SHA,
        "freeze_commit": FREEZE_COMMIT,
        "git_head": sha,
        "db": a.db,
        "stat": a.stat,
        "look": a.look,
        "look_sunday": a.sunday,
        "population": "eligible rows (rule item 2) first settled by Sunday 23:59:59 America/Chicago",
        "seed": 0,
        "n_boot": 2000,
        "counts": counts,
        "gates": gates,
        "gates_ok": ok,
        "gate_failures": fails,
    }
    if ok:
        sc = score_live(rows, n_boot_seed=0)
        out["score"] = sc
        out["verdict"] = verdict_final(sc) if a.look == "final" else verdict_interim(sc)
    else:
        out["verdict"] = {"verdict": "NO VERDICT: integrity gate failed", "failures": fails}
    text = json.dumps(out, indent=2, default=float)
    print(text, flush=True)
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(text + "\n")


if __name__ == "__main__":
    main()
