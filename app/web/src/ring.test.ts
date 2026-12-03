// The ring (soft orbit, 2026-12-02): its filled share is the stated chance exactly, the text inside is the one prop-chance printer's, whole from
// the first frame, and a bound draws no ring. The draw-in lives in motion.css under data-motion="full" only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { chanceText } from "./format";
import { Ring, RING_C, ringArc } from "./Ring";
import { ChanceTap } from "./Chance";

const css = (f: string): string => readFileSync(join(import.meta.dirname, f), "utf8");

describe("the ring", () => {
  it("fills exactly the stated chance of the circle, for every whole percent from 6 to 94", () => {
    for (let k = 6; k <= 94; k++) {
      const p = k / 100;
      const a = ringArc(p);
      if (a === null) throw new Error(`no arc at ${k.toString()}`);
      expect(a.dash / RING_C).toBeCloseTo(p, 12);
    }
  });
  it("draws nothing for a NaN or a value outside 0..1; a high checked chance draws its exact share (Devin, 2026-12-03)", () => {
    for (const p of [Number.NaN, -0.1, 1.2]) expect(ringArc(p)).toBeNull();
    expect((ringArc(0.97)?.dash ?? 0) / RING_C).toBeCloseTo(0.97, 12);
    expect(render(h(Ring, { p: 0.97, label: "x" }))).toContain(">97%</text>");
  });
  it("prints the chance whole, with the one printer, and says it to a screen reader", () => {
    for (const p of [0.4762, 0.58, 0.0625, 0.9349]) {
      const out = render(h(Ring, { p, label: "Chance of the over" }));
      expect(out).toContain(`>${chanceText(p)}</text>`);
      expect(out).toContain(`aria-label="Chance of the over: ${chanceText(p)}"`);
      // the drawn dash in the markup is the chance's share of the circumference
      const m = /stroke-dasharray="([\d.]+) ([\d.]+)"/.exec(out);
      expect(Number(m?.[1]) / RING_C).toBeCloseTo(p, 4);
    }
  });
  it("a tapped chance in Simple shows the ring with the same number; Analyst keeps the plain number", () => {
    const simple = render(h(ChanceTap, { text: chanceText(0.58), ring: 0.58, what: "x", range: null, sure: "s" }));
    expect(simple).toContain('class="ring');
    expect(simple).toContain(">58%</text>");
    const analyst = render(h(ChanceTap, { text: chanceText(0.58), ring: 0.58, analyst: true, what: "x", range: null, sure: "s" }));
    expect(analyst).not.toContain('class="ring');
    // a high checked chance is a point: the ring draws it, with its exact number
    expect(render(h(ChanceTap, { text: chanceText(0.97), ring: 0.97, what: "x", range: null, sure: "s" }))).toContain(">97%</text>");
    // a bound's words (model-only) never get a ring
    expect(render(h(ChanceTap, { text: "95%+", ring: 0.97, what: "x", range: null, sure: "s" }))).not.toContain('class="ring');
    // a ring whose number would differ from the text is never drawn
    expect(render(h(ChanceTap, { text: "57%", ring: 0.58, what: "x", range: null, sure: "s" }))).not.toContain('class="ring');
  });
  it("draws itself in only when motion is on, and the number never animates", () => {
    const m = css("motion.css");
    expect(m).toMatch(/:root\[data-motion="full"\] \.ring-draw \{[^}]*animation: m-ring/);
    expect(m).not.toMatch(/\.ring-tx[^{]*\{[^}]*animation/);
  });
});
