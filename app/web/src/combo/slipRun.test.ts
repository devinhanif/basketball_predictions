// RUN 1,000 NIGHTS ON THE SLIP. The count of all-hit nights equals round(1,000 x the joint chance shown), exactly, for the fixture slips; with 20 it
// reproduces "Play 20 nights" night for night; the wobble line is Analyst only; the blocked states are the same as for Play 20 nights; no per-leg
// totals are printed. Fixture: the committed 2024-25 combo night.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import night from "../../../fixtures/combo/combo_2024-11-12.json";
import { evaluateCombo } from "./engine";
import { seedOf, slipSim, twentyNights } from "./nights";
import { legKey } from "./Bits";
import { RunSlip, SLIP_LABEL, WOBBLE_SENTENCE, slipFrequency } from "./RunSlip";
import { SLIP_N, slipRun } from "./slipRun";
import { resetPrefsCache, setPref } from "../prefs";
import type { ComboPayload, PlayerLeg } from "./types";

const P = night as unknown as ComboPayload;
const G = P.games[0];
if (G === undefined) throw new Error("fixture has no game");
const games = { [G.game_id]: G, other: { ...G, game_id: "other" } };
const leg = (player_id: number, stat: string, line: number, side: "over" | "under" = "over", p_checked?: number, game_id = G.game_id): PlayerLeg => ({
  kind: "player",
  game_id,
  player_id,
  stat,
  line,
  side,
  ...(p_checked === undefined ? {} : { p_checked }),
});
const SLIPS: Record<string, PlayerLeg[]> = {
  one: [leg(101, "pts", 24.5)],
  two: [leg(101, "pts", 24.5), leg(103, "pts", 21.5)],
  three: [leg(101, "pts", 24.5), leg(101, "reb", 6.5), leg(103, "ast", 3.5, "under")],
  alt: [leg(101, "pts", 14.5, "over", 0.8143), leg(102, "pts", 6.5, "over", 0.7731)],
  games: [leg(101, "pts", 24.5), leg(103, "pts", 14.5, "over", 0.8, "other")],
  six: [leg(101, "pts", 20.5), leg(101, "reb", 4.5), leg(102, "pts", 5.5), leg(103, "pts", 17.5), leg(103, "reb", 6.5), leg(104, "ast", 1.5)],
};
const joint = (legs: PlayerLeg[]): number => evaluateCombo(legs, games, P.shared).p_joint;
const panel = (legs: PlayerLeg[], over: Partial<Parameters<typeof RunSlip>[0]> = {}): string =>
  render(h(RunSlip, { legs, gamesById: games, shared: P.shared, script: "", pJoint: joint(legs), seed: 4, startOpen: true, animate: false, ...over }));

beforeEach(() => {
  resetPrefsCache();
  setPref("mode", "simple");
});

describe("the thousand nights are split by the joint chance on screen, to the night", () => {
  it("for every fixture slip the all-hit count is round(1,000 x the joint chance), every seed", () => {
    for (const [name, legs] of Object.entries(SLIPS)) {
      const p = joint(legs);
      const sim = slipSim(legs, games, P.shared);
      for (const seed of [1, 2, 3]) {
        const r = slipRun(sim, legs.length, p, seed);
        expect(r, name).not.toBeNull();
        if (r === null) continue;
        expect(r.all.length).toBe(SLIP_N);
        expect(r.k, name).toBe(Math.round(SLIP_N * p));
        expect(r.all.reduce((s, v) => s + v, 0), `${name} seed ${seed.toString()}`).toBe(Math.round(SLIP_N * p));
      }
    }
  });
  it("with 20 nights it is Play 20 nights, night for night (the same method, not a look-alike)", () => {
    for (const [name, legs] of Object.entries(SLIPS)) {
      const p = joint(legs);
      const sim = slipSim(legs, games, P.shared);
      const seed = seedOf([...legs.map(legKey)].sort().join("~"));
      const a = twentyNights(sim, legs.length, p, seed).map((x) => (x.all ? 1 : 0));
      const b = slipRun(sim, legs.length, p, seed, 20);
      expect(b, name).not.toBeNull();
      expect([...(b?.all ?? [])], name).toEqual(a);
    }
  });
  it("a fresh seed gives a different order of nights, and the all-hit count does not move", () => {
    const legs = SLIPS["two"] as PlayerLeg[];
    const sim = slipSim(legs, games, P.shared);
    const a = slipRun(sim, legs.length, joint(legs), 11);
    const b = slipRun(sim, legs.length, joint(legs), 12);
    const c = slipRun(sim, legs.length, joint(legs), 11);
    expect([...(a?.all ?? [])]).not.toEqual([...(b?.all ?? [])]);
    expect([...(a?.all ?? [])]).toEqual([...(c?.all ?? [])]);
    expect(a?.k).toBe(b?.k);
  });
  it("the running share settles on the stratified count", () => {
    const legs = SLIPS["three"] as PlayerLeg[];
    const r = slipRun(slipSim(legs, games, P.shared), legs.length, joint(legs), 5);
    expect(r?.share[SLIP_N - 1]).toBeCloseTo((r?.k ?? -1) / SLIP_N, 6);
  });
  it("refuses an impossible chance rather than a run that contradicts it", () => {
    const legs = SLIPS["one"] as PlayerLeg[];
    const sim = slipSim(legs, games, P.shared);
    expect(slipRun(sim, 1, Number.NaN, 1)).toBeNull();
    expect(slipRun(sim, 1, 1.2, 1)).toBeNull();
    expect(slipRun(sim, 0, 0.5, 1)).toBeNull();
  });
});

