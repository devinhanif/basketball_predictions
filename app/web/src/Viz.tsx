import { atModelBound, chanceText, stamp } from "./format";
import { quantile } from "./slider";
import { before } from "./time";

/** The "made <ISO>" time inside a stored forecast stamp, or null when the stamp has none. */
export function madeAt(forecastStamp: string): string | null {
  const m = /made (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/.exec(forecastStamp);
  return m?.[1] ?? null;
}

/** Where the number came from, as small chips: model, table kind, calibration, and when it was made. */
export function Chips(props: { model: string; stampText: string; tipUtc: string | null; extra?: string[] }) {
  const made = madeAt(props.stampText);
  const beforeTip = made !== null && props.tipUtc !== null && before(made, props.tipUtc);
  return (
    <ul class="chips" aria-label="Where this number comes from">
      {props.model ? (
        <li class="chip" title={props.stampText}>
          {props.model}
        </li>
      ) : null}
      {props.extra?.map((e) => (
        <li key={e} class="chip">
          {e}
        </li>
      ))}
      {made !== null ? (
        <li class="chip num">
          made {stamp(made)}
          {beforeTip ? ", before tip" : ""}
        </li>
      ) : null}
    </ul>
  );
}

/** Over and under as one bar, so the two numbers read as a split, not two scores. */
export function ProbBar(props: { over: number; label: string; modelOnly?: boolean }) {
  const o = Math.min(1, Math.max(0, props.over));
  const mo = props.modelOnly === true;
  // a model-only chance at a bound is not a point, so no bar is drawn for it; a checked chance draws and speaks its exact number (2026-12-03)
  if (atModelBound(o, mo)) return null;
  return (
    <div class="probbar" role="img" aria-label={`${props.label}: over ${chanceText(o, 0, mo)}, under ${chanceText(1 - o, 0, mo)}`}>
      <i class="pb-over" style={{ width: `${(o * 100).toFixed(1)}%` }} />
      <i class="pb-under" style={{ width: `${((1 - o) * 100).toFixed(1)}%` }} />
    </div>
  );
}

/**
 * The strip's table, split at the line by the chance the screen shows (UX playbook U9: one screen, one answer). P(Y >= k) for k = 0.., with the
 * mass over the line scaled to `chance` and the mass under it to 1 - chance; the shape inside each side is the stored one. With the chance the
 * stored table itself gives (the minutes what-if, whose model-only number is read off this same table) it is the table unchanged. Null when the
 * line is not a half line, the chance is absent, or the table puts nothing on a side the chance needs: then no side is coloured.
 */
export function splitAtChance(pge: readonly number[], line: number, chance: number | null): number[] | null {
  if (chance === null || !Number.isFinite(chance) || chance < 0 || chance > 1 || Math.abs(line - Math.floor(line) - 0.5) > 1e-9) return null;
  const cut = Math.floor(line) + 1;
  const rawOver = pge[cut] ?? 0;
  if ((chance > 0 && !(rawOver > 0)) || (chance < 1 && !(rawOver < 1))) return null;
  return pge.map((v, k) => (k >= cut ? (rawOver > 0 ? (v * chance) / rawOver : 0) : 1 - ((1 - v) * (1 - chance)) / (1 - rawOver)));
}

/** The bars the strip draws: one per whole count, its chance, and whether it is drawn as over (never, when there is no chance to agree with). Pure. */
export function stripBars(pge: readonly number[], line: number, chance: number | null): { table: readonly number[]; coloured: boolean; bars: { k: number; mass: number; over: boolean }[] } {
  const split = splitAtChance(pge, line, chance);
  const table = split ?? pge;
  const lo = Math.max(0, quantile(table, 0.01));
  const hi = Math.min(table.length - 1, Math.max(lo + 4, quantile(table, 0.99)));
  const mass = (k: number): number => (table[k] ?? (k === 0 ? 1 : 0)) - (table[k + 1] ?? 0);
  const bars: { k: number; mass: number; over: boolean }[] = [];
  for (let k = lo; k <= hi; k++) bars.push({ k, mass: mass(k), over: split !== null && k > line });
  return { table, coloured: split !== null, bars };
}

/**
 * The distribution over whole counts, one bar per count, the line marked between two bars. The bars past the line hold exactly the chance the
 * screen shows (`chance`: the checked one, or the minutes what-if's labelled model-only one); with no chance in this state no side is coloured.
 */
export function DistStrip(props: { pge: readonly number[]; line: number; chance: number | null; unit: string; model?: number | null }) {
  const { line } = props;
  const { table, bars, coloured } = stripBars(props.pge, line, props.chance);
  const lo = bars[0]?.k ?? 0;
  const hi = bars[bars.length - 1]?.k ?? lo;
  const max = Math.max(...bars.map((x) => x.mass), 0.01);
  const w = 300;
  const h = 70;
  const bw = w / bars.length;
  const p10 = quantile(table, 0.1);
  const p90 = quantile(table, 0.9);
  const lineX = ((line + 0.5 - lo) / bars.length) * w;
  return (
    <svg
      class="diststrip"
      viewBox={`0 0 ${w.toString()} ${(h + 14).toString()}`}
      role="img"
      data-coloured={coloured ? "1" : "0"}
      aria-label={`Distribution of ${props.unit}, ${lo.toString()} to ${hi.toString()}. Middle 80 percent: ${p10.toString()} to ${p90.toString()}. Line ${line.toString()}.`}
    >
      <rect x={(p10 - lo) * bw} y="0" width={(p90 - p10 + 1) * bw} height={h} class="ds-band" />
      {bars.map((x, i) => {
        const bh = Math.max(1, (x.mass / max) * (h - 6));
        return <rect key={x.k} x={i * bw + 0.8} y={h - bh} width={Math.max(1, bw - 1.6)} height={bh} class={x.over ? "ds-bar over" : "ds-bar"} />;
      })}
      {props.model !== undefined && props.model !== null ? (
        <line x1={((props.model + 0.5 - lo) / bars.length) * w} x2={((props.model + 0.5 - lo) / bars.length) * w} y1="0" y2={h} class="ds-model" />
      ) : null}
      <line x1={lineX} x2={lineX} y1="0" y2={h + 4} class="ds-line" />
      <text x="0" y={h + 12} class="ds-tick">
        {lo}
      </text>
      <text x={w} y={h + 12} class="ds-tick" text-anchor="end">
        {hi}
      </text>
    </svg>
  );
}
