// The slip builder (Devin, 2026-12-01): search, tap a line chip, same-game and cross-game slips, "+ slip" from a row, remove.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import night from "../../../fixtures/combo/combo_2024-11-12.json";
import { resetPrefsCache, setPref } from "../prefs";
import type { PropView } from "../types";
import { PlusSlip } from "./PlusSlip";
import { BuildTab, candidatesOf } from "./ComboBuild";
import type { Ctx } from "./Bits";
import { searchRank, searchScore, teamWords } from "./buildSearch";
import { evaluateCombo } from "./engine";
import { plusSlipLeg } from "./slipLeg";
import { addLeg, clearSlip, getSlip, removeLeg, setSide, toggleLeg, MAX_SLIP_LEGS } from "./slipStore";
import type { ComboPayload } from "./types";

const P = night as unknown as ComboPayload;
const ctx: Ctx = { payload: P, clock: "2024-11-12T12:00:00Z", teams: new Map() };
const [G1, G2] = [P.games[0], P.games[1]];
if (G1 === undefined || G2 === undefined) throw new Error("fixture has no games");
const all = [...P.games.flatMap((g) => candidatesOf(ctx, g, g, null))];
const named = (n: string) => {
  const c = all.find((x) => x.player.name === n);
  if (c === undefined) throw new Error(`no candidate ${n}`);
  return c;
};

beforeEach(() => {
  clearSlip();
  resetPrefsCache();
  setPref("mode", "simple");
});

describe("search: a player or a team, typed, forgiving", () => {
  const items = all.map((c) => ({ ...c, name: c.player.name, teams: c.searchTeams }));
  it("a partial name, any case, with accents and punctuation ignored", () => {
    expect(searchRank("star 1", items).map((x) => x.name).sort()).toEqual(["Fixture Away Star 1", "Fixture Home Star 1"]);
    expect(searchScore("STAR", { name: "Nikola Jokić", teams: [] })).toBe(0);
    expect(searchScore("joki", { name: "Nikola Jokić", teams: [] })).toBeGreaterThan(0);
    expect(searchScore("o'brien", { name: "OBrien Jr.", teams: [] })).toBeGreaterThan(0);
  });
  it("a team: its abbreviation or its name finds that team's players", () => {
    expect(teamWords("BOS")).toEqual(["Boston Celtics"]);
    const bos = searchRank("celtics", items);
    expect(bos.length).toBeGreaterThan(0);
    expect(bos.every((x) => x.team === "BOS")).toBe(true);
    expect(searchRank("bos", items).map((x) => x.name)).toContain("Fixture Home Star 1");
  });
  it("no result: nothing matches, and the screen says so in plain words with no number", () => {
    expect(searchRank("zzzz", items)).toEqual([]);
    const out = render(h(BuildTab, { ctx, game: G1 }));
    expect(out).toContain('type="search"');
    expect(out).not.toContain("<select");
  });
});

describe("every chip is a line with a checked chance; one player-stat holds one leg", () => {
  it("the fixture's posted lines are chips with their chance; there is no dropdown to pick a stat or a line", () => {
    const star = named("Fixture Home Star 1");
    const pts = star.chips.filter((c) => c.stat === "pts");
    expect(pts.length).toBeGreaterThan(0);
    for (const c of star.chips) {
      expect(c.p).toBeGreaterThan(0);
      expect(c.p).toBeLessThan(1);
    }
    const out = render(h(BuildTab, { ctx, game: G1 }));
    expect(out).toContain("cb-linechip");
    expect(out).toContain("No legs yet");
  });
  it("tapping the same chip twice takes the leg off; another line of the same player-stat swaps", () => {
    const leg = named("Fixture Home Star 1").chips[0]?.leg;
    if (leg === undefined) throw new Error("no chip");
    toggleLeg(leg);
    expect(getSlip()).toHaveLength(1);
    toggleLeg(leg);
    expect(getSlip()).toHaveLength(0);
    addLeg(leg);
    addLeg({ ...leg, line: leg.line + 1 });
    expect(getSlip()).toHaveLength(1);
    expect(getSlip()[0]?.line).toBe(leg.line + 1);
  });
  it("over or under is a toggle on the leg; remove takes it off; the slip stops at eight", () => {
    const leg = named("Fixture Home Star 1").chips[0]?.leg;
    if (leg === undefined) throw new Error("no chip");
    addLeg(leg);
    setSide(leg, "under");
    expect(getSlip()[0]?.side).toBe("under");
    removeLeg(leg);
    expect(getSlip()).toHaveLength(0);
    for (let i = 0; i < MAX_SLIP_LEGS + 2; i++) addLeg({ ...leg, player_id: 1000 + i });
    expect(getSlip()).toHaveLength(MAX_SLIP_LEGS);
  });
});

