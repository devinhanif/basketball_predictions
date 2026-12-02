// The one-line briefing on Tonight, typed out like a terminal. Plays once per session per text; instant (no typing, no blinking caret)
// under prefers-reduced-motion. The full sentence is always in the heading for screen readers; the typed copy is decoration.
import { useEffect, useState } from "preact/hooks";
import { motionOn } from "./motion";

const played = new Set<string>();

/** True when nothing should move: the app's own motion setting says off (which already follows the phone's reduced-motion setting). */
export function reducedMotion(): boolean {
  return !motionOn();
}

export function Briefing({ text }: { text: string }) {
  const instant = played.has(text) || reducedMotion();
  const [n, setN] = useState(instant ? text.length : 0);
  useEffect(() => {
    if (instant) {
      played.add(text);
      return;
    }
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setN(i);
      if (i >= text.length) {
        window.clearInterval(id);
        played.add(text);
      }
    }, 22);
    return () => {
      window.clearInterval(id);
    };
  }, [text]);
  return (
    <p class="answer keep briefing">
      <span class="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, n)}
        <i class={`caret${n >= text.length ? " idle" : ""}`} />
      </span>
    </p>
  );
}
