// RUN 1,000 NIGHTS for one prop: a thousand made-up whole-number outcomes drawn from THAT PROP'S OWN stored distribution. Pure: nothing here draws.
//
// WHICH STORED DISTRIBUTION. The integer table (distribution_v1 `p_ge_full`: n samples and counts[k-1] = how many reached k or more) where the
// API serves a complete one; otherwise the 19-point quantile grid (`q_grid`, taus 0.05 to 0.95), read as a piecewise-linear inverse CDF with
// each 5% tail spread over one neighbouring step, then rounded to whole numbers. The result says which one it used (`source`), and the screen
// says so in words. Neither is approximated in the browser from anything else.
//
// STRATIFIED, SO THE PICTURE CANNOT CONTRADICT THE NUMBER (UX playbook U9). The chance on screen is the checked one (line_cal at the posted
// line, rung_cal inside its fit range, or the state's own label); the raw stored distribution only supplies the SHAPE. Exactly
// K = round(N x chance) of the N outcomes are drawn on the side of the line the chance is for, and N - K on the other side. Within each side an
// outcome is drawn from the stored distribution conditional on that side. So the split at the line is the checked chance, to the night, and the
// spread inside each side is the model's stored range. The nights illustrate the number; they are not extra evidence for it.
//
// Half lines only: a whole-number line has a push (a night that lands exactly on it), which the split would have to hide, so there is no run.
// An outcome is never below 0. The order of the outcomes is a seeded shuffle, so the rain falls in a mixed order.
import { rng } from "./combo/nights";
import { TAUS, type Dotplot } from "./combo/dots";

export const N_RUN = 1000;
/** The table is complete when its last P(Y >= k) is at most this (the same rule as the API's `surv_complete`). */
export const TAIL_EPS = 1e-3;

export interface StoredTable {
  n: number;
  /** counts[k-1] = how many of the n stored samples reached k or more, k = 1.. */
  counts: readonly number[];
}
export interface Stored {
  /** P(Y >= k) for k = 0.. (surv[0] = 1), the same stored table as fractions, or that table after a what-if (the minutes what-if rescales it) */
  surv?: readonly number[] | null;
  table?: StoredTable | null;
  /** the 19 stored quantiles at TAUS */
  q?: readonly number[] | null;
}
export type PmfSource = "table" | "grid";

/** The stored distributions of a prop, in the order they are preferred: the whole-number table (as counts, or as fractions), then the grid. */
function candidates(s: Stored): Pmf[] {
  return [pmfFromSurvival(s.surv), pmfFromTable(s.table), pmfFromGrid(s.q)].filter((x): x is Pmf => x !== null);
}
export interface Pmf {
  /** p[m] = the stored chance of exactly m, m = 0..p.length-1; sums to 1 */
  p: number[];
  source: PmfSource;
}

export const SOURCE_WORDS: Record<PmfSource, string> = {
  table: "the stored whole-number table",
  grid: "the stored 19-point range (no whole-number table is stored for this prop)",
};

/** Is this line a half line (24.5), the only kind a run is drawn for? */
export function isHalfLine(line: number): boolean {
  return Number.isFinite(line) && Math.abs(line - Math.floor(line) - 0.5) < 1e-9;
}

/** The smallest whole number past a half line: "k or more" is the over side. */
export function firstOver(line: number): number {
  return Math.floor(line) + 1;
}

/** Whole-number chances from P(Y >= k), k = 0.. : falling, from 1 to (nearly) 0. Null when it is not a falling table that reaches the tail. */
export function pmfFromSurvival(pge: readonly number[] | null | undefined): Pmf | null {
  if (!pge || pge.length < 2 || Math.abs((pge[0] ?? 0) - 1) > 1e-9) return null;
  let prev = 1;
  for (const v of pge) {
    if (!Number.isFinite(v) || v < 0 || v > prev + 1e-12) return null;
    prev = v;
  }
  if ((pge[pge.length - 1] ?? 1) > TAIL_EPS) return null;
  const p = pge.map((v, i) => Math.max(0, v - (pge[i + 1] ?? 0)));
  const total = p.reduce((s, v) => s + v, 0);
  return total > 0 ? { p: p.map((v) => v / total), source: "table" } : null;
}

