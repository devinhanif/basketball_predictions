// The parlay finder (Devin, 2026-12-01): "give me a 4 leg parlay that would hit if I think the Rockets win", across games, at alt lines; or, with no
// belief stated, just generate parlays. Pure (no UI, no I/O); every number is from the combo engine (the Gaussian copula) and the checked chances.
//
// THE RANKING RULE (also stated in plain words on the screen, FINDER_RULE_SENTENCE):
//  1. Candidate legs are the covered lines only (player lines only: a team win is never a leg): each leg's chance on its own must sit in the preset's band (Balanced 40% to 85%), a leg the belief
//     hurts by more than one point is dropped, one leg per player-stat, at most two legs on one player, at least two players, no leg of a
//     player who is left out, and a "must include" player is in every parlay.
//  2. A parlay's score is 2 * TOP - BOTTOM, where TOP is the chance all legs hit if the belief is right (no belief: the overall chance) and BOTTOM
//     is the overall chance (no belief: the chance if the legs were unrelated). So it ranks by the chance, plus a bonus for what the belief (or
//     the legs moving together) adds. With a belief, at least one leg is in a belief game, since otherwise the belief says nothing about it.
//  3. Search: a beam of FINDER_BEAM states per level, extended by every pool leg, ties broken by the legs' text, so the same inputs give the same
//     output. The pool is the best FINDER_POOL_PER_GAME legs of each game by their own chance (when a belief is stated, by the chance if right).
//  4. Of the best FINDER_SHORTLIST, up to five are shown, best first, skipping any that shares more than half its legs (floor(n / 2)) with one
//     already shown, so the five differ.
import { FIT_MIN_LINE } from "../altLines";
import type { Stat } from "../types";
import type { Cand } from "./ComboBuild";
import { conditionalOnWin, evaluateGameLegs, pWin, SCREEN_BIV_N, SCREEN_QMC } from "./engine";
import type { ComboGame, ComboShared, PlayerLeg, TeamWinLeg } from "./types";

export type Preset = "safer" | "balanced" | "bigger";
export const PRESETS: readonly Preset[] = ["safer", "balanced", "bigger"];
export const PRESET_TITLE: Record<Preset, string> = { safer: "Safer", balanced: "Balanced", bigger: "Longer shot" };
/** The band each leg's own chance must sit in. */
export const PRESET_BAND: Record<Preset, readonly [number, number]> = { safer: [0.55, 0.92], balanced: [0.4, 0.85], bigger: [0.25, 0.65] };
export const FINDER_BEAM = 30;
export const FINDER_POOL_PER_GAME = 12;
export const FINDER_SHORTLIST = 60;
export const FINDER_SHOWN = 5;
export const MIN_LEGS = 2;
export const MAX_LEGS = 6;
export const DEFAULT_LEGS = 4;
export const HURT_LIMIT = -0.01;
export const MAX_PER_PLAYER = 2;

export const FINDER_RULE_SENTENCE =
  "Each leg has to sit in the preset's range of chances on its own; parlays are ranked by the chance all legs hit, plus a bonus for how much your belief (or the legs moving together) adds, and the five shown share no more than half their legs.";
export const BEST_OF_MANY_SENTENCE =
  "These parlays were picked as the best of many, so they hit less often than shown. Our test of 2 and 3 leg top picks found them 3 to 5 points too high; longer parlays of high-chance legs were not tested and are likely further off.";

/** One covered line: the leg, and the checked chance of that leg on its own. */
export interface FinderCand {
  leg: PlayerLeg;
  p: number;
  kind: "posted" | "alt";
}

/** The finder's candidates from the slip builder's candidates: each chip over, each posted line also as an under; alt lines are over only. */
export function finderCandidates(cands: readonly Cand[]): FinderCand[] {
  const out: FinderCand[] = [];
  for (const c of cands) {
    for (const chip of c.chips) {
      out.push({ leg: chip.leg, p: chip.p, kind: chip.kind });
      if (chip.kind === "posted") out.push({ leg: { ...chip.leg, side: "under" }, p: 1 - chip.p, kind: "posted" });
    }
  }
  return out;
}

