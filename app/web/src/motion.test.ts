// The motion system: the decision, the caps, the rain, and the stylesheet's own rules (nothing moves unless the root says so).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DUR, effectiveMotion, landedCount, rainAt, STAGGER_CAP, STAGGER_MS, staggerDelay } from "./motion";
import { DEFAULTS, parseMotion } from "./prefs";

const here = new URL(".", import.meta.url).pathname;
const read = (f: string): string => readFileSync(join(here, f), "utf8");
const css = (f: string): string => read(f).replace(/\/\*[\s\S]*?\*\//g, "");
const allCss = (): string[] => {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name));
      else if (e.name.endsWith(".css")) out.push(join(d, e.name).slice(here.length));
    }
  };
  walk(here);
  return out;
};

describe("effective motion", () => {
  it("a phone that asks for less always wins; otherwise the reader's choice; the default is full", () => {
    expect(effectiveMotion("system", true)).toBe("off");
    expect(effectiveMotion("full", true)).toBe("off");
    expect(effectiveMotion("off", true)).toBe("off");
    expect(effectiveMotion("system", false)).toBe("full");
    expect(effectiveMotion("full", false)).toBe("full");
    expect(effectiveMotion("off", false)).toBe("off");
  });
  it("the stored choice defaults to following the device and ignores junk", () => {
    expect(DEFAULTS.motion).toBe("system");
    expect(parseMotion(null)).toBe("system");
    expect(parseMotion("sparkle")).toBe("system");
    expect(parseMotion("off")).toBe("off");
    expect(parseMotion("full")).toBe("full");
  });
});

describe("stagger", () => {
  it("is capped: the 5th row and the 500th wait the same, and the longest wait keeps content readable inside 150 ms", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(2)).toBe(2 * STAGGER_MS);
    expect(staggerDelay(500)).toBe(STAGGER_CAP * STAGGER_MS);
    expect(staggerDelay(5)).toBe(staggerDelay(500));
    expect(STAGGER_CAP * STAGGER_MS).toBeLessThanOrEqual(150);
  });
});

describe("the rain", () => {
  it("every item starts unfallen and ends landed, in order, and the tally of landed items ends at all of them", () => {
    const n = 1000;
    for (const i of [0, 1, 499, 998, 999]) {
      expect(rainAt(0, i, n, 2000, 400)).toBe(i === 0 ? 0 : 0);
      expect(rainAt(2000, i, n, 2000, 400)).toBe(1);
      expect(rainAt(1000, i, n, 2000, 400)).toBeGreaterThanOrEqual(0);
    }
    expect(rainAt(1500, 0, n, 2000, 400)).toBe(1);
    expect(rainAt(100, 999, n, 2000, 400)).toBe(0);
    expect(landedCount(0, n, 2000, 400)).toBe(0);
    expect(landedCount(2000, n, 2000, 400)).toBe(n);
    expect(landedCount(5000, n, 2000, 400)).toBe(n);
    let last = 0;
    for (let t = 0; t <= 2000; t += 16) {
      const c = landedCount(t, n, 2000, 400);
      expect(c).toBeGreaterThanOrEqual(last);
      expect(c).toBeLessThanOrEqual(n);
      last = c;
    }
  });
  it("an item that has landed has had its whole fall (never counted before it is down)", () => {
    const n = 200;
    for (const t of [500, 900, 1300, 1700]) {
      const landed = landedCount(t, n, 2000, 400);
      for (let i = 0; i < landed; i++) expect(rainAt(t, i, n, 2000, 400)).toBe(1);
    }
  });
});

