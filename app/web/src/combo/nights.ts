// PLAY 20 NIGHTS: twenty made-up nights for a slip, drawn from the SAME copula and the SAME marginals as the joint chance on screen
// (combo/engine.ts `simSpec` builds both from one place). Pure; nothing here draws.
//
// The nights are nights where every named player plays, the same condition as the headline number ("chance every leg hits, if every
// player named plays"); a no-play night is not simulated and the panel says so.
//
// METHOD (stratified, seeded). A pool of POOL draws is made from a seeded generator (the seed comes from the slip's own legs, so the same
// slip always shows the same 20 nights). K = round(20 x the joint chance shown). The 20 frames are the first K all-hit draws of the pool and
// the first 20 - K draws where some leg missed, put in a seeded shuffled order. So the count of all-hit nights equals the rounded chance
// the screen shows, and the frames can never contradict it (U9). Within those two groups the nights are ordinary copula draws. They
// illustrate the number; they are not extra evidence for it. No stat values are shown: a checked chance exists only at its line, and a
// stat value invented from a model curve would be a number the data does not carry.
import { simSpec, type SimSpec } from "./engine";
import type { ComboGame, ComboShared, Leg, PlayerLeg } from "./types";

export const NIGHTS = 20;
export const POOL = 20000;

/** mulberry32: a small seeded generator, 32-bit state. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A standard normal from two uniforms (Box-Muller; the cosine branch only, so one draw uses exactly two uniforms). */
function gauss(u: () => number): number {
  const a = Math.max(u(), 1e-12);
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u());
}

/** FNV-1a of a string: the slip's seed. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

export interface GameSim {
  spec: SimSpec;
  /** indexes into the slip's legs */
  idx: number[];
}

/** Groups the slip's legs by game and builds each game's spec; games are independent, exactly as `evaluateCombo` multiplies them. */
export function slipSim(legs: readonly PlayerLeg[], games: Readonly<Record<string, ComboGame>>, shared: ComboShared): GameSim[] {
  const byGame = new Map<string, number[]>();
  legs.forEach((l, i) => {
    const cur = byGame.get(l.game_id);
    if (cur === undefined) byGame.set(l.game_id, [i]);
    else cur.push(i);
  });
  return [...byGame.entries()]
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([gid, idx]) => {
      const game = games[gid];
      if (game === undefined) throw new Error(`game ${gid} is not in the payload`);
      return { spec: simSpec(idx.map((i) => legs[i] as Leg), game, shared), idx };
    });
}

/** `n` raw nights: per night, whether each leg hit (indexed as the slip's legs). */
export function drawNights(sim: readonly GameSim[], nLegs: number, n: number, u: () => number): boolean[][] {
  const out: boolean[][] = [];
  for (let t = 0; t < n; t++) {
    const hits: boolean[] = new Array<boolean>(nLegs).fill(false);
    for (const g of sim) {
      const k = g.spec.chol.length;
      const e = Array.from({ length: k }, () => gauss(u));
      const z = g.spec.chol.map((row) => row.reduce((s, c, j) => s + c * (e[j] ?? 0), 0));
      g.spec.legs.forEach((leg, j) => {
        const v = z[leg.entity] ?? 0;
        hits[g.idx[j] as number] = v > leg.a && v <= leg.b;
      });
    }
    out.push(hits);
  }
  return out;
}

export interface Night {
  hits: boolean[];
  all: boolean;
}

/** The 20 frames for a slip whose displayed joint chance is `pJoint`: see METHOD. Same slip, same frames. */
export function twentyNights(sim: readonly GameSim[], nLegs: number, pJoint: number, seed: number): Night[] {
  const u = rng(seed);
  const pool = drawNights(sim, nLegs, POOL, u).map((hits) => ({ hits, all: hits.every(Boolean) }));
  const k = Math.round(NIGHTS * pJoint);
  const wins = pool.filter((x) => x.all).slice(0, k);
  const losses = pool.filter((x) => !x.all).slice(0, NIGHTS - k);
  const picked = [...wins, ...losses];
  // seeded Fisher-Yates so the wins are not bunched at the start
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(u() * (i + 1));
    const a = picked[i] as Night;
    picked[i] = picked[j] as Night;
    picked[j] = a;
  }
  return picked;
}

// ---- the player's state: a small reducer so Pause, Step and Restart are testable without a DOM ----
export interface PlayState {
  /** nights shown so far, 0..NIGHTS */
  shown: number;
  playing: boolean;
}
export type PlayAction = "play" | "pause" | "toggle" | "tick" | "step" | "restart";

export function playReducer(s: PlayState, a: PlayAction): PlayState {
  switch (a) {
    case "play":
      return s.shown >= NIGHTS ? { shown: 1, playing: true } : { shown: Math.max(1, s.shown), playing: true };
    case "pause":
      return { ...s, playing: false };
    case "toggle":
      return s.playing ? { ...s, playing: false } : playReducer(s, "play");
    case "tick": {
      if (!s.playing) return s;
      const shown = Math.min(NIGHTS, s.shown + 1);
      return { shown, playing: shown < NIGHTS };
    }
    case "step":
      return { shown: Math.min(NIGHTS, Math.max(1, s.shown + 1)), playing: false };
    case "restart":
      return { shown: 1, playing: true };
  }
}
