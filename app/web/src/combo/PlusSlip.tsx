// "+ slip": puts the line on the Slip screen (a 44 px button; "On slip" takes it off again). Shown only where the line has a checked chance.
import type { AltSubject } from "../altLines";
import { plusSlipLeg } from "./slipLeg";
import type { PlayerLeg } from "./types";
import { addLeg, removeLeg, sameLeg, useSlip } from "./slipStore";

/** Whether this exact leg (same player-stat, line AND side) is on the slip: an over on the slip is not the under offered on the card. */
export const isOnSlip = (slip: readonly PlayerLeg[], leg: PlayerLeg): boolean => slip.some((l) => sameLeg(l, leg));

export function PlusSlip(props: { gameId: string; playerId: number; p: AltSubject; line?: number; name: string; side?: "over" | "under" }) {
  const slip = useSlip();
  const leg = plusSlipLeg(props.gameId, props.playerId, props.p, props.line, props.side);
  if (leg === null) return null;
  const on = isOnSlip(slip, leg);
  return (
    <button type="button" class="btn small plus-slip" aria-pressed={on} aria-label={`${on ? "Take off" : "Add"} ${props.name} ${leg.stat} ${on ? "from" : "to"} the slip`} onClick={() => { if (on) removeLeg(leg); else addLeg(leg); }}>
      {on ? "On slip" : "+ slip"}
    </button>
  );
}
