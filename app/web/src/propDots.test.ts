// UNIT D: every prop draws its own shape, and it re-runs. The 20-dot plot of a prop is built from that prop's own stored numbers (so two players look
// different because they are different), filled dots are round(20 x the chance shown) in every state, a state with no checked chance draws only the
// labelled text, and a changed question re-runs the dots (a short staggered fall, never a slide from the old picture). Fixture props are the
// committed 2024-25 nights; RUN_PROPS_REAL names a dump of a real export (scripts/dump_run_props.py) for the wider sweep.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import { hasChecked, isHalf, rungMap, altReading } from "./altLines";
import { DotPlot, DotRender, dotColumns, STAT_AXIS } from "./combo/DotPlot";
import { rawDotplot } from "./combo/dots";
import { chanceDotplot, dotRanges, pmfFromGrid, runNights, splitDisagrees } from "./propRun";
import { DOTS_RANGE_SAY, DOTS_SAY, detailWithDots, RangeBody } from "./Chance";
import { bandLines } from "./info";
import { shapeBar, CHANGE_SPAN } from "./combo/ScriptBars";
import fixture from "./runProps.fixture.json";
import { resetPrefsCache, setPref } from "./prefs";
import { altView, AltBlock } from "./pages/PlayerCard";
import { Body } from "./Distribution";
import type { Distribution } from "./honesty";
import { Lab } from "./Explore";
import type { CardView, PropView } from "./types";

