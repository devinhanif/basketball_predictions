// RUN 1,000 NIGHTS for one prop (DECISIONS 2026-12-02; UX playbook U1, U3, U4, U6, U9). A thousand made-up nights fall onto a whole-number axis and
// stack into columns; the line is a mark; the chance on screen is in words the whole time and the split at the line is exactly that chance
// (runNights.ts). Each tap draws a fresh thousand. Simple ends on the 20-dot plot (filled dots = round(20 x chance)); Analyst keeps the full
// histogram and says what a tapped column holds. With no motion the final picture appears at once. Folded, nothing runs.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { statWord } from "./altLines";
import { DotRender, STAT_AXIS } from "./combo/DotPlot";
import { atModelBound, lineText, chanceText } from "./format";
import { BOUND_REASON } from "./leg";
import { landedCount, rainAt, useMotion, useOnScreen, usePageVisible } from "./motion";
import { useMode } from "./prefs";
import { colRange, layoutRun, AXIS_H, type Layout } from "./runLayout";
import { freshSeed, N_RUN, REFUSAL_WORDS, runNights, SOURCE_WORDS, twentyDots, type Run, type Stored } from "./propRun";
import type { Stat } from "./types";

/** One state the chance on screen can be in: the posted line, a picked line, a game shape. `chance` is exactly what the screen shows for it. */
export interface RunState {
  key: string;
  /** what the state is, in words, as the screen already says it ("the posted line", "a blowout") */
  label: string;
  line: number;
  /** the chance on screen for `side` in this state, or null when the screen shows none (then there is no run) */
  chance: number | null;
  side: "over" | "under";
  /** the state's own label for its chance, as the screen words it ("model only, scaled to 32 minutes") */
  chanceLabel?: string;
  /** true when the chance is the model's own, not checked against results (the minutes what-if): the run never calls it checked */
  modelOnly?: boolean;
}

/** A panel is only opened with at least one state; this is what an empty list would read as (no chance, so no run). */
const NO_STATE: RunState = { key: "none", label: "", line: 0.5, chance: null, side: "over" };

/** Under the tally: a made-up count is never read as his record (fix round). */
export const NOT_A_RECORD = "Drawn from the forecast, not games he played: his real record is counted separately.";

export const NO_TABLE = "The stored distribution for this prop is not available, so there are no nights to run.";

export const RAIN_MS = 2000;
export const FALL_MS = 450;
export const CANVAS_H = 190;

const fmt = (n: number): string => n.toLocaleString("en-US");

