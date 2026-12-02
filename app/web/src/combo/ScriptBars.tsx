// The four mini square bars of the player card: for one prop, the chance if the game goes each way. A tick marks tonight's chance, the
// bar is the chance in the script (on the same fixed 30% to 70% scale as the combo screen's bar), green where it rises and red where it
// falls, and the percent sits at the end. On first show, and whenever the side or the line changes, each bar slides from the tick to its value
// (Devin, 2026-11-30: script bars slide; restored 2026-12-02 through the motion system, off under reduced motion and the Motion setting). A bar is a
// mark of a quantity, not a picture of outcomes; the percent beside it never slides or counts (it switches). Numbers are the card's own
// (combo/playerCard.ts); nothing here computes a chance.
import { useEffect, useState } from "preact/hooks";
import { motionOn } from "../motion";
import { changeInHundred, changePct, pct } from "../format";
import { BAR_MAX, BAR_MIN } from "./Bar";
import { SCRIPT_NAME } from "./script";
import { SCRIPTS, type ScriptName } from "./types";
import type { ScriptChance } from "./playerCard";

const at = (p: number): number => (Math.min(BAR_MAX, Math.max(BAR_MIN, p)) - BAR_MIN) / (BAR_MAX - BAR_MIN);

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
  const a = at(now);
  const b = shown ? at(script) : a;
  const up = script >= now;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return (
    <span class="mb" role="img" aria-label={props.label}>
      <span class="mb-fill" style={{ width: `${(lo * 100).toFixed(2)}%` }} />
      <span class={`mb-seg ${up ? "up" : "down"}`} style={{ left: `${(lo * 100).toFixed(2)}%`, width: `${((hi - lo) * 100).toFixed(2)}%` }} />
      <span class="mb-tick" style={{ left: `${(a * 100).toFixed(2)}%` }} />
    </span>
  );
}

export function ScriptBars(props: { now: number; byScript: Record<ScriptName, ScriptChance>; analyst: boolean; highlight: string | null; rule?: (s: ScriptName) => string }) {
  return (
    <ul class="mb-list plain" aria-label="If the game goes this way">
      {SCRIPTS.map((s) => {
        const c = props.byScript[s];
        const dir = c.change > 0 ? "more likely" : c.change < 0 ? "less likely" : "unchanged";
        return (
          <li key={s} class={`mb-row${props.highlight === s ? " on" : ""}`}>
            <span class="mb-name">{SCRIPT_NAME[s]}</span>
            <span class="mb-end num">
              <b>{pct(c.p)}</b>
              <span class={`mb-delta ${c.change > 0 ? "up" : c.change < 0 ? "down" : ""}`}>{props.analyst ? changePct(c.change) : changeInHundred(c.change)}</span>
            </span>
            <MiniBar now={props.now} script={c.p} label={`If the game goes ${SCRIPT_NAME[s].toLowerCase()}: ${pct(c.p)}, ${dir} than tonight's ${pct(props.now)}`} />
            {props.analyst && props.rule ? <span class="mb-rule small muted">{props.rule(s)}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