export interface FinderInput {
  cands: readonly FinderCand[];
  games: Readonly<Record<string, ComboGame>>;
  shared: ComboShared;
  /** At most one team per game. A belief is only a what-if condition: the game model's win number sets its split point and is not shown. */
  beliefs: readonly TeamWinLeg[];
  nLegs: number;
  preset: Preset;
  useAlt: boolean;
  /** null: every game offered */
  onlyGames: readonly string[] | null;
  mustInclude: { player_id: number; stat?: string } | null;
  leaveOut: readonly number[];
}

export interface FinderLegOut {
  leg: PlayerLeg;
  kind: "posted" | "alt";
  /** this leg on its own */
  p: number;
  /** this leg given the belief about its game (equal to p for a leg in a game with no belief) */
  p_if_right: number;
  /** p_if_right - p: how much the belief moves this leg, as a fraction (0.03 is 3 points) */
  lift: number;
}

export interface FinderParlay {
  legs: FinderLegOut[];
  /** all legs hit, belief not assumed */
  p_overall: number;
  /** all legs hit if the legs were unrelated */
  p_independent: number;
  /** all legs hit if every belief is right; null when no belief was stated */
  p_if_right: number | null;
  score: number;
  /** the games whose legs move together (more than one leg in the game) */
  together_games: number;
}

export interface FinderResult {
  parlays: FinderParlay[];
  poolSize: number;
  /** plain words when nothing could be built; null otherwise */
  reason: string | null;
}

/** m-D: is the slip exactly this parlay already (so putting it there needs no question)? */
export const slipIsParlay = (slip: readonly PlayerLeg[], legs: readonly PlayerLeg[]): boolean => slip.length === legs.length && legs.every((l) => slip.some((s) => legKey(s) === legKey(l)));

/** m-F: a belief moves a leg by at least half a point, or the screen does not say it does. */
export const MOVES_BELIEF = 0.005;

export const legKey = (l: PlayerLeg): string => `${l.game_id}|${l.player_id.toString()}|${l.stat}|${l.line.toString()}|${l.side}`;
const slot = (l: PlayerLeg): string => `${l.game_id}|${l.player_id.toString()}|${l.stat}`;
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

interface Entry {
  c: FinderCand;
  key: string;
  /** the leg's chance if its game's belief is right */
  pr: number;
}
interface State {
  legs: Entry[];
  key: string;
  score: number;
  overall: number;
  unmet: number;
}

interface GameEval {
  overall: number;
  indep: number;
  cond: number;
}

