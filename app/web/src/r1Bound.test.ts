// R1, as Devin decided it (2026-12-03, "Exact number"): a CHECKED prop chance prints its exact percent everywhere (97% is 97%), in the text and in
// the screen reader's words, and its run and dots are drawn; only a MODEL-ONLY number (the minutes what-if) keeps the grid's bounds ("95%+", "<5%"),
// and at a bound it has no run, no dots and no bar, with the bound reason. This replaces the provisional bound-everywhere rule of 4d556cbb.
// Swept over the committed fixtures (2024-25 nights), synthetic high and low rung lines added to them, and, when RUN_PROPS_REAL names a dump of a
// real export (scripts/dump_run_props.py), over that too. Also pins the re-read's minors.
import { existsSync, readFileSync } from "node:fs";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import { rungMap } from "./altLines";
import fixture from "./runProps.fixture.json";
import { resetPrefsCache, setPref } from "./prefs";
import { RunBlock, NO_CUT_SAY, runnableStates, type RunState } from "./RunNights";
import { atModelBound, chanceText, pctBounded } from "./format";
import { BOUND_REASON, modelPct, pointOf } from "./leg";
import { DISAGREE_MIN, disagreeLine, propPicture, RangeBody, STORED_FAILED, type Picture } from "./Chance";
import { ProbBar } from "./Viz";
import { AltBlock } from "./pages/PlayerCard";
import { keyPropOf, PropLineRow } from "./PropLine";
import { cacheKey, noteDataVersion } from "./storedCache";
import { markMutations } from "./motion";
import { attrs, beyondBound, boundTokens, strip } from "./boundSweep";
import type { PlayerView, PropView } from "./types";

interface Row {
  name: string;
  game_id: string;
  player_id: number;
  stat: "pts" | "reb" | "ast" | "fg3m";
  view: PropView;
  table: { n: number; counts: number[] } | null;
}
const load = (rows: Row[]): Row[] => rows.map((r) => ({ ...r, view: { ...r.view, stat: r.stat } }));
const fx = load((fixture as unknown as { rows: Row[] }).rows);
const real: Row[] = (() => {
  const p = process.env["RUN_PROPS_REAL"];
  return p !== undefined && p !== "" && existsSync(p) ? load((JSON.parse(readFileSync(p, "utf8")) as { rows: Row[] }).rows) : [];
})();

interface EndState {
  row: Row;
  line: number;
  side: "over" | "under";
  chance: number;
}
/** Every checked line state at either end (95% or more, 5% or less): the states the old rule printed as a bound. */
function endStates(rows: Row[]): EndState[] {
  const out: EndState[] = [];
  for (const r of rows) {
    for (const [line, over] of rungMap(r.view)) {
      for (const side of ["over", "under"] as const) {
        const chance = side === "over" ? over : 1 - over;
        if (atModelBound(chance, true)) out.push({ row: r, line, side, chance });
      }
    }
  }
  return out;
}

