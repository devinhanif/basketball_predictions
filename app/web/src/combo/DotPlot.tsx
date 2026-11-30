// The drawing of a Dotplot: dots stacked on whole-number columns, the posted line as a vertical mark, dots past it filled in the
// section colour and the rest outlined. A real <svg role="img"> with the caption as its label. No axis ticks beyond a few numbers.
import { dotCaption, type Dotplot } from "./dots";

const DX = 12;
const DY = 11;
const R = 4.4;
const PAD = 8;

export function DotPlot(props: { plot: Dotplot; side: "over" | "under" }) {
  const { plot } = props;
  const lo = plot.columns[0]?.value ?? 0;
  const hi = plot.columns[plot.columns.length - 1]?.value ?? 0;
  const lo2 = Math.min(lo, Math.floor(plot.line));
  const hi2 = Math.max(hi, Math.ceil(plot.line));
  const cols = hi2 - lo2 + 1;
  const w = cols * DX + PAD * 2;
  const h = plot.maxStack * DY + 22;
  const x = (v: number): number => PAD + (v - lo2) * DX + DX / 2;
  const caption = dotCaption(plot, props.side);
  const lineX = PAD + (plot.line - lo2 + 0.5) * DX + DX / 2 - DX / 2;
  const ticks = [lo2, Math.round((lo2 + hi2) / 2), hi2];
  return (
    <svg class="dotplot" viewBox={`0 0 ${w.toString()} ${h.toString()}`} width="100%" role="img" aria-label={caption} preserveAspectRatio="xMidYMid meet" style={{ maxHeight: `${(h * 1.6).toFixed(0)}px` }}>
      {plot.columns.map((c) =>
        Array.from({ length: c.n }, (_, i) => {
          const filled = props.side === "over" ? c.over : !c.over;
          return <circle key={`${c.value.toString()}-${i.toString()}`} cx={x(c.value)} cy={h - 18 - i * DY - R} r={R} class={filled ? "dot on" : "dot"} />;
        }),
      )}
      <line class="dot-line" x1={lineX} x2={lineX} y1={2} y2={h - 14} />
      {ticks.map((t) => (
        <text key={t} class="dot-tick" x={x(t)} y={h - 3} text-anchor="middle">
          {t}
        </text>
      ))}
    </svg>
  );
}
