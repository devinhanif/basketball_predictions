// The leg a "+ slip" button puts on the slip: only a line with a checked chance has one (the book's own line, over; or a Kalshi-grid rung from
// rung_cal, over only). The book-line leg takes the side the player card shows; alt legs stay over. Pure.
import { altReading, hasChecked, onKalshiGrid, type AltSubject } from "../altLines";
import type { PlayerLeg } from "./types";

export function plusSlipLeg(gameId: string, playerId: number, p: AltSubject, line?: number, side: "over" | "under" = "over"): PlayerLeg | null {
  const at = line ?? p.line;
  const base = { kind: "player" as const, game_id: gameId, player_id: playerId, stat: p.stat, side: "over" as const };
  if (Math.abs(at - p.line) < 1e-9) return p.line_source === "posted" && hasChecked(p) ? { ...base, side, line: at } : null;
  const r = altReading(p, at);
  if (r.over === null || !onKalshiGrid(p.stat, at)) return null;
  return { ...base, line: at, p_checked: r.over };
}