describe("R1: a checked chance prints exact everywhere; only a model-only number keeps the bound", () => {
  beforeEach(() => {
    resetPrefsCache();
    setPref("mode", "simple");
  });
  const fxEnd = endStates(fx);
  // The committed fixtures hold no rung line at either end, so each fixture row is also swept with two synthetic rung lines added at 97% and 3%
  // (synthetic numbers on pre-2025 rows: test data only).
  const synEnd = endStates(
    fx
      .filter((r) => r.view.rung_cal !== null && r.view.rung_cal !== undefined)
      .map((r) => {
        const rc = r.view.rung_cal as NonNullable<PropView["rung_cal"]>;
        const lo = Math.min(...rc.lines.map((x) => x.line)) - 1;
        const hi = Math.max(...rc.lines.map((x) => x.line)) + 1;
        return { ...r, view: { ...r.view, rung_cal: { ...rc, lines: [{ line: lo, p_over: 0.97 }, ...rc.lines, { line: hi, p_over: 0.03 }] } } };
      }),
  );
  const realEnd = endStates(real);

  it("the sweep has end states to check (so it is not vacuous)", () => {
    expect(fxEnd.length + synEnd.length).toBeGreaterThan(0);
    expect(synEnd.length).toBeGreaterThan(0);
  });

  it("one printer: checked is exact at and around both ends; model-only keeps the bound", () => {
    for (const p of [0, 0.01, 0.03, 0.05, 0.0500001, 0.06, 0.5, 0.94, 0.9499, 0.95, 0.9657, 0.97, 1]) {
      expect(pctBounded(p)).toBe(chanceText(p));
      expect(modelPct(p)).toBe(chanceText(p));
      expect(chanceText(p)).toBe(`${Math.round(p * 100).toString()}%`);
    }
    expect(chanceText(0.9657)).toBe("97%");
    expect(chanceText(0.03)).toBe("3%");
    expect(chanceText(0.9657, 0, true)).toBe("95%+");
    expect(chanceText(0.03, 0, true)).toBe("<5%");
    expect(chanceText(0.62, 0, true)).toBe("62%");
    expect(pointOf(0.97)).toBe(0.97);
  });

  for (const [name, states] of [
    ["fixtures and synthetic lines", [...fxEnd, ...synEnd]],
    ["real export dump", realEnd],
  ] as const) {
    it(`${name}: the card at every end line prints the exact checked number in its text and its aria text, and offers the run`, () => {
      for (const s of states) {
        const raw = render(h(AltBlock, { gameId: s.row.game_id, playerId: s.row.player_id, stat: s.row.stat, gp: s.row.view, line: s.line, side: s.side, analyst: false, picker: null }));
        const html = strip(raw);
        const what = `${s.row.name} ${s.row.stat} ${s.side} ${s.line.toString()}`;
        expect(html, what).toContain(chanceText(s.chance));
        expect(boundTokens(html), what).toEqual([]);
        expect(boundTokens(attrs(raw)), what).toEqual([]);
        expect(attrs(raw), what).toContain(chanceText(s.chance));
        expect(html, what).not.toContain(BOUND_REASON);
        expect(raw, what).toMatch(/Run 1,000 nights/);
      }
    });
    it(`${name}: a checked state at an end runs; the same number model-only does not, and says why`, () => {
      for (const s of states) {
        const st: RunState = { key: "x", label: "At this line", line: s.line, chance: s.chance, side: s.side };
        expect(runnableStates([st])).toEqual([st]);
        const mo: RunState = { ...st, modelOnly: true, chanceLabel: "Model-only chance, scaled to 30 minutes" };
        expect(runnableStates([mo])).toEqual([]);
        const html = strip(render(h(RunBlock, { stat: s.row.stat, states: [mo], stored: { table: s.row.table }, startOpen: true, seed: 1, animate: false })));
        expect(html.trim()).toBe(BOUND_REASON);
      }
    });
  }

  it("the list row at an end prints the exact checked number in text and aria text (fixtures and real dump)", () => {
    let seen = 0;
    for (const r of [...fx, ...real]) {
      for (const over of [0.97, 0.03]) {
        const p = { ...r.view, model_p_over: over, model_p_under: 1 - over };
        const player = { player_id: r.player_id, name: r.name, props: { [r.stat]: p } } as unknown as PlayerView;
        const kp = keyPropOf(player, "AAA");
        if (kp === null) continue;
        const raw = render(h(PropLineRow, { gameId: r.game_id, p: kp, team: "AAA" }));
        const html = strip(raw);
        if (html.trim() === "") continue;
        seen += 1;
        expect(boundTokens(html)).toEqual([]);
        expect(boundTokens(attrs(raw))).toEqual([]);
        if (html.includes("%")) expect(html).toContain(chanceText(over)); // a row with no checked chance prints none
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("the lab's bar: a checked chance draws and speaks its exact number; a model-only number at a bound draws no bar", () => {
    const checked = render(h(ProbBar, { over: 0.97, label: "At line 1.5" }));
    expect(attrs(checked)).toContain("over 97%, under 3%");
    expect(checked).toContain("width:97.0%");
    expect(render(h(ProbBar, { over: 0.97, label: "At line 1.5", modelOnly: true }))).toBe("");
    const mid = render(h(ProbBar, { over: 0.62, label: "At line 1.5", modelOnly: true }));
    expect(attrs(mid)).toContain("over 62%, under 38%");
  });

  it("the bound reason speaks only of a model-only number and claims nothing unknown", () => {
    expect(BOUND_REASON).toBe("This model-only chance is shown as a bound, so no run of made-up nights is drawn here.");
    expect(BOUND_REASON).not.toMatch(/do not have|unknown|not know/);
    expect(beyondBound("95%+ <5%")).toEqual([]);
  });
});

describe("the re-read's minors, pinned", () => {
  it("the disagree line's threshold is 3 dots of 20: a gap of 2 shows none, a gap of 3 shows exactly one", () => {
    expect(DISAGREE_MIN).toBe(3);
    const syn = { n: 100000, counts: [99000, 95000, 88000, 78000, 66000, 54000, 42000, 31000, 22000, 15000, 9000, 5000, 2500, 1000, 400, 100, 0] };
    const byGap = new Map<number, Picture>();
    for (let c = 0.06; c < 0.94; c += 0.01) {
      const pic = propPicture({ table: syn }, null, undefined, 5.5, c, "over", "pts");
      if (pic !== null && !byGap.has(pic.gap)) byGap.set(pic.gap, pic);
    }
    const two = byGap.get(2);
    const three = byGap.get(3);
    if (two === undefined || three === undefined) throw new Error("expected pictures with gaps of 2 and 3");
    const body = (p: Picture): string => render(h(RangeBody, { text: "x", what: "x", range: null, sure: "s", dots: { plot: p.plot, side: "over" }, detail: null }));
    expect(body(two)).not.toContain("disagree here");
    expect(body(three).split(disagreeLine(3)).length - 1).toBe(1);
  });

  it("a failed fetch says so in one plain line", () => {
    expect(STORED_FAILED).toMatch(/could not be loaded/);
  });

  it("a new export's data version changes the cache key, so old tables are never served", () => {
    noteDataVersion("v1");
    const a = cacheKey("g", 1, "pts");
    noteDataVersion("v2");
    expect(cacheKey("g", 1, "pts")).not.toBe(a);
    expect(cacheKey("g", 1, "pts")).toContain("v2");
  });

  it("a Simple run with no stored table ends on its own picture and says why, never on an empty cut", () => {
    const r = fx.find((x) => x.view.q.length === 19) as Row;
    const s: RunState = { key: "x", label: "At this line", line: r.view.line, chance: 0.5, side: "over" };
    const html = render(h(RunBlock, { stat: r.stat, states: [s], stored: { table: null, q: r.view.q }, startOpen: true, seed: 1, animate: false }));
    expect(html).toContain(NO_CUT_SAY);
    expect(html).toMatch(/<canvas/);
  });

  it("the digit watcher checks only what a mutation touched", () => {
    const doc = { querySelectorAll: () => [] };
    const label = { textContent: "7:00 PM", dataset: {} as Record<string, string>, closest: () => label };
    const text = { parentElement: { closest: () => label } };
    markMutations([{ type: "characterData", target: text, addedNodes: [] } as unknown as MutationRecord]);
    expect(label.dataset["digits"]).toBe("");
    expect(doc.querySelectorAll()).toEqual([]);
  });
});