/** The exact whole-number chances of the stored table, or null when it is absent, malformed or does not reach the tail. */
export function pmfFromTable(t: StoredTable | null | undefined): Pmf | null {
  if (!t || !(t.n > 0) || t.counts.length === 0) return null;
  const c = t.counts;
  let prev = t.n;
  for (const v of c) {
    if (!Number.isFinite(v) || v < 0 || v > prev) return null;
    prev = v;
  }
  if ((c[c.length - 1] ?? 1) / t.n > TAIL_EPS) return null;
  const p: number[] = [(t.n - (c[0] ?? 0)) / t.n];
  for (let i = 0; i < c.length; i++) p.push(((c[i] ?? 0) - (c[i + 1] ?? 0)) / t.n);
  return { p, source: "table" };
}

/**
 * Whole-number chances from the 19 stored quantiles: the inverse CDF is the straight line between neighbouring quantiles (taus 0.05..0.95),
 * with each 5% tail spread over one neighbouring step (at least half a unit), then every value is rounded to the nearest whole number and
 * anything below 0 counts as 0. Null when the grid is absent, not 19 long, not finite or not rising.
 */
export function pmfFromGrid(q: readonly number[] | null | undefined): Pmf | null {
  if (!q || q.length !== TAUS.length) return null;
  for (let i = 0; i < q.length; i++) {
    const v = q[i] as number;
    if (!Number.isFinite(v) || (i > 0 && v < (q[i - 1] as number))) return null;
  }
  const lo = (q[0] as number) - Math.max((q[1] as number) - (q[0] as number), 0.5);
  const hi = (q[18] as number) + Math.max((q[18] as number) - (q[17] as number), 0.5);
  const xs = [lo, ...q, hi];
  const ts = [0, ...TAUS, 1];
  const p: number[] = [];
  const add = (m: number, w: number): void => {
    const k = Math.max(0, m);
    while (p.length <= k) p.push(0);
    p[k] = (p[k] as number) + w;
  };
  for (let i = 1; i < xs.length; i++) {
    const xa = xs[i - 1] as number;
    const xb = xs[i] as number;
    const w = (ts[i] as number) - (ts[i - 1] as number);
    if (xb === xa) {
      add(Math.round(xa), w);
      continue;
    }
    for (let m = Math.round(xa); m <= Math.round(xb); m++) {
      const from = Math.max(xa, m - 0.5);
      const to = Math.min(xb, m + 0.5);
      if (to > from) add(m, ((to - from) / (xb - xa)) * w);
    }
  }
  const total = p.reduce((s, v) => s + v, 0);
  return total > 0 ? { p: p.map((v) => v / total), source: "grid" } : null;
}

/** The chances of one side of a half line, as [first whole number, weights]; weights do not sum to 1 (they are the side's own mass). */
function sideSlice(pmf: Pmf, line: number, over: boolean): { from: number; w: number[]; mass: number } {
  const cut = firstOver(line);
  const from = over ? cut : 0;
  const to = over ? pmf.p.length : Math.min(cut, pmf.p.length);
  const w = pmf.p.slice(from, to);
  return { from, w, mass: w.reduce((s, v) => s + v, 0) };
}

export type Refusal = "whole_line" | "no_chance" | "no_distribution" | "no_side";
export const REFUSAL_WORDS: Record<Refusal, string> = {
  whole_line: "This line is a whole number, so a night can land exactly on it and neither side wins. Nights are drawn for half lines only.",
  no_chance: "There is no checked chance here, so there are no nights to run.",
  no_distribution: "No stored distribution is available for this prop, so there are no nights to run.",
  no_side: "The stored distribution puts no nights on one side of this line, so a run cannot be drawn without contradicting the chance shown.",
};

