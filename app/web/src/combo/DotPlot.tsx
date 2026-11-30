// The drawing of a Dotplot: twenty dots stacked on columns, the posted line as a vertical mark, dots past it filled in the section colour
// and the rest outlined. A wide stat (points) is binned into at most MAX_COLS columns so the dots stay big enough to count; a bin never
// changes which side of the line a dot is on (each dot keeps its own value). A real <svg role="img"> labelled with the caption.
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
export function DotRender(props: { dots: readonly number[]; line: number | null; fill: { from: number; to: number } | null; caption: string; bands?: { half: [number, number]; eight: [number, number] } | null }) {
  const { dots, line } = props;
  const lo = Math.min(dots[0] ?? 0, line === null ? Infinity : Math.floor(line));
  const hi = Math.max(dots[dots.length - 1] ?? 0, line === null ? -Infinity : Math.ceil(line));
  const bin = Math.max(1, Math.ceil((hi - lo + 1) / MAX_COLS));
  const cols = Math.ceil((hi - lo + 1) / bin);
  const stacks: number[] = Array.from({ length: cols }, () => 0);
  const placed = dots.map((d, i) => {
    const c = Math.floor((d - lo) / bin);
    const row = stacks[c] ?? 0;
    stacks[c] = row + 1;
    return { c, row, filled: props.fill !== null && i >= props.fill.from && i < props.fill.to };
  });
  const tall = Math.max(...stacks);
  const w = cols * DX + PAD * 2;
  const h = tall * DY + 6;
  const lineX = line === null ? null : PAD + ((Math.floor(line) + 1 - lo) / bin) * DX;
  const caption = props.caption;
  const bx = (v: number): number => PAD + ((v - lo) / bin) * DX;
  const band = (r: [number, number], cls: string) => <rect class={cls} x={bx(Math.max(lo, r[0]))} width={Math.max(2, bx(Math.min(hi, r[1]) + 1) - bx(Math.max(lo, r[0])))} y={0} height={h} />;
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  return (
    <span class="dotplot-wrap">
      <svg class="dotplot" style={{ maxWidth: `${(w * 1.15).toFixed(0)}px` }} viewBox={`0 0 ${w.toString()} ${h.toString()}`} width="100%" role="img" aria-label={caption} preserveAspectRatio="xMidYMax meet">
        {props.bands ? band(props.bands.eight, "band-light") : null}
        {props.bands ? band(props.bands.half, "band-dark") : null}
        {placed.map((d, i) => {
          return <circle key={i} cx={PAD + d.c * DX + DX / 2} cy={h - 3 - d.row * DY - R} r={R} class={d.filled ? "dot on" : "dot"} />;
        })}
        {lineX === null ? null : <line class="dot-line" x1={lineX} x2={lineX} y1={1} y2={h} />}
      </svg>
      <span class="dot-axis num" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </span>
    </span>
  );
}
