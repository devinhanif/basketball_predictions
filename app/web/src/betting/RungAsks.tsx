// Kalshi's ask at every line of a prop's alt-line ladder, betting switch ON only. Read-only GET of the app's own API (the stored board).
// Beside each ask, our checked chance appears ONLY where the check covers that line inside its fit range (altLines.altReading); at every other
// line there is no chance of ours (no model field, no raw number). Nothing here says an ask is cheap or dear, and nothing is placed or sent.
import { useEffect, useState } from "preact/hooks";
import { altReading, nPlusText, type AltSubject } from "../altLines";
import { getJson } from "../api";
import { centsText, percent } from "../format";
import { kalshiAsk } from "./FinderPrices";
import type { ApiBoard } from "./snapshots";

export const RUNG_ASKS_NOTE =
  "Kalshi's ask is the price to buy YES on this many or more, as stored before tip, before fees. Our chance is shown only where the check covers that line; it is not a claim that either number is better.";

export interface RungRow {
  line: number;
  /** Kalshi's ask, 0 to 1 */
  ask: number;
  /** our checked chance of the over at this line, or null (the line is outside what the check covers) */
  ours: number | null;
}

/** One row per line Kalshi quotes (over side), ascending; our chance only where altReading has one. Pure. */
export function rungRows(board: Pick<ApiBoard, "lines">, p: AltSubject): RungRow[] {
  const rows: RungRow[] = [];
  for (const l of board.lines) {
    const ask = kalshiAsk(board, l.line, "over");
    if (ask === null) continue;
    rows.push({ line: l.line, ask, ours: altReading(p, l.line).over });
  }
  return rows.sort((a, b) => a.line - b.line);
}

export function RungAsksBody(props: { rows: readonly RungRow[]; stat: AltSubject["stat"] }) {
  if (props.rows.length === 0) return <p class="small muted">Kalshi has no stored ask for this prop's lines.</p>;
  return (
    <>
      <ul class="plain ra-list">
        {props.rows.map((r) => (
          <li key={r.line} class="ra-row small">
            <b class="num">{nPlusText(r.line, props.stat)}</b>
            <span class="num">Kalshi ask {centsText(r.ask * 100, 0)}</span>
            {r.ours === null ? <span class="muted">no checked chance of ours at this line</span> : <span class="num">our checked chance {percent(r.ours)}</span>}
          </li>
        ))}
      </ul>
      <p class="small muted">{RUNG_ASKS_NOTE}</p>
    </>
  );
}

export function RungAsks(props: { gameId: string; playerId: number; stat: AltSubject["stat"]; p: AltSubject }) {
  const [rows, setRows] = useState<RungRow[] | "loading" | "none">("loading");
  useEffect(() => {
    let live = true;
    setRows("loading");
    getJson<ApiBoard>(`/api/betting/board/${encodeURIComponent(props.gameId)}/${encodeURIComponent(props.playerId.toString())}/${encodeURIComponent(props.stat)}`).then(
      (r) => {
        if (live) setRows(rungRows(r.data, props.p));
      },
      () => {
        if (live) setRows("none");
      },
    );
    return () => {
      live = false;
    };
  }, [props.gameId, props.playerId, props.stat]);
  if (rows === "none") return null;
  return (
    <section class="ph-bet ra" aria-label="Kalshi's ask at each line">
      <h3 class="ra-h">Kalshi's ask at each line</h3>
      {rows === "loading" ? <p class="small muted" role="status">Looking up Kalshi's asks...</p> : <RungAsksBody rows={rows} stat={props.stat} />}
    </section>
  );
}
