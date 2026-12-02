// Pure maths and honesty labels for the line slider. Nothing here fetches or draws.
//
// The stored forecast is a distribution over whole numbers, held as p_ge[k] = P(Y >= k) for
// k = 0, 1, 2, ... (p_ge[0] = 1). A half-point line k + 0.5 therefore has
// P(over) = P(Y > k + 0.5) = P(Y >= k + 1) = p_ge[k + 1], and P(under) = 1 - P(over).
// No expected value, no price maths and no advice word belongs in this file.

import { bookName,  chanceText } from "./format";
import { FIT_MIN_LINE, onKalshiGrid } from "./altLines";
import type { LineCal, RungCal, Stat } from "./types";

export const TAIL_NOTE = "tail: low confidence";

export const PLAIN_CALIBRATED = "Calibrated: adjusted using how past lines like this one actually finished.";

export const CAL_LABEL = "Model, calibrated";
export const CAL_WHY = "adjusted for how past chances like this turned out";
export const CAL_NO_LINE =
  "No calibrated number: no two-sided DraftKings line was posted before tip, so there is nothing to adjust against.";
export const CAL_OUT_OF_FIT =
  "No calibrated number at this line: the adjustment was only tested where the model's chance of over is 50% or more.";
export const CAL_OUT_OF_RANGE = "No calibrated number at this line: it is beyond the lines the adjustment covers.";
export const NO_CAL_HERE = "No calibrated number at this line.";
export const CAL_NOT_EXPORTED = "No calibrated number was exported for this prop.";

/** Outside the Market lens a book's name is not shown: "DraftKings line" reads "sportsbook line". */
export function hideBook(text: string): string {
  return text.replace(
    /\b(DraftKings|FanDuel|BetMGM|Caesars|ESPN ?BET|Fanatics|Kalshi|Polymarket|Novig)( line)?\b/gi,
    (_m, _b, line: string | undefined) => (line ? "sportsbook line" : "the sportsbook"),
  );
}

/** Why there is no line-calibrated number, in plain words, by the export's line_cal_null_reason code. */
export const LINE_CAL_REASONS: Record<string, string> = {
  no_book_line: "No calibrated number: no DraftKings line was posted before tip.",
  ambiguous_main_line: "No calibrated number: DraftKings posted more than one candidate main line, so none was chosen.",
  whole_number_line: "No calibrated number: the DraftKings line is a whole number, which the adjustment does not cover.",
};
/** The codes of the export contract; must equal NULL_REASONS in api/forecast.py. */
export const NULL_REASON_CODES: ReadonlySet<string> = new Set([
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
]);
export const LINE_CAL_REASON_GENERIC = "No calibrated number: the calibrated number could not be reproduced for this row.";

export function lineCalReason(code: string | null | undefined): string | null {
  if (code === null || code === undefined) return null;
  // Only the contract's codes count, the same set the API accepts (forecast.py NULL_REASONS); an
  // unknown code reads as no reason, so the game page and the leg page agree.
  if (!NULL_REASON_CODES.has(code)) return null;
  return LINE_CAL_REASONS[code] ?? LINE_CAL_REASON_GENERIC;
}

export const LINE_CAL_LABEL = "Model, calibrated at the book's line";
export const LINE_CAL_WHY = "how often chances like this came in";

/** The explainer footer line naming each calibration map that is present for the row. */
export function calibrationFooter(lineCal: LineCal | null | undefined, rungCal: RungCal | null): string | null {
  const parts: string[] = [];
  if (lineCal) parts.push(`${lineCal.map} ${lineCal.map_sha8} at the book's line`);
  if (rungCal) parts.push(`rung map ${rungCal.map_version} ${lineCal ? "elsewhere" : "(DraftKings only)"}`);
  return parts.length === 0 ? null : `Calibration: ${parts.join("; ")}`;
}

/** The plain-word line for a calibrated number, or null when none exists. The model's own
 * (uncalibrated) number is never printed beside it: where there is no calibrated number the screen
 * shows no chance at all (the bars are the forecast itself) and says why (cal_note). */
export function calibratedLine(r: Pick<Reading, "p_cal" | "cal_book" | "source">): string | null {
  if (r.p_cal === null) return null;
  const book = r.cal_book !== null ? bookName(r.cal_book) : "book";
  return r.source === "line_cal"
    ? `${LINE_CAL_LABEL}: ${chanceText(r.p_cal)} (${LINE_CAL_WHY}, ${book} line, T493)`
    : `${CAL_LABEL}: ${chanceText(r.p_cal)} (${CAL_WHY}; ${book} line)`;
}

export function calibratedLabel(version: string): string {
  return `calibrated using the book's main line (T494), map ${version}`;
}

