// Team-win legs (threshold from the game model's win number), the "if X wins" condition, and the parlay finder (constraints, determinism, difference rule).
import { describe, expect, it } from "vitest";
import night from "../../../fixtures/combo/combo_2024-11-12.json";
import type { Ctx } from "./Bits";
import { candidatesOf } from "./ComboBuild";
import { bivariateRect, conditionalOnWin, evaluateCombo, evaluateGameLegs, evaluateGiven, intervalProb, lineToBounds, normPpf, pWin, survAt } from "./engine";
import { DEFAULT_LEGS, FINDER_SHOWN, PRESET_BAND, finderCandidates, legKey, runFinder, type FinderCand, type FinderInput, type FinderResult } from "./finder";
import type { ComboGame, ComboPayload, PlayerLeg, TeamWinLeg } from "./types";

const P = night as unknown as ComboPayload;
const G1 = P.games[0] as ComboGame;
const shared = P.shared;
const rhoOf = (stat: string): number => (shared.corr.find((r) => r[0] === "own_margin" && r[1] !== r[2] && (r[1] === stat || r[2] === stat))?.[3] as number);
const P_HOME = 0.62;
const homeWin: TeamWinLeg = { kind: "team_win", game_id: G1.game_id, team: G1.home_team, p_home: P_HOME };
const awayWin: TeamWinLeg = { ...homeWin, team: G1.away_team };
const playerOn = (team: number) => G1.players.find((p) => p.team === team && p.stats.pts !== undefined) as (typeof G1.players)[number];
const ptsLeg = (pid: number, g: ComboGame = G1): PlayerLeg => {
  const grid = (g.players.find((p) => p.player_id === pid) as (typeof g.players)[number]).stats.pts as NonNullable<(typeof g.players)[number]["stats"]["pts"]>;
  return { kind: "player", game_id: g.game_id, player_id: pid, stat: "pts", line: grid.main_line as number, side: "over" };
};

describe("team wins: a threshold on the margin latent set from the game model's win number", () => {
  it("home: P(win) is the checked chance exactly, and mu_m and sd_m are not read", () => {
    expect(evaluateGameLegs([homeWin], G1, shared).p_joint).toBeCloseTo(P_HOME, 12);
    const moved: ComboGame = { ...G1, game: { ...G1.game, mu_m: -40, sd_m: 1 } };
    expect(evaluateGameLegs([homeWin], moved, shared).p_joint).toBeCloseTo(P_HOME, 12);
    expect(pWin(homeWin, G1)).toBe(P_HOME);
  });
  it("away: the sign is handled, P(away wins) = 1 - p_home, and the two events are disjoint and exhaustive", () => {
    expect(evaluateGameLegs([awayWin], G1, shared).p_joint).toBeCloseTo(1 - P_HOME, 12);
    expect(pWin(awayWin, G1)).toBeCloseTo(1 - P_HOME, 12);
    expect(evaluateGameLegs([homeWin, awayWin], G1, shared).p_joint).toBe(0);
  });
  it("a player leg with the win equals the bivariate normal at the latent threshold and the stored own_margin correlation, signed by the player's side", () => {
    for (const [team, sign, win] of [[G1.home_team, 1, homeWin], [G1.away_team, -1, awayWin]] as const) {
      const pl = playerOn(team);
      const leg = ptsLeg(pl.player_id);
      const grid = pl.stats.pts as NonNullable<typeof pl.stats.pts>;
      const [lo] = lineToBounds(leg.line, "over");
      const aLeg = normPpf(1 - survAt(grid, lo));
      const t = normPpf(1 - P_HOME);
      const rho = sign * rhoOf("pts");
      // home wins: z_m > t. away wins: z_m <= t, which is the same box with the margin flipped: -z_m >= -t, correlation -rho
      const expected = win === homeWin ? bivariateRect(t, Infinity, aLeg, Infinity, rho) : bivariateRect(-Infinity, t, aLeg, Infinity, rho);
      const got = evaluateGameLegs([leg, win], G1, shared).p_joint;
      expect(got).toBeCloseTo(expected, 4);
    }
  });
  it("two different win chances for one game, or a win with a margin leg, are refused", () => {
    expect(() => evaluateGameLegs([homeWin, { ...homeWin, p_home: 0.5 }], G1, shared)).toThrow();
    expect(() => evaluateGameLegs([homeWin, { kind: "team_margin", game_id: G1.game_id, team: G1.home_team, gt: 5 }], G1, shared)).toThrow();
    expect(() => evaluateGameLegs([{ ...homeWin, p_home: 1 }], G1, shared)).toThrow();
  });
});