export interface Run {
  /** N whole numbers, in a seeded shuffled order (the order they fall in) */
  outcomes: Int32Array;
  line: number;
  /** the side the shown chance is for */
  side: "over" | "under";
  /** round(N x the chance shown): how many nights land on `side` */
  k: number;
  /** nights over the line and under it: over + under = N */
  over: number;
  under: number;
  source: PmfSource;
  seed: number;
  /** nights per whole number, from 0 to the largest drawn: counts[m] */
  counts: number[];
}

function drawFrom(u: () => number, from: number, w: number[], mass: number): number {
  let r = u() * mass;
  for (let i = 0; i < w.length; i++) {
    r -= w[i] as number;
    if (r < 0) return from + i;
  }
  // rounding fell off the end: the last whole number with weight
  for (let i = w.length - 1; i >= 0; i--) if ((w[i] as number) > 0) return from + i;
  return from;
}

/**
 * The run. `chance` is the chance of `side` that the screen shows (null = the screen shows none: refused). `pmfs` are the stored distributions
 * in order of preference (the table, then the grid); the first one with nights on both sides that need them is used.
 */
export function runNights(a: { stored: Stored; line: number; chance: number | null; side: "over" | "under"; seed: number; n?: number }): { ok: true; run: Run } | { ok: false; why: Refusal } {
  const n = a.n ?? N_RUN;
  if (!isHalfLine(a.line)) return { ok: false, why: "whole_line" };
  if (a.chance === null || !Number.isFinite(a.chance) || a.chance < 0 || a.chance > 1) return { ok: false, why: "no_chance" };
  const pmfs = candidates(a.stored);
  if (pmfs.length === 0) return { ok: false, why: "no_distribution" };
  const k = Math.round(n * a.chance);
  const kOver = a.side === "over" ? k : n - k;
  const kUnder = n - kOver;
  for (const pmf of pmfs) {
    const ov = sideSlice(pmf, a.line, true);
    const un = sideSlice(pmf, a.line, false);
    if ((kOver > 0 && !(ov.mass > 0)) || (kUnder > 0 && !(un.mass > 0))) continue;
    const u = rng(a.seed);
    const out = new Int32Array(n);
    for (let i = 0; i < kOver; i++) out[i] = drawFrom(u, ov.from, ov.w, ov.mass);
    for (let i = kOver; i < n; i++) out[i] = drawFrom(u, un.from, un.w, un.mass);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(u() * (i + 1));
      const t = out[i] as number;
      out[i] = out[j] as number;
      out[j] = t;
    }
    const counts: number[] = [];
    for (const v of out) {
      while (counts.length <= v) counts.push(0);
      counts[v] = (counts[v] as number) + 1;
    }
    return { ok: true, run: { outcomes: out, line: a.line, side: a.side, k, over: kOver, under: kUnder, source: pmf.source, seed: a.seed, counts } };
  }
  return { ok: false, why: "no_side" };
}

/** A fresh seed for each tap of Run (the nights differ run to run; the split at the line does not). */
export function freshSeed(): number {
  const c = typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function" ? crypto : null;
  if (c !== null) return c.getRandomValues(new Uint32Array(1))[0] ?? Date.now() >>> 0;
  return (Math.floor(Math.random() * 4294967296) ^ Date.now()) >>> 0;
}

/**
 * THE 20-DOT PLOT of the same prop in the same state (UX playbook U3): twenty equally likely nights, in ascending order. round(20 x chance) of
 * them are on the side the chance is for, drawn at the evenly spaced quantiles of the stored distribution conditional on that side, and the rest
 * likewise on the other side. So the filled dots are exactly round(20 x chance) (U9) by construction, and the shape is the prop's own.
 */
