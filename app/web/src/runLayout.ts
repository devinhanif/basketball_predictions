// WHERE EACH NIGHT LANDS: the pure geometry of the one-prop run's picture. No drawing here (RunNights.tsx draws what this says).
//
// The nights fall onto a whole-number axis and stack into columns. A wide stat (points) is binned so there are at most MAX_COLS columns; the
// bin edges are anchored at the first whole number over the line, so no column ever holds nights from both sides of the line and the line mark
// sits exactly on a column edge. Nights are packed into small squares inside their column, bottom up, in the order they fall.
import { firstOver, type Run } from "./propRun";

export const MAX_COLS = 36;
export const PAD_X = 8;
export const AXIS_H = 18;

export interface Col {
  /** first and last whole number in this column */
  lo: number;
  hi: number;
  x: number;
  count: number;
  /** nights in this column on the side the chance is for */
  onSide: number;
}
export interface Layout {
  w: number;
  h: number;
  plotH: number;
  bin: number;
  cols: Col[];
  cw: number;
  /** side of one night's square and how many fit across a column */
  cell: number;
  perRow: number;
  /** x of the line mark (a column edge) */
  lineX: number;
  /** final top-left of each night, in the order the outcomes are listed (the order they fall) */
  x: Float32Array;
  y: Float32Array;
  /** which column each night is in */
  col: Int32Array;
}

/** The whole numbers a column holds, in words for a tap: "27" or "26 to 27". */
export function colRange(c: Pick<Col, "lo" | "hi">): string {
  return c.lo === c.hi ? c.lo.toString() : `${c.lo.toString()} to ${c.hi.toString()}`;
}

/** `domain`: the stat's shared axis (combo/DotPlot STAT_AXIS), so the rain and the 20 dots it ends on read on the same range; widened to hold every night. */
export function layoutRun(run: Run, w: number, h: number, domain?: readonly [number, number]): Layout {
  const cut = firstOver(run.line);
  let lo = Math.min(cut - 1, domain?.[0] ?? Infinity);
  let hi = Math.max(cut, domain?.[1] ?? -Infinity);
  for (const v of run.outcomes) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const bin = Math.max(1, Math.ceil((hi - lo + 1) / MAX_COLS));
  const colOf = (m: number): number => Math.floor((m - cut) / bin);
  const c0 = colOf(lo);
  const nCols = colOf(hi) - c0 + 1;
  const plotW = Math.max(40, w - 2 * PAD_X);
  const plotH = Math.max(40, h - AXIS_H);
  const cw = plotW / nCols;
  const cols: Col[] = Array.from({ length: nCols }, (_, i) => {
    const first = cut + (c0 + i) * bin;
    return { lo: Math.max(0, first), hi: first + bin - 1, x: PAD_X + i * cw, count: 0, onSide: 0 };
  });
  const col = new Int32Array(run.outcomes.length);
  run.outcomes.forEach((v, i) => {
    const c = colOf(v) - c0;
    col[i] = c;
    const cc = cols[c] as Col;
    cc.count += 1;
    if ((run.side === "over") === (v >= cut)) cc.onSide += 1;
  });
  const maxCount = Math.max(1, ...cols.map((c) => c.count));
  // the biggest square whose tallest stack still fits the plot
  let cell = Math.max(1.5, Math.min(cw, 14));
  while (cell > 1.5 && Math.ceil(maxCount / Math.max(1, Math.floor(cw / cell))) * cell > plotH) cell -= 0.5;
  const perRow = Math.max(1, Math.floor(cw / cell));
  const fill = new Int32Array(nCols);
  const x = new Float32Array(run.outcomes.length);
  const y = new Float32Array(run.outcomes.length);
  for (let i = 0; i < run.outcomes.length; i++) {
    const c = col[i] as number;
    const k = fill[c] as number;
    fill[c] = k + 1;
    const row = Math.floor(k / perRow);
    const inRow = k % perRow;
    const colX = (cols[c] as Col).x;
    x[i] = colX + (cw - perRow * cell) / 2 + inRow * cell;
    y[i] = plotH - (row + 1) * cell;
  }
  const lineCol = colOf(cut) - c0;
  return { w, h, plotH, bin, cols, cw, cell, perRow, lineX: PAD_X + lineCol * cw, x, y, col };
}