describe("the condition: if X wins", () => {
  const pl = playerOn(G1.home_team);
  const leg = ptsLeg(pl.player_id);
  it("P(leg | win) = P(leg and win) / P(win), and the law of total probability holds across the two outcomes", () => {
    const h = conditionalOnWin([leg], G1, shared, homeWin);
    const a = conditionalOnWin([leg], G1, shared, awayWin);
    const both = evaluateGameLegs([leg, homeWin], G1, shared).p_joint;
    expect(h.p_given_win).toBeCloseTo(both / P_HOME, 12);
    expect(h.p_win).toBe(P_HOME);
    expect(h.legs[0]?.p_given_win).toBeCloseTo(h.p_given_win, 10);
    expect(P_HOME * h.p_given_win + (1 - P_HOME) * a.p_given_win).toBeCloseTo(h.p_joint, 4);
    // his own team winning helps his points (the stored correlation is positive), the other team winning hurts
    expect(h.p_given_win).toBeGreaterThan(h.p_joint);
    expect(a.p_given_win).toBeLessThan(a.p_joint);
  });
  it("legs in other games do not move; the games multiply", () => {
    const g2 = P.games[1] as ComboGame;
    const other = ptsLeg((g2.players.find((p) => p.stats.pts !== undefined) as (typeof g2.players)[number]).player_id, g2);
    const games = { [G1.game_id]: G1, [g2.game_id]: g2 };
    const r = evaluateGiven([leg, other], games, shared, [homeWin]);
    expect(r.legs[1]?.p_given_win).toBeCloseTo(r.legs[1]?.p as number, 12);
    const own = conditionalOnWin([leg], G1, shared, homeWin);
    expect(r.p_given).toBeCloseTo(own.p_given_win * (r.legs[1]?.p as number), 10);
    expect(r.p_joint).toBeCloseTo(evaluateCombo([leg, other], games, shared).p_joint, 10);
  });
});

// ---- an eight-game slate made from the fixture's three games (ids and players shifted), with a win number per game
function slate(nGames: number): { games: Record<string, ComboGame>; cands: FinderCand[]; wins: Record<string, TeamWinLeg> } {
  const games: Record<string, ComboGame> = {};
  const wins: Record<string, TeamWinLeg> = {};
  const ctx: Ctx = { payload: P, clock: "2024-11-12T12:00:00Z", teams: new Map() };
  const cands: FinderCand[] = [];
  for (let i = 0; i < nGames; i++) {
    const src = P.games[i % P.games.length] as ComboGame;
    const g: ComboGame = {
      ...src,
      game_id: `${src.game_id}-c${i.toString()}`,
      players: src.players.map((p) => ({ ...p, player_id: p.player_id + 100000 * (i + 1), stats: { ...p.stats } })),
    };
    games[g.game_id] = g;
    wins[g.game_id] = { kind: "team_win", game_id: g.game_id, team: g.home_team, p_home: 0.4 + 0.05 * i };
    const base = finderCandidates(candidatesOf(ctx, g, g, null));
    cands.push(...base);
    // alt-line rungs: five points (or two) below each posted over, with the chance the engine gives that line
    for (const p of g.players) {
      for (const [st, grid] of Object.entries(p.stats)) {
        const step = st === "pts" ? 5 : 2;
        const ml = grid.main_line;
        if (ml === null || ml - step < 0.5) continue;
        const line = ml - step;
        const [lo, hi] = lineToBounds(line, "over");
        const pr = intervalProb(grid, lo, hi);
        if (pr <= 0 || pr >= 1) continue;
        cands.push({ leg: { kind: "player", game_id: g.game_id, player_id: p.player_id, stat: st, line, side: "over", p_checked: pr }, p: pr, kind: "alt" });
      }
    }
  }
  return { games, cands, wins };
}