/** P(Y >= k) from the stored grid: certain at k <= 0, zero beyond the table. */
export function pGe(pge: readonly number[], k: number): number {
  if (k <= 0) return 1;
  return k < pge.length ? (pge[k] ?? 0) : 0;
}

/** Snap any number to the half-point grid (23.5, 24.5, ...). */
export function snapHalf(x: number): number {
  return Math.round(x - 0.5) + 0.5;
}

export function isHalfPoint(line: number): boolean {
  return Math.abs(line - Math.floor(line) - 0.5) < 1e-9;
}

/** Raw model P(over) at a half-point line. */
export function pOver(pge: readonly number[], line: number): number {
  if (!isHalfPoint(line)) throw new Error(`not a half-point line: ${line.toString()}`);
  return pGe(pge, Math.floor(line) + 1);
}

/** Raw model P(under) at a half-point line: no push is possible, so it is 1 - P(over). */
export function pUnder(pge: readonly number[], line: number): number {
  return 1 - pOver(pge, line);
}

/** Smallest whole count k whose cumulative probability P(Y <= k) reaches p. */
export function quantile(pge: readonly number[], p: number): number {
  for (let k = 0; k < pge.length; k++) {
    if (1 - pGe(pge, k + 1) >= p - 1e-12) return k;
  }
  return Math.max(0, pge.length - 1);
}

/** True when a half-point line sits outside the model's 10th to 90th percentile. */
export function isTail(pge: readonly number[], line: number): boolean {
  return line < quantile(pge, 0.1) || line > quantile(pge, 0.9);
}

/** The half-point line where the model is closest to 50/50 (lower line on a tie). */
export function modelLine(pge: readonly number[]): number {
  let best = 0.5;
  let gap = Infinity;
  for (let k = 0; k < pge.length; k++) {
    const g = Math.abs(pOver(pge, k + 0.5) - 0.5);
    if (g < gap - 1e-12) {
      gap = g;
      best = k + 0.5;
    }
  }
  return best;
}

export interface Reading {
  line: number;
  /** null where the prop has a calibrated number elsewhere but none at this line (no_cal_here). */
  p_over: number | null;
  p_under: number | null;
  /** True when no percentage is shown: a model-only chance beside a calibrated one is on another scale. */
  no_cal_here: boolean;
  /** Frozen-map calibrated P(over) at this exact line, or null (never approximated). */
  p_cal: number | null;
  cal_book: string | null;
  /** Why p_cal is null, in plain words; null when a calibrated value is shown. */
  cal_note: string | null;
  source: "line_cal" | "rung_cal" | "model";
  /** The exact stored-source sentence (test ids, map version). Shown in the details, not in front. */
  label: string;
  /** The honesty label in plain words, which sits beside the number: "Calibrated: ..." or "Model only: ...". */
  plain: string;
  tail: boolean;
  tail_note: string | null;
  /** The line is the posted main line (the only line with a stored price). */
  is_posted: boolean;
  is_book_main: boolean;
  is_model_line: boolean;
}

export interface SliderInput {
  p_ge: readonly number[];
  method: "exact" | "quantile";
  posted_line: number | null;
  book_main_line: number | null;
  rung_cal: RungCal | null;
  /** Optional (contract line_cal_export_v1): absent reads as null. Valid only at its own main_line. */
  line_cal?: LineCal | null;
  line_cal_null_reason?: string | null;
}

/** The export gives this prop a calibrated number somewhere (main line or a listed rung). */
export function hasCalibrated(input: SliderInput): boolean {
  return (input.line_cal ?? null) !== null || (input.rung_cal !== null && input.rung_cal.lines.length > 0);
}

function common(input: SliderInput, line: number) {
  const tail = isTail(input.p_ge, line);
  return {
    line,
    tail,
    tail_note: tail ? TAIL_NOTE : null,
    is_posted: input.posted_line !== null && Math.abs(line - input.posted_line) < 1e-9,
    is_book_main: input.book_main_line !== null && Math.abs(line - input.book_main_line) < 1e-9,
    is_model_line: Math.abs(line - modelLine(input.p_ge)) < 1e-9,
  };
}

/** At the book's main line: the LINE_CALIBRATION number, and the raw input it was computed from. */
function readLineCal(input: SliderInput, line: number, lc: LineCal): Reading {
  return {
    ...common(input, line),
    no_cal_here: false,
    p_over: lc.p_over_cal,
    p_under: 1 - lc.p_over_cal,
    p_cal: lc.p_over_cal,
    cal_book: lc.book,
    cal_note: null,
    source: "line_cal",
    label: `calibrated at the book's main line with ${lc.map} (T493), map ${lc.map_sha8}${lc.fit_through !== null ? `, fit through ${lc.fit_through}` : ""}`,
    plain: PLAIN_CALIBRATED,
  };
}

