// The four mini square bars of the player card: for one prop, the chance if the game goes each way. A tick marks tonight's chance, the
// bar is the change from tonight's chance in that script (centred on a tick at tonight's chance, a shared scale), green where it rises and red where it
// falls, and the percent sits at the end. On first show, and whenever the side or the line changes, each bar slides from the tick to its value
// (Devin, 2026-11-30: script bars slide; restored 2026-12-02 through the motion system, off under reduced motion and the Motion setting). A bar is a
// mark of a quantity, not a picture of outcomes; the percent beside it never slides or counts (it switches). Numbers are the card's own
// (combo/playerCard.ts); nothing here computes a chance.
import { useEffect, useState } from "preact/hooks";
import { motionOn } from "../motion";
import { chanceText, changeInHundred, changePct, pct } from "../format";
import { SCRIPT_NAME } from "./script";
import { SCRIPTS, type ScriptName } from "./types";
import type { ScriptChance } from "./playerCard";

/**
 * Each prop's OWN change under a game shape (wave 1, unit D): the bar starts at tonight's chance (the centre mark) and its length is the change, on
 * a scale shared by every prop and player (CHANGE_SPAN either way), so a prop the shape barely moves draws a short bar and one it moves a lot draws a
 * long one. (It used to be a fixed 30% to 70% window of the chance itself, which clamped and looked the same for every player.) Pure, for the tests.
 */
export const CHANGE_SPAN = 0.15;
export function shapeBar(now: number, script: number): { tick: number; lo: number; hi: number; clamped: boolean } {
  const d = script - now;
  const c = Math.max(-CHANGE_SPAN, Math.min(CHANGE_SPAN, d));
  const v = 0.5 + c / (2 * CHANGE_SPAN);
  return { tick: 0.5, lo: Math.min(0.5, v), hi: Math.max(0.5, v), clamped: c !== d };
}

export function MiniBar(props: { now: number; script: number; label: string }) {
  const { now, script } = props;
  // With motion on, the first paint is at the tick and the next frame is the value: the slide (motion.css, "bars slide"). With motion off the
  // value is drawn at once.
  const [shown, setShown] = useState(() => !motionOn());
  useEffect(() => {
    if (shown) return;
    const id = requestAnimationFrame(() => {
      setShown(true);
    });
    return () => {
      cancelAnimationFrame(id);
    };
  }, [shown]);
  const g = shapeBar(now, shown ? script : now);
  const up = script >= now;
  return (
    <span class="mb" role="img" aria-label={props.label} data-lo={g.lo.toFixed(4)} data-hi={g.hi.toFixed(4)}>
      <span class="mb-mid" aria-hidden="true" />
      <span class={`mb-seg ${up ? "up" : "down"}`} style={{ left: `${(g.lo * 100).toFixed(2)}%`, width: `${((g.hi - g.lo) * 100).toFixed(2)}%` }} />
      <span class="mb-tick" style={{ left: `${(g.tick * 100).toFixed(2)}%` }} />
      {g.clamped ? <span class="mb-off" aria-hidden="true">{up ? "\u203a" : "\u2039"}</span> : null}
    </span>
  );
}

export function ScriptBars(props: { now: number; byScript: Record<ScriptName, ScriptChance>; analyst: boolean; highlight: string | null; rule?: (s: ScriptName) => string }) {
  return (
    <>
    {props.analyst ? (
      <p class="small muted mb-key">Each bar starts at tonight&rsquo;s chance (the centre mark); its length is the change if the game goes that way, the full half-width {Math.round(CHANGE_SPAN * 100).toString()} in 100.</p>
    ) : (
      <details class="explain mb-key">
        <summary>How to read the bars</summary>
        <p class="small">Each bar starts at tonight&rsquo;s chance (the centre mark); its length is the change if the game goes that way, the full half-width {Math.round(CHANGE_SPAN * 100).toString()} in 100.</p>
      </details>
    )}
    <ul class="mb-list plain" aria-label="If the game goes this way">
      {SCRIPTS.map((s) => {
        const c = props.byScript[s];
        const dir = c.change > 0 ? "more likely" : c.change < 0 ? "less likely" : "unchanged";
        return (
          <li key={s} class={`mb-row${props.highlight === s ? " on" : ""}`}>
            <span class="mb-name">{SCRIPT_NAME[s]}</span>
            <span class="mb-end num">
              <b>{pct(c.p)}</b>
              <span class={`mb-delta mb-chip ${Math.round(c.change * 100) > 0 ? "up" : Math.round(c.change * 100) < 0 ? "down" : ""}`}>{props.analyst ? changePct(c.change) : changeInHundred(c.change)}</span>
            </span>
            <MiniBar now={props.now} script={c.p} label={`If the game goes ${SCRIPT_NAME[s].toLowerCase()}: ${pct(c.p)}, ${dir} than tonight's ${chanceText(props.now)}`} />
            {props.analyst && props.rule ? <span class="mb-rule small muted">{props.rule(s)}</span> : null}
          </li>
        );
      })}
    </ul>
    </>
  );
}
