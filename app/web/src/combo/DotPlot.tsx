// The drawing of a Dotplot: twenty dots stacked on columns, the posted line as a vertical mark, dots past it filled in the section colour
// and the rest outlined. A wide stat (points) is binned into at most MAX_COLS columns so the dots stay big enough to count; a bin never
// changes which side of the line a dot is on (each dot keeps its own value). A real <svg role="img"> labelled with the caption.
import { dotCaption, type Dotplot } from "./dots";

const DX = 15;
const DY = 13;
const R = 5.4;
const PAD = 6;
const MAX_COLS = 15;

export function DotPlot(props: { plot: Dotplot; side: "over" | "under" }) {
  const { plot } = props;
  const lo = Math.min(plot.dots[0] ?? 0, Math.floor(plot.line));
  const hi = Math.max(plot.dots[plot.dots.length - 1] ?? 0, Math.ceil(plot.line));
  const bin = Math.max(1, Math.ceil((hi - lo + 1) / MAX_COLS));
  const cols = Math.ceil((hi - lo + 1) / bin);
  const stacks: number[] = Array.from({ length: cols }, () => 0);
  const placed = plot.dots.map((d) => {
    const c = Math.floor((d - lo) / bin);
    const row = stacks[c] ?? 0;
    stacks[c] = row + 1;
    return { c, row, over: d > plot.line };
  });
  const tall = Math.max(...stacks);
  const w = cols * DX + PAD * 2;
  const h = tall * DY + 6;
  const lineX = PAD + ((Math.floor(plot.line) + 1 - lo) / bin) * DX;
  const caption = dotCaption(plot, props.side);
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  return (
    <span class="dotplot-wrap">
      <svg class="dotplot" viewBox={`0 0 ${w.toString()} ${h.toString()}`} width="100%" role="img" aria-label={caption} preserveAspectRatio="xMidYMax meet">
        {placed.map((d, i) => {
          const filled = props.side === "over" ? d.over : !d.over;
          return <circle key={i} cx={PAD + d.c * DX + DX / 2} cy={h - 3 - d.row * DY - R} r={R} class={filled ? "dot on" : "dot"} />;
        })}
        <line class="dot-line" x1={lineX} x2={lineX} y1={1} y2={h} />
      </svg>
      <span class="dot-axis num" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </span>
    </span>
  );
}
