// The drawing of a Dotplot: twenty dots stacked on columns, the posted line as a vertical mark, dots past it filled in the section colour
// and the rest outlined. A wide stat (points) is binned into at most MAX_COLS columns so the dots stay big enough to count. The columns are
// cut at the line (an edge sits exactly at floor(line) + 1), so no column ever holds dots from both sides of it, and the filled dots are
// exactly the dots past the line. The axis ticks sit at the dots' own column centres, at the same width as the svg. A real <svg role="img">
// labelled with the caption.
import { useRef, useState } from "preact/hooks";
import { dotCaption, type Dotplot } from "./dots";

/** What one dot says when tapped (aligned with the ascending dots). `age` is 0 for the newest real game, 1 for the next, and so on; absent for forecast dots. */
export interface DotInfo {
  text: string;
  age?: number;
}
/** The most recent games drawn solid and large; older games are smaller and fade with age (never colour alone: size and fill change too). */
export const RECENT_GAMES = 5;
/** Opacity of an older game's dot: 0.85 just after the recent ones, down to 0.4 for the oldest. */
export function dotOpacity(age: number, oldest: number): number {
  if (age < RECENT_GAMES) return 1;
  const span = Math.max(1, oldest - RECENT_GAMES);
  return Math.round((0.85 - 0.45 * ((age - RECENT_GAMES) / span)) * 100) / 100;
}

const DX = 15;
const DY = 13;
const R = 5.4;
const PAD = 6;
const MAX_COLS = 15;

/**
 * The axis a stat's dots share across players on a list (wave 1, unit D): wide for points, a few chunky columns for three-pointers, so a low-usage
 * player and a star look different because they are different. A dot past the end widens the axis to hold it (nothing is ever clipped).
 */
export const STAT_AXIS: Record<string, readonly [number, number]> = { pts: [0, 44], reb: [0, 18], ast: [0, 14], fg3m: [0, 7] };
export type DotProps = { rerunKey?: string; domain?: readonly [number, number] | null };

export function DotPlot(props: { plot: Dotplot; side: "over" | "under"; bands?: { half: [number, number]; eight: [number, number] } | null; unit?: string } & DotProps) {
  const n = props.plot.dots.length;
  // forecast dots are outcomes, not games: no recency; a tap says what one dot is
  const info: DotInfo[] = props.plot.dots.map((v) => ({ text: `One of ${n.toString()} equally likely nights in the forecast: ${v.toString()}${props.unit ? ` ${props.unit}` : ""}.` }));
  const fill = props.side === "over" ? { from: n - props.plot.over, to: n } : { from: 0, to: n - props.plot.over };
  return (
    <DotRender
      dots={props.plot.dots}
      line={props.plot.line}
      fill={fill}
      caption={dotCaption(props.plot, props.side)}
      bands={props.bands ?? null}
      info={info}
      {...(props.rerunKey === undefined ? {} : { rerunKey: props.rerunKey })}
      {...(props.domain === undefined || props.domain === null ? {} : { domain: props.domain })}
    />
  );
}

/** The drawing itself. `fill` is the index range of the (ascending) dots drawn filled; null (the season tab: real nights, no line) draws every dot outlined and no mark. */
/** The column each dot is drawn in (columns cut at the line: one edge sits at floor(line) + 1), and the bin width. Pure, so tests can check the picture. */
export function dotColumns(dots: readonly number[], line: number | null, domain?: readonly [number, number] | null): { col: number[]; bin: number } {
  const lo = Math.min(dots[0] ?? 0, line === null ? Infinity : Math.floor(line), domain?.[0] ?? Infinity);
  const hi = Math.max(dots[dots.length - 1] ?? 0, line === null ? -Infinity : Math.ceil(line), domain?.[1] ?? -Infinity);
  const bin = Math.max(1, Math.ceil((hi - lo + 1) / MAX_COLS));
  const anchor = line === null ? lo : Math.floor(line) + 1;
  return { col: dots.map((d) => Math.floor((d - anchor) / bin)), bin };
}

