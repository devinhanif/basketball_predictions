// RUN 1,000 NIGHTS, the pure part. Every prop with a checked chance (the committed fixtures, and a real export when RUN_PROPS_REAL names a
// dump of it, see scripts/dump_run_props.py): the over count is round(N x the chance shown), exactly; outcomes are whole numbers >= 0 and none is
// on the wrong side of the line; the same seed gives the same nights and a new seed different ones; a whole-number line refuses; a prop with no
// checked chance has no run. Fixture data is the committed 2024-25 nights; nothing here reads season 2025 or later.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { altReading, hasChecked, isHalf, rungMap } from "./altLines";
import fixture from "./runProps.fixture.json";
import { firstOver, freshSeed, isHalfLine, N_RUN, pmfFromGrid, pmfFromTable, runNights, twentyDots, type Stored } from "./propRun";
import type { PropView } from "./types";

interface Row {
  game_id: string;
  player_id: number;
  name: string;
  stat: PropView["stat"];
  view: PropView;
  table: { n: number; counts: number[] } | null;
}
const real: Row[] = (() => {
  const p = process.env["RUN_PROPS_REAL"];
  return p !== undefined && p !== "" && existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as { rows: Row[] }).rows.map((r) => ({ ...r, view: { ...r.view, stat: r.stat } })) : [];
})();
const fx = (fixture as unknown as { rows: Row[] }).rows.map((r) => ({ ...r, view: { ...r.view, stat: r.stat } }));
const storedOf = (r: Row): Stored => ({ table: r.table, q: r.view.q });

/** Every (line, chance of the over) a screen shows for this prop: the posted line's checked chance, and each rung inside its fit range. */
function shownChances(r: Row): { line: number; over: number }[] {
  const out: { line: number; over: number }[] = [];
  const v = r.view;
  if (hasChecked(v) && isHalf(v.line)) out.push({ line: v.line, over: v.model_p_over });
  for (const [line] of rungMap(v)) {
    const rd = altReading(v, line);
    if (rd.over !== null && !out.some((x) => x.line === line)) out.push({ line, over: rd.over });
  }
  return out;
}

describe("the stored whole-number chances", () => {
  it("the table gives exact chances that sum to 1 and match P(Y >= k)", () => {
    const pmf = pmfFromTable({ n: 10, counts: [8, 5, 2, 0] });
    expect(pmf?.source).toBe("table");
    expect(pmf?.p.map((x) => Math.round(x * 10))).toEqual([2, 3, 3, 2, 0]);
    expect(pmf?.p.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12);
  });
  it("a table that does not reach its tail, is not falling or is empty is not used", () => {
    expect(pmfFromTable({ n: 100, counts: [90, 50, 20] })).toBeNull();
    expect(pmfFromTable({ n: 100, counts: [10, 50, 0] })).toBeNull();
    expect(pmfFromTable({ n: 0, counts: [0] })).toBeNull();
    expect(pmfFromTable(null)).toBeNull();
  });
  it("the grid gives non-negative whole-number chances that sum to 1; three-pointers are a few chunky columns, points are wide", () => {
    const threes = pmfFromGrid([0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 5]);
    const points = pmfFromGrid([8, 10.2, 12, 13.5, 15, 16.4, 17.8, 19, 20.3, 21.5, 22.9, 24.2, 25.7, 27.3, 29, 31, 33.4, 36, 40]);
    for (const pm of [threes, points]) {
      expect(pm?.source).toBe("grid");
      expect(pm?.p.every((x) => x >= 0)).toBe(true);
      expect(pm?.p.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 10);
    }
    expect(threes?.p.length).toBeLessThan(10);
    expect(points?.p.length).toBeGreaterThan(30);
  });
  it("the grid's own median (21.5, which rounds half up to 22) falls on the edge of 21 and 22", () => {
    const pm = pmfFromGrid([8, 10.2, 12, 13.5, 15, 16.4, 17.8, 19, 20.3, 21.5, 22.9, 24.2, 25.7, 27.3, 29, 31, 33.4, 36, 40]);
    let acc = 0;
    let med = -1;
    (pm?.p ?? []).forEach((x, m) => {
      acc += x;
      if (med < 0 && acc >= 0.5) med = m;
    });
    expect([21, 22]).toContain(med);
  });
  it("a grid that reaches below 0 puts that mass on 0 (a count is never negative)", () => {
    const q = [-3, -2, -1, -0.4, 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9];
    const pm = pmfFromGrid(q);
    expect(pm?.p[0] ?? 0).toBeGreaterThan(0.2);
    expect(pm?.p.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 10);
    const res = runNights({ stored: { q }, line: 2.5, chance: 0.4, side: "over", seed: 2 });
    if (!res.ok) throw new Error("expected a run");
    expect(Math.min(...res.run.outcomes)).toBeGreaterThanOrEqual(0);
  });
  it("a grid that is missing, short, not finite or not rising is refused", () => {
    expect(pmfFromGrid(null)).toBeNull();
    expect(pmfFromGrid([1, 2, 3])).toBeNull();
    expect(pmfFromGrid(Array.from({ length: 19 }, (_, i) => (i === 3 ? Number.NaN : i)))).toBeNull();
    expect(pmfFromGrid(Array.from({ length: 19 }, (_, i) => 19 - i))).toBeNull();
  });
});

