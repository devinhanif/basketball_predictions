// RUN 1,000 NIGHTS, the screen: the chance in words and the run's final tally agree; the label line is on screen; Simple ends on 20 dots with
// round(20 x chance) filled; Analyst keeps the full histogram and its counts; a prop with no checked chance has no run; nothing prints a raw
// model chance. Rendered to a string with no motion (the end picture), on the committed 2024-25 fixture props.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import fixture from "./runProps.fixture.json";
import { inTenNights, mixSeed, RUN_LABEL, RunBlock, type RunState } from "./RunNights";
import { resetPrefsCache, setPref } from "./prefs";
import { N_RUN, type Stored } from "./propRun";
import night from "../../fixtures/combo/combo_2024-11-12.json";
import { playerCard } from "./combo/playerCard";
import { cardRunStates } from "./pages/PlayerCard";
import type { ComboPayload } from "./combo/types";

interface Row {
  stat: "pts" | "reb" | "ast" | "fg3m";
  view: { line: number; model_p_over: number; model_p_source: string; q: number[] };
  table: { n: number; counts: number[] } | null;
}
const rows = (fixture as unknown as { rows: Row[] }).rows;
const checked = rows.find((r) => r.view.model_p_source === "line_cal") as Row;
const unchecked = rows.find((r) => r.view.model_p_source === "model") as Row;
const stored = (r: Row): Stored => ({ table: r.table, q: r.view.q });
const state = (over: Partial<RunState> = {}): RunState => ({ key: "posted", label: "The posted line", line: checked.view.line, chance: checked.view.model_p_over, side: "over", ...over });

const block = (r: Row, states: RunState[]): string => render(h(RunBlock, { stat: r.stat, states, stored: stored(r), startOpen: true, seed: 5, animate: false }));
beforeEach(() => {
  resetPrefsCache();
  setPref("mode", "simple");
});

