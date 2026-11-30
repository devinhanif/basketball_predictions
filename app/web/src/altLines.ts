// ALT LINES: which lines of a prop have a CHECKED chance, and what it is. Pure; nothing here fetches or draws.
//
// A checked chance is one of exactly two things the export carries (decision 2026-11-30 14:55, "checked lines only"):
//   - the line_cal number at the book's posted main line (the prop's own model_p_over when its source is line_cal), and
//   - the frozen ALT_RUNG_CAL value (the export's rung_cal) at each half-point line it lists: from the low end up to the book's main line
//     (and a line or two past it where the model's raw P(over) is still at least one half), only where that raw P(over) is at least a half.
// Every other line (above the main line, below the support, a prop with no rung_cal, a prop with no book line) has NO number: the screen
// says so and shows the labelled bands. The raw model number is never offered here (T491: raw is overconfident by 2-5 points at
// 80-90%). Alt-line chances borrow their calibration from the book's main line, not from extra model skill (T494).
import { pct } from "./format";
import type { PSource, RungCal, Stat } from "./types";

/** What this module needs of a prop: PropView and KeyProp both satisfy it. */
export interface AltSubject {
  stat: Stat;
  line: number;
  line_source: "posted" | "reference";
  model_p_over: number;
  model_p_source: PSource;
  rung_cal?: RungCal | null;
}

/** The one sentence shown once per card wherever an alt-line chance can appear. */
export const ALT_LABEL = "Alt-line chances are calibrated using the book's main line, not extra model skill.";
export const NO_CHECKED = "No checked chance at this line yet";
export const NO_SCRIPT_AT_ALT = "Game-script chances are checked at the book's line only, so they are hidden at other lines.";

export type AltWhy = "no_book_line" | "no_rung" | "above_main" | "outside_support";

export const ALT_WHY: Record<AltWhy, string> = {
  no_book_line: "There is no posted book line for this prop, so there is nothing to check a chance against.",
  no_rung: "Only the book's own line has a checked chance for this prop.",
  above_main: "Chances are checked up to the book's line, not above it.",
  outside_support: "This line is outside the lines the check covers for this prop.",
};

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

/** The rung entries of a prop, only when the file is for the same book line the prop shows (else none: no guessing across lines). */
export function rungMap(p: AltSubject): Map<number, number> {
  const m = new Map<number, number>();
  const rc = p.rung_cal;
  if (!rc || p.line_source !== "posted" || !isHalf(p.line)) return m;
  for (const r of rc.lines) if (isHalf(r.line) && r.p_over >= 0 && r.p_over <= 1) m.set(r.line, r.p_over);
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

/** The lines the picker may step through, ascending: a little past each end of the checked lines, never empty (the book's own line). */
export function pickerLines(p: AltSubject): number[] {
  if (p.line_source !== "posted" || !isHalf(p.line)) return [];
  const rung = [...rungMap(p).keys()];
  const lowest = rung.length > 0 ? Math.min(...rung) : p.line;
  const highest = rung.length > 0 ? Math.max(...rung) : p.line;
  const lo = Math.max(0.5, lowest - 2, p.line - 12);
  const hi = Math.max(p.line, highest) + 3;
  const out: number[] = [];
  for (let l = lo; l <= hi + 1e-9; l += 1) out.push(l);
  if (!out.some((l) => same(l, p.line))) out.push(p.line);
  return out.sort((a, b) => a - b);
}

/** Whether a prop has any checked chance away from its book line (the props list shows an alt-lines hint only then). */
export const hasAlt = (p: AltSubject): boolean => [...rungMap(p).keys()].some((l) => !same(l, p.line) && l < p.line);

/** Up to two lines below the book's line to preview on a list row: the checked chances nearest 80% and 70%, ascending by line. */
export function previewLines(p: AltSubject): { line: number; p: number }[] {
  const cands = [...rungMap(p)].filter(([l]) => l < p.line - 1e-9).map(([line, v]) => ({ line, p: v }));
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
  return lines.map((x) => `${nPlus(x.line).toString()}+ ${pct(x.p)}`).join(" · ");
}