export function twentyDots(stored: Stored, line: number, chance: number | null, side: "over" | "under"): { dots: number[]; over: number; k: number; source: PmfSource; storedOver: number } | null {
  if (!isHalfLine(line) || chance === null || !Number.isFinite(chance) || chance < 0 || chance > 1) return null;
  // the whole-number table only (fix round, M2): every 20-dot picture of a prop, on every screen, is built from the same stored table; a prop with
  // no complete table has no picture anywhere (its run may still draw from the grid, and then ends on labelled text)
  const pmfs = candidates({ surv: stored.surv ?? null, table: stored.table ?? null });
  const k = Math.round(20 * chance);
  const kOver = side === "over" ? k : 20 - k;
  const kUnder = 20 - kOver;
  for (const pmf of pmfs) {
    const ov = sideSlice(pmf, line, true);
    const un = sideSlice(pmf, line, false);
    if ((kOver > 0 && !(ov.mass > 0)) || (kUnder > 0 && !(un.mass > 0))) continue;
    const quant = (s: { from: number; w: number[]; mass: number }, count: number): number[] => {
      const res: number[] = [];
      let i = 0;
      let acc = (s.w[0] ?? 0) / s.mass;
      for (let j = 0; j < count; j++) {
        const target = (j + 0.5) / count;
        while (acc < target - 1e-12 && i < s.w.length - 1) {
          i++;
          acc += (s.w[i] ?? 0) / s.mass;
        }
        res.push(s.from + i);
      }
      return res;
    };
    const dots = [...quant(un, kUnder), ...quant(ov, kOver)];
    // the stored distribution's OWN split, in dots of 20: how many of 20 it would put over the line on its own
    const storedOver = Math.round((20 * ov.mass) / (ov.mass + un.mass));
    return { dots, over: kOver, k, source: pmf.source, storedOver };
  }
  return null;
}

/**
 * THE ONE CONSTRUCTION of the static 20-dot picture (wave 1, unit D; a provisional choice by the main session, for Devin to confirm): the same as
 * the end of a run. round(20 x the chance shown) dots on the side the chance is for, the rest on the other side, each side's dots at the evenly
 * spaced quantiles of the prop's own stored distribution conditional on that side. So every prop with a checked chance gets a picture, the picture
 * always agrees with the number (U9), and no dot is moved by hand. Null when the state has no checked chance, the line is not a half line, or the
 * stored distribution has nothing on a side the chance needs: then only the labelled text is drawn.
 */
export function chanceDotplot(stored: Stored, line: number, chance: number | null, side: "over" | "under" = "over"): Dotplot | null {
  const d = twentyDots(stored, line, chance, side);
  if (d === null) return null;
  const counts = new Map<number, number>();
  for (const v of d.dots) counts.set(v, (counts.get(v) ?? 0) + 1);
  return { dots: d.dots, line, over: d.over, rawOver: d.storedOver, maxStack: Math.max(...counts.values()), nudged: false };
}

/** How many dots of 20 the stored table's own split is from the chance shown. */
export function splitGap(plot: Dotplot): number {
  return Math.abs(plot.rawOver - plot.over);
}

/** Does the stored range's own split differ from the checked chance by more than one dot of 20? Then range text on that card comes from the dots. */
export function splitDisagrees(plot: Dotplot): boolean {
  return Math.abs(plot.rawOver - plot.over) > 1;
}

/** "Half his nights" and "8 in 10 nights" read off the 20 dots themselves (the middle 10 and the middle 16 of 20), and the middle of the two middle dots. */
export function dotRanges(dots: readonly number[]): { half: [number, number]; eight: [number, number]; mid: number } | null {
  if (dots.length !== 20) return null;
  const at = (i: number): number => dots[i] as number;
  return { half: [at(5), at(14)], eight: [at(2), at(17)], mid: (at(9) + at(10)) / 2 };
}