describe("motion.css", () => {
  const m = css("motion.css");
  it("the tokens match motion.ts", () => {
    expect(m).toContain(`--m-fast: ${DUR.fast.toString()}ms`);
    expect(m).toContain(`--m-med: ${DUR.med.toString()}ms`);
    expect(m).toContain(`--m-slow: ${DUR.slow.toString()}ms`);
    expect(m).toContain(`--m-stagger: ${STAGGER_MS.toString()}ms`);
    expect(m).toContain(`min(var(--i, 0), ${STAGGER_CAP.toString()})`);
  });
  it("Simple is springy with a glow; Analyst is quick, settles without a bounce, and has none", () => {
    expect(m).toMatch(/--m-ease: var\(--m-spring\)/);
    expect(m).toMatch(/:root\[data-mode="analyst"\]\s*\{[^}]*--m-ease: var\(--m-settle\)[^}]*--m-glow: none/);
  });
  it("one rule turns every animation and transition off when the root says off", () => {
    expect(m).toMatch(/:root\[data-motion="off"\] \*,[\s\S]*?animation: none !important;[\s\S]*?transition: none !important/);
  });
  it("every animation or transition rule in motion.css sits under data-motion=full (or is the off rule)", () => {
    const rules = [...m.matchAll(/([^{}@]+)\{([^{}]*)\}/g)];
    for (const r of rules) {
      const sel = (r[1] ?? "").trim();
      const body = r[2] ?? "";
      if (!/(^|\s|;)(animation|transition)[a-z-]*:/.test(body)) continue;
      if (/\bfrom\b|\bto\b|\d+%/.test(sel) && !sel.includes(":root")) continue; // a keyframe step
      expect(sel.includes('[data-motion="full"]') || sel.includes('[data-motion="off"]'), sel).toBe(true);
    }
  });
  it("keyframes move only transform, opacity, clip-path, visibility or a tint (nothing that shifts layout)", () => {
    const frames: { name: string; body: string }[] = [];
    for (const x of m.matchAll(/@keyframes ([\w-]+)\s*\{/g)) {
      let depth = 1;
      let i = x.index + x[0].length;
      const start = i;
      while (depth > 0 && i < m.length) {
        if (m[i] === "{") depth++;
        else if (m[i] === "}") depth--;
        i++;
      }
      frames.push({ name: x[1] ?? "?", body: m.slice(start, i - 1) });
    }
    expect(frames.length).toBeGreaterThanOrEqual(10);
    for (const f of frames) {
      const decls = [...f.body.matchAll(/\{([^{}]*)\}/g)].flatMap((b) => (b[1] ?? "").split(";"));
      for (const d of decls) {
        const p = d.split(":")[0]?.trim() ?? "";
        if (p === "") continue;
        // the ring's draw-in is the one named exception: it moves a stroke offset, never layout (soft orbit, 2026-12-02)
        if (f.name === "m-ring") expect(p, `${f.name}: ${p}`).toBe("stroke-dashoffset");
        else expect(["transform", "opacity", "clip-path", "visibility", "background"], `${f.name}: ${p}`).toContain(p);
      }
    }
  });
  it("only motion.css defines keyframes (two named exceptions: the scroll-driven edge fade and the betting toast)", () => {
    const withFrames = allCss().filter((f) => /@keyframes/.test(css(f)));
    expect(withFrames.sort()).toEqual(["betting/betting.css", "jarvis.css", "motion.css"]);
    expect([...css("jarvis.css").matchAll(/@keyframes ([\w-]+)/g)].map((x) => x[1])).toEqual(["tabs-fade-in", "tabs-fade-out"]);
    expect([...css("betting/betting.css").matchAll(/@keyframes ([\w-]+)/g)].map((x) => x[1])).toEqual(["ph-bet-rise"]);
  });
  it("the screen-enter, scan line and typed label play once: none loops", () => {
    for (const name of ["m-screen", "m-scan", "m-type", "m-rise"]) {
      const uses = [...m.matchAll(new RegExp(`animation: ${name}[^;]*;`, "g"))].map((x) => x[0]);
      for (const u of uses) expect(u).not.toContain("infinite");
    }
    // fix round 2026-12-02: the scan plays once and ends (fills backwards, rests hidden), so nothing is left held after it
    expect(m).toMatch(/animation: m-scan[^;]* 1 backwards/);
  });
  it("is loaded by both entry points", () => {
    expect(read("main.tsx")).toContain('import "./motion.css"');
    expect(read("main.artifact.tsx")).toContain('import "./motion.css"');
  });
  it("bars slide (Devin, 2026-11-30; restored 2026-12-02): the three chance bars carry a width/left transition under data-motion=full, and only they do", () => {
    const rule = m.match(/:root\[data-motion="full"\] :is\(([^)]*)\)\s*\{([^}]*)\}/g)?.find((r) => /width var\(--m-slow\)/.test(r)) ?? "";
    for (const sel of [".probbar i", ".mb-fill", ".mb-seg", ".cb-bar-band", ".cb-bar-now", ".cb-bar-script"]) expect(rule, sel).toContain(sel);
    expect(rule).toMatch(/left var\(--m-slow\)/);
    // no picture of outcomes slides: no width/left/transform transition names a dot, the dot plot or a run
    for (const f of allCss()) {
      for (const r of css(f).matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
        if (!/transition[a-z-]*:/.test(r[2] ?? "")) continue;
        expect(r[1] ?? "", `${f}: a transition on a picture of outcomes`).not.toMatch(/\.dot\b|\.dotplot|\.run-|\.runslip|\.diststrip|\.ds-bar/);
      }
    }
  });
  it("the four game-shape bars start at the tick and slide only with motion on; with it off the value is drawn at once", () => {
    const sb = read("combo/ScriptBars.tsx");
    expect(sb).toMatch(/useState\(\(\) => !motionOn\(\)\)/);
    expect(sb).toMatch(/shapeBar\(now, shown \? script : now\)/);
  });
});