/** A seed for this panel, this tap and this question (FNV-1a of the three): different every tap, the same for a test that fixes the base. */
export function mixSeed(base: number, nonce: number, stateId: string): number {
  let h = (0x811c9dc5 ^ base) >>> 0;
  for (const c of `${nonce.toString()}|${stateId}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h >>> 0;
}

/** "about 6 in 10 nights" (U1: a chance said as a frequency first). */
export function inTenNights(p: number): string {
  // from the whole percent printed beside it, so "55%" never reads "5 in 10"
  const n = Math.round(Math.round(p * 100) / 10);
  if (n >= 10) return "nearly every night";
  if (n <= 0) return "almost no nights";
  return `about ${n.toString()} in 10 nights`;
}

/** The sentence that says the chance in the state the run is for. Always on screen with the run. */
export function chanceSentence(s: RunState): string {
  if (s.chance === null) return "";
  return `${s.chanceLabel ?? "Our checked chance"}, going ${s.side} ${lineText(s.line)}: ${inTenNights(s.chance)} (${chanceText(s.chance, 0, s.modelOnly === true)}).`;
}

const RUN_REST = "The spread around it is the model's stored range, shown as made-up nights. You get a fresh thousand each run. The nights illustrate the number; they are not extra evidence for it.";
export const RUN_LABEL = `The split at the line is our checked chance. ${RUN_REST}`;

/** The run's label, from the state: "checked" only where the chance is checked; a labelled chance is "the chance above"; a model-only one says so. */
export function runLabel(s: RunState): string {
  if (s.modelOnly === true) {
    const own = s.chanceLabel === undefined ? "model-only chance" : `${s.chanceLabel.charAt(0).toLowerCase()}${s.chanceLabel.slice(1)}`;
    return `The split at the line is the ${own}. The calibration does not apply to it, so it is model only, and rougher. ${RUN_REST}`;
  }
  if (s.chanceLabel !== undefined) return `The split at the line is the chance above. ${RUN_REST}`;
  return RUN_LABEL;
}

/** The words under the 20 dots: from the chance on screen (never from the dot count, which can round the other way), and the state's own label. */
export function dotsWords(s: RunState): string | null {
  if (s.chance === null) return null;
  return `${inTenNights(s.chance)}${s.modelOnly === true && s.chanceLabel !== undefined ? `. ${s.chanceLabel}` : ""}`;
}

function cssVar(el: Element, name: string, fallback: string): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v === "" ? fallback : v;
}

/** Draws the nights that have fallen by `elapsed` ms. Pure drawing; the geometry is in runLayout.ts. */
function draw(ctx: CanvasRenderingContext2D, el: HTMLCanvasElement, run: Run, lay: Layout, elapsed: number, dpr: number): void {
  const on = cssVar(el, "--props-ink", "#ffb224");
  const off = cssVar(el, "--muted", "#8a8794");
  const ink = cssVar(el, "--ink", "#888");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, lay.w, lay.h);
  const n = run.outcomes.length;
  const cut = Math.floor(run.line) + 1;
  const s = Math.max(1, lay.cell - 0.8);
  const drop = Math.min(60, lay.plotH * 0.45);
  for (const pass of [false, true]) {
    ctx.fillStyle = pass ? on : off;
    for (let i = 0; i < n; i++) {
      const isShown = (run.side === "over") === ((run.outcomes[i] as number) >= cut);
      if (isShown !== pass) continue;
      const p = rainAt(elapsed, i, n, RAIN_MS, FALL_MS);
      if (p <= 0) continue;
      ctx.globalAlpha = p >= 1 ? 1 : p;
      ctx.fillRect(lay.x[i] as number, (lay.y[i] as number) - (1 - p) * drop, s, s);
    }
  }
  ctx.globalAlpha = 1;
  // the axis, and the line as a mark on a column edge
  ctx.strokeStyle = off;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, lay.plotH + 0.5);
  ctx.lineTo(lay.w, lay.plotH + 0.5);
  ctx.stroke();
  ctx.fillStyle = off;
  ctx.font = "500 12px Outfit, 'Avenir Next', system-ui, sans-serif"; // at least 12 px, as in the DOM (review minor 6)
  ctx.textAlign = "center";
  const every = Math.max(1, Math.ceil(lay.cols.length / 9));
  lay.cols.forEach((c, i) => {
    if (i % every !== 0) return;
    ctx.fillText(c.lo.toString(), c.x + lay.cw / 2, lay.plotH + 13);
  });
  // the line mark: while the nights are landing it is lit in the side colour with a soft glow (the eye goes to the split as it forms); when the
  // rain ends it settles to plain ink. Nothing about the split moves: only the mark's light.
  const raining = elapsed > 0 && elapsed < RAIN_MS;
  ctx.save();
  if (raining) {
    ctx.shadowColor = on;
    ctx.shadowBlur = 8;
  }
  ctx.strokeStyle = raining ? on : ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(lay.lineX, 2);
  ctx.lineTo(lay.lineX, lay.plotH);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = ink;
  ctx.textAlign = lay.lineX > lay.w - 60 ? "right" : "left";
  ctx.fillText(`line ${lineText(run.line)}`, lay.lineX + (lay.lineX > lay.w - 60 ? -4 : 4), 12);
}

/** The canvas: sharp on any screen (device-pixel-ratio aware), paused when off screen or the tab is hidden, silent when there is no motion. */
function RunCanvas(props: { run: Run; unit: string; domain?: readonly [number, number] | undefined; animate: boolean; onTally: (landedOnSide: number) => void; onDone: () => void; onColumn: (text: string | null) => void }) {
  const { run } = props;
  const ref = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const visible = usePageVisible();
  const onScreen = useOnScreen(wrap);
  const elapsed = useRef(0);
  const doneRef = useRef(false);
  const layRef = useRef<Layout | null>(null);
  const [width, setWidth] = useState(0);
  const prefix = useMemo(() => {
    const cut = Math.floor(run.line) + 1;
    const a = new Int32Array(run.outcomes.length + 1);
    run.outcomes.forEach((v, i) => {
      a[i + 1] = (a[i] as number) + ((run.side === "over") === (v >= cut) ? 1 : 0);
    });
    return a;
  }, [run]);
  // a new run starts the rain over (or, with no motion, at the end)
  useEffect(() => {
    elapsed.current = props.animate ? 0 : RAIN_MS;
    doneRef.current = false;
    props.onTally(props.animate ? 0 : (prefix[run.outcomes.length] as number));
  }, [run, props.animate]);
  useEffect(() => {
    const el = wrap.current;
    if (el === null) return;
    const on = (): void => {
      setWidth(Math.floor(el.clientWidth));
    };
    on();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(on);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);
  useEffect(() => {
    const canvas = ref.current;
    if (canvas === null || width < 40) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(CANVAS_H * dpr);
    const lay = layoutRun(run, width, CANVAS_H, props.domain);
    layRef.current = lay;
    const ctx = canvas.getContext("2d");
    if (ctx === null) return;
    const paint = (): void => {
      draw(ctx, canvas, run, lay, elapsed.current, dpr);
    };
    paint();
    // a theme change repaints a finished picture
    const mo = new MutationObserver(paint);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    if (doneRef.current || elapsed.current >= RAIN_MS) {
      doneRef.current = true;
      props.onDone();
      return () => {
        mo.disconnect();
      };
    }
    if (!visible || !onScreen) {
      return () => {
        mo.disconnect();
      };
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number): void => {
      elapsed.current = Math.min(RAIN_MS, elapsed.current + Math.min(250, now - last));
      last = now;
      paint();
      props.onTally(prefix[landedCount(elapsed.current, run.outcomes.length, RAIN_MS, FALL_MS)] as number);
      if (elapsed.current >= RAIN_MS) {
        doneRef.current = true;
        props.onTally(prefix[run.outcomes.length] as number);
        props.onDone();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
    };
  }, [run, width, visible, onScreen, props.animate]);
  const tap = (clientX: number): void => {
    const lay = layRef.current;
    const el = ref.current;
    if (lay === null || el === null) return;
    const r = el.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * lay.w;
    const c = lay.cols.find((cc) => x >= cc.x && x < cc.x + lay.cw);
    props.onColumn(c === undefined ? null : `${colRange(c)} ${props.unit}: ${fmt(c.count)} of these ${fmt(N_RUN)} made-up nights`);
  };
  return (
    <div class="run-canvas" ref={wrap} style={{ height: `${CANVAS_H.toString()}px` }}>
      <canvas
        ref={ref}
        style={{ width: "100%", height: `${CANVAS_H.toString()}px` }}
        role="img"
        aria-label={`${fmt(N_RUN)} made-up nights stacked by whole number, with the line marked. The numbers are in the table below.`}
        onPointerDown={(e: PointerEvent) => {
          tap(e.clientX);
        }}
      />
    </div>
  );
}

/** The numbers behind the picture, for a screen reader and for Analyst: nights per whole number. */
function CountTable(props: { run: Run; unit: string }) {
  const { run } = props;
  const rows = run.counts.map((c, m) => ({ m, c })).filter((r) => r.c > 0);
  return (
    <details class="run-table small">
      <summary>The counts behind the picture</summary>
      <table class="run-counts num">
        <caption class="sr-only">Made-up nights per whole number of {props.unit}</caption>
        <thead>
          <tr>
            <th scope="col">{props.unit}</th>
            <th scope="col">nights of {fmt(N_RUN)}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.m}>
              <th scope="row">{r.m}</th>
              <td>{fmt(r.c)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** The 20-dot plot a lay reader ends on (U3): the same prop in the same state, filled dots = round(20 x the chance). */
/** A Simple run with no stored whole-number table ends on its own picture and the tally, and says why there is no 20-dot cut (re-read minor). */
export const NO_CUT_SAY = "No 20-dot picture here: this prop has no stored whole-number table, so the run above is the picture.";

/** The states a run may draw: every checked state, and a model-only state that is not at a bound (Devin, 2026-12-03). */
export function runnableStates(states: readonly RunState[]): RunState[] {
  return states.filter((s) => !atModelBound(s.chance, s.modelOnly === true));
}

export function TwentyDots(props: { stored: Stored; state: RunState; unit: string; stat?: string; rerunKey?: string }) {
  const { state } = props;
  const d = twentyDots(props.stored, state.line, state.chance, state.side);
  if (d === null || state.chance === null) return null;
  const filled = state.side === "over" ? { from: 20 - d.over, to: 20 } : { from: 0, to: 20 - d.over };
  const n = d.k;
  const caption = `${state.side === "over" ? "Over" : "Under"} ${lineText(state.line)} in ${n.toString()} of 20 nights like these`;
  return (
    <div class="run-dots">
      <DotRender
        dots={d.dots}
        line={state.line}
        fill={filled}
        caption={caption}
        info={d.dots.map((v) => ({ text: `One of 20 equally likely made-up nights: ${v.toString()} ${props.unit}.` }))}
        rerunKey={props.rerunKey ?? `${state.key}|${state.side}|${state.line.toString()}|${state.chance.toFixed(4)}`}
        {...(props.stat !== undefined && STAT_AXIS[props.stat] !== undefined ? { domain: STAT_AXIS[props.stat] } : {})}
      />
      <p class="small run-dots-say" data-filled={n}>
        {caption}: {dotsWords(state)}.
      </p>
    </div>
  );
}

export function RunPanel(props: {
  stored: Stored;
  states: readonly RunState[];
  stat: Stat;
  /** tests only: a fixed seed, and start already run */
  seed?: number;
  startRun?: boolean;
  /** tests only: force animation on or off (default: the app's motion setting) */
  animate?: boolean;
  onClose?: () => void;
}) {
  const analyst = useMode() === "analyst";
  const motion = useMotion();
  const animate = props.animate ?? motion;
  const unit = statWord(props.stat);
  const [pick, setPick] = useState(props.states[0]?.key ?? "");
  const state = props.states.find((s) => s.key === pick) ?? props.states[0] ?? NO_STATE;
  // One base seed per panel; every tap of Run again, and every other question (another line, another game shape), moves to a fresh seed in the
  // same render, so a new question is never shown with the old picture for a frame.
  const base = useRef(props.seed ?? freshSeed());
  const [nonce, setNonce] = useState(0);
  const [doneSeed, setDoneSeed] = useState<number | null>(null);
  const [col, setCol] = useState<string | null>(null);
  const tallyRef = useRef<HTMLSpanElement>(null);
  const tallyN = useRef<HTMLSpanElement>(null);
  const tallyW = useRef<HTMLSpanElement>(null);
  /** The running tally, written straight to the page each frame (no re-render): the count in scoreboard numerals, the words beside it. */
  const setTally = (n: number, final: boolean): void => {
    if (tallyN.current !== null) tallyN.current.textContent = fmt(n);
    if (tallyW.current !== null) tallyW.current.textContent = ` of ${fmt(N_RUN)} made-up nights ${shownSide}${final ? "" : " so far"}`;
    tallyN.current?.classList.toggle("landing", !final);
  };
  const stateId = `${state.key}|${state.line.toString()}|${String(state.chance)}|${state.side}`;
  const seed = useMemo(() => mixSeed(base.current, nonce, stateId), [nonce, stateId]);
  const done = !animate || doneSeed === seed;
  const result = useMemo(() => runNights({ stored: props.stored, line: state.line, chance: state.chance, side: state.side, seed }), [props.stored, stateId, seed]);
  useEffect(() => {
    setCol(null);
  }, [seed]);
  const refusal = !result.ok ? REFUSAL_WORDS[result.why] : null;
  const run = result.ok ? result.run : null;
  const shownSide = state.side;
  const finalTally = run === null ? 0 : run.k;
  const tallyText = `${fmt(finalTally)} of ${fmt(N_RUN)} made-up nights ${shownSide}${animate && !done ? " so far" : ""}`;
  return (
    <div class="run-body">
      {props.states.length > 1 ? (
        <div class="seg run-states" role="group" aria-label="Which question to run">
          {props.states.map((s) => (
            <button
              key={s.key}
              type="button"
              class="seg-btn"
              aria-pressed={s.key === state.key}
              onClick={() => {
                setPick(s.key);
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      ) : null}
      <p class="run-chance" data-chance={state.chance === null ? "" : state.chance.toFixed(4)}>
        <b>{chanceSentence(state)}</b>
      </p>
      {run === null ? (
        <p class="small run-refusal" role="note">
          {refusal}
        </p>
      ) : (
        <>
          {!analyst && done && twentyDots(props.stored, state.line, state.chance, state.side) !== null ? (
            <div class="run-cut">
              <TwentyDots stored={props.stored} state={state} unit={unit} stat={props.stat} />
            </div>
          ) : (
            <RunCanvas
              run={run}
              unit={unit}
              domain={STAT_AXIS[props.stat]}
              animate={animate}
              onTally={(n) => {
                setTally(n, false);
              }}
              onDone={() => {
                setDoneSeed(seed);
                setTally(finalTally, true);
              }}
              onColumn={setCol}
            />
          )}
          <p class="run-tally num" aria-hidden={animate && !done ? "true" : undefined}>
            <span ref={tallyRef} data-final={finalTally}>
              <span ref={tallyN} class="run-tally-n">{fmt(animate && !done ? 0 : finalTally)}</span>
              <span ref={tallyW} class="run-tally-w">{tallyText.slice(fmt(finalTally).length)}</span>
            </span>
          </p>
          <p class="small muted run-not-record">{NOT_A_RECORD}</p>
          {!analyst && done && twentyDots(props.stored, state.line, state.chance, state.side) === null ? (
            <p class="small muted run-no-cut" role="note">
              {NO_CUT_SAY}
            </p>
          ) : null}
          <p class="sr-only" role="status">
            {done ? `${fmt(finalTally)} of ${fmt(N_RUN)} made-up nights ${shownSide} ${lineText(state.line)}.` : ""}
          </p>
          {analyst ? (
            <p class="small run-col" aria-live="polite">
              {col ?? "Tap a column to see how many of the nights landed on it."}
            </p>
          ) : null}
          <p class="small run-label">{runLabel(state)}</p>
          <p class="small muted run-source">
            The shape comes from {SOURCE_WORDS[run.source]}.{analyst ? ` Seed ${seed.toString()}.` : ""}
          </p>
          {analyst ? <CountTable run={run} unit={unit} /> : null}
        </>
      )}
      <div class="run-ctl">
        {run === null ? null : (
          <button
            type="button"
            class="btn run-again"
            onClick={() => {
              setNonce((n) => n + 1);
            }}
          >
            Run again
          </button>
        )}
        {props.onClose === undefined ? null : (
          <button type="button" class="btn run-close" onClick={props.onClose}>
            Close
          </button>
        )}
      </div>
    </div>
  );
}

/** The folded block: one button until the reader asks. Nothing is loaded or drawn while it is folded. `load` fetches the stored distribution on the first open. */
export function RunBlock(props: {
  stat: Stat;
  states: readonly RunState[];
  /** the stored distribution: given (the what-if lab already holds it) or fetched on the first open */
  stored?: Stored | null;
  load?: () => Promise<Stored | null>;
  startOpen?: boolean;
  seed?: number;
  animate?: boolean;
  children?: ComponentChildren;
}) {
  const analyst = useMode() === "analyst";
  const usable = runnableStates(props.states).filter((s) => s.chance !== null);
  const boundOnly = props.states.length > 0 && runnableStates(props.states).length === 0;
  const [open, setOpen] = useState(props.startOpen ?? false);
  const [loaded, setLoaded] = useState<Stored | null | "loading" | { failed: string }>(props.stored ?? "loading");
  useEffect(() => {
    if (!open || props.stored !== undefined || props.load === undefined || loaded !== "loading") return;
    let live = true;
    props.load().then(
      (s) => {
        if (live) setLoaded(s ?? { failed: NO_TABLE });
      },
      (e: unknown) => {
        if (live) setLoaded({ failed: e instanceof Error && e.message !== "" ? e.message : NO_TABLE });
      },
    );
    return () => {
      live = false;
    };
  }, [open]);
  // A prop with no checked chance has no run: nothing is drawn, not even a button (absent, not an error).
  if (boundOnly) {
    return (
      <p class="small leg-bound" role="note">
        {BOUND_REASON}
      </p>
    );
  }
  if (usable.length === 0) return null;
  const stored = props.stored ?? (typeof loaded === "object" && loaded !== null && !("failed" in loaded) ? loaded : null);
  const failed = typeof loaded === "object" && loaded !== null && "failed" in loaded ? loaded.failed : null;
  return (
    <section class="run panel m-scan-card" aria-label="Run 1,000 nights" data-run={open ? "open" : "folded"}>
      <div class="run-head">
        {open ? <h3 class="run-h m-type">Run 1,000 nights</h3> : null}
        {open ? null : (
          <button
            type="button"
            class="btn run-open"
            aria-expanded={false}
            onClick={() => {
              setOpen(true);
            }}
          >
            Run 1,000 nights
          </button>
        )}
      </div>
      {open || !analyst ? null : <p class="small muted">Draw a thousand made-up nights for this prop and watch where they land. They show what the chance means.</p>}
      {open ? (
        failed !== null ? (
          <p class="small" role="note">
            {failed}
          </p>
        ) : stored === null ? (
          <p class="small muted" role="status">
            Loading the stored distribution.
          </p>
        ) : (
          <RunPanel
            stored={stored}
            states={usable}
            stat={props.stat}
            {...(props.seed === undefined ? {} : { seed: props.seed })}
            {...(props.animate === undefined ? {} : { animate: props.animate })}
            onClose={() => {
              setOpen(false);
            }}
          />
        )
      ) : null}
      {props.children}
    </section>
  );
}

export { AXIS_H };
