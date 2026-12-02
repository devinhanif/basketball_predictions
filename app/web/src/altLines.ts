// ALT LINES: which lines of a prop have a CHECKED chance, and what it is. Pure; nothing here fetches or draws.
//
// A checked chance is one of exactly two things the export carries (decision 2026-11-30 14:55, "checked lines only"):
//   - the line_cal number at the book's posted main line (the prop's own model_p_over when its source is line_cal), and
//   - the frozen ALT_RUNG_CAL value (the export's rung_cal) at each half-point line it lists: from the low end up to the book's main line
//     (and a line or two past it where the model's raw P(over) is still at least one half), only where that raw P(over) is at least a half.
// Every other line (above the main line, below the support, a prop with no rung_cal, a prop with no book line) has NO number: the screen
// says so and shows the labelled bands. The raw model number is never offered here (T491: raw is overconfident by 2-5 points at
// 80-90%). Alt-line chances borrow their calibration from the book's main line, not from extra model skill (T494).
import {  chanceText } from "./format";
import type { PSource, RungCal, Stat } from "./types";

/** What this module needs of a prop: PropView and KeyProp both satisfy it. */
export interface AltSubject {
  stat: Stat;
  line: number;
  line_source: "posted" | "reference";
  model_p_over: number;
  model_p_source: PSource;
  rung_cal?: RungCal | null;
  /** The forecast's stored quantiles (taus 0.05..0.95); used only to place a line in the map's fit range, never for a chance. */
  q?: readonly number[];
}

/**
 * WHERE THE MAP WAS FIT (ALT_RUNG_CAL, map rung_cal_map_v1, sha8 116f4480). It was fit and tested only on DraftKings alternate rungs of
 * 2023-24 whose raw chance was at least one half (134,462 pooled rungs in reports/alt_rung_cal/arrays_draftkings.npz). A line below where
 * those rungs lived, or at a distance from the book's main line the fit never saw, is extrapolation, not a checked chance, and is refused
 * here even when the export lists it (2026-11-30 review: Marcus Smart pts 0.5 to 2.5 against a lowest DraftKings alternate of 3.5).
 *  - FIT_MIN_LINE: the 1st percentile of the fit rungs' lines per stat (the absolute minimum, 1.5 pts / 0.5 reb, ast, fg3m, is held by a
 *    few dozen rungs; 0.1% of points rungs sit below 4.5). Stricter than the minimum on purpose.
 *  - FIT_R_RANGE: the observed min and max of r = (line - main) / spread over the fit rungs per stat, the map's own distance term.
 */
export const FIT_MIN_LINE: Record<Stat, number> = { pts: 5.5, reb: 1.5, ast: 1.5, fg3m: 0.5 };
export const FIT_R_RANGE: Record<Stat, readonly [number, number]> = {
  pts: [-2.26, 0.92],
  reb: [-2.03, 0.91],
  ast: [-1.9, 0.81],
  fg3m: [-2.07, 0.76],
};
const IQR_TO_SD = 1.349;
const SPREAD_MIN = 0.5;

/** The map's spread term from the stored quantiles (q25 and q75 at indexes 4 and 14 of the 19): max(IQR / 1.349, 0.5); null when absent. */
function spreadOf(q: readonly number[] | undefined): number | null {
  if (q === undefined || q.length !== 19) return null;
  const [a, b] = [q[4], q[14]];
  return a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b) ? null : Math.max((b - a) / IQR_TO_SD, SPREAD_MIN);
}

/** Whether a rung line sits inside what the map was fit on: at or above the stat's floor and, when the spread is known, inside its r range. */
export function inFitRange(p: AltSubject, line: number, main: number): boolean {
  if (line < FIT_MIN_LINE[p.stat]) return false;
  const spread = spreadOf(p.q);
  if (spread === null) return true;
  const r = (line - main) / spread;
  const [lo, hi] = FIT_R_RANGE[p.stat];
  return r >= lo && r <= hi;
}

/** The one sentence shown once per card wherever an alt-line chance can appear. */
export const ALT_LABEL = "Alt-line chances are calibrated using the book's main line, not extra model skill.";
export const NO_CHECKED = "No checked chance at this line yet";
/** What an alt-line chance is conditional on: the map was fit on played games, as the slip's grids are; the chance to play is separate. */
export const IF_HE_PLAYS = "These chances are for if he plays; his chance to play is shown above and is not folded in.";
export const NO_SCRIPT_AT_ALT = "Game-script chances are checked at the book's line only, so they are hidden at other lines.";

export type AltWhy = "no_book_line" | "no_rung" | "above_main" | "outside_support";

export const ALT_WHY: Record<AltWhy, string> = {
  no_book_line: "There is no posted book line for this prop, so there is nothing to check a chance against.",
  no_rung: "Only the book's own line has a checked chance for this prop.",
  above_main: "Chances are checked up to the book's line, not above it.",
  outside_support: "This line is outside the lines the check was built on for this stat.",
};

/** Whether the prop's own (book) line has a CHECKED chance: line_cal or rung_cal. A model-only number is never shown as a chance (Devin, 2026-11-30). */
export const hasChecked = (p: Pick<AltSubject, "line_source" | "model_p_source">): boolean => p.line_source === "posted" && (p.model_p_source === "line_cal" || p.model_p_source === "rung_cal");

export const isHalf = (line: number): boolean => Math.abs(line - Math.floor(line) - 0.5) < 1e-9;

