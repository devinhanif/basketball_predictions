// THE MOTION SYSTEM, the code half (the look half is motion.css). One place decides whether anything moves; every animation in the app asks
// it, directly (a hook) or through the `data-motion` attribute on the root that motion.css keys on.
//
//   effective motion = off when the phone asks for less motion (prefers-reduced-motion: reduce), else off when the reader chose Off in
//   Settings, else full. A phone that asks for less always wins: the page is complete and correct with no motion at all.
//
// Nothing here draws. Pure functions are tested (motion.test.ts); the hooks are thin.
import { useEffect, useState } from "preact/hooks";

export type Motion = "full" | "off";
export type MotionPref = "system" | "full" | "off";

export const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

/** The three durations (ms) and the stagger. Mirrors the CSS tokens in motion.css (motion.test.ts pins the match). */
export const DUR = { fast: 140, med: 240, slow: 420 } as const;
export const STAGGER_MS = 20;
/** A list never waits longer than STAGGER_CAP steps: the fifth row and the five-hundredth enter together. */
export const STAGGER_CAP = 4;

/** What the root's `data-motion` is, given the reader's choice and the phone's setting. */
export function effectiveMotion(pref: MotionPref, systemReduced: boolean): Motion {
  if (systemReduced) return "off";
  return pref === "off" ? "off" : "full";
}

/** Delay (ms) of item `i` (0-based) in a staggered entrance: capped, so a long list is never slow. */
export function staggerDelay(i: number, step: number = STAGGER_MS, cap: number = STAGGER_CAP): number {
  return Math.min(Math.max(0, i), cap) * step;
}

export function systemReduced(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(REDUCED_QUERY).matches;
}

/** Is motion on right now? Reads the root attribute, so it is exactly what the CSS sees. No attribute (tests, first paint) means off. */
export function motionOn(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset["motion"] === "full";
}

/** Re-renders when the root's data-motion changes (Settings, or the phone's setting). */
export function useMotion(): boolean {
  const [on, setOn] = useState(motionOn);
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const mo = new MutationObserver(() => {
      setOn(motionOn());
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    setOn(motionOn());
    return () => {
      mo.disconnect();
    };
  }, []);
  return on;
}

/** Is the element on screen? (An animation loop pauses when it is not.) With no IntersectionObserver the answer is yes. */
export function useOnScreen(ref: { current: Element | null }): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (el === null || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) setOn(e.isIntersecting);
    });
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, [ref]);
  return on;
}

/** Is the tab visible? (An animation loop pauses when it is not.) */
export function usePageVisible(): boolean {
  const [v, setV] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  useEffect(() => {
    const on = (): void => {
      setV(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", on);
    return () => {
      document.removeEventListener("visibilitychange", on);
    };
  }, []);
  return v;
}

/**
 * THE RAIN: how far along each falling item is. `n` items fall over `totalMs`; item i starts at i / n of the way through (less its own fall
 * time) and falls for `fallMs`. Returns 0 (not yet) to 1 (landed), eased out. Pure: the canvas of the one-prop run and the field of the
 * slip run both ask this, so the rain looks the same in both places.
 */
export function rainAt(elapsedMs: number, i: number, n: number, totalMs: number, fallMs: number): number {
  const start = n <= 1 ? 0 : (i / (n - 1)) * Math.max(0, totalMs - fallMs);
  const t = (elapsedMs - start) / fallMs;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - (1 - t) * (1 - t);
}

/** How many of n items have started falling by `elapsedMs` (used for the running tally: it counts what has landed). */
export function landedCount(elapsedMs: number, n: number, totalMs: number, fallMs: number): number {
  if (elapsedMs >= totalMs) return n;
  if (n <= 1) return elapsedMs >= fallMs ? n : 0;
  const span = Math.max(1e-9, totalMs - fallMs);
  // item i lands at (i / (n - 1)) * span + fallMs
  return Math.max(0, Math.min(n, Math.floor(((elapsedMs - fallMs) / span) * (n - 1)) + 1));
}

/** The View Transitions API, where the browser has it and motion is on; else null (the plain rise-and-fade in motion.css runs instead). */
export function canViewTransition(): boolean {
  return motionOn() && typeof document !== "undefined" && typeof (document as { startViewTransition?: unknown }).startViewTransition === "function";
}

/** Plays the plain screen-enter on the content area once (the fallback when there is no View Transitions API). */
export function playScreenEnter(el: Element | null): void {
  if (el === null || !motionOn()) return;
  el.classList.remove("m-screen");
  (el as HTMLElement).getBoundingClientRect();
  el.classList.add("m-screen");
}

/** The elements the CSS types in letter by letter (motion.css, m-type). */
export const TYPED_SELECTOR = ".kicker, .door-group:not(.inline) .door-group-label, .run-h, .m-type";

/** A label that carries a digit (a date, a tip time, "1,000") is never typed: a half-typed "7:0" would be a wrong number on screen for a moment. */
export function markTypedDigits(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>(TYPED_SELECTOR).forEach((el) => {
    const has = /\d/.test(el.textContent);
    if (has && el.dataset["digits"] === undefined) el.dataset["digits"] = "";
    else if (!has && el.dataset["digits"] !== undefined) delete el.dataset["digits"];
  });
}

/** Marks one typed label (a no-op for anything else). */
function markOne(el: Element | null): void {
  const t = el?.closest<HTMLElement>(TYPED_SELECTOR) ?? null;
  if (t === null) return;
  const has = /\d/.test(t.textContent);
  if (has && t.dataset["digits"] === undefined) t.dataset["digits"] = "";
  else if (!has && t.dataset["digits"] !== undefined) delete t.dataset["digits"];
}

/** The typed labels a batch of mutations touched: added subtrees are searched, changed text only checks its own label. Never a whole-page query
 * per mutation, so a run's tally writing every frame costs one closest() per frame (re-read minor). */
export function markMutations(records: readonly MutationRecord[]): void {
  for (const r of records) {
    if (r.type === "characterData") {
      markOne(r.target.parentElement);
      continue;
    }
    markOne(r.target instanceof Element ? r.target : r.target.parentElement);
    r.addedNodes.forEach((n) => {
      if (n instanceof Element) {
        markOne(n);
        markTypedDigits(n);
      } else markOne(n.parentElement);
    });
  }
}

/** Marks typed labels with digits as they appear (a mutation callback runs before the frame is painted, so no frame shows them half-typed). */
export function watchTypedDigits(): void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
  markTypedDigits(document);
  new MutationObserver(markMutations).observe(document.body, { childList: true, subtree: true, characterData: true });
}