const S8 = slate(8);
const base = (over: Partial<FinderInput> = {}): FinderInput => ({
  cands: S8.cands,
  games: S8.games,
  shared,
  beliefs: [],
  nLegs: DEFAULT_LEGS,
  preset: "balanced",
  useAlt: true,
  onlyGames: null,
  mustInclude: null,
  leaveOut: [],
  ...over,
});
const gid0 = Object.keys(S8.games)[0] as string;
const sig = (r: FinderResult): string => JSON.stringify(r.parlays.map((p) => [p.legs.map((l) => legKey(l.leg)), p.p_overall, p.p_if_right, p.score]));

function constraints(inp: FinderInput, r: FinderResult): void {
  const [lo, hi] = PRESET_BAND[inp.preset];
  for (const pz of r.parlays) {
    expect(pz.legs).toHaveLength(inp.nLegs);
    const players = new Map<number, number>();
    const slots = new Set<string>();
    for (const l of pz.legs) {
      expect(l.p).toBeGreaterThanOrEqual(lo);
      expect(l.p).toBeLessThanOrEqual(hi);
      players.set(l.leg.player_id, (players.get(l.leg.player_id) ?? 0) + 1);
      const s = `${l.leg.player_id.toString()}|${l.leg.stat}`;
      expect(slots.has(s)).toBe(false); // no contradictory legs: one leg per player-stat
      slots.add(s);
      if (inp.leaveOut.includes(l.leg.player_id)) throw new Error("left-out player is in a parlay");
      if (!inp.useAlt) expect(l.kind).toBe("posted");
    }
    expect(players.size).toBeGreaterThanOrEqual(2);
    for (const c of players.values()) expect(c).toBeLessThanOrEqual(2);
  }
  const half = Math.floor(inp.nLegs / 2);
  for (let i = 0; i < r.parlays.length; i++) {
    for (let j = i + 1; j < r.parlays.length; j++) {
      const a = new Set((r.parlays[i] as (typeof r.parlays)[number]).legs.map((l) => legKey(l.leg)));
      const shared_ = (r.parlays[j] as (typeof r.parlays)[number]).legs.filter((l) => a.has(legKey(l.leg))).length;
      expect(shared_).toBeLessThanOrEqual(half);
    }
  }
}