/** A line with no calibrated number on a prop that has one elsewhere: say so, print no percentage. */
function hidden(input: SliderInput, line: number, note: string = NO_CAL_HERE): Reading {
  return {
    ...common(input, line),
    p_over: null,
    p_under: null,
    no_cal_here: true,
    p_cal: null,
    cal_book: input.line_cal?.book ?? input.rung_cal?.book ?? null,
    cal_note: note,
    source: "model",
    label: NO_CAL_HERE,
    plain: NO_CAL_HERE,
  };
}

/** What to print at a line. A rung_cal value is used only when that exact line is listed. */
export function read(input: SliderInput, line: number): Reading {
  const lc = input.line_cal ?? null;
  const reason = input.line_cal_null_reason ?? null;
  const mainLine = lc !== null ? lc.main_line : input.book_main_line;
  const atMain = mainLine !== null && Math.abs(line - mainLine) < 1e-9;
  if (lc !== null && atMain) return readLineCal(input, line, lc);
  const known = lineCalReason(reason);
  // The export knows why there is no line-calibrated number: at the book's line say so and print no
  // number (the rung map is not substituted; a raw model-only chance is never shown); elsewhere the rung map keeps its own rules.
  if (known !== null && (atMain || input.rung_cal === null)) {
    return hidden(input, line, hasCalibrated(input) ? NO_CAL_HERE : known); // raw model-only chances are hidden everywhere (Devin, 2026-11-30)
  }
  const rung = input.rung_cal?.lines.find((r) => Math.abs(r.line - line) < 1e-9);
  const raw = pOver(input.p_ge, line);
  if (rung === undefined) {
    // raw model-only chances are hidden everywhere (Devin, 2026-11-30); the reason stays
    const why = hasCalibrated(input)
      ? NO_CAL_HERE
      : input.rung_cal === null
        ? input.book_main_line === null
          ? CAL_NO_LINE
          : CAL_NOT_EXPORTED
        : raw < 0.5
          ? CAL_OUT_OF_FIT
          : CAL_OUT_OF_RANGE;
    return hidden(input, line, why);
  }
  const p_over = rung.p_over;
  const tail = isTail(input.p_ge, line);
  return {
    line,
    p_over,
    p_under: 1 - p_over,
    no_cal_here: false,
    p_cal: p_over,
    cal_book: input.rung_cal?.book ?? null,
    cal_note: null,
    source: "rung_cal",
    label: calibratedLabel(input.rung_cal?.map_version ?? ""),
    plain: PLAIN_CALIBRATED,
    tail,
    tail_note: tail ? TAIL_NOTE : null,
    is_posted: input.posted_line !== null && Math.abs(line - input.posted_line) < 1e-9,
    is_book_main: input.book_main_line !== null && Math.abs(line - input.book_main_line) < 1e-9,
    is_model_line: Math.abs(line - modelLine(input.p_ge)) < 1e-9,
  };
}

/** The slider's reach: the grid's own range, widened to hold the posted and book lines. */
export function sliderRange(
  line_min: number,
  line_max: number,
  marks: readonly (number | null)[],
): { min: number; max: number } {
  let min = snapHalf(line_min);
  let max = snapHalf(line_max);
  for (const m of marks) {
    if (m === null) continue;
    min = Math.min(min, snapHalf(m));
    max = Math.max(max, snapHalf(m));
  }
  return { min: Math.max(0.5, min), max: Math.max(min, max) };
}

/** Position of a value along a track, 0 to 100. */
export function percentAlong(value: number, min: number, max: number): number {
  return max === min ? 0 : Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}

/**
 * The lines a slider may offer (Devin, 2026-12-01: a line with no checked chance is not offered): the book's own line and the Kalshi-grid
 * rungs of rung_cal, each only where read() gives a chance. Ascending; empty when the prop has no checked chance at any line.
 */
export function offeredLines(input: SliderInput, stat: Stat): number[] {
  const main = input.line_cal?.main_line ?? input.book_main_line;
  const posted = input.posted_line;
  const near = (a: number, b: number | null): boolean => b !== null && Math.abs(a - b) < 1e-9;
  const cands = [...(input.rung_cal?.lines.map((r) => r.line) ?? [])];
  if (main !== null) cands.push(main);
  if (posted !== null) cands.push(posted);
  const out = new Set<number>();
  for (const l of cands) {
    // B1: a rung below the fit floor is extrapolation, never offered; m-A: the posted line is checked by line_cal, not by the rung map, so it is exempt
    if (!isHalfPoint(l) || (l < FIT_MIN_LINE[stat] && !near(l, posted)) || read(input, l).p_over === null) continue;
    if (onKalshiGrid(stat, l) || near(l, posted) || near(l, main)) out.add(l);
  }
  return [...out].sort((a, b) => a - b);
}
