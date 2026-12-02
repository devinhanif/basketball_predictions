// "What the forecast is looking at": up to three stored facts for a prop that has a checked chance, from the API's fixed templates (api/reasons.py).
// Nothing is computed, ranked or reworded here: the text is the API's, the time is its known_at, the order is the API's fixed order. The block is
// absent when the API says it is not available (no checked chance, or no template could be filled).
import { api } from "../api";
import { longDate, stamp } from "../time";
import type { ReasonItem, Reasons } from "../types";
import { useLoad } from "../useLoad";

/** "known 2:00 PM ET" for an instant; "games through Nov 30, 2026" for a date (a fact about games already played). */
export function knownText(knownAt: string): string {
  return knownAt.includes("T") ? `known ${stamp(knownAt)}` : `games through ${longDate(knownAt).replace(/^\w+, /, "")}`;
}

function Items(props: { r: Reasons }) {
  const { r } = props;
  return (
    <>
      <p class="small muted">{r.note}</p>
      <ul class="fi-list plain">
        {r.items.map((i: ReasonItem) => (
          <li key={i.kind} class="fi-item" data-kind={i.kind}>
            <span class="fi-text">{i.text}</span> <span class="fi-when small muted">({knownText(i.known_at)})</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** `collapsible` (the player card, which repeats the block for each prop) folds it under its heading; the leg page shows it open. */
export function ReasonsList(props: { r: Reasons; level?: 2 | 3; collapsible?: boolean }) {
  const { r } = props;
  if (!r.available || r.items.length === 0) return null;
  const id = `fi-h-${r.player_id.toString()}-${r.stat}`;
  const H = props.level === 3 ? "h3" : "h2";
  if (props.collapsible) {
    return (
      <details class="panel fi">
        <summary>
          <H id={id} class="fi-h">
            {r.heading}
          </H>
        </summary>
        <Items r={r} />
      </details>
    );
  }
  return (
    <section class="panel fi" aria-labelledby={id}>
      <H id={id} class="fi-h">
        {r.heading}
      </H>
      <Items r={r} />
    </section>
  );
}

export function ForecastInputs(props: { gameId: string; playerId: number; stat: string; level?: 2 | 3; collapsible?: boolean }) {
  const [state] = useLoad(() => api.reasons(props.gameId, props.playerId, props.stat), [props.gameId, props.playerId, props.stat]);
  if (state.status !== "ready") return null;
  return <ReasonsList r={state.data} level={props.level} collapsible={props.collapsible} />;
}
