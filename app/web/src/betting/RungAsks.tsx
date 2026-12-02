// Kalshi's ask at every line of a prop's alt-line ladder, betting switch ON only. Read-only GET of the app's own API (the stored board).
// Beside each ask, our checked chance appears ONLY where the check covers that line inside its fit range (altLines.altReading); at every other
// line there is no chance of ours (no model field, no raw number). Nothing here says an ask is cheap or dear, and nothing is placed or sent.
import { useEffect, useState } from "preact/hooks";
import { altReading, nPlusText, type AltSubject } from "../altLines";
import { getJson } from "../api";
import { centsText, percent } from "../format";
import { useLens } from "../prefs";
import { stampShort } from "../time";
import { DEFAULT_MAX_QUOTE_AGE_MS } from "./catalog";
import { kalshiQuote } from "./FinderPrices";
import type { ApiBoard } from "./snapshots";

/** The age past which a stored ask is marked "old price": the same limit the venue board uses for a stale price. */
export const OLD_PRICE_MINUTES = Math.round(DEFAULT_MAX_QUOTE_AGE_MS / 60_000);

export const RUNG_ASKS_NOTE = `Kalshi's ask is the price to buy YES on this many or more, as stored before tip, before fees; each shows when it was quoted, and one older than ${OLD_PRICE_MINUTES.toString()} minutes is marked "old price". Our chance is shown only where the check covers that line; it is not a claim that either number is better.`;

export interface RungRow {
  line: number;
  /** Kalshi's ask, 0 to 1 */
  ask: number;
  /** when the ask was quoted (UTC text); null when there is no ask or its stored time is unreadable */
  at: string | null;
  /** an ask older than OLD_PRICE_MINUTES at `now`, or one with no readable time */
  old: boolean;
  /** our checked chance of the over at this line, or null (the line is outside what the check covers) */
  ours: number | null;
}

/** The lines our check covers where Kalshi has no stored ask: said once under the ladder, never as a blank row that reads like zero. Pure. */
export function missingAsks(board: Pick<ApiBoard, "lines">, p: AltSubject): number[] {
  return board.lines.filter((l) => kalshiQuote(board, l.line, "over") === null && altReading(p, l.line).over !== null).map((l) => l.line).sort((a, b) => a - b);
}

/** One row per line Kalshi quotes (over side), ascending, with the time of its newest quote. Our chance only where altReading has one. Pure (`now` is a parameter). */
export function rungRows(board: Pick<ApiBoard, "lines">, p: AltSubject, now: number = Date.now()): RungRow[] {
  const rows: RungRow[] = [];
  for (const l of board.lines) {
    const q = kalshiQuote(board, l.line, "over");
    if (q === null) continue;
    rows.push({ line: l.line, ask: q.ask, at: q.utc, old: q.ms === null || now - q.ms > DEFAULT_MAX_QUOTE_AGE_MS, ours: altReading(p, l.line).over });
  }
  return rows.sort((a, b) => a.line - b.line);
}

export function RungAsksBody(props: { rows: readonly RungRow[]; stat: AltSubject["stat"]; missing?: readonly number[] }) {
  if (props.rows.length === 0) return <p class="small muted">Kalshi has no stored ask for this prop's lines.</p>;
  return (
    <>
      <ul class="plain ra-list">
        {props.rows.map((r) => (
          <li key={r.line} class="ra-row small">
            <b class="num">{nPlusText(r.line, props.stat)}</b>
            <span class="num">Kalshi ask {centsText(r.ask * 100, 0)}</span>
            <span class="muted num">{r.at === null ? "time not stored" : `as of ${stampShort(r.at)}`}{r.old ? " · old price" : ""}</span>
            {r.ours === null ? <span class="muted">no checked chance of ours at this line</span> : <span class="num">our checked chance {percent(r.ours)}</span>}
          </li>
        ))}
      </ul>
      {props.missing === undefined || props.missing.length === 0 ? null : (
        <p class="small muted num">
          Lines we have a checked chance for but Kalshi has no stored ask: {props.missing.map((x) => nPlusText(x, props.stat)).join(", ")}.
        </p>
      )}
      <p class="small muted">{RUNG_ASKS_NOTE}</p>
    </>
  );
}

export function RungAsks(props: { gameId: string; playerId: number; stat: AltSubject["stat"]; p: AltSubject }) {
  const lens = useLens();
  const [rows, setRows] = useState<{ rows: RungRow[]; missing: number[] } | "loading" | "none">("loading");
  useEffect(() => {
    let live = true;
    setRows("loading");
    getJson<ApiBoard>(`/api/betting/board/${encodeURIComponent(props.gameId)}/${encodeURIComponent(props.playerId.toString())}/${encodeURIComponent(props.stat)}`).then(
      (r) => {
        if (live) setRows({ rows: rungRows(r.data, props.p), missing: missingAsks(r.data, props.p) });
      },
      () => {
        if (live) setRows("none");
      },
    );
    return () => {
      live = false;
    };
  }, [props.gameId, props.playerId, props.stat]);
  if (lens !== "market" || rows === "none") return null; // the same rule as AddToSlip: with the Market side hidden, no venue price is drawn
  return (
    <section class="ph-bet ra" aria-label="Kalshi's ask at each line">
      <h3 class="ra-h">Kalshi's ask at each line</h3>
      {rows === "loading" ? <p class="small muted" role="status">Looking up Kalshi's asks...</p> : <RungAsksBody rows={rows.rows} missing={rows.missing} stat={props.stat} />}
    </section>
  );
}
