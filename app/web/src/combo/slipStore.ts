// The slip you are building: one small shared list, so a "+ slip" on a Props row, a game page row or a player card lands the leg on the Slip
// screen. In memory only (it lasts until the page is closed); nothing is saved, sent or scored. One leg per player-stat: adding a different
// line of the same player-stat swaps the earlier leg for it.
import { useEffect, useState } from "preact/hooks";
import type { PlayerLeg, TeamWinLeg } from "./types";

export const MAX_SLIP_LEGS = 8;
type Listener = () => void;
let legs: readonly PlayerLeg[] = [];
const subs = new Set<Listener>();
const emit = (): void => {
  for (const f of subs) f();
};

export const slotKey = (l: Pick<PlayerLeg, "game_id" | "player_id" | "stat">): string => `${l.game_id}|${l.player_id.toString()}|${l.stat}`;
export const sameLeg = (a: PlayerLeg, b: PlayerLeg): boolean => slotKey(a) === slotKey(b) && a.line === b.line && a.side === b.side;

export const getSlip = (): readonly PlayerLeg[] => legs;
export const subscribeSlip = (f: Listener): (() => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** Adds a leg (replacing the same player-stat's earlier leg). false when the slip is full. */
export function addLeg(leg: PlayerLeg): boolean {
  const rest = legs.filter((x) => slotKey(x) !== slotKey(leg));
  if (rest.length >= MAX_SLIP_LEGS) return false;
  legs = [...rest, leg];
  emit();
  return true;
}
export function removeLeg(leg: Pick<PlayerLeg, "game_id" | "player_id" | "stat">): void {
  legs = legs.filter((x) => slotKey(x) !== slotKey(leg));
  emit();
}
/** Tapping a line chip: off when that exact leg is on the slip, else on (replacing the player-stat's other line). */
export function toggleLeg(leg: PlayerLeg): boolean {
  if (legs.some((x) => sameLeg(x, leg))) {
    removeLeg(leg);
    return true;
  }
  return addLeg(leg);
}
/** Over or under on a leg already on the slip. An alt-line leg is over only, so it is left as it is. */
export function setSide(leg: PlayerLeg, side: "over" | "under"): void {
  legs = legs.map((x) => (slotKey(x) === slotKey(leg) && x.p_checked === undefined ? { ...x, side } : x));
  emit();
}
export function clearSlip(): void {
  legs = [];
  given = [];
  emit();
}
/** Takes off the legs whose game is no longer open; returns how many it took off (player legs and what-if conditions together). */
export function dropGames(open: ReadonlySet<string>): number {
  const keep = legs.filter((l) => open.has(l.game_id));
  const keepG = given.filter((l) => open.has(l.game_id));
  const removed = legs.length - keep.length + (given.length - keepG.length);
  if (keep.length !== legs.length || keepG.length !== given.length) {
    legs = keep;
    given = keepG;
    emit();
  }
  return removed;
}

// ---- the condition "if X wins": a win assumed for a game, so the same-game legs' chances are shown given it. It is NEVER a leg: nothing on the
// slip is a team win (the game model's win number is not a checked chance), so no team-win chance is multiplied into a combined chance.
let given: readonly TeamWinLeg[] = [];
export const getGiven = (): readonly TeamWinLeg[] => given;
/** Assume a team wins (one per game); the same team again turns it off. */
export function toggleGiven(w: TeamWinLeg): void {
  given = given.some((x) => x.game_id === w.game_id && x.team === w.team) ? given.filter((x) => x.game_id !== w.game_id) : [...given.filter((x) => x.game_id !== w.game_id), w];
  emit();
}

export function useGiven(): readonly TeamWinLeg[] {
  const [v, setV] = useState<readonly TeamWinLeg[]>(given);
  useEffect(() => {
    setV(given);
    return subscribeSlip(() => {
      setV(given);
    });
  }, []);
  return v;
}

export function useSlip(): readonly PlayerLeg[] {
  const [v, setV] = useState<readonly PlayerLeg[]>(legs);
  useEffect(() => {
    setV(legs);
    return subscribeSlip(() => {
      setV(legs);
    });
  }, []);
  return v;
}
