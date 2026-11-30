# ruff: noqa: E501
"""Skill map + hindsight reel of production RAW props, season 2026 (descriptive only; not a claim).

Definitions are frozen in docs/reviews/skill_map_2026-11-30.md STEP 0 (written before any outcome read).
Read-only on nba.duckdb and market_asof.duckdb. Season 2026 only (game_date 2026-10-20..2026-11-29).
No CAL arm, no Pinnacle-line scoring (LINE_CAL_LIVE), no shadow arm, no prices beyond the consensus
de-vigged point the scorecard already publishes.

Stage 1 (--stage legs) writes one CSV of legs to --legs; stage 2 (--stage report) reads it and writes
reports/skill_map_2026-11-30/{cells.csv, reel.csv, summary.json}.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any

import numpy as np

SINCE = date(2026, 10, 20)
UNTIL = date(2026, 11, 29)
LO, HI = 0.5 / 199, 1 - 0.5 / 199
BINS = [(0.5, 0.6, "50-60"), (0.6, 0.7, "60-70"), (0.7, 0.8, "70-80"), (0.8, 1.01, "80+")]
B = 2000
SEED = 20261130
STATS = ("pts", "reb", "ast", "fg3m")
SIDES = ("over", "under")
ROLES = ("starter", "bench")
MINB = ("<15", "15-25", "25-32", "32+")


def chance_bin(p: float) -> str:
    for lo, hi, name in BINS:
        if lo <= p < hi:
            return name
    raise ValueError(p)


def min_bucket(m: float | None) -> str:
    if m is None:
        return "no proj minutes"
    return "<15" if m < 15 else "15-25" if m < 25 else "25-32" if m < 32 else "32+"


def stage_legs(legs_path: Path) -> None:
    from nba.explain import names
    from nba.forward import scorecard as sc
    from nba.parlay.top_source import p_over

    nba = sc.connect_ro(sc.NBA_DB)
    odds = sc.connect_ro(sc.MARKET_DB)
    scored, skipped = sc.load_scored(nba, SINCE, UNTIL)
    print(f"scored rows {len(scored)} skipped {skipped}", flush=True)
    assert all(SINCE <= r["game_date"] <= UNTIL for r in scored)
    seasons = nba.execute(
        "SELECT DISTINCT season FROM games WHERE game_date >= ? AND game_date <= ?", [SINCE, UNTIL]
    ).fetchall()
    print(f"seasons in window {seasons}", flush=True)
    assert {int(s[0]) for s in seasons} == {2026}, seasons
    box = sc.load_box(nba, SINCE, UNTIL)
    gids = sorted({r["game_id"] for r in scored})
    print(f"games {len(gids)}; loading consensus lines", flush=True)
    lines = sc.load_closing_lines(odds, gids, UNTIL)
    print(f"lines {len(lines)}", flush=True)
    counts = {
        "rows": len(scored),
        "no_line": 0,
        "whole_line": 0,
        "push": 0,
        "legs": 0,
        "dnp_box": 0,
    }
    out: list[dict[str, Any]] = []
    for r in scored:
        ln = lines.get((r["game_id"], r["player_id"], r["stat"]))
        if not ln:
            counts["no_line"] += 1
            continue
        po = p_over(r["pred"], ln["line"])
        if po is None:
            counts["whole_line"] += 1
            continue
        raw = min(max(po, LO), HI)
        side = "under" if raw < 0.5 else "over"
        ch = raw if side == "over" else 1 - raw
        y, line = r["y"], ln["line"]
        hit = int(y > line) if side == "over" else int(y < line)
        mk = ln["p_over_devig"] if side == "over" else 1 - ln["p_over_devig"]
        mins = box.get((r["game_id"], r["player_id"]), (None, None))[0]
        if mins is None or mins <= 0:
            counts["dnp_box"] += 1
        sr = r["starter_rate"]
        out.append({
            "game_id": r["game_id"], "game_date": r["game_date"].isoformat(), "player_id": r["player_id"],
            "player": names.player_name(r["player_id"]), "stat": r["stat"], "line": line, "y": y,
            "raw_over": raw, "side": side, "chance": ch, "hit": hit, "mkt_side": mk,
            "role": "unknown" if sr is None else ("starter" if sr >= 0.5 else "bench"),
            "starter_rate": sr, "proj_min": r["proj_min"], "min_bucket": min_bucket(r["proj_min"]),
            "n_books": ln["n_books"], "line_kind": ln["kind"],
        })  # fmt: skip
    counts["legs"] = len(out)
    legs_path.parent.mkdir(parents=True, exist_ok=True)
    with legs_path.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0]))
        w.writeheader()
        w.writerows(out)
    (legs_path.with_suffix(".counts.json")).write_text(json.dumps(counts, indent=2))
    print(f"wrote {legs_path} {counts}", flush=True)


def read_legs(p: Path) -> list[dict[str, Any]]:
    rows = []
    with p.open() as f:
        for r in csv.DictReader(f):
            for k in ("line", "y", "raw_over", "chance", "mkt_side"):
                r[k] = float(r[k])
            r["hit"] = int(r["hit"])
            r["player_id"] = int(r["player_id"])
            rows.append(r)
    return rows


def add_comparator(legs: list[dict[str, Any]]) -> None:
    """Past-only base rate per stat x side: (hits+1)/(n+2) over strictly earlier dates."""
    by_date: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in legs:
        by_date[r["game_date"]].append(r)
    acc: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])
    for d in sorted(by_date):
        for r in by_date[d]:
            h, n = acc[(r["stat"], r["side"])]
            r["base"] = (h + 1) / (n + 2)
        for r in by_date[d]:
            a = acc[(r["stat"], r["side"])]
            a[0] += r["hit"]
            a[1] += 1
    for r in legs:
        p, q = r["chance"], r["base"]
        r["ll_model"] = -math.log(p if r["hit"] else 1 - p)
        r["ll_base"] = -math.log(q if r["hit"] else 1 - q)


def boot_p(draws: np.ndarray) -> float:
    k_le = int((draws <= 0).sum())
    k_ge = int((draws >= 0).sum())
    return min(1.0, 2 * min((k_le + 1) / (B + 1), (k_ge + 1) / (B + 1)))


def cell_stats(rs: list[dict[str, Any]], rng: np.random.Generator) -> dict[str, Any]:
    games = sorted({r["game_id"] for r in rs})
    gi = {g: i for i, g in enumerate(games)}
    G = len(games)
    n_g = np.zeros(G)
    hit_g = np.zeros(G)
    ch_g = np.zeros(G)
    gain_g = np.zeros(G)
    llm_g = np.zeros(G)
    llb_g = np.zeros(G)
    for r in rs:
        i = gi[r["game_id"]]
        n_g[i] += 1
        hit_g[i] += r["hit"]
        ch_g[i] += r["chance"]
        llm_g[i] += r["ll_model"]
        llb_g[i] += r["ll_base"]
        gain_g[i] += r["ll_base"] - r["ll_model"]
    n = n_g.sum()
    W = rng.multinomial(G, np.full(G, 1.0 / G), size=B).astype(float)
    nb = W @ n_g
    gap_b = (W @ (hit_g - ch_g)) / nb
    gain_b = (W @ gain_g) / nb
    hit_b = (W @ hit_g) / nb

    def ci(a: np.ndarray) -> list[float]:
        return [float(np.percentile(a, 2.5)), float(np.percentile(a, 97.5))]

    return {
        "n_legs": int(n), "n_games": G,
        "hit_rate": float(hit_g.sum() / n), "hit_ci": ci(hit_b),
        "mean_chance": float(ch_g.sum() / n),
        "gap": float((hit_g - ch_g).sum() / n), "gap_ci": ci(gap_b),
        "ll_model": float(llm_g.sum() / n), "ll_base": float(llb_g.sum() / n),
        "gain": float(gain_g.sum() / n), "gain_ci": ci(gain_b), "gain_p": boot_p(gain_b),
    }  # fmt: skip


def bh(ps: list[float]) -> list[float]:
    m = len(ps)
    order = sorted(range(m), key=lambda i: ps[i])
    adj = [0.0] * m
    prev = 1.0
    for rank in range(m, 0, -1):
        i = order[rank - 1]
        prev = min(prev, ps[i] * m / rank)
        adj[i] = prev
    return adj


def stage_report(legs_path: Path, out_dir: Path) -> None:
    legs = read_legs(legs_path)
    add_comparator(legs)
    for r in legs:
        r["bin"] = chance_bin(r["chance"])
    rng = np.random.default_rng(SEED)
    cells: list[dict[str, Any]] = []
    specs = (
        [("stat", s, sd, b) for s in STATS for sd in SIDES for _, _, b in BINS]
        + [("role", s, sd, b) for s in ROLES for sd in SIDES for _, _, b in BINS]
        + [("min_bucket", s, sd, b) for s in MINB for sd in SIDES for _, _, b in BINS]
    )
    empty = []
    for k, (dim, val, sd, b) in enumerate(specs):
        rs = [r for r in legs if r[dim] == val and r["side"] == sd and r["bin"] == b]
        if not rs:
            empty.append(f"{dim}={val}|{sd}|{b}")
            continue
        c = cell_stats(rs, rng)
        c.update({"dim": dim, "value": val, "side": sd, "bin": b})
        cells.append(c)
        if k % 16 == 0:
            print(f"cell {k + 1}/{len(specs)}", flush=True)
    # STEP 0 declares one BH family: the gain p-values (no BH on gap p-values)
    gq = bh([c["gain_p"] for c in cells])
    for c, a in zip(cells, gq, strict=True):
        c["gain_p_bh"] = a
        c["reliable"] = c["n_legs"] >= 300 and c["gap_ci"][0] >= -0.03 and c["gap_ci"][1] <= 0.03
        c["skilful"] = c["gain_ci"][0] > 0 and a < 0.05
    out_dir.mkdir(parents=True, exist_ok=True)
    cols = ["dim", "value", "side", "bin", "n_legs", "n_games", "hit_rate", "hit_ci", "mean_chance",
            "gap", "gap_ci", "ll_model", "ll_base", "gain", "gain_ci", "gain_p",
            "gain_p_bh", "reliable", "skilful"]  # fmt: skip
    with (out_dir / "cells.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for c in cells:
            w.writerow([
                json.dumps([round(x, 4) for x in c[k]]) if isinstance(c[k], list)
                else (round(c[k], 4) if isinstance(c[k], float) else c[k]) for k in cols
            ])  # fmt: skip

    # pooled reference rows (not in the family): all legs, by side
    pooled = {}
    for name, rs in [("all", legs), *[(sd, [r for r in legs if r["side"] == sd]) for sd in SIDES]]:
        pooled[name] = cell_stats(rs, rng)

    # reel
    by_date: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in legs:
        by_date[r["game_date"]].append(r)
    reel = []
    for d in sorted(by_date):
        rs = by_date[d]
        hits = [r for r in rs if r["hit"]]
        miss = [r for r in rs if not r["hit"]]

        # STEP 0: the consensus de-vigged price is used only in the boldest-call column
        def desc(r: dict[str, Any] | None, market: bool = False) -> str:
            if r is None:
                return "none"
            mk = f", market {r['mkt_side']:.0%}" if market else ""
            return (f"{r['player']} {r['stat']} {r['side']} {r['line']:g} "
                    f"(model {r['chance']:.0%}{mk}; actual {r['y']:g})")  # fmt: skip

        best = max(hits, key=lambda r: (r["chance"], r["game_id"], r["player_id"]), default=None)
        bold = max(
            hits,
            key=lambda r: (r["chance"] - r["mkt_side"], r["game_id"], r["player_id"]),
            default=None,
        )
        low = min(hits, key=lambda r: (r["chance"], r["game_id"], r["player_id"]), default=None)
        worst = max(miss, key=lambda r: (r["chance"], r["game_id"], r["player_id"]), default=None)
        # STEP 0 fixes only the night's leg count beside the three calls (no per-night hit totals)
        reel.append({
            "label": "HINDSIGHT", "date": d, "n_legs": len(rs), "n_games": len({r["game_id"] for r in rs}),
            "surest_hit": desc(best), "boldest_vs_market_hit": desc(bold, market=True),
            "lowest_chance_hit": desc(low), "worst_miss": desc(worst),
        })  # fmt: skip
    with (out_dir / "reel.csv").open("w", newline="") as f:
        dw = csv.DictWriter(f, fieldnames=list(reel[0]))
        dw.writeheader()
        dw.writerows(reel)
    counts = json.loads(legs_path.with_suffix(".counts.json").read_text())
    summary = {
        "window": [SINCE.isoformat(), UNTIL.isoformat()], "seed": SEED, "B": B,
        "legs": len(legs), "games": len({r["game_id"] for r in legs}), "dates": len(by_date),
        "leg_counts": counts, "empty_cells": empty, "family_size": len(cells),
        "pooled": pooled,
        "reliable": [c for c in cells if c["reliable"]],
        "skilful": [c for c in cells if c["skilful"]],
    }  # fmt: skip
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2))
    print(f"wrote {out_dir} cells={len(cells)} reliable={len(summary['reliable'])} "
          f"skilful={len(summary['skilful'])} reel={len(reel)}", flush=True)  # fmt: skip


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stage", choices=["legs", "report"], required=True)
    ap.add_argument("--legs", required=True)
    ap.add_argument("--out-dir", default="reports/skill_map_2026-11-30")
    a = ap.parse_args()
    if a.stage == "legs":
        stage_legs(Path(a.legs))
    else:
        stage_report(Path(a.legs), Path(a.out_dir))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