/** "15+" for over 14.5: at least this many. Only for x.5 lines. */
export const nPlus = (line: number): number => Math.round(line + 0.5);

const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

const STAT_WORD: Record<Stat, string> = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "threes" };
export const statWord = (s: Stat): string => STAT_WORD[s];

/** "15+ points" (Simple) for over 14.5. */
export function nPlusText(line: number, stat: Stat): string {
  return `${nPlus(line).toString()}+ ${STAT_WORD[stat]}`;
}

/** The rung entries of a prop: checked chances at their own lines, only for a posted half-line prop and only inside the map's fit range (rc.main_line is the file's own centre for that range; no guessing outside it). */
export function rungMap(p: AltSubject): Map<number, number> {
  const m = new Map<number, number>();
  const rc = p.rung_cal;
  if (!rc || p.line_source !== "posted" || !isHalf(p.line)) return m;
  for (const r of rc.lines) if (isHalf(r.line) && r.p_over >= 0 && r.p_over <= 1 && inFitRange(p, r.line, rc.main_line)) m.set(r.line, r.p_over);
  return m;
}

export interface AltReading {
  line: number;
  /** the checked chance of the over, or null: then `why` says why and no number is shown */
  over: number | null;
  source: "line_cal" | "rung_cal" | null;
  why: AltWhy | null;
}

/** The checked chance of the over at one line. At the book's line it is the prop's own calibrated number; elsewhere only rung_cal. */
export function altReading(p: AltSubject, line: number): AltReading {
  if (p.line_source !== "posted" || !isHalf(p.line)) return { line, over: null, source: null, why: "no_book_line" };
  if (same(line, p.line)) {
    const calibrated = p.model_p_source === "line_cal" || p.model_p_source === "rung_cal";
    return calibrated ? { line, over: p.model_p_over, source: p.model_p_source === "rung_cal" ? "rung_cal" : "line_cal", why: null } : { line, over: null, source: null, why: "outside_support" };
  }
  const rung = rungMap(p);
  if (rung.size === 0) return { line, over: null, source: null, why: "no_rung" };
  const v = rung.get(line);
  if (v !== undefined) return { line, over: v, source: "rung_cal", why: null };
  // Not in the export's list: above its highest checked line (the usual case: above the book's line) or below its lowest.
  return { line, over: null, source: null, why: line > Math.max(...rung.keys()) ? "above_main" : "outside_support" };
}

/**
 * KALSHI'S LADDER (Devin, 2026-12-01; confirmed from the export's kalshi quotes, prop_lines book "kalshi" *_alternate markets, 2026-12-01:
 * points at 4.5, 9.5, 14.5 ... (5+, 10+, 15+ ...), rebounds and assists at 1.5, 3.5, 5.5 ... (2+, 4+, 6+ ...), threes at 0.5, 1.5, 2.5 ... (1+, 2+ ...)).
 * The picker's rungs are this grid, the ones that have a checked chance. "20+" is the same threshold as "over 19.5".
 */
export const KALSHI_STEP: Record<Stat, number> = { pts: 5, reb: 2, ast: 2, fg3m: 1 };
export const onKalshiGrid = (stat: Stat, line: number): boolean => isHalf(line) && nPlus(line) % KALSHI_STEP[stat] === 0;

/**
 * The lines the picker may offer, ascending: ONLY lines with a checked chance (Devin, 2026-12-01). Those are the book's own line (when its
 * chance is line_cal or rung_cal) and the Kalshi-grid rungs the export's rung_cal covers inside the fit range. Empty when nothing is checked.
 */
export function pickerLines(p: AltSubject): number[] {
  if (p.line_source !== "posted" || !isHalf(p.line)) return [];
  const out = [...rungMap(p).keys()].filter((l) => onKalshiGrid(p.stat, l));
  if (hasChecked(p) && !out.some((l) => same(l, p.line))) out.push(p.line);
  return out.sort((a, b) => a - b);
}

/** Whether a prop has any checked chance away from its book line (the props list shows an alt-lines hint only then). */
export const hasAlt = (p: AltSubject): boolean => [...rungMap(p).keys()].some((l) => !same(l, p.line) && l < p.line && onKalshiGrid(p.stat, l));

/** Up to two lines below the book's line to preview on a list row: the checked chances nearest 80% and 70%, ascending by line. */
export function previewLines(p: AltSubject): { line: number; p: number }[] {
  const cands = [...rungMap(p)].filter(([l]) => l < p.line - 1e-9 && onKalshiGrid(p.stat, l)).map(([line, v]) => ({ line, p: v }));
  if (cands.length === 0) return [];
  const nearest = (target: number, skip: number | null): { line: number; p: number } | null => {
    let best: { line: number; p: number } | null = null;
    for (const c of cands) {
      if (skip !== null && same(c.line, skip)) continue;
      if (best === null || Math.abs(c.p - target) < Math.abs(best.p - target)) best = c;
    }
    return best;
  };
  const a = nearest(0.8, null);
  const b = a === null ? null : nearest(0.7, a.line);
  return [a, b].filter((x): x is { line: number; p: number } => x !== null).sort((x, y) => x.line - y.line);
}

/** "15+ 81% · 17+ 72%" */
export function previewText(p: AltSubject): string | null {
  const lines = previewLines(p);
  if (lines.length === 0) return null;
  return lines.map((x) => `${nPlus(x.line).toString()}+ ${chanceText(x.p)}`).join(" · ");
}