describe("the slip run on screen", () => {
  it("states the exact joint chance and ends the tally exactly on K", () => {
    const legs = SLIPS["three"] as PlayerLeg[];
    const p = joint(legs);
    const out = panel(legs);
    expect(out).toContain(`(${Math.round(p * 100).toString()}%)`);
    expect(out).toContain(slipFrequency(p));
    expect(out.replace(/<[^>]+>/g, "")).toContain(`${Math.round(SLIP_N * p).toString()} of 1,000 made-up nights with every leg hit`);
    expect(out).toContain(`data-final="${Math.round(SLIP_N * p).toString()}"`);
    expect(out).toContain(SLIP_LABEL);
  });
  it("the wobble line and its sentence are Analyst only", () => {
    const legs = SLIPS["two"] as PlayerLeg[];
    const simple = panel(legs);
    expect(simple).not.toContain(WOBBLE_SENTENCE);
    expect(simple).not.toContain("runslip-wobble");
    expect(simple).toContain("runslip-field");
    setPref("mode", "analyst");
    const analyst = panel(legs);
    expect(analyst).toContain(WOBBLE_SENTENCE);
    expect(analyst).toContain("runslip-wobble");
    expect(WOBBLE_SENTENCE).toMatch(/not doubt about the chance/);
  });
  it("prints no per-leg totals and no chance but the joint one", () => {
    for (const mode of ["simple", "analyst"] as const) {
      setPref("mode", mode);
      const legs = SLIPS["three"] as PlayerLeg[];
      const text = panel(legs).replace(/<[^>]+>/g, " ");
      const shown = new Set([...text.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => m[1]));
      expect([...shown]).toEqual([Math.round(joint(legs) * 100).toString()]);
      expect(text).not.toMatch(/each leg's chance|leg \d of|per leg/i);
    }
  });
  it("the blocked states are Play 20 nights' own: no legs, a game-script choice, no joint chance", () => {
    const legs = SLIPS["two"] as PlayerLeg[];
    const a = render(h(RunSlip, { legs: [], gamesById: games, shared: P.shared, script: "", pJoint: 0.3 }));
    expect(a).toContain("Add a leg to play nights.");
    expect(a).toContain("disabled");
    const b = render(h(RunSlip, { legs, gamesById: games, shared: P.shared, script: "blowout", pJoint: 0.3 }));
    expect(b).toContain("clear the game-script choice first");
    const c = render(h(RunSlip, { legs, gamesById: games, shared: P.shared, script: "", pJoint: null }));
    expect(c).toContain("no computable joint chance");
    for (const out of [a, b, c]) expect(out).not.toContain("runslip-field");
  });
  it("folded, it is one button and no field", () => {
    const legs = SLIPS["two"] as PlayerLeg[];
    const out = panel(legs, { startOpen: false });
    expect(out).toContain("Run 1,000 nights");
    expect(out).not.toContain("runslip-field");
  });
});
