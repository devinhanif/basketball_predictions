// The ring (soft orbit look, 2026-12-02): a chance drawn as an arc. The filled share of the circle is the stated chance exactly (ringArc), the
// text inside is the same chance printed by the one prop-chance printer (format.chanceText), whole from the first frame: it never counts through
// other values. With motion on (Simple and Analyst alike) the arc draws itself in once through the motion system (motion.css, .ring-draw); with
// motion off the arc is simply there. A chance printed as a bound ("95%+", "<5%") is not a point, so no ring is drawn for it (null).
import { chanceText, isBoundText } from "./format";

export const RING_R = 42;
export const RING_C = 2 * Math.PI * RING_R;

/** The arc's dash for a chance: the drawn length is exactly p of the circumference. Null for a chance that is not a point (bound, NaN, outside 0..1). */
export function ringArc(p: number): { dash: number; gap: number; offset: number } | null {
  if (!Number.isFinite(p) || p < 0 || p > 1 || isBoundText(chanceText(p))) return null;
  // the gap is a whole circumference, so a draw-in can start from an empty ring by moving the offset alone (motion.css, m-ring)
  return { dash: p * RING_C, gap: RING_C, offset: 0 };
}

/** The ring itself. `label` is what the ring is a chance of (read by screen readers with the number). `size` in px. */
export function Ring(props: { p: number; label: string; size?: number; tone?: "job" | "ink" }) {
  const arc = ringArc(props.p);
  if (arc === null) return null;
  const text = chanceText(props.p);
  const size = props.size ?? 88;
  return (
    <svg class={`ring${props.tone === "ink" ? " ring-ink" : ""}`} viewBox="0 0 104 104" width={size} height={size} role="img" aria-label={`${props.label}: ${text}`} data-p={props.p.toFixed(4)}>
      <circle class="ring-bg" cx="52" cy="52" r={RING_R} />
      <circle
        class="ring-fg ring-draw"
        cx="52"
        cy="52"
        r={RING_R}
        pathLength={RING_C}
        stroke-dasharray={`${arc.dash.toFixed(3)} ${arc.gap.toFixed(3)}`}
        style={{ "--ring-len": arc.dash.toFixed(3) }}
        transform="rotate(-90 52 52)"
      />
      <text class="ring-tx num" x="52" y="52" text-anchor="middle" dominant-baseline="central">
        {text}
      </text>
    </svg>
  );
}
