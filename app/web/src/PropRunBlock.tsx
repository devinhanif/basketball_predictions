// The run for a prop that lives on a screen of its own (the one-line page, the player card): the stored distribution is fetched from the API on
// the first open (the same store and the same known-at rules as "The whole forecast, as stored"), never before, so a folded block costs nothing.
import { RunBlock, runnableStates, type RunState } from "./RunNights";
import { loadDistribution, storedOf } from "./storedCache";
import type { Stat } from "./types";

export { runnableStates };

export { storedOf };

export function PropRun(props: { gameId: string; playerId: number; stat: Stat; states: readonly RunState[] }) {
  const states = props.states;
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
