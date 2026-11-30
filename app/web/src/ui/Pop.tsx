// A small popover on a real <button> (keyboard and screen-reader reachable, a 44 px target). The button toggles a panel that is
// always in the DOM order right after it; Escape closes it and returns focus to the button; a tap outside closes it. Used for
// "tap a chance to see its range" and for the thin "i" that says which model made a number, when, and how sure we are.
import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { popNext } from "./popLogic";

export function Pop(props: { trigger: ComponentChildren; label: string; children: ComponentChildren; kind: "chance" | "info"; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen((o) => popNext(o, "escape"));
        btn.current?.focus();
      }
    };
    const onDown = (e: Event): void => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target)) setOpen((o) => popNext(o, "outside"));
    };
    const onFocus = (e: FocusEvent): void => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target)) setOpen((o) => popNext(o, "focus-left"));
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("focusin", onFocus);
    };
  }, [open]);
  return (
    <span class={`pop pop-${props.kind}`} ref={root}>
      <button
        type="button"
        class={`pop-btn pop-btn-${props.kind}`}
        ref={btn}
        aria-expanded={open}
        aria-controls={id}
        aria-label={props.label}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => popNext(o, "toggle"));
        }}
      >
        {props.trigger}
      </button>
      {open ? (
        <span class={`pop-panel ${props.align === "end" ? "end" : ""}`} id={id} role="group" aria-label={props.label}>
          {props.children}
        </span>
      ) : null}
    </span>
  );
}

/** The thin-line "i". */
export function InfoGlyph() {
  return (
    <svg class="info-glyph" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1" />
      <line x1="8" y1="7" x2="8" y2="11.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
      <circle cx="8" cy="4.8" r="0.8" fill="currentColor" />
    </svg>
  );
}
