// The stored distribution of a prop, fetched once per page load and shared: the list row's popover, the player card, the one-line page's run all draw
// from the same served table (GET /api/distribution, the same store and known-at rules as "The whole forecast, as stored"). Nothing is approximated.
import { honestyApi, type Distribution } from "./honesty";
import type { Stored } from "./propRun";

/** What the run and the dots need of a served distribution: the whole-number table where it is stored, and the 19-point grid. Locked or absent: nothing. */
export function storedOf(d: Distribution): Stored | null {
  if (d.locked) return null;
  const full = d.p_ge_full;
  const q = d.q_grid !== null && d.q_grid.length === 19 ? d.q_grid : null;
  const table = full && full.k_from === 1 ? { n: full.n, counts: full.counts } : null;
  return table === null && q === null ? null : { table, q };
}

const cache = new Map<string, Promise<Distribution | null>>();

/** The served distribution (null when absent); a failed fetch is not cached, so a later tap tries again. */
export function loadDistribution(gameId: string, playerId: number, stat: string): Promise<Distribution | null> {
  const key = `${gameId}|${playerId.toString()}|${stat}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const p = honestyApi.distribution(gameId, playerId, stat).then((r) => (r.data.kind === "absent" ? null : r.data.data));
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}

export async function loadStored(gameId: string, playerId: number, stat: string): Promise<Stored | null> {
  const d = await loadDistribution(gameId, playerId, stat);
  return d === null ? null : storedOf(d);
}