describe("the finder", () => {
  it("with a belief: constraints hold, the conditional is shown, results are deterministic and fast on an 8-game slate", () => {
    const inp = base({ beliefs: [S8.wins[gid0] as TeamWinLeg] });
    const t0 = performance.now();
    const r1 = runFinder(inp);
    const ms = performance.now() - t0;
    const r2 = runFinder(inp);
    expect(r1.reason).toBeNull();
    expect(r1.parlays.length).toBeGreaterThan(0);
    expect(r1.parlays.length).toBeLessThanOrEqual(FINDER_SHOWN);
    expect(sig(r1)).toBe(sig(r2));
    constraints(inp, r1);
    for (const pz of r1.parlays) {
      expect(pz.p_if_right).not.toBeNull();
      expect(pz.legs.some((l) => l.leg.game_id === gid0)).toBe(true);
      for (const l of pz.legs) if (l.leg.game_id !== gid0) expect(l.lift).toBe(0);
    }
    expect(ms).toBeLessThan(1000);
  });
  it("with no belief: Overall only, constraints hold, deterministic, and the five differ", () => {
    for (const preset of ["safer", "balanced", "bigger"] as const) {
      for (const nLegs of [2, 3, 4, 6]) {
        const inp = base({ preset, nLegs });
        const r1 = runFinder(inp);
        expect(sig(runFinder(inp))).toBe(sig(r1));
        constraints(inp, r1);
        for (const pz of r1.parlays) expect(pz.p_if_right).toBeNull();
      }
    }
  }, 20000);
  it("alt lines off offers posted lines only; leave out and must include steer", () => {
    const off = base({ useAlt: false });
    const r = runFinder(off);
    constraints(off, r);
    const someone = (r.parlays[0] as (typeof r.parlays)[number]).legs[0] as (typeof r.parlays)[number]["legs"][number];
    const inp = base({ leaveOut: [someone.leg.player_id] });
    constraints(inp, runFinder(inp));
    const must = base({ mustInclude: { player_id: someone.leg.player_id } });
    const rm = runFinder(must);
    constraints(must, rm);
    expect(rm.parlays.length).toBeGreaterThan(0);
    for (const pz of rm.parlays) expect(pz.legs.some((l) => l.leg.player_id === someone.leg.player_id)).toBe(true);
  });
  it("an empty answer says why and returns no parlays (never an error)", () => {
    const r = runFinder(base({ onlyGames: ["nope"], nLegs: 4 }));
    expect(r.parlays).toEqual([]);
    expect(r.reason).not.toBeNull();
  });
  it("never returns an out-of-fit rung: a 4.5-points alt line is refused even when offered", () => {
    const pl = Object.values(S8.games)[0]?.players.find((p) => p.stats.pts !== undefined);
    if (pl === undefined) throw new Error("no player");
    const bad: FinderCand = { leg: { kind: "player", game_id: gid0, player_id: pl.player_id, stat: "pts", line: 4.5, side: "over", p_checked: 0.6 }, p: 0.6, kind: "alt" };
    const r = runFinder(base({ cands: [...S8.cands, bad], nLegs: 2 }));
    for (const pz of r.parlays) for (const l of pz.legs) expect(l.leg.stat === "pts" && l.leg.line === 4.5 && l.kind === "alt").toBe(false);
  });
  it("the band keeps near-certain legs out: no leg above the preset's top", () => {
    const r = runFinder(base({ preset: "balanced" }));
    for (const pz of r.parlays) for (const l of pz.legs) expect(l.p).toBeLessThanOrEqual(0.85);
  });
});

describe("the screens", () => {
  it("the finder tab renders its controls, the honest sentences stay in the code, and no price word is on it with the switch off", async () => {
    const { h } = await import("preact");
    const { render } = await import("preact-render-to-string");
    const { FinderTab } = await import("./ComboFinder");
    const { BEST_OF_MANY_SENTENCE, FINDER_RULE_SENTENCE } = await import("./finder");
    const out = render(h(FinderTab, { ctx: { payload: P, clock: "2024-11-12T12:00:00Z", teams: new Map() } }));
    expect(out).toContain("What fits what I believe?");
    expect(out).toContain("Use alt lines");
    expect(out).toContain("Safer");
    expect(out).toContain("Longer shot");
    expect(out).not.toMatch(/payout/i);
    expect(out).not.toContain("Kalshi ask");
    expect(out).not.toMatch(/stake|\$|payout/i);
    expect(BEST_OF_MANY_SENTENCE).toContain("3 to 5 points too high");
    expect(BEST_OF_MANY_SENTENCE).toContain("were not tested and are likely further off");
    expect(FINDER_RULE_SENTENCE).toContain("share no more than half");
  });
});

