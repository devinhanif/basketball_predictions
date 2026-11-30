// A 20-dot quantile dotplot of one stat for tonight (UX playbook U3, U8, U9; Kay et al., CHI 2016).
//
// THE SHAPE comes from the model's own stored quantiles (the export's q_grid: 19 quantiles at taus 0.05 to 0.95), never from the combo
// file's calibrated survival grid: that grid is calibrated only inside cal_k and is deliberately flat outside it, so a quantile, a band
// or a standard deviation taken from it is wrong (Anthony Davis points read 14-33 from it against the model's 18-28). Nothing in this
// file reads `surv`; a test pins that.
//
// THE COLOUR follows the chance on screen: the filled (over) count is round(20 x the displayed calibrated chance) (U9). If the raw
// distribution's own count past the line differs from that by more than one dot, no plot is drawn and the labelled bands stand alone.
export const N_DOTS = 20;
/** The taus of the stored q_grid. */
export const TAUS: readonly number[] = Array.from({ length: 19 }, (_, i) => Math.round((i + 1) * 5) / 100);

export interface Dotplot {
  /** the 20 dot values, ascending (whole numbers of the stat) */
  dots: number[];
  line: number;
  /** dots filled as "over": round(20 x the displayed chance) */
  over: number;
  /** dots the raw distribution puts past the line (within one of `over`, else there is no plot) */
  rawOver: number;
  maxStack: number;
  /** a dot next to the line was moved across it so the picture equals the chance shown (the raw count was one dot off) */
  nudged: boolean;
}

/** The value at probability u from a stored quantile grid: linear between neighbours, flat past the ends. */
export function qAt(q: readonly number[], taus: readonly number[], u: number): number {
  const first = taus[0];
  const last = taus[taus.length - 1];
  if (first === undefined || last === undefined || q.length !== taus.length || q.length === 0) return Number.NaN;
  if (u <= first) return q[0] ?? Number.NaN;
  if (u >= last) return q[q.length - 1] ?? Number.NaN;
  for (let i = 1; i < taus.length; i++) {
    const t1 = taus[i] ?? 1;
    if (u <= t1) {
      const t0 = taus[i - 1] ?? 0;
      const a = q[i - 1] ?? 0;
      const b = q[i] ?? a;
      return a + ((b - a) * (u - t0)) / (t1 - t0);
    }
  }
  return q[q.length - 1] ?? Number.NaN;
}

/** The dotplot for a stored quantile grid, a posted x.5 line and the chance shown, or null (draw the text only). */
export function rawDotplot(q: readonly number[] | null | undefined, line: number, shownP: number, taus: readonly number[] = TAUS): Dotplot | null {
  if (!q || q.length !== taus.length || !Number.isFinite(shownP) || shownP < 0 || shownP > 1) return null;
  const dots: number[] = [];
  for (let i = 0; i < N_DOTS; i++) dots.push(Math.round(qAt(q, taus, (i + 0.5) / N_DOTS)));
  if (dots.some((d) => !Number.isFinite(d))) return null;
  const rawOver = dots.filter((d) => d > line).length;
  const over = Math.round(N_DOTS * shownP);
  if (Math.abs(rawOver - over) > 1) return null;
  // One dot off: move the single boundary dot next to the line across it (to floor(line), the last whole number at or under the line, or to
  // floor(line) + 1, the first past it). The list stays sorted, so the filled dots are exactly those past the line, by value.
  const edge = Math.floor(line);
  let nudged = false;
  if (rawOver > over) {
    dots[N_DOTS - rawOver] = edge;
    nudged = true;
  } else if (rawOver < over) {
    dots[N_DOTS - rawOver - 1] = edge + 1;
    nudged = true;
  }
  const counts = new Map<number, number>();
  for (const d of dots) counts.set(d, (counts.get(d) ?? 0) + 1);
  return { dots, line, over, rawOver, maxStack: Math.max(...counts.values()), nudged };
}

export interface Bands {
  q10: number;
  q25: number;
  q50: number;
  q75: number;
  q90: number;
}

/** The stored forecast's own percentiles (exact taus), or null when the grid lacks one. Never derived from a survival grid. */
export function bandsFromQ(q: readonly number[] | null | undefined, taus: readonly number[] = TAUS): Bands | null {
  if (!q || q.length !== taus.length) return null;
  const at = (t: number): number | null => {
    const i = taus.findIndex((x) => Math.abs(x - t) < 1e-9);
    const v = i < 0 ? undefined : q[i];
    return v === undefined || !Number.isFinite(v) ? null : v;
  };
  const [q10, q25, q50, q75, q90] = [at(0.1), at(0.25), at(0.5), at(0.75), at(0.9)];
  return q10 === null || q25 === null || q50 === null || q75 === null || q90 === null ? null : { q10, q25, q50, q75, q90 };
}

/** "Over 22.5 in 10 of 20 nights like tonight". */
export function dotCaption(d: Dotplot, side: "over" | "under"): string {
  const n = side === "over" ? d.over : N_DOTS - d.over;
  return `${side === "over" ? "Over" : "Under"} ${d.line.toString()} in ${n.toString()} of ${N_DOTS.toString()} nights like tonight`;
}
