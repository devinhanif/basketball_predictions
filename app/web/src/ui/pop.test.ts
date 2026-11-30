import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { popNext, type PopEvent } from "./popLogic";

const read = (f: string): string => readFileSync(join(import.meta.dirname, f), "utf8");

describe("the popover opens and closes by keyboard", () => {
  it("Enter or Space on the button is a click, which toggles; Escape, a tap outside and Tab leaving close it", () => {
    expect(popNext(false, "toggle")).toBe(true);
    expect(popNext(true, "toggle")).toBe(false);
    for (const ev of ["escape", "outside", "focus-left"] as PopEvent[]) {
      expect(popNext(true, ev)).toBe(false);
      expect(popNext(false, ev)).toBe(false);
    }
  });
  it("is a real button (not a div), labelled, with aria-expanded and aria-controls, and Escape returns focus to it", () => {
    const src = read("Pop.tsx");
    expect(src).toMatch(/<button\s+type="button"/);
    expect(src).toContain("aria-expanded={open}");
    expect(src).toContain("aria-controls={id}");
    expect(src).toContain("aria-label={props.label}");
    expect(src).toContain('e.key === "Escape"');
    expect(src).toContain("btn.current?.focus()");
    expect(src).toContain('"focusin"');
    expect(src).not.toMatch(/<div[^>]*onClick/);
  });
  it("the button is a 44 px target (chances and the i)", () => {
    const css = readFileSync(join(import.meta.dirname, "..", "uipass.css"), "utf8");
    expect(css).toMatch(/\.pop-btn \{[^}]*min-width: 44px;[^}]*min-height: 44px/);
  });
});
