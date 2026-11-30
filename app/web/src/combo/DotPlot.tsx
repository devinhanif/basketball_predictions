// The drawing of a Dotplot: twenty dots stacked on columns, the posted line as a vertical mark, dots past it filled in the section colour
// and the rest outlined. A wide stat (points) is binned into at most MAX_COLS columns so the dots stay big enough to count. The columns are
// cut at the line (an edge sits exactly at floor(line) + 1), so no column ever holds dots from both sides of it, and the filled dots are
// exactly the dots past the line. The axis ticks sit at the dots' own column centres, at the same width as the svg. A real <svg role="img">
// labelled with the caption.
import { dotCaption, type Dotplot } from "./dots";

const DX = 15;
const DY = 13;
const R = 5.4;
const PAD = 6;
const MAX_COLS = 15;

export function DotPlot(props: { plot: Dotplot; side: "over" | "under"; bands?: { half: [number, number]; eight: [number, number] } | null }) {
  const n = props.plot.dots.length;
  const fill = props.side === "over" ? { from: n - props.plot.over, to: n } : { from: 0, to: n - props.plot.over };
  return <DotRender dots={props.plot.dots} line={props.plot.line} fill={fill} caption={dotCaption(props.plot, props.side)} bands={props.bands ?? null} />;
}

/** The drawing itself. `fill` is the index range of the (ascending) dots drawn filled; null (the season tab: real nights, no line) draws every dot outlined and no mark. */
/** The column each dot is drawn in (columns cut at the line: one edge sits at floor(line) + 1), and the bin width. Pure, so tests can check the picture. */
export function dotColumns(dots: readonly number[], line: number | null): { col: number[]; bin: number } {
  const lo = Math.min(dots[0] ?? 0, line === null ? Infinity : Math.floor(line));
  const hi = Math.max(dots[dots.length - 1] ?? 0, line === null ? -Infinity : Math.ceil(line));
  const bin = Math.max(1, Math.ceil((hi - lo + 1) / MAX_COLS));
  const anchor = line === null ? lo : Math.floor(line) + 1;
  return { col: dots.map((d) => Math.floor((d - anchor) / bin)), bin };
}

export function DotRender(props: { dots: readonly number[]; line: number | null; fill: { from: number; to: number } | null; caption: string; bands?: { half: [number, number]; eight: [number, number] } | null }) {
  const { dots, line } = props;
  const lo = Math.min(dots[0] ?? 0, line === null ? Infinity : Math.floor(line));
  const hi = Math.max(dots[dots.length - 1] ?? 0, line === null ? -Infinity : Math.ceil(line));
  const bin = Math.max(1, Math.ceil((hi - lo + 1) / MAX_COLS));
  // a column edge at the line: values at or above anchor start column 0, values below it are negative columns
  const anchor = line === null ? lo : Math.floor(line) + 1;
  const colOf = (v: number): number => Math.floor((v - anchor) / bin);
  const cmin = colOf(lo);
  const cols = colOf(hi) - cmin + 1;
  const stacks: number[] = Array.from({ length: cols }, () => 0);
  const placed = dots.map((d, i) => {
    const c = colOf(d) - cmin;
    const row = stacks[c] ?? 0;
    stacks[c] = row + 1;
    return { c, row, filled: props.fill !== null && i >= props.fill.from && i < props.fill.to };
  });
  const tall = Math.max(...stacks);
  const w = cols * DX + PAD * 2;
  const h = tall * DY + 6;
  const lineX = line === null ? null : PAD + (colOf(anchor) - cmin) * DX;
  const caption = props.caption;
  // left edge x of the column a value falls in; a band runs from its low value's column to its high value's column
  const bx = (v: number): number => PAD + (colOf(v) - cmin) * DX;
  const band = (r: [number, number], cls: string) => {
    const x0 = bx(Math.max(lo, r[0]));
    return <rect class={cls} x={x0} width={Math.max(2, bx(Math.min(hi, r[1])) + DX - x0)} y={0} height={h} />;
  };
  const ticks = [lo, Math.round((lo + hi) / 2), hi].filter((t, i, a) => a.indexOf(t) === i);
  const maxW = (w * 1.15).toFixed(0);
  return (
    <span class="dotplot-wrap" style={{ maxWidth: `${maxW}px` }}>
      <svg class="dotplot" viewBox={`0 0 ${w.toString()} ${h.toString()}`} width="100%" role="img" aria-label={caption} preserveAspectRatio="xMidYMax meet">
        {props.bands ? band(props.bands.eight, "band-light") : null}
        {props.bands ? band(props.bands.half, "band-dark") : null}
        {placed.map((d, i) => {
          return <circle key={i} cx={PAD + d.c * DX + DX / 2} cy={h - 3 - d.row * DY - R} r={R} class={d.filled ? "dot on" : "dot"} />;
        })}
        {lineX === null ? null : <line class="dot-line" x1={lineX} x2={lineX} y1={1} y2={h} />}
      </svg>
      <span class="dot-axis num" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} class="dot-tick" style={{ left: `${(((bx(t) + DX / 2) / w) * 100).toFixed(2)}%` }}>
            {t}
          </span>
        ))}
      </span>
    </span>
  );
}