describe("the run: the split at the line is the chance on screen, to the night", () => {
  const props = [...fx, ...real.filter((_, i) => i % 3 === 0)]; // every third real prop: the whole export takes minutes and adds no new case
  const withChance = props.filter((r) => shownChances(r).length > 0);
  it("there are props with a checked chance to test (fixtures: at least one; a real export: many)", () => {
    expect(withChance.length).toBeGreaterThanOrEqual(1);
  });
  it("for every prop and every line it shows a chance for, both sides: the over count is round(N x chance) exactly", () => {
    let runs = 0;
    for (const r of withChance) {
      for (const { line, over } of shownChances(r)) {
        for (const side of ["over", "under"] as const) {
          const chance = side === "over" ? over : 1 - over;
          const res = runNights({ stored: storedOf(r), line, chance, side, seed: 7 });
          if (!res.ok) {
            expect(res.why, `${r.name} ${r.stat} ${line.toString()}`).toBe("no_side");
            continue;
          }
          runs++;
          const cut = firstOver(line);
          const n = res.run.outcomes.filter((v) => v >= cut).length;
          expect(res.run.outcomes.length).toBe(N_RUN);
          expect(res.run.k).toBe(Math.round(N_RUN * chance));
          expect(res.run.over).toBe(side === "over" ? Math.round(N_RUN * chance) : N_RUN - Math.round(N_RUN * chance));
          expect(n, `${r.name} ${r.stat} ${line.toString()} ${side}`).toBe(res.run.over);
          expect(res.run.outcomes.length - n).toBe(res.run.under);
          for (const v of res.run.outcomes) {
            expect(Number.isInteger(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(0);
          }
          expect(res.run.counts.reduce((s, c) => s + c, 0)).toBe(N_RUN);
          if (r.table !== null && pmfFromTable(r.table) !== null) expect(res.run.source).toBe("table");
        }
      }
    }
    expect(runs).toBeGreaterThan(0);
  }, 120000);
  it("the grid path (a prop with no whole-number table) holds the same split for every chance from 0 to 1", () => {
    const gridOnly = fx.filter((r) => r.table === null || pmfFromTable(r.table) === null);
    expect(gridOnly.length).toBeGreaterThan(10);
    for (const r of gridOnly) {
      const line = Math.floor(r.view.q[9] ?? 10) + 0.5;
      for (const chance of [0.05, 0.234, 0.5, 0.612, 0.95]) {
        const res = runNights({ stored: storedOf(r), line, chance, side: "over", seed: 3 });
        if (!res.ok) continue;
        expect(res.run.source).toBe("grid");
        expect(res.run.outcomes.filter((v) => v >= firstOver(line)).length).toBe(Math.round(N_RUN * chance));
      }
    }
  });
  it("the same seed gives the same nights; a new seed gives different ones, and the split does not move", () => {
    const r = withChance[0] as Row;
    const { line, over } = shownChances(r)[0] as { line: number; over: number };
    const a = runNights({ stored: storedOf(r), line, chance: over, side: "over", seed: 11 });
    const b = runNights({ stored: storedOf(r), line, chance: over, side: "over", seed: 11 });
    const c = runNights({ stored: storedOf(r), line, chance: over, side: "over", seed: 12 });
    if (!a.ok || !b.ok || !c.ok) throw new Error("expected runs");
    expect([...a.run.outcomes]).toEqual([...b.run.outcomes]);
    expect([...a.run.outcomes]).not.toEqual([...c.run.outcomes]);
    expect(a.run.counts).not.toEqual(c.run.counts);
    expect(a.run.over).toBe(c.run.over);
  });
  it("a fresh seed is drawn each time", () => {
    const s = new Set(Array.from({ length: 20 }, () => freshSeed()));
    expect(s.size).toBeGreaterThan(15);
  });
  it("a whole-number line has a push: no run, with a plain reason", () => {
    const r = withChance[0] as Row;
    const res = runNights({ stored: storedOf(r), line: 24, chance: 0.5, side: "over", seed: 1 });
    expect(res).toEqual({ ok: false, why: "whole_line" });
    expect(isHalfLine(24)).toBe(false);
    expect(isHalfLine(24.5)).toBe(true);
  });
  it("a prop with no checked chance has no run", () => {
    const r = fx.find((x) => !hasChecked(x.view)) as Row;
    expect(runNights({ stored: storedOf(r), line: 10.5, chance: null, side: "over", seed: 1 })).toEqual({ ok: false, why: "no_chance" });
    expect(shownChances(r)).toEqual([]);
  });
  it("no stored distribution, or one with nothing on a side the chance needs, is refused rather than faked", () => {
    expect(runNights({ stored: {}, line: 10.5, chance: 0.5, side: "over", seed: 1 })).toEqual({ ok: false, why: "no_distribution" });
    // every stored night is 3 or fewer: nothing to draw over 10.5
    const low = { table: { n: 10, counts: [8, 5, 2, 0] } };
    expect(runNights({ stored: low, line: 10.5, chance: 0.4, side: "over", seed: 1 })).toEqual({ ok: false, why: "no_side" });
    expect(runNights({ stored: low, line: 10.5, chance: 0, side: "over", seed: 1 }).ok).toBe(true);
  });
  it("nothing below 0, even when the grid's left tail would reach under it", () => {
    const q = [0, 0, 0, 0, 0, 0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3, 3.5, 4];
    const res = runNights({ stored: { q }, line: 0.5, chance: 0.4, side: "over", seed: 5 });
    if (!res.ok) throw new Error("expected a run");
    expect(Math.min(...res.run.outcomes)).toBe(0);
  });
  it("two props with different stored distributions draw different nights", () => {
    const a = fx.find((x) => x.stat === "pts" && x.view.q[9] !== undefined && x.view.q[9] > 15) as Row;
    const b = fx.find((x) => x.stat === "fg3m") as Row;
    const ra = runNights({ stored: storedOf(a), line: Math.floor(a.view.q[9] ?? 0) + 0.5, chance: 0.5, side: "over", seed: 9 });
    const rb = runNights({ stored: storedOf(b), line: Math.floor(b.view.q[9] ?? 0) + 0.5, chance: 0.5, side: "over", seed: 9 });
    if (!ra.ok || !rb.ok) throw new Error("expected runs");
    expect(ra.run.counts.length).toBeGreaterThan(rb.run.counts.length * 2);
  });
});

describe("the 20-dot plot of the same state", () => {
  it("filled dots are round(20 x chance) in every state, on the right side of the line, ascending", () => {
    for (const r of [...fx, ...real].slice(0, 400)) {
      const line = Math.floor(r.view.q[9] ?? 10) + 0.5;
      for (const chance of [0, 0.03, 0.25, 0.5, 0.618, 0.97, 1]) {
        for (const side of ["over", "under"] as const) {
          const d = twentyDots(storedOf(r), line, chance, side);
          if (d === null) continue;
          const cut = firstOver(line);
          expect(d.dots.length).toBe(20);
          expect(d.dots.filter((v) => v >= cut).length).toBe(d.over);
          expect(d.over).toBe(side === "over" ? Math.round(20 * chance) : 20 - Math.round(20 * chance));
          expect([...d.dots].sort((x, y) => x - y)).toEqual(d.dots);
          expect(Math.min(...d.dots)).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
  it("whole lines and missing chances draw no dots", () => {
    const r = fx[0] as Row;
    expect(twentyDots(storedOf(r), 10, 0.5, "over")).toBeNull();
    expect(twentyDots(storedOf(r), 10.5, null, "over")).toBeNull();
  });
});
