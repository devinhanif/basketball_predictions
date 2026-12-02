// RUN 1,000 NIGHTS ON THE SLIP: a thousand made-up nights from the SAME copula and marginals as the joint chance on screen. Pure: nothing here draws.
//
// Stratified exactly the way nights.ts does it for 20 (METHOD there): a pool of seeded copula draws, K = round(N x the joint chance shown), the first K
// all-hit draws and the first N - K draws where some leg missed, in a seeded shuffled order. So the count of all-hit nights is the rounded chance
// the screen shows, to the night, and the picture can never contradict it (U9). With N = 20 this reproduces `twentyNights` night for night (a test
// pins it). Only whether EVERY leg hit is kept: a per-leg total would drift from each leg's own stated chance (two answers on one screen).
import { drawNights, POOL, rng, type GameSim } from "./nights";

export const SLIP_N = 1000;
const MAX_CHUNKS = 8;

export interface SlipRun {
  /** one byte per night, in the order they fall: 1 = every leg hit */
  all: Uint8Array;
  /** round(N x the joint chance shown): how many nights have every leg hit */
  k: number;
  seed: number;
  /** the running share of all-hit nights after each night (the Analyst wobble line): share[i] = hits in the first i + 1 nights / (i + 1) */
  share: Float32Array;
}

/**
 * The thousand nights for a slip whose displayed joint chance is `pJoint`. Null when the copula could not supply enough all-hit or missed nights
 * for the split (a chance so extreme the pool holds none): then there is no run rather than a run that contradicts the number.
 */
export function slipRun(sim: readonly GameSim[], nLegs: number, pJoint: number, seed: number, n: number = SLIP_N): SlipRun | null {
  if (!Number.isFinite(pJoint) || pJoint < 0 || pJoint > 1 || nLegs < 1) return null;
  const u = rng(seed);
  const k = Math.round(n * pJoint);
  let wins = 0;
  let losses = 0;
  const flags: boolean[] = [];
  for (let c = 0; c < MAX_CHUNKS && (wins < k || losses < n - k); c++) {
    for (const hits of drawNights(sim, nLegs, POOL, u)) {
      const all = hits.every(Boolean);
      if (all && wins < k) {
        wins++;
        flags.push(true);
      } else if (!all && losses < n - k) {
        losses++;
        flags.push(false);
      }
    }
  }
  if (wins < k || losses < n - k) return null;
  // seeded Fisher-Yates, the same shuffle as nights.ts, so the wins are not bunched
  const picked = [...flags.filter(Boolean), ...flags.filter((f) => !f)];
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(u() * (i + 1));
    const a = picked[i] as boolean;
    picked[i] = picked[j] as boolean;
    picked[j] = a;
  }
  const all = Uint8Array.from(picked, (f) => (f ? 1 : 0));
  const share = new Float32Array(n);
  let h = 0;
  for (let i = 0; i < n; i++) {
    h += all[i] as number;
    share[i] = h / (i + 1);
  }
  return { all, k, seed, share };
}
