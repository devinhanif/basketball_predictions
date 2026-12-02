// The run for a prop that lives on a screen of its own (the one-line page, the player card): the stored distribution is fetched from the API on
// the first open (the same store and the same known-at rules as "The whole forecast, as stored"), never before, so a folded block costs nothing.
import { RunBlock, type RunState } from "./RunNights";
import { loadDistribution, storedOf } from "./storedCache";
import type { Stat } from "./types";
import { BOUND_REASON } from "./leg";
import { chanceText, isBoundText } from "./format";

export { storedOf };

/** The states a run may draw: a state whose chance prints as a bound is never run (R1: the bound is the one number for that state). */
export function runnableStates(states: readonly RunState[]): RunState[] {
  return states.filter((s) => s.chance === null || !isBoundText(chanceText(s.chance)));
}

export function PropRun(props: { gameId: string; playerId: number; stat: Stat; states: readonly RunState[] }) {
  const states = runnableStates(props.states);
  if (states.length === 0) {
    return (
      <p class="small leg-bound" role="note">
        {BOUND_REASON}
      </p>
    );
  }
  return (
    <RunBlock
      stat={props.stat}
      states={states}
      load={async () => {
        const d = await loadDistribution(props.gameId, props.playerId, props.stat);
        if (d === null) return null;
        // a finished game inside the locked test window serves no stored numbers: say so in the words the API gave
        if (d.locked) throw new Error(d.lock_text ?? "This game sits inside a locked test window, so its stored numbers are hidden and there are no nights to run.");
        return storedOf(d);
      }}
    />
  );
}