interface Row {
  stat: "pts" | "reb" | "ast" | "fg3m";
  view: PropView;
  table: { n: number; counts: number[] } | null;
}
const withStat = (r: Row): Row => ({ ...r, view: { ...r.view, stat: r.stat } });
const fx = (fixture as unknown as { rows: Row[] }).rows.map(withStat);
const real: Row[] = (() => {
  const p = process.env["RUN_PROPS_REAL"];
  return p !== undefined && p !== "" && existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as { rows: Row[] }).rows.map(withStat) : [];
})();
const checked = (r: Row): boolean => hasChecked(r.view) && isHalf(r.view.line);
/** A synthetic whole-number table with a grid's shape (n = 100,000), so a synthetic grid can be drawn: every picture is the table's (fix round, M2). */
function tableFromGrid(q: readonly number[]): { n: number; counts: number[] } {
  const p = pmfFromGrid(q)?.p ?? [1];
  const n = 100000;
  const counts: number[] = [];
  for (let k = 1; k < p.length; k++) counts.push(Math.round(n * p.slice(k).reduce((a, b) => a + b, 0)));
  counts.push(0);
  return { n, counts };
}
const G = (q: readonly number[]): { table: { n: number; counts: number[] } } => ({ table: tableFromGrid(q) });
const filledOf = (html: string): number => (html.match(/class="dot on/g) ?? []).length;
const dotsOf = (html: string): number => (html.match(/<circle[^>]*class="dot[ "]/g) ?? []).length;

beforeEach(() => {
  resetPrefsCache();
  setPref("mode", "simple");
});

describe("each prop's picture is its own", () => {
  it("two props with different stored distributions draw different pictures; threes are a few chunky columns, points are wide", () => {
    const pts = fx.find((r) => r.stat === "pts" && (r.view.q[9] ?? 0) > 15) as Row;
    const threes = fx.find((r) => r.stat === "fg3m") as Row;
    const a = chanceDotplot(G(pts.view.q), Math.floor(pts.view.q[9] ?? 0) + 0.5, 0.5, "over");
    const b = chanceDotplot(G(threes.view.q), Math.floor(threes.view.q[9] ?? 0) + 0.5, 0.5, "over");
    if (a === null || b === null) throw new Error("expected plots");
    expect(a.dots).not.toEqual(b.dots);
    const ha = render(h(DotPlot, { plot: a, side: "over" }));
    const hb = render(h(DotPlot, { plot: b, side: "over" }));
    expect(ha).not.toBe(hb);
    const cols = (html: string): number => new Set([...html.matchAll(/cx="([\d.]+)"/g)].map((m) => m[1])).size;
    expect(cols(ha)).toBeGreaterThan(cols(hb));
  });
  it("two players on the same stat with different stored grids draw different pictures", () => {
    const pts = fx.filter((r) => r.stat === "pts" && r.table !== null);
    const shapes = new Set(pts.map((r) => JSON.stringify(chanceDotplot({ table: r.table }, Math.floor(r.view.q[9] ?? 10) + 0.5, 0.5, "over")?.dots)));
    expect(shapes.size).toBeGreaterThan(Math.floor(pts.length / 2));
  });
  it("the whole-number table, where it is stored, gives that prop's own picture too", () => {
    const withTable = fx.find((r) => r.table !== null) as Row;
    const a = chanceDotplot({ table: withTable.table, q: withTable.view.q }, withTable.view.line, withTable.view.model_p_over, "over");
    expect(a).not.toBeNull();
    expect(a?.over).toBe(Math.round(20 * withTable.view.model_p_over));
  });
});

describe("filled dots = round(20 x the chance shown), in every state", () => {
  it("every checked prop draws a plot (none is refused or nudged), over and under, at its book line and at each rung it shows a chance for", () => {
    let plots = 0;
    let sideEmpty = 0;
    for (const r of [...fx, ...real].filter(checked)) {
      const lines: { line: number; over: number }[] = [{ line: r.view.line, over: r.view.model_p_over }];
      for (const [line] of rungMap(r.view)) {
        const rd = altReading(r.view, line);
        if (rd.over !== null) lines.push({ line, over: rd.over });
      }
      for (const { line, over } of lines) {
        for (const side of ["over", "under"] as const) {
          const chance = side === "over" ? over : 1 - over;
          const plot = chanceDotplot({ table: r.table }, line, chance, side);
          if (plot === null) {
            // allowed only where there is no stored table (fix round M2: every picture is the table's), or the table puts nothing on a side the chance needs
            if (r.table === null) continue;
            const ok = runNights({ stored: { table: r.table }, line, chance, side, seed: 1 });
            expect(!ok.ok && ok.why === "no_side", `${r.stat} ${line.toString()} ${side}`).toBe(true);
            expect(line === r.view.line, "never at the book's line").toBe(false);
            sideEmpty++;
            continue;
          }
          plots++;
          const html = render(h(DotPlot, { plot, side }));
          expect(dotsOf(html)).toBe(20);
          expect(filledOf(html)).toBe(Math.round(20 * chance));
          expect(plot.nudged).toBe(false);
        }
      }
    }
    expect(plots).toBeGreaterThan(0);
    if (process.env["DOTS_STATES"]) writeFileSync(process.env["DOTS_STATES"], JSON.stringify({ plots, sideEmpty }));
  });
  it("the player card's picked-line view draws exactly the dots its chance says, and none where it shows no chance", () => {
    const r = fx.find(checked) as Row;
    for (const [line] of rungMap(r.view)) {
      const v = altView(r.view, r.stat, line, "over", "g", 1);
      expect(v.chance).not.toBeNull();
      expect(v.dots).not.toBeNull();
      const plot = v.dots === null || r.table === null ? null : chanceDotplot({ table: r.table }, v.dots.line, v.dots.chance, v.dots.side);
      if (plot !== null && v.chance !== null) expect(plot.over).toBe(Math.round(20 * v.chance));
    }
    // a line with no checked chance: the labelled text only
    const none = altView(r.view, r.stat, 0.5 + Math.floor(r.view.line) + 40, "over");
    expect(none.chance).toBeNull();
    expect(none.dots).toBeNull();
    const html = render(h(AltBlock, { stat: r.stat, gp: r.view, line: 0.5 + Math.floor(r.view.line) + 40, side: "over", analyst: false, picker: null }));
    expect(html).toContain("No checked chance at this line yet");
    expect(html).not.toContain('class="dotplot');
    expect(html).toContain("pc-bands");
  });
  it("a state with no checked chance or a whole-number line has no plot", () => {
    const r = fx.find(checked) as Row;
    expect(chanceDotplot({ table: r.table }, r.view.line, null, "over")).toBeNull();
    expect(chanceDotplot({ table: r.table }, Math.floor(r.view.line), 0.5, "over")).toBeNull();
  });
});

describe("a changed question re-runs the dots", () => {
  const r = fx.find((x) => checked(x) && x.table !== null) as Row;
  const plot = chanceDotplot({ table: r.table }, r.view.line, r.view.model_p_over, "over");
  it("a re-run key remounts the picture and marks it for the fall; no key, no fall", () => {
    if (plot === null) throw new Error("expected a plot");
    const a = render(h(DotRender, { dots: plot.dots, line: plot.line, fill: { from: 10, to: 20 }, caption: "x", rerunKey: "over|23.5|0.4670" }));
    const b = render(h(DotRender, { dots: plot.dots, line: plot.line, fill: { from: 10, to: 20 }, caption: "x" }));
    expect(a).toContain("dp-rerun");
    expect(b).not.toContain("dp-rerun");
    expect(a).toMatch(/style="--c:\d+/);
  });
  it("the fall is short (about 300 ms), staggered by column with a capped delay, under data-motion=full only, and a fall rather than a slide between pictures", () => {
    const css = readFileSync(join(new URL(".", import.meta.url).pathname, "motion.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = css.match(/([^{}]*\.dp-rerun[^{}]*)\{([^{}]*)\}/);
    expect(rule?.[1]).toContain('[data-motion="full"]');
    expect(rule?.[2]).toMatch(/animation: m-fall var\(--m-med\)/);
    expect(rule?.[2]).toMatch(/animation-delay: min\(calc\(var\(--c, 0\) \* \d+ms\), (\d+)ms\)/);
    const cap = Number((rule?.[2] ?? "").match(/, (\d+)ms\)/)?.[1] ?? "999");
    expect(240 + cap).toBeLessThanOrEqual(320);
    expect(css).not.toMatch(/\.dotplot[^{]*\{[^}]*transition/);
  });
});

describe("the one-line page's stored distribution, in Simple, ends on the dots (not the nested bands)", () => {
  const q = [4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 29];
  const d = {
    game_id: "g",
    player_id: 1,
    stat: "pts",
    available: true,
    locked: false,
    lock_text: null,
    model_name: "m",
    version: "v",
    made_at: "2024-11-12T20:00:00Z",
    taus: Array.from({ length: 19 }, (_, i) => (i + 1) / 20),
    q_grid: q,
    mean: 15,
    std: 5,
    support: { q_grid: null, survival: null },
    p_ge_full: { k_from: 1, ...tableFromGrid(q) },
    p_play: { value: 0.97, source: null, detail: null },
    proj_minutes: 30,
    conditional: null,
    kalshi_dnp_note: null,
    missing: [],
  } as unknown as Distribution;
  it("Simple: 20 dots, round(20 x the checked chance) filled, and no fan; Analyst keeps the fan", () => {
    const simple = render(h(Body, { d, line: 15.5, market: false, analyst: false, source: "line_cal", chance: 0.46, side: "over" }));
    expect(dotsOf(simple)).toBe(20);
    expect(filledOf(simple)).toBe(Math.round(20 * 0.46));
    expect(simple).not.toContain('class="fan"');
    setPref("mode", "analyst");
    const an = render(h(Body, { d, line: 15.5, market: false, analyst: true, source: "line_cal", chance: 0.46, side: "over" }));
    expect(an).toContain('class="fan"');
    expect(dotsOf(an)).toBe(0);
  });
  it("with no checked chance in the state, only the labelled text is drawn (no dots)", () => {
    const out = render(h(Body, { d, line: 15.5, market: false, analyst: false, source: "model", chance: null, side: "over" }));
    expect(dotsOf(out)).toBe(0);
    expect(out).toContain("No checked chance at this line yet");
  });
});

describe("the what-if lab draws the 20 dots of the state it is in (Simple); Analyst keeps the bars", () => {
  const card = {
    prop_id: "p",
    game_id: "g",
    player_id: 1,
    player: "Synthetic Star",
    team: "HOM",
    opponent: "AWY",
    home: true,
    stat: "fg3m",
    line: 2.5,
    line_source: "posted",
    over_price: null,
    under_price: null,
    price_book: null,
    book_main_line: 2.5,
    rung_cal: { book: "draftkings", main_line: 2.5, price_at: null, map_version: "rung_cal_map_v1", map_sha8: "116f4480", lines: [{ line: 2.5, p_over: 0.6 }] },
    line_cal: null,
    line_cal_null_reason: null,
    dist: { method: "exact", n: 100, p_ge: [1, 0.95, 0.85, 0.65, 0.35, 0.15, 0.05, 0.004, 0], line_min: 0.5, line_max: 5.5, mean: 2.9 },
    stats: null,
    forecast_stamp: "x",
    model_label: "Synthetic",
    model_source: "fixture",
    tip_utc: "2024-11-12T00:00:00Z",
    minutes: null,
  } as unknown as CardView;
  it("Simple: round(20 x 60%) = 12 of 20 filled and no bars; Analyst: the bars and no dots", () => {
    const simple = render(h(Lab, { card, lens: "base" }));
    expect(dotsOf(simple)).toBe(20);
    expect(filledOf(simple)).toBe(12);
    expect(simple).not.toContain("diststrip");
    setPref("mode", "analyst");
    const an = render(h(Lab, { card, lens: "base" }));
    expect(an).toContain("diststrip");
    expect(dotsOf(an)).toBe(0);
  });
  it("a card with no checked chance draws no dots, only its labelled text", () => {
    const none = { ...card, rung_cal: null, line_cal_null_reason: "no_book_line" } as unknown as CardView;
    expect(dotsOf(render(h(Lab, { card: none, lens: "base" })))).toBe(0);
  });
});

describe("range text on a card never disagrees with its dots", () => {
  // synthetic grid whose own split at 15.5 is about 11 of 20 over; the checked chance says 6 of 20 (more than a dot apart)
  const q = [4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 29];
  const detail = { unit: "pts", statWord: "scoring", q10: 6, q25: 9, q50: 15, q75: 20, q90: 26, mean: 15, sd: 7 };
  it("more than a dot apart: the bands are read off the 20 dots, and the card says so once", () => {
    const plot = chanceDotplot(G(q), 15.5, 0.3, "over");
    if (plot === null) throw new Error("expected a plot");
    expect(splitDisagrees(plot)).toBe(true);
    const r = dotRanges(plot.dots);
    const html = render(h(RangeBody, { text: "30%", what: "x", range: null, sure: "s", dots: { plot, side: "over" }, detail }));
    expect(html).toContain(`${(r?.half[0] ?? -1).toString()}\u2013${(r?.half[1] ?? -1).toString()}`.replace("\\u2013", "\u2013"));
    expect(html).not.toContain("9\u201320");
    expect(html).toContain(DOTS_RANGE_SAY);
    expect((html.match(new RegExp(DOTS_SAY.replace(/[.;']/g, "."), "g")) ?? []).length).toBe(1);
  });
  it("within a dot: the stored bands stay as they are", () => {
    const raw = rawDotplot(q, 15.5, 0.5);
    const plot = chanceDotplot(G(q), 15.5, (raw?.rawOver ?? 10) / 20, "over");
    if (plot === null) throw new Error("expected a plot");
    expect(splitDisagrees(plot)).toBe(false);
    const html = render(h(RangeBody, { text: "50%", what: "x", range: null, sure: "s", dots: { plot, side: "over" }, detail }));
    expect(html).toContain("9\u201320");
    expect(html).not.toContain(DOTS_RANGE_SAY);
    expect(html).toContain(DOTS_SAY);
  });
});

describe("shared axes: players on the same stat share the axis, so a bench player and a star look different", () => {
  it("a low and a high points grid on the shared axis put their dots in different columns of the same width", () => {
    const low = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9, 10, 11, 13];
    const high = low.map((v) => v + 20);
    const a = chanceDotplot(G(low), 4.5, 0.5, "over");
    const b = chanceDotplot(G(high), 24.5, 0.5, "over");
    if (a === null || b === null) throw new Error("expected plots");
    const ra = render(h(DotPlot, { plot: a, side: "over", domain: STAT_AXIS.pts ?? null }));
    const rb = render(h(DotPlot, { plot: b, side: "over", domain: STAT_AXIS.pts ?? null }));
    const vb = (html: string): string => /viewBox="([^"]+)"/.exec(html)?.[1] ?? "";
    expect(vb(ra)).toBe(vb(rb));
    const meanX = (html: string): number => { const xs = [...html.matchAll(/cx="([\d.]+)"/g)].map((m) => Number(m[1])); return xs.reduce((t, x) => t + x, 0) / xs.length; };
    expect(meanX(rb)).toBeGreaterThan(meanX(ra) + 40);
    // threes: a few chunky columns (one whole number per column); points: binned wide
    expect(dotColumns([0, 1, 2], 1.5, STAT_AXIS.fg3m).bin).toBe(1);
    expect(dotColumns([10, 20, 30], 20.5, STAT_AXIS.pts).bin).toBeGreaterThan(1);
  });
});

describe("the four game-shape bars draw each prop's own change", () => {
  it("a shape that moves a prop more draws a longer bar; the bar starts at tonight's mark; past the scale it says so", () => {
    const small = shapeBar(0.55, 0.57);
    const big = shapeBar(0.55, 0.65);
    expect(small.tick).toBe(0.5);
    expect(big.hi - big.lo).toBeGreaterThan(small.hi - small.lo);
    expect(big.hi - big.lo).toBeCloseTo(0.1 / (2 * CHANGE_SPAN), 9);
    // the same change at two different chances draws the same bar (the change, not the level)
    expect(shapeBar(0.2, 0.25).hi).toBeCloseTo(shapeBar(0.7, 0.75).hi, 9);
    expect(shapeBar(0.5, 0.9).clamped).toBe(true);
  });
});

describe.skipIf(real.length === 0)("the real export: every checked prop draws, none moved by hand", () => {
  it("counts before (the old cut from the raw grid) and after (one construction)", () => {
    let n = 0, beforeNone = 0, beforeNudged = 0, afterNone = 0, disagree = 0, textChanged = 0;
    const examples: string[] = [];
    for (const r of real) {
      if (!checked(r) || r.view.line_source !== "posted") continue;
      n++;
      const old = rawDotplot(r.view.q, r.view.line, r.view.model_p_over);
      if (old === null) beforeNone++;
      else if (old.nudged) beforeNudged++;
      const plot = chanceDotplot({ table: r.table }, r.view.line, r.view.model_p_over, "over");
      if (plot === null) { afterNone++; continue; }
      expect(plot.over).toBe(Math.round(20 * r.view.model_p_over));
      expect(plot.nudged).toBe(false);
      if (splitDisagrees(plot)) {
        disagree++;
        const at = (t: number): number | null => r.view.q[r.view.taus.findIndex((x) => Math.abs(x - t) < 1e-9)] ?? null;
        const detail = { unit: r.stat, statWord: r.stat, q10: at(0.1), q25: at(0.25), q50: at(0.5), q75: at(0.75), q90: at(0.9), mean: null, sd: null };
        const before = bandLines(detail).map((l) => `${l.label} ${l.value}`).join("; ");
        const after = bandLines(detailWithDots(detail, plot).detail ?? detail).map((l) => `${l.label} ${l.value}`).join("; ");
        if (before !== after) {
          textChanged++;
          if (examples.length < 3 && (examples.length === 0 || r.stat !== "pts" || examples.every((e) => !e.includes(" pts ")))) examples.push(`${(r as unknown as { name: string }).name} ${r.stat} over ${r.view.line.toString()} (checked ${Math.round(100 * r.view.model_p_over).toString()}%, stored split ${plot.rawOver.toString()} of 20, dots ${plot.over.toString()} of 20): BEFORE ${before} | AFTER ${after}`);
        }
      }
    }
    expect(afterNone).toBe(0);
    const out = process.env["DOTS_COUNTS"];
    if (out) writeFileSync(out, JSON.stringify({ checkedProps: n, beforeNoPicture: beforeNone, beforeNudged, afterNoPicture: afterNone, afterRangeFromDots: disagree, afterRangeTextChanged: textChanged, afterRangeUnchanged: n - disagree, examples }, null, 1));
  });
});

