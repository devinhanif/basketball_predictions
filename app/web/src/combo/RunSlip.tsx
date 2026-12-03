// RUN 1,000 NIGHTS ON THE SLIP (DECISIONS 2026-12-02; UX playbook U4, U6, U9, U10). Beside "Play 20 nights" (which stays exactly as it is): a
// field of 1,000 small cells fills in fast, an all-hit night in the slip colour and a miss neutral, with a running tally that ends exactly at the
// stratified count and the exact joint chance on screen the whole time. Analyst alone adds a thin line of the running share against a flat line at
// the exact chance, with one plain sentence that the wobble is the simulation filling in, not doubt about the chance. No per-leg totals. A fresh
// thousand each run. With no motion the finished field and tally appear at once.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { pct } from "../format";
import { landedCount, rainAt, useMotion, useOnScreen, usePageVisible } from "../motion";
import { useMode } from "../prefs";
import { freshSeed } from "../propRun";
import { mixSeed } from "../RunNights";
import { legKey } from "./Bits";
import { slipSim } from "./nights";
import { playBlocked } from "./PlayNights";
import { SLIP_N, slipRun, type SlipRun } from "./slipRun";
import type { ComboGame, ComboShared, PlayerLeg } from "./types";

export const SLIP_RAIN_MS = 1600;
export const SLIP_FALL_MS = 300;
const fmt = (n: number): string => n.toLocaleString("en-US");

/** "about 4 in 100 nights" for a small chance, "about 6 in 10 nights" for a middling one: a chance said as a frequency first (U1). */
export function slipFrequency(p: number): string {
  const whole = Math.round(p * 100);
  if (whole <= 0) return "fewer than 1 in 100 nights";
  if (whole >= 100) return "nearly every night";
  if (whole < 10) return `about ${whole.toString()} in 100 nights`;
  if (whole > 90) return `about ${whole.toString()} in 100 nights`;
  return `about ${Math.round(whole / 10).toString()} in 10 nights`;
}

export const SLIP_LABEL =
  "The all-hit nights are our joint chance, to the night. The nights are made up from the same model as the number, for nights when every player named plays; they show what the number means and are not extra evidence for it. You get a fresh thousand each run.";
export const WOBBLE_SENTENCE = "The wobble in this line is the simulation filling in, not doubt about the chance: it settles on the exact chance.";

function cssVar(el: Element, name: string, fallback: string): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v === "" ? fallback : v;
}

interface Grid {
  cols: number;
  rows: number;
  cell: number;
  h: number;
}
export function fieldGrid(w: number, n: number = SLIP_N): Grid {
  const cols = Math.min(50, Math.max(20, Math.floor(w / 8)));
  const cell = w / cols;
  const rows = Math.ceil(n / cols);
  return { cols, rows, cell, h: Math.ceil(rows * cell) };
}

function drawField(ctx: CanvasRenderingContext2D, el: HTMLCanvasElement, run: SlipRun, g: Grid, w: number, elapsed: number, dpr: number): void {
  const on = cssVar(el, "--slip-ink", "#ff5fa2");
  const off = cssVar(el, "--muted", "#8a8794");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, g.h);
  const n = run.all.length;
  const s = Math.max(1, g.cell - 1);
  for (const hit of [false, true]) {
    ctx.fillStyle = hit ? on : off;
    for (let i = 0; i < n; i++) {
      if ((run.all[i] === 1) !== hit) continue;
      const p = rainAt(elapsed, i, n, SLIP_RAIN_MS, SLIP_FALL_MS);
      if (p <= 0) continue;
      // a miss is drawn fainter so the all-hit nights are what the eye finds
      ctx.globalAlpha = (hit ? 1 : 0.45) * (p >= 1 ? 1 : p);
      ctx.fillRect((i % g.cols) * g.cell, Math.floor(i / g.cols) * g.cell - (1 - p) * 10, s, s);
    }
  }
  ctx.globalAlpha = 1;
}