export function runFinder(inp: FinderInput): FinderResult {
  const n = Math.min(MAX_LEGS, Math.max(MIN_LEGS, Math.trunc(inp.nLegs)));
  const [lo, hi] = PRESET_BAND[inp.preset];
  const seen = new Set<string>();
  for (const b of inp.beliefs) {
    if (seen.has(b.game_id)) throw new Error(`two beliefs for game ${b.game_id}: a game takes one team`);
    seen.add(b.game_id);
  }
  const beliefByGame = new Map(inp.beliefs.map((b) => [b.game_id, b]));
  const hasBelief = beliefByGame.size > 0;
  const only = inp.onlyGames === null || inp.onlyGames.length === 0 ? null : new Set([...inp.onlyGames, ...beliefByGame.keys()]);
  const out = new Set(inp.leaveOut);
  const none = (reason: string): FinderResult => ({ parlays: [], poolSize: 0, reason });

  // ---- the pool
  const winLeg = (gid: string): TeamWinLeg | undefined => beliefByGame.get(gid);
  const pool: Entry[] = [];
  for (const c of inp.cands) {
    const gid = c.leg.game_id;
    const g = inp.games[gid];
    if (g === undefined || (only !== null && !only.has(gid)) || out.has(c.leg.player_id)) continue;
    if (!inp.useAlt && c.kind === "alt") continue;
    if (c.kind === "alt" && c.leg.line < FIT_MIN_LINE[c.leg.stat as Stat]) continue; // B1: below the rung map's fit floor is never offered
    if (!(c.p >= lo && c.p <= hi)) continue;
    let pr = c.p;
    const w = winLeg(gid);
    if (w !== undefined) {
      const both = evaluateGameLegs([c.leg, w], g, inp.shared).p_joint;
      pr = Math.min(1, Math.max(0, both / pWin(w, g)));
      if (pr - c.p < HURT_LIMIT) continue;
    }
    pool.push({ c, key: legKey(c.leg), pr });
  }
  const byGame = new Map<string, Entry[]>();
  for (const e of pool) byGame.set(e.c.leg.game_id, [...(byGame.get(e.c.leg.game_id) ?? []), e]);
  const must = inp.mustInclude;
  const isMust = (e: Entry): boolean => must !== null && e.c.leg.player_id === must.player_id && (must.stat === undefined || e.c.leg.stat === must.stat);
  const capped: Entry[] = [];
  for (const gid of [...byGame.keys()].sort()) {
    const rows = (byGame.get(gid) ?? []).sort((a, b) => b.pr - a.pr || b.c.p - a.c.p || cmp(a.key, b.key));
    capped.push(...rows.slice(0, FINDER_POOL_PER_GAME));
    capped.push(...rows.slice(FINDER_POOL_PER_GAME).filter(isMust)); // a leg you asked for is never cut
  }
  capped.sort((a, b) => cmp(a.key, b.key));
  if (capped.length < n) return { parlays: [], poolSize: capped.length, reason: `Only ${capped.length.toString()} covered line${capped.length === 1 ? "" : "s"} fit this range, so there is no ${n.toString()}-leg parlay. Try a wider preset, more games, or fewer legs.` };
  if (must !== null && !capped.some(isMust)) return none("None of that player's covered lines sits in this range, so no parlay can include him. Try another preset, or clear the must-include.");
  if (hasBelief && !capped.some((e) => beliefByGame.has(e.c.leg.game_id))) {
    const closed = inp.beliefs.filter((b) => inp.games[b.game_id] === undefined);
    return none(closed.length > 0 ? "The game you picked a team in has tipped or is not on tonight's list, so nothing here can depend on your belief. Pick a team in a game that is still open." : "None of the covered lines in your belief's game fits this range, so nothing here depends on your belief. Try a wider preset.");
  }

  // ---- scoring (cached per game and leg set)
  const cache = new Map<string, GameEval>();
  const gameEval = (gid: string, legs: readonly Entry[]): GameEval => {
    const key = `${gid}#${legs.map((l) => l.key).sort().join(";")}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const g = inp.games[gid] as ComboGame;
    const ls = legs.map((l) => l.c.leg);
    const r = evaluateGameLegs(ls, g, inp.shared, null, SCREEN_QMC, SCREEN_BIV_N);
    const w = winLeg(gid);
    let cond = r.p_joint;
    if (w !== undefined) {
      const both = evaluateGameLegs([...ls, w], g, inp.shared, null, SCREEN_QMC, SCREEN_BIV_N).p_joint;
      cond = Math.min(1, both / pWin(w, g));
    }
    const v = { overall: r.p_joint, indep: r.p_independent, cond };
    cache.set(key, v);
    return v;
  };
  const unmetOf = (legs: readonly Entry[]): number => {
    let u = 0;
    if (must !== null && !legs.some(isMust)) u++;
    if (hasBelief && !legs.some((e) => beliefByGame.has(e.c.leg.game_id))) u++;
    if (new Set(legs.map((e) => e.c.leg.player_id)).size < 2) u++;
    return u;
  };
  const makeState = (legs: Entry[]): State => {
    const games = new Map<string, Entry[]>();
    for (const e of legs) games.set(e.c.leg.game_id, [...(games.get(e.c.leg.game_id) ?? []), e]);
    let overall = 1;
    let indep = 1;
    let cond = 1;
    for (const [gid, ls] of games) {
      const v = gameEval(gid, ls);
      overall *= v.overall;
      indep *= v.indep;
      cond *= v.cond;
    }
    const top = hasBelief ? cond : overall;
    const bottom = hasBelief ? overall : indep;
    const sorted = [...legs].sort((a, b) => cmp(a.key, b.key));
    return { legs: sorted, key: sorted.map((e) => e.key).join(";"), score: 2 * top - bottom, overall, unmet: unmetOf(legs) };
  };

  // ---- the beam
  let frontier: State[] = capped.map((e) => makeState([e]));
  const order = (remaining: number) => (a: State, b: State): number =>
    Number(a.unmet > remaining) - Number(b.unmet > remaining) || b.score - a.score || b.overall - a.overall || cmp(a.key, b.key);
  frontier.sort(order(n - 1));
  frontier = frontier.slice(0, FINDER_BEAM);
  for (let level = 2; level <= n; level++) {
    const next = new Map<string, State>();
    for (const s of frontier) {
      const perPlayer = new Map<number, number>();
      for (const e of s.legs) perPlayer.set(e.c.leg.player_id, (perPlayer.get(e.c.leg.player_id) ?? 0) + 1);
      const slots = new Set(s.legs.map((e) => slot(e.c.leg)));
      for (const e of capped) {
        if (slots.has(slot(e.c.leg)) || (perPlayer.get(e.c.leg.player_id) ?? 0) >= MAX_PER_PLAYER) continue;
        const legs = [...s.legs, e].sort((a, b) => cmp(a.key, b.key));
        const key = legs.map((x) => x.key).join(";");
        if (next.has(key)) continue;
        next.set(key, makeState(legs));
      }
    }
    const rem = n - level;
    frontier = [...next.values()].sort(order(rem));
    if (level < n) frontier = frontier.slice(0, FINDER_BEAM);
    if (frontier.length === 0) break;
  }
  const finals = frontier.filter((s) => s.legs.length === n && s.unmet === 0).slice(0, FINDER_SHORTLIST);
  if (finals.length === 0) return { parlays: [], poolSize: capped.length, reason: "No parlay satisfies every rule at once (two players at least, at most two legs on one player, your must-include and your belief's game). Try another preset or more games." };

  // ---- five that differ: no two share more than half their legs
  const maxShared = Math.floor(n / 2);
  const chosen: State[] = [];
  for (const s of finals) {
    const ks = new Set(s.legs.map((e) => e.key));
    if (chosen.every((c) => c.legs.filter((e) => ks.has(e.key)).length <= maxShared)) chosen.push(s);
    if (chosen.length === FINDER_SHOWN) break;
  }

  // ---- the shown numbers: full precision
  const parlays = chosen.map((s): FinderParlay => {
    const games = new Map<string, Entry[]>();
    for (const e of s.legs) games.set(e.c.leg.game_id, [...(games.get(e.c.leg.game_id) ?? []), e]);
    let overall = 1;
    let indep = 1;
    let cond = 1;
    let together = 0;
    const legsOut: FinderLegOut[] = [];
    for (const gid of [...games.keys()].sort()) {
      const ls = games.get(gid) as Entry[];
      const g = inp.games[gid] as ComboGame;
      const w = winLeg(gid);
      const r = evaluateGameLegs(ls.map((e) => e.c.leg), g, inp.shared);
      overall *= r.p_joint;
      indep *= r.p_independent;
      if (ls.length > 1) together++;
      if (w !== undefined) {
        const cw = conditionalOnWin(ls.map((e) => e.c.leg), g, inp.shared, w);
        cond *= cw.p_given_win;
        ls.forEach((e, i) => {
          const pr = cw.legs[i]?.p_given_win ?? e.c.p;
          legsOut.push({ leg: e.c.leg, kind: e.c.kind, p: e.c.p, p_if_right: pr, lift: pr - e.c.p });
        });
      } else {
        cond *= r.p_joint;
        for (const e of ls) legsOut.push({ leg: e.c.leg, kind: e.c.kind, p: e.c.p, p_if_right: e.c.p, lift: 0 });
      }
    }
    const top = hasBelief ? cond : overall;
    const bottom = hasBelief ? overall : indep;
    return { legs: legsOut, p_overall: overall, p_independent: indep, p_if_right: hasBelief ? cond : null, score: 2 * top - bottom, together_games: together };
  });
  parlays.sort((a, b) => b.score - a.score || b.p_overall - a.p_overall || cmp(a.legs.map((l) => legKey(l.leg)).join(), b.legs.map((l) => legKey(l.leg)).join()));
  return { parlays, poolSize: capped.length, reason: null };
}
