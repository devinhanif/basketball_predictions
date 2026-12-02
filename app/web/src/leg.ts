// Small pure helpers for the leg breakdown screen. They read numbers the API already computed;
// none of them invents one. (The hit/miss rule itself lives in the API, once.)
import type { LadderRow, LegModel, LegPrices, Side, Tally } from "./legTypes";
import type { PSource } from "./types";
import { FIT_MIN_LINE, onKalshiGrid } from "./altLines";
import { devigOver } from "./stats";

/** The ladder row for a line, if the API computed one at exactly that line. */
export function ladderAt(ladder: readonly LadderRow[], line: number): LadderRow | null {
  return ladder.find((r) => r.line === line) ?? null;
}

export function rowHits(row: LadderRow, side: Side, window: 10 | 5): number {
  if (window === 10) return side === "over" ? row.l10_over : row.l10_under;
  return side === "over" ? row.l5_over : row.l5_under;
}

export function rowModel(row: LadderRow, side: Side): number | null {
  return side === "over" ? row.model_over : row.model_under;
}

/** Where the chance on screen came from: the ladder row's own source, else the model block's. */
export function chanceSource(row: LadderRow | null, m: LegModel): PSource {
  return row ? row.model_source : m.p_source;
}

export function rowPrice(row: LadderRow, side: Side): number | null {
  return side === "over" ? row.over_price : row.under_price;
}

/** A model chance. The stored grid stops at 5% and 95%, so those two ends read as bounds, not points. */
export function modelPct(p: number): string {
  if (p >= 0.95 - 1e-9) return "95%+";
  if (p <= 0.05 + 1e-9) return "<5%";
  return `${Math.round(p * 100).toString()}%`;
}

/** Does a printed chance read as a bound rather than a point? */
export function isBoundPct(text: string): boolean {
  return text === "95%+" || text === "<5%";
}

/** The chance a run and its dots may state: the tile's chance when the tile prints it as a point; null when the tile prints a bound or nothing. */
export function pointOf(tileChance: number | null): number | null {
  return tileChance === null || isBoundPct(modelPct(tileChance)) ? null : tileChance;
}

/** Where the run would be at a bound: one plain reason, and no other number (fix round, M1). */
export function boundReason(text: string): string {
  const past = text === "95%+" ? "above 95%" : "below 5%";
  return `No run of made-up nights here: the chance is only known to be ${past}, and a run or a dot picture would have to show an exact number we do not have.`;
}

/** "6 of 10". */
export function ofText(hits: number, n: number): string {
  return `${hits.toString()} of ${n.toString()}`;
}

/** "4/6" for a split cell. */
export function ratio(t: Tally): string {
  return `${t.hits.toString()}/${t.n.toString()}`;
}

/** "30% to 83%": the 95% interval around a hit rate, or null when there is no sample. */
export function rangeText(t: Tally): string | null {
  if (t.ci_lo === null || t.ci_hi === null || t.n === 0) return null;
  return `${Math.round(t.ci_lo * 100).toString()}% to ${Math.round(t.ci_hi * 100).toString()}%`;
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n.toString()}th`;
  switch (n % 10) {
    case 1:
      return `${n.toString()}st`;
    case 2:
      return `${n.toString()}nd`;
    case 3:
      return `${n.toString()}rd`;
    default:
      return `${n.toString()}th`;
  }
}

/** The sample-size marker printed beside every rate. */
export function nText(t: Tally): string {
  return t.small ? `n = ${t.n.toString()}, small sample` : `n = ${t.n.toString()}`;
}

export function clampLine(line: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, line));
}

/** Snap to the half-point grid the API builds its ladder on. */
export function snapHalf(x: number): number {
  return Math.round(x * 2) / 2;
}

/** Where the rank sits in plain words: rank 1 allows the most, so it is the best spot for overs. */
export function rankPhrase(rank: number, of: number): string {
  if (rank <= 5) return `${ordinal(rank)} most of ${of.toString()}: a soft spot`;
  if (rank > of - 5) return `${ordinal(rank)} most of ${of.toString()}: a tough spot`;
  return `${ordinal(rank)} most of ${of.toString()}`;
}

/**
 * The book's chance for the side on screen, margin removed, and whose price it is (F13). Null when no single book
 * quoted both sides at that line: nothing is invented. A slider line uses that line's own stored pair.
 */
export function bookChance(
  prices: LegPrices,
  onScreenLine: boolean,
  row: LadderRow | null,
  side: Side,
): { p: number; book: string } | null {
  const book = prices.market_book;
  if (!book) return null;
  let over: number | null = null;
  if (onScreenLine && prices.market_p_over != null) over = prices.market_p_over;
  else if (row && row.over_price !== null && row.under_price !== null) over = devigOver(row.over_price, row.under_price);
  if (over === null) return null;
  return { p: side === "over" ? over : 1 - over, book };
}

/**
 * The lines the leg page offers (Devin, 2026-12-01): those with a checked chance (a ladder row whose source is line_cal or rung_cal), on
 * Kalshi's grid or the book's own line. Empty when the stat has no model forecast (then the page is recent games only and any line may be
 * moved to) or when no line has a checked chance.
 */
export function offeredLegLines(data: { stat: string; line: number; model: { available: boolean }; prices: { posted_line: number | null }; ladder: readonly LadderRow[] }): number[] {
  if (!data.model.available) return [];
  const grid = data.stat === "pts" || data.stat === "reb" || data.stat === "ast" || data.stat === "fg3m" ? data.stat : null;
  const posted = data.prices.posted_line;
  return data.ladder
    .filter((r) => r.model_source !== "model" && r.model_over !== null && (grid === null || r.line >= FIT_MIN_LINE[grid] || (posted !== null && Math.abs(r.line - posted) < 1e-9)) && ((grid !== null && onKalshiGrid(grid, r.line)) || (posted !== null && Math.abs(r.line - posted) < 1e-9) || Math.abs(r.line - data.line) < 1e-9))
    .map((r) => r.line)
    .sort((a, b) => a - b);
}