const WOBBLE_H = 72;
/** Analyst only: the running share of all-hit nights (thin) against a flat line at the exact chance. */
function drawWobble(ctx: CanvasRenderingContext2D, el: HTMLCanvasElement, run: SlipRun, pJoint: number, w: number, landed: number, dpr: number): void {
  const line = cssVar(el, "--slip-ink", "#ff5fa2");
  const flat = cssVar(el, "--ink", "#888");
  const muted = cssVar(el, "--muted", "#888");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, WOBBLE_H);
  const lo = Math.max(0, pJoint - 0.2);
  const hi = Math.min(1, pJoint + 0.2);
  const y = (v: number): number => 6 + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / Math.max(1e-9, hi - lo)) * (WOBBLE_H - 18);
  const x = (i: number): number => 2 + (i / (run.all.length - 1)) * (w - 4);
  ctx.strokeStyle = flat;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(0, y(pJoint));
  ctx.lineTo(w, y(pJoint));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 4; i < landed; i++) {
    if (i === 4) ctx.moveTo(x(i), y(run.share[i] as number));
    else ctx.lineTo(x(i), y(run.share[i] as number));
  }
  ctx.stroke();
  ctx.fillStyle = muted;
  ctx.font = "500 12px Outfit, 'Avenir Next', system-ui, sans-serif"; // at least 12 px, as in the DOM (review minor 6)
  ctx.textAlign = "left";
  ctx.fillText(`exact ${pct(pJoint)}`, 2, WOBBLE_H - 2);
}