describe("same-game and cross-game slips are both priced", () => {
  const leg = (name: string, stat: string) => {
    const c = named(name).chips.find((x) => x.stat === stat && x.kind === "posted");
    if (c === undefined) throw new Error(`no chip ${name} ${stat}`);
    return c.leg;
  };
  const byId = Object.fromEntries(P.games.map((g) => [g.game_id, g]));
  it("two legs in one game: the joint chance is the model's, and it differs from the product of the singles", () => {
    const r = evaluateCombo([leg("Fixture Home Star 1", "pts"), leg("Fixture Home Star 1", "reb")], byId, P.shared);
    expect(r.p_joint).toBeGreaterThan(0);
    expect(r.method).not.toBe("product");
    expect(r.p_joint).not.toBeCloseTo(r.p_independent, 4);
  });
  it("legs in different games: independent, so the joint is the product", () => {
    const a = leg("Fixture Home Star 1", "pts");
    const b = leg("Fixture Home Star 2", "pts");
    expect(a.game_id).not.toBe(b.game_id);
    const r = evaluateCombo([a, b], byId, P.shared);
    expect(r.p_joint).toBeCloseTo(r.p_independent, 10);
    expect(r.method).toMatch(/product/);
  });
});

describe("+ slip from a row", () => {
  const prop = (over: Partial<PropView>): PropView =>
    ({ stat: "pts", line: 20.5, line_source: "posted", model_p_over: 0.49, model_p_source: "line_cal", q: [], taus: [], rung_cal: { book: "draftkings", main_line: 20.5, price_at: null, map_version: "v", map_sha8: "x", lines: [{ line: 14.5, p_over: 0.8 }, { line: 19.5, p_over: 0.55 }, { line: 16.5, p_over: 0.7 }, { line: 20.5, p_over: 0.49 }] }, ...over }) as unknown as PropView;
  it("the book's line is a posted over leg; a Kalshi-grid rung is an alt over leg with its checked chance; other lines have none", () => {
    expect(plusSlipLeg("g", 1, prop({}))).toMatchObject({ line: 20.5, side: "over" });
    expect(plusSlipLeg("g", 1, prop({}))?.p_checked).toBeUndefined();
    expect(plusSlipLeg("g", 1, prop({}), 19.5)).toMatchObject({ line: 19.5, p_checked: 0.55 });
    expect(plusSlipLeg("g", 1, prop({}), 16.5)).toBeNull(); // 17+ is not on Kalshi's points ladder
    expect(plusSlipLeg("g", 1, prop({ model_p_source: "model" }))).toBeNull(); // no checked chance: no leg, no button
  });
  it("the button renders only where there is a leg, and adding lands the leg in the slip", () => {
    const p = prop({});
    const out = render(h(PlusSlip, { gameId: "g", playerId: 1, p, name: "Synthetic Star" }));
    expect(out).toContain("+ slip");
    expect(render(h(PlusSlip, { gameId: "g", playerId: 1, p: prop({ model_p_source: "model" }), name: "Synthetic Star" }))).toBe("");
    const leg = plusSlipLeg("g", 1, p);
    if (leg === null) throw new Error("no leg");
    addLeg(leg);
    expect(getSlip()).toHaveLength(1);
    expect(render(h(PlusSlip, { gameId: "g", playerId: 1, p, name: "Synthetic Star" }))).toContain("On slip");
  });
});