describe("the run on screen", () => {
  it("says the chance in words and ends on exactly round(N x chance) nights over", () => {
    const out = block(checked, [state()]);
    const k = Math.round(N_RUN * checked.view.model_p_over);
    expect(out).toContain(`${k.toString()} of 1,000 made-up nights over`);
    expect(out).toContain(inTenNights(checked.view.model_p_over));
    expect(out).toContain(`(${Math.round(checked.view.model_p_over * 100).toString()}%)`);
    expect(out).toContain('data-final="' + k.toString() + '"');
  });
  it("carries the label line: the split is our checked chance (checked states only), the spread is the stored range as made-up nights, a fresh thousand, not extra evidence", () => {
    const out = block(checked, [state()]);
    expect(out).toContain(RUN_LABEL);
    expect(RUN_LABEL).toMatch(/split at the line is our checked chance/);
    // a model-only state (the minutes what-if) is never called checked anywhere in the block (fix round, B2)
    const mo = block(checked, [state({ chanceLabel: "Model-only chance, scaled to 30 minutes", modelOnly: true })]).replace(/<[^>]+>/g, " ");
    expect(mo).not.toMatch(/checked/i);
    expect(mo).toContain("model-only chance, scaled to 30 minutes");
    expect(RUN_LABEL).toMatch(/model's stored range, shown as made-up nights/);
    expect(RUN_LABEL).toMatch(/fresh thousand/);
    expect(RUN_LABEL).toMatch(/not extra evidence/);
  });
  it("says which stored distribution the shape came from", () => {
    expect(block(checked, [state()])).toContain("the stored whole-number table");
    const gridOnly = rows.find((r) => r.table === null && r.view.model_p_source === "model") as Row;
    const out = block(gridOnly, [state({ line: Math.floor(gridOnly.view.q[9] ?? 10) + 0.5, chance: 0.4 })]);
    expect(out).toContain("the stored 19-point range");
  });
  it("Simple ends on the 20-dot plot with round(20 x chance) filled, and no 1,000-dot canvas", () => {
    const out = block(checked, [state()]);
    const filled = (out.match(/class="dot on/g) ?? []).length;
    const all = (out.match(/<circle[^>]*class="dot[ "]/g) ?? []).length;
    expect(filled).toBe(Math.round(20 * checked.view.model_p_over));
    expect(all).toBe(20);
    expect(out).not.toContain("<canvas");
    expect(out).toContain(`in ${Math.round(20 * checked.view.model_p_over).toString()} of 20 nights`);
  });
  it("the under side fills round(20 x the under chance) and the tally counts the under nights", () => {
    const pu = 1 - checked.view.model_p_over;
    const out = block(checked, [state({ chance: pu, side: "under" })]);
    expect((out.match(/class="dot on/g) ?? []).length).toBe(Math.round(20 * pu));
    expect(out).toContain(`${Math.round(N_RUN * pu).toString()} of 1,000 made-up nights under`);
  });
  it("Analyst keeps the full histogram (a canvas), its counts, and the tap-a-column line; no 20-dot plot", () => {
    setPref("mode", "analyst");
    const out = block(checked, [state()]);
    expect(out).toContain("<canvas");
    expect(out).toContain("The counts behind the picture");
    expect(out).toContain("Tap a column to see how many of the nights landed on it.");
    expect(out).not.toContain('class="dot on');
    const total = [...out.matchAll(/<td>([\d,]+)<\/td>/g)].reduce((s, m) => s + Number((m[1] ?? "0").replace(/,/g, "")), 0);
    expect(total).toBe(N_RUN);
  });
  it("a prop with no checked chance has no run: nothing is drawn, not even a button", () => {
    expect(block(unchecked, [state({ chance: null })])).toBe("");
    expect(block(unchecked, [state({ chance: null }), state({ key: "b", chance: null })])).toBe("");
  });
  it("a whole-number line says why there is no run", () => {
    const out = block(checked, [state({ line: 23 })]);
    expect(out).toContain("a whole number, so a night can land exactly on it");
    expect(out).not.toContain("<canvas");
    expect(out).not.toContain("made-up nights over");
  });
  it("another game shape is its own question with its own chance and its own label", () => {
    const states = [state(), state({ key: "blowout", label: "Blowout", chance: 0.31, chanceLabel: "Our chance if the game is a blowout" })];
    const base = render(h(RunBlock, { stat: checked.stat, states, stored: stored(checked), startOpen: true, seed: 5, animate: false }));
    expect(base).toContain("Blowout");
    expect(base).toContain("The posted line");
    // the second state, run on its own: its own chance and its own words
    const second = block(checked, [states[1] as RunState]);
    expect(second).toContain("Our chance if the game is a blowout");
    expect(second).toContain("31%");
    expect(second).toContain(`${Math.round(N_RUN * 0.31).toString()} of 1,000 made-up nights over`);
  });
  it("prints no percentage but the chance on screen (no raw model chance anywhere in the block)", () => {
    for (const mode of ["simple", "analyst"] as const) {
      setPref("mode", mode);
      const out = block(checked, [state()]);
      const text = out.replace(/<[^>]+>/g, " ");
      const shown = new Set([...text.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => m[1]));
      expect([...shown]).toEqual([Math.round(checked.view.model_p_over * 100).toString()]);
    }
  });
  it("a fresh seed for every tap and every question", () => {
    expect(mixSeed(5, 0, "a")).not.toBe(mixSeed(5, 1, "a"));
    expect(mixSeed(5, 0, "a")).not.toBe(mixSeed(5, 0, "b"));
    expect(mixSeed(5, 0, "a")).toBe(mixSeed(5, 0, "a"));
  });
});

describe("the player card's run states", () => {
  const P = night as unknown as ComboPayload;
  const G = P.games[0];
  const star = G?.players.find((p) => p.stats.pts?.main_line != null);
  it("tonight and each of the four game shapes carry exactly the chance the card shows for them, each with its own label; a state with no chance is not offered", () => {
    if (G === undefined || star === undefined) throw new Error("fixture has no player");
    const card = playerCard(G, P.shared, star.player_id);
    const prop = card?.props[0];
    if (prop === undefined) throw new Error("no card prop");
    for (const side of ["over", "under"] as const) {
      const st = cardRunStates(prop, side);
      expect(st.map((s) => s.key)).toEqual(["tonight", "blowout", "close", "shootout", "grind"]);
      expect(st[0]?.chance).toBe(prop.now[side]);
      for (const s of st.slice(1)) {
        expect(s.chance).toBe(prop.script[s.key as "blowout"][side].p);
        expect(s.chanceLabel).toMatch(/^Our chance if the game goes /);
        expect(s.line).toBe(prop.line);
      }
    }
  });
  it("each state's run ends on its own K: round(N x that state's chance)", () => {
    if (G === undefined || star === undefined) throw new Error("fixture has no player");
    const prop = playerCard(G, P.shared, star.player_id)?.props[0];
    if (prop === undefined) throw new Error("no card prop");
    const grid = { q: [10, 12, 14, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 34, 37] };
    for (const s of cardRunStates(prop, "over")) {
      const line = Math.floor(s.line) + 0.5;
      const out = render(h(RunBlock, { stat: "pts", states: [{ ...s, line }], stored: grid, startOpen: true, seed: 1, animate: false }));
      expect(out).toContain(`${Math.round(N_RUN * (s.chance ?? 0)).toString()} of 1,000 made-up nights over`);
    }
  });
});