function SlipCanvas(props: { run: SlipRun; pJoint: number; analyst: boolean; animate: boolean; onTally: (n: number) => void; onDone: () => void }) {
  const { run } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLCanvasElement>(null);
  const wob = useRef<HTMLCanvasElement>(null);
  const visible = usePageVisible();
  const onScreen = useOnScreen(wrap);
  const elapsed = useRef(0);
  const [width, setWidth] = useState(0);
  const prefix = useMemo(() => {
    const a = new Int32Array(run.all.length + 1);
    run.all.forEach((v, i) => {
      a[i + 1] = (a[i] as number) + v;
    });
    return a;
  }, [run]);
  useEffect(() => {
    elapsed.current = props.animate ? 0 : SLIP_RAIN_MS;
    props.onTally(props.animate ? 0 : (prefix[run.all.length] as number));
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
  const g = width < 40 ? null : fieldGrid(width);
  useEffect(() => {
    const canvas = field.current;
    if (canvas === null || g === null) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(g.h * dpr);
    const wc = wob.current;
    if (wc !== null) {
      wc.width = Math.round(width * dpr);
      wc.height = Math.round(WOBBLE_H * dpr);
    }
    const ctx = canvas.getContext("2d");
    const wctx = wc === null ? null : wc.getContext("2d");
    if (ctx === null) return;
    const paint = (): void => {
      drawField(ctx, canvas, run, g, width, elapsed.current, dpr);
      if (wctx !== null && wc !== null) drawWobble(wctx, wc, run, props.pJoint, width, landedCount(elapsed.current, run.all.length, SLIP_RAIN_MS, SLIP_FALL_MS), dpr);
    };
    paint();
    const mo = new MutationObserver(paint);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    if (elapsed.current >= SLIP_RAIN_MS) {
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
      elapsed.current = Math.min(SLIP_RAIN_MS, elapsed.current + Math.min(250, now - last));
      last = now;
      paint();
      props.onTally(prefix[landedCount(elapsed.current, run.all.length, SLIP_RAIN_MS, SLIP_FALL_MS)] as number);
      if (elapsed.current >= SLIP_RAIN_MS) {
        props.onTally(prefix[run.all.length] as number);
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
  return (
    <div class="runslip-wrap" ref={wrap}>
      <canvas
        ref={field}
        class="runslip-field"
        style={{ width: "100%", height: `${(g?.h ?? 0).toString()}px` }}
        role="img"
        aria-label={`${fmt(SLIP_N)} made-up nights, one small cell each; a night where every leg hit is in the slip colour.`}
      />
      {props.analyst ? (
        <>
          <canvas ref={wob} class="runslip-wobble" style={{ width: "100%", height: `${WOBBLE_H.toString()}px` }} role="img" aria-label="The running share of all-hit nights against a flat line at the exact chance." />
          <p class="small runslip-wobble-say">{WOBBLE_SENTENCE}</p>
        </>
      ) : null}
    </div>
  );
}

export function RunSlip(props: {
  legs: readonly PlayerLeg[];
  gamesById: Readonly<Record<string, ComboGame>>;
  shared: ComboShared;
  script: string;
  /** the joint chance on screen: exactly this is what the nights are split by */
  pJoint: number | null;
  /** tests only */
  seed?: number;
  startOpen?: boolean;
  animate?: boolean;
}) {
  const analyst = useMode() === "analyst";
  const motion = useMotion();
  const animate = props.animate ?? motion;
  const blocked = playBlocked(props.legs, props.script, props.pJoint);
  const key = props.legs.map(legKey).sort().join("~");
  const [open, setOpen] = useState(props.startOpen ?? false);
  const [nonce, setNonce] = useState(0);
  const base = useRef(props.seed ?? freshSeed());
  const [doneSeed, setDoneSeed] = useState<number | null>(null);
  const tally = useRef<HTMLSpanElement>(null);
  const tallyN = useRef<HTMLSpanElement>(null);
  const tallyW = useRef<HTMLSpanElement>(null);
  /** the count in scoreboard numerals, the words beside it (the same tally as the one-prop run) */
  const setTally = (n: number, final: boolean): void => {
    if (tallyN.current !== null) tallyN.current.textContent = fmt(n);
    if (tallyW.current !== null) tallyW.current.textContent = ` of ${fmt(SLIP_N)} made-up nights with every leg hit${final ? "" : " so far"}`;
    tallyN.current?.classList.toggle("landing", !final);
  };
  const seed = useMemo(() => mixSeed(base.current, nonce, `${key}|${String(props.pJoint)}`), [nonce, key, props.pJoint]);
  // A different slip, or a different joint chance, is a new question: it starts folded (never the old field under a new number).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setOpen(props.startOpen ?? false);
  }, [key, props.pJoint]);
  const run = useMemo<SlipRun | null>(() => {
    if (!open || blocked !== null || props.pJoint === null) return null;
    try {
      return slipRun(slipSim(props.legs, props.gamesById, props.shared), props.legs.length, props.pJoint, seed);
    } catch {
      return null;
    }
  }, [open, key, props.pJoint, blocked, seed]);
  if (blocked !== null) {
    return (
      <div class="runslip runslip-closed">
        <button type="button" class="btn runslip-open" disabled aria-describedby="runslip-why">
          Run 1,000 nights
        </button>
        <span id="runslip-why" class="small muted" role="note">
          {" "}
          {blocked}
        </span>
      </div>
    );
  }
  const p = props.pJoint ?? 0;
  if (!open) {
    return (
      <div class="runslip runslip-closed">
        <button
          type="button"
          class="btn runslip-open"
          onClick={() => {
            setOpen(true);
          }}
        >
          Run 1,000 nights
        </button>
        <span class="small muted"> A thousand made-up nights at once, to see what the number means.</span>
      </div>
    );
  }
  const finalK = run === null ? 0 : run.k;
  const done = !animate || doneSeed === seed;
  return (
    <section class="runslip run panel m-scan-card" aria-label="Run 1,000 nights">
      <h4 class="run-h m-type">Run 1,000 nights</h4>
      <p class="run-chance" data-chance={p.toFixed(4)}>
        <b>
          Our chance that every leg hits, if every player named plays: {slipFrequency(p)} ({pct(p)}).
        </b>
      </p>
      {run === null ? (
        <p class="small run-refusal" role="note">
          These legs could not be run as a thousand nights without contradicting the chance above, so none are shown.
        </p>
      ) : (
        <>
          <SlipCanvas
            run={run}
            pJoint={p}
            analyst={analyst}
            animate={animate}
            onTally={(n) => {
              setTally(n, false);
            }}
            onDone={() => {
              setDoneSeed(seed);
              setTally(finalK, true);
            }}
          />
          <p class="run-tally num">
            <span ref={tally} data-final={finalK}>
              <span ref={tallyN} class="run-tally-n">{fmt(animate && !done ? 0 : finalK)}</span>
              <span ref={tallyW} class="run-tally-w">{` of ${fmt(SLIP_N)} made-up nights with every leg hit${animate && !done ? " so far" : ""}`}</span>
            </span>
          </p>
          <p class="sr-only" role="status">
            {done ? `Every leg hit in ${fmt(finalK)} of ${fmt(SLIP_N)} made-up nights.` : ""}
          </p>
          <p class="small run-label">{SLIP_LABEL}</p>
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
        <button
          type="button"
          class="btn run-close"
          onClick={() => {
            setOpen(false);
          }}
        >
          Close
        </button>
      </div>
    </section>
  );
}
