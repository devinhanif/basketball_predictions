// The small popover's state, as a pure function so it can be tested without a browser: a tap or Enter or Space on the
// button toggles it; Escape, a tap outside, and Tab leaving the popover close it. Nothing else changes it.
export type PopEvent = "toggle" | "escape" | "outside" | "focus-left";

export function popNext(open: boolean, ev: PopEvent): boolean {
  switch (ev) {
    case "toggle":
      return !open;
    case "escape":
    case "outside":
    case "focus-left":
      return false;
  }
}
