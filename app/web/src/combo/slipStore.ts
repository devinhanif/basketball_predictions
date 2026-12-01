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
  wins = [];
  given = [];
  emit();
}
/** Takes off the legs whose game is no longer open; returns how many it took off (player, win and given legs together). */
export function dropGames(open: ReadonlySet<string>): number {
  const keep = legs.filter((l) => open.has(l.game_id));
  const keepW = wins.filter((l) => open.has(l.game_id));
  const keepG = given.filter((l) => open.has(l.game_id));
  const removed = legs.length - keep.length + (wins.length - keepW.length) + (given.length - keepG.length);
  if (keep.length !== legs.length || keepW.length !== wins.length || keepG.length !== given.length) {
    legs = keep;
    wins = keepW;
    given = keepG;
    emit();
  }
  return removed;
}

// ---- team-win legs ("X to win"): one per game, each carrying the game's checked win chance
let wins: readonly TeamWinLeg[] = [];
export const getWins = (): readonly TeamWinLeg[] => wins;
/** Tapping "to win": off when that team is already on, else on (replacing the other team of the same game). false when the slip is full. */
export function toggleWin(w: TeamWinLeg): boolean {
  if (wins.some((x) => x.game_id === w.game_id && x.team === w.team)) {
    wins = wins.filter((x) => x.game_id !== w.game_id);
    emit();
    return true;
  }
  const rest = wins.filter((x) => x.game_id !== w.game_id);
  if (legs.length + rest.length >= MAX_SLIP_LEGS) return false;
  wins = [...rest, w];
  emit();
  return true;
}
export function removeWin(gameId: string): void {
  wins = wins.filter((x) => x.game_id !== gameId);
  emit();
}

// ---- the condition "if X wins": a win assumed for a game (not a leg), so the same-game legs' chances are shown given it
let given: readonly TeamWinLeg[] = [];
export const getGiven = (): readonly TeamWinLeg[] => given;
/** Assume a team wins (one per game); the same team again turns it off. */
export function toggleGiven(w: TeamWinLeg): void {
  given = given.some((x) => x.game_id === w.game_id && x.team === w.team) ? given.filter((x) => x.game_id !== w.game_id) : [...given.filter((x) => x.game_id !== w.game_id), w];
  emit();
}

export function useWins(): { wins: readonly TeamWinLeg[]; given: readonly TeamWinLeg[] } {
  const [v, setV] = useState({ wins, given });
  useEffect(() => {
    setV({ wins, given });
    return subscribeSlip(() => {
      setV({ wins, given });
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
