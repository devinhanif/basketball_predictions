// A 20-dot quantile dotplot of one stat for tonight (UX playbook U3, U8, U9; Kay et al., CHI 2016): twenty evenly spaced quantiles of
// the distribution the combo file carries (the stat's survival grid), one dot each. The dots past the posted line are the "over" nights.
// Rule U9: the filled (over) count MUST equal round(20 x the chance the screen shows). The dots come from the same grid the chance does,
// so they normally agree; if they do not (a different distribution, a tie), no plot is drawn and the labelled range text stands alone.
import { survAt } from "./engine";
import type { StatGrid } from "./types";

export const N_DOTS = 20;

export interface Dotplot {
  /** the 20 dot values, ascending (whole numbers of the stat) */
  dots: number[];
  line: number;
  /** dots strictly past the line: the over nights out of 20 */
  over: number;
  /** [value, how many dots, are they over] per column, ascending */
  columns: { value: number; n: number; over: boolean }[];
  maxStack: number;
}

/** The smallest whole y with P(Y <= y) >= u, from the grid (P(Y <= y) = 1 - S(y + 1)). */
export function gridQuantile(grid: Pick<StatGrid, "k0" | "surv">, u: number): number {
  const start = Math.max(0, grid.k0 - 1);
  const end = grid.k0 + grid.surv.length;
  for (let y = start; y <= end; y++) if (1 - survAt(grid, y + 1) >= u - 1e-12) return y;
  return end;
}

/** The dotplot for `grid` and a posted x.5 line, or null when its over count is not round(20 x shownP) (then draw the text only). */
export function dotplot(grid: Pick<StatGrid, "k0" | "surv">, line: number, shownP: number): Dotplot | null {
  if (!Number.isFinite(shownP) || shownP < 0 || shownP > 1) return null;
  const dots: number[] = [];
  for (let i = 0; i < N_DOTS; i++) dots.push(gridQuantile(grid, (i + 0.5) / N_DOTS));
  const over = dots.filter((d) => d > line).length;
  if (over !== Math.round(N_DOTS * shownP)) return null;
  const byValue = new Map<number, number>();
  for (const d of dots) byValue.set(d, (byValue.get(d) ?? 0) + 1);
  const columns = [...byValue.entries()].sort((a, b) => a[0] - b[0]).map(([value, n]) => ({ value, n, over: value > line }));
  return { dots, line, over, columns, maxStack: Math.max(...columns.map((c) => c.n)) };
}

/** "Over 22.5 in 10 of 20 nights like tonight". */
export function dotCaption(d: Dotplot, side: "over" | "under"): string {
  const n = side === "over" ? d.over : N_DOTS - d.over;
  return `${side === "over" ? "Over" : "Under"} ${d.line.toString()} in ${n.toString()} of ${N_DOTS.toString()} nights like tonight`;
}

/** Mean and standard deviation of the stat from the grid itself (E[Y] = sum S(k), E[Y^2] = sum (2k - 1) S(k), k >= 1). */
export function gridMoments(grid: Pick<StatGrid, "k0" | "surv">): { mean: number; sd: number } {
  let m1 = 0;
  let m2 = 0;
  const end = grid.k0 + grid.surv.length + 1;
  for (let k = 1; k <= end; k++) {
    const s = survAt(grid, k);
    m1 += s;
    m2 += (2 * k - 1) * s;
  }
  return { mean: m1, sd: Math.sqrt(Math.max(0, m2 - m1 * m1)) };
}

/** The grid's own bands: half the nights (25th to 75th percentile) and 8 in 10 nights (10th to 90th), plus the median. */
export function gridBands(grid: Pick<StatGrid, "k0" | "surv">): { q10: number; q25: number; q50: number; q75: number; q90: number } {
  return { q10: gridQuantile(grid, 0.1), q25: gridQuantile(grid, 0.25), q50: gridQuantile(grid, 0.5), q75: gridQuantile(grid, 0.75), q90: gridQuantile(grid, 0.9) };
}
