// The run for a prop that lives on a screen of its own (the one-line page, the player card): the stored distribution is fetched from the API on
// the first open (the same store and the same known-at rules as "The whole forecast, as stored"), never before, so a folded block costs nothing.
import { honestyApi, type Distribution } from "./honesty";
import type { Stored } from "./propRun";
import { RunBlock, type RunState } from "./RunNights";
import type { Stat } from "./types";

/** What the run needs of a served distribution: the whole-number table where it is stored, and the 19-point grid. Locked or absent: nothing. */
export function storedOf(d: Distribution): Stored | null {
  if (d.locked) return null;
  const full = d.p_ge_full;
  const q = d.q_grid !== null && d.q_grid.length === 19 ? d.q_grid : null;
  const table = full && full.k_from === 1 ? { n: full.n, counts: full.counts } : null;
  return table === null && q === null ? null : { table, q };
}

export function PropRun(props: { gameId: string; playerId: number; stat: Stat; states: readonly RunState[] }) {
  return (
    <RunBlock
      stat={props.stat}
      states={props.states}
      load={async () => {
        const m = (await honestyApi.distribution(props.gameId, props.playerId, props.stat)).data;
        if (m.kind === "absent") return null;
        // a finished game inside the locked test window serves no stored numbers: say so in the words the API gave
        if (m.data.locked) throw new Error(m.data.lock_text ?? "This game sits inside a locked test window, so its stored numbers are hidden and there are no nights to run.");
        return storedOf(m.data);
      }}
    />
  );
}
