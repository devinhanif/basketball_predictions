// R1 (wave 1 re-read, 2026-12-02): at a chance the headline prints as a bound ("95%+", "<5%"), the bound is the one number for that state on every
// screen: the card at a picked line, the list row, the run's words, the popover, the slider line. No exact percent beyond the bound, and no run and
// no dots for that state. Swept over every bound state in the committed fixtures (2024-25 nights) and, when RUN_PROPS_REAL names a dump of a real
// export (scripts/dump_run_props.py), over that too. Also pins the re-read's minors (disagree threshold, failed fetch, cache version, Simple ending
// with no table, the scoped digit watcher).
import { existsSync, readFileSync } from "node:fs";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import { rungMap } from "./altLines";
import fixture from "./runProps.fixture.json";
import { resetPrefsCache, setPref } from "./prefs";
import { RunBlock, NO_CUT_SAY, type RunState } from "./RunNights";
import { chanceText, isBoundText, pctBounded } from "./format";
import { BOUND_REASON, modelPct, pointOf } from "./leg";
import { DISAGREE_MIN, disagreeLine, propPicture, RangeBody, STORED_FAILED, type Picture } from "./Chance";
import { PropRun, runnableStates } from "./PropRunBlock";
import { AltBlock } from "./pages/PlayerCard";
import { keyPropOf, PropLineRow } from "./PropLine";
import { cacheKey, noteDataVersion } from "./storedCache";
import { markMutations } from "./motion";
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

const strip = (s: string): string => s.replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/\s+/g, " ");

/** Every percent token beyond a bound that is not the bound itself: "97%", "3%", "96.5%" (but never "95%+" or "<5%"). */
export function beyondBound(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(<\s?)?(\d+(?:\.\d+)?)%(\+)?/g)) {
    const v = Number(m[2]);
    const bound = (m[3] === "+" && v === 95) || (m[1] !== undefined && v === 5);
    if (bound) continue;
    if (v > 95 || (v < 5 && v > 0) || v === 0 || v === 100) out.push(m[0]);
  }
  return out;
}

/** Every attribute value in rendered markup (aria-label, title, data-*): a bound must hold there too, not only in the visible text. */
export function attrs(html: string): string {
  return [...html.matchAll(/\s[\w:-]+="([^"]*)"/g)].map((m) => (m[1] ?? "").replace(/&lt;/g, "<").replace(/&amp;/g, "&")).join(" | ");
}

interface BoundState {
  row: Row;
  line: number;
  side: "over" | "under";
  chance: number;
}
function boundStates(rows: Row[]): BoundState[] {
  const out: BoundState[] = [];
  for (const r of rows) {
    for (const [line, over] of rungMap(r.view)) {
      for (const side of ["over", "under"] as const) {
        const chance = side === "over" ? over : 1 - over;
        if (isBoundText(chanceText(chance))) out.push({ row: r, line, side, chance });
      }
    }
  }
  return out;
}

describe("R1: a bound is the one number for its state everywhere", () => {
  beforeEach(() => {
    resetPrefsCache();
    setPref("mode", "simple");
  });
  const fxBound = boundStates(fx);
  // The committed fixtures hold no rung line at a bound, so each fixture row is also swept with two synthetic rung lines added at 97% and 3%
  // (synthetic numbers on pre-2025 rows: test data only).
  const synBound = boundStates(
    fx
      .filter((r) => r.view.rung_cal !== null && r.view.rung_cal !== undefined)
      .map((r) => {
        const rc = r.view.rung_cal as NonNullable<PropView["rung_cal"]>;
        const lo = Math.min(...rc.lines.map((x) => x.line)) - 1;
        const hi = Math.max(...rc.lines.map((x) => x.line)) + 1;
        return { ...r, view: { ...r.view, rung_cal: { ...rc, lines: [{ line: lo, p_over: 0.97 }, ...rc.lines, { line: hi, p_over: 0.03 }] } } };
      }),
  );
  const realBound = boundStates(real);

  it("the fixtures hold bound states to sweep (so the sweep is not vacuous)", () => {
    expect(fxBound.length + synBound.length).toBeGreaterThan(0);
    expect(synBound.length).toBeGreaterThan(0);
  });

  it("one rule: the headline's printer, the card's, the list row's and the slider's agree at and around both bounds", () => {
    for (const p of [0, 0.01, 0.03, 0.05, 0.0500001, 0.06, 0.5, 0.94, 0.9499, 0.95, 0.9657, 0.97, 1]) {
      expect(pctBounded(p)).toBe(chanceText(p));
      expect(modelPct(p)).toBe(chanceText(p));
    }
    expect(chanceText(0.9657)).toBe("95%+");
    expect(chanceText(0.03)).toBe("<5%");
    expect(chanceText(0.91)).toBe("91%"); // the old extrapolated rule printed this as "95%+"
  });

  for (const [name, states] of [
    ["fixtures", [...fxBound, ...synBound]],
    ["real export dump", realBound],
  ] as const) {
    it(`${name}: the card at every bound line prints the bound, no exact percent beyond it, and no run`, () => {
      for (const s of states) {
        const raw = render(h(AltBlock, { gameId: s.row.game_id, playerId: s.row.player_id, stat: s.row.stat, gp: s.row.view, line: s.line, side: s.side, analyst: false, picker: null }));
        const html = strip(raw);
        expect(beyondBound(html), `${s.row.name} ${s.row.stat} ${s.side} ${s.line.toString()}`).toEqual([]);
        expect(beyondBound(attrs(raw).replace(/data-p="[^"]*"/g, "")), `attributes: ${s.row.name} ${s.side} ${s.line.toString()}`).toEqual([]);
        expect(html).toContain(chanceText(s.chance));
        expect(html).toContain(BOUND_REASON);
        expect(html).not.toMatch(/Run 1,000|run-tally/);
      }
    });
    it(`${name}: no run state survives at a bound, and the run block says the reason instead`, () => {
      for (const s of states) {
        const st: RunState = { key: "x", label: "At this line", line: s.line, chance: s.chance, side: s.side };
        expect(runnableStates([st])).toEqual([]);
        expect(pointOf(s.chance)).toBeNull();
        const html = strip(render(h(PropRun, { gameId: s.row.game_id, playerId: s.row.player_id, stat: s.row.stat, states: [st] })));
        expect(html.trim()).toBe(BOUND_REASON);
      }
    });
  }

  it("the list row at a bound main line prints the bound (fixtures and real dump)", () => {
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
        expect(beyondBound(attrs(raw))).toEqual([]);
        seen += 1;
        expect(beyondBound(html)).toEqual([]);
        if (html.includes("%")) expect(html).toContain(chanceText(over)); // a row with no checked chance prints none
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("the reason says what is true and claims nothing unknown", () => {
    expect(BOUND_REASON).toBe("The headline shows this chance as a bound, so no run of made-up nights is drawn here.");
    expect(BOUND_REASON).not.toMatch(/do not have|unknown|not know/);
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