export function DotRender(props: { dots: readonly number[]; line: number | null; fill: { from: number; to: number } | null; caption: string; bands?: { half: [number, number]; eight: [number, number] } | null; info?: readonly DotInfo[] } & DotProps) {
  const { dots, line } = props;
  const info = props.info ?? null;
  const [sel, setSel] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const lo = Math.min(dots[0] ?? 0, line === null ? Infinity : Math.floor(line), props.domain?.[0] ?? Infinity);
  const hi = Math.max(dots[dots.length - 1] ?? 0, line === null ? -Infinity : Math.ceil(line), props.domain?.[1] ?? -Infinity);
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
  const pos = placed.map((d) => ({ x: PAD + d.c * DX + DX / 2, y: h - 3 - d.row * DY - R }));
  const oldest = info === null ? 0 : Math.max(0, ...info.map((x) => x.age ?? 0));
  const hasAge = info !== null && info.some((x) => x.age !== undefined);
  // a tap anywhere on the plot picks the nearest dot (the hit area is the whole plot, not the 11 px dot)
  const pick = (cx: number, cy: number): void => {
    const el = svgRef.current;
    if (el === null || info === null) return;
    const r = el.getBoundingClientRect();
    if (r.width === 0) return;
    const sx = w / r.width;
    const px = (cx - r.left) * sx;
    const py = (cy - r.top) * sx;
    let best = 0;
    let bd = Infinity;
    pos.forEach((q, i) => {
      const dd = (q.x - px) ** 2 + (q.y - py) ** 2;
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    });
    setSel(best);
  };
  const move = (d: number): void => {
    setSel((c) => Math.min(dots.length - 1, Math.max(0, (c ?? (d > 0 ? -1 : dots.length)) + d)));
  };
  // left edge x of the column a value falls in; a band runs from its low value's column to its high value's column
  const bx = (v: number): number => PAD + (colOf(v) - cmin) * DX;
  const band = (r: [number, number], cls: string) => {
    const x0 = bx(Math.max(lo, r[0]));
    return <rect class={cls} x={x0} width={Math.max(2, bx(Math.min(hi, r[1])) + DX - x0)} y={0} height={h} />;
  };
  const ticks = [lo, Math.round((lo + hi) / 2), hi].filter((t, i, a) => a.indexOf(t) === i);
  const maxW = (w * 1.15).toFixed(0);
  const interactive = info !== null;
  return (
    <span
      class="dotplot-wrap"
      style={{ maxWidth: `${maxW}px` }}
      {...(interactive ? { role: "group", tabIndex: 0, "aria-label": `${caption}. Tap a dot, or use the arrow keys, to see what it is.` } : {})}
      onKeyDown={interactive ? (e: KeyboardEvent) => {
        if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); move(1); }
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); move(-1); }
        else if (e.key === "Escape") setSel(null);
      } : undefined}
    >
      <svg ref={svgRef} key={props.rerunKey} class={`dotplot${props.rerunKey === undefined ? "" : " dp-rerun"}`} viewBox={`0 0 ${w.toString()} ${h.toString()}`} width="100%" role={interactive ? "presentation" : "img"} aria-label={interactive ? undefined : caption} preserveAspectRatio="xMidYMax meet" onPointerDown={interactive ? (e: PointerEvent) => { pick(e.clientX, e.clientY); } : undefined}>
        {props.bands ? band(props.bands.eight, "band-light") : null}
        {props.bands ? band(props.bands.half, "band-dark") : null}
        {placed.map((d, i) => {
          const age = info?.[i]?.age;
          const recent = age !== undefined && age < RECENT_GAMES;
          const old = age !== undefined && !recent;
          const cls = `${d.filled ? "dot on" : "dot"}${recent ? " recent" : ""}${old ? " old" : ""}`;
          return <circle key={i} cx={pos[i]?.x} cy={pos[i]?.y} r={old ? R - 1.2 : R} class={cls} style={{ "--c": d.c.toString() }} opacity={old ? dotOpacity(age, oldest) : undefined} />;
        })}
        {sel !== null && pos[sel] !== undefined ? <circle class="dot-sel" cx={pos[sel].x} cy={pos[sel].y} r={R + 3} /> : null}
        {lineX === null ? null : <line class="dot-line" x1={lineX} x2={lineX} y1={1} y2={h} />}
      </svg>
      <span class="dot-axis num" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} class="dot-tick" style={{ left: `${(((bx(t) + DX / 2) / w) * 100).toFixed(2)}%` }}>
            {t}
          </span>
        ))}
      </span>
      {interactive ? (
        <span class="dot-info">
          <span class="dot-info-row">
            <button type="button" class="btn small dot-step" aria-label="Previous dot" disabled={sel !== null && sel <= 0} onClick={() => { move(-1); }}>
              {"\u2039"}
            </button>
            <span class="dot-detail small" aria-live="polite">
              {sel === null ? "Tap a dot to see what it is." : (info[sel]?.text ?? "")}
            </span>
            <button type="button" class="btn small dot-step" aria-label="Next dot" disabled={sel !== null && sel >= dots.length - 1} onClick={() => { move(1); }}>
              {"\u203a"}
            </button>
          </span>
          {hasAge ? <span class="dot-legend small muted">Solid, larger dots: the last {RECENT_GAMES.toString()} games. Smaller, fainter dots: older games, the oldest faintest.</span> : null}
        </span>
      ) : null}
    </span>
  );
}