describe("M1: the combined-chance card says so when the combining throws", () => {
  it("combineSlip reports the failure and logs it, never returns nothing silently", async () => {
    const { combineSlip, COMBINE_FAILED_SENTENCE } = await import("./ComboBuild");
    const { vi } = await import("vitest");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const leg = { kind: "player", game_id: G1.game_id, player_id: 1, stat: "pts", line: 10.5, side: "over" } as PlayerLeg;
    const r = combineSlip([leg], { [G1.game_id]: G1 }, shared, null, () => {
      throw new Error("boom");
    });
    expect(r).toEqual({ value: null, failed: true });
    expect(spy).toHaveBeenCalled();
    expect(COMBINE_FAILED_SENTENCE).toContain("could not work out");
    spy.mockRestore();
  });
});

// ---------------------------------------------------------------- finder review fixes (adversary 2026-12-01)
describe("B-A: a team win is a what-if condition only; never a leg, never a percent", () => {
  it("no finder result carries anything but player legs, with or without a belief", () => {
    for (const beliefs of [[], [S8.wins[gid0] as TeamWinLeg]]) {
      const r = runFinder(base({ beliefs }));
      expect(r.parlays.length).toBeGreaterThan(0);
      for (const pz of r.parlays) for (const l of pz.legs) expect(l.leg.kind).toBe("player");
    }
  });
  it("the slip store has no team-win leg: no wins state, no way in (the engine keeps its maths and tests)", async () => {
    const store = await import("./slipStore");
    expect(Object.keys(store).sort()).not.toContain("toggleWin");
    for (const k of ["toggleWin", "removeWin", "getWins", "useWins"]) expect(k in store).toBe(false);
    store.clearSlip();
    store.toggleGiven(homeWin);
    expect(store.getSlip()).toEqual([]); // a given condition is not a leg
    store.clearSlip();
  });
  it("the belief chips print the team and no percent, with the game model's number set high", async () => {
    const { h } = await import("preact");
    const { render } = await import("preact-render-to-string");
    const { BeliefChips } = await import("./ComboFinder");
    const w: TeamWinLeg = { ...homeWin, p_home: 0.82 };
    const ctx: Ctx = { payload: P, clock: "2024-11-12T12:00:00Z", teams: new Map([[G1.home_team, "HOM"], [G1.away_team, "AWY"]]) };
    const out = render(h(BeliefChips, { ctx, wins: [w, { ...w, team: G1.away_team }], games: { [G1.game_id]: G1 }, beliefs: [], onToggle: () => undefined }));
    expect(out).toContain("HOM");
    expect(out).toContain("AWY");
    expect(out).not.toMatch(/%|82|18/);
  });
  it("the what-if says where its split point comes from, and 'checked win chance' appears nowhere in the combo screens' words", async () => {
    const { WHATIF_SENTENCE } = await import("./ComboBuild");
    expect(WHATIF_SENTENCE).toContain("game model");
    expect(WHATIF_SENTENCE).toContain("not checked against results the way player lines are");
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    for (const f of ["ComboBuild.tsx", "ComboFinder.tsx", "finder.ts", "slipStore.ts", "useCandidates.ts", "engine.ts", "types.ts"]) {
      expect(readFileSync(join(__dirname, f), "utf8")).not.toMatch(/checked win|checked chance that|checked chance of the team/i);
    }
  });
});

describe("m-E: finder inputs that cannot be right say so", () => {
  it("two beliefs for one game throw", () => {
    expect(() => runFinder(base({ beliefs: [S8.wins[gid0] as TeamWinLeg, { ...(S8.wins[gid0] as TeamWinLeg), team: (S8.games[gid0] as ComboGame).away_team }] }))).toThrow(/two beliefs/);
  });
  it("a belief in a game that is not open names that reason", () => {
    const gone: TeamWinLeg = { kind: "team_win", game_id: "tipped-game", team: 1, p_home: 0.5 };
    const r = runFinder(base({ beliefs: [gone] }));
    expect(r.parlays).toEqual([]);
    expect(r.reason).toMatch(/has tipped or is not on tonight's list/);
  });
});
