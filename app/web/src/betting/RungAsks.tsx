// Kalshi's ask at every line of a prop's alt-line ladder, betting switch ON only. Read-only GET of the app's own API (the stored board).
// Beside each ask, our checked chance appears ONLY where the check covers that line inside its fit range (altLines.altReading); at every other
// line there is no chance of ours (no model field, no raw number). Nothing here says an ask is cheap or dear, and nothing is placed or sent.
import { useEffect, useState } from "preact/hooks";
import { altReading, nPlusText, onKalshiGrid, type AltSubject } from "../altLines";
import { getJson } from "../api";
import { centsText, percent } from "../format";
import { useLens } from "../prefs";
import { stampShort } from "../time";
import { DEFAULT_MAX_QUOTE_AGE_MS } from "./catalog";
import { kalshiQuote } from "./FinderPrices";
import type { ApiBoard } from "./snapshots";

/** The age past which a stored ask is stale: the same limit the venue board uses. Asks older than this are drawn in the emphasis style; the words are the age itself. */
export const OLD_PRICE_MINUTES = Math.round(DEFAULT_MAX_QUOTE_AGE_MS / 60_000);

export const RUNG_ASKS_NOTE = `Kalshi's ask is the price to buy YES on this many or more, as stored before tip, before fees; each shows when it was quoted and how old it is. Our chance is shown only where the check covers that line; it is not a claim that either number is better.`;

export interface RungRow {
  line: number;
  /** Kalshi's ask, 0 to 1 */
  ask: number;
  /** when the ask was quoted (UTC text); null when there is no ask or its stored time is unreadable */
  at: string | null;
  /** whole minutes between the quote and `now` (0 if the clock is behind the quote); null when the time is unreadable */
  ageMin: number | null;
  /** older than OLD_PRICE_MINUTES (the venue board's stale rule), or no readable time */
  old: boolean;
  /** our checked chance of the over at this line, or null (the line is outside what the check covers) */
  ours: number | null;
}

/** The lines our check covers where Kalshi has no stored ask: said once under the ladder, never as a blank row that reads like zero. Pure. */
export function missingAsks(board: Pick<ApiBoard, "lines">, p: AltSubject): number[] {
  // only lines on Kalshi's own grid: Kalshi never offers 13+ points, so its absence is not a gap in our data
  return board.lines.filter((l) => onKalshiGrid(p.stat, l.line) && kalshiQuote(board, l.line, "over") === null && altReading(p, l.line).over !== null).map((l) => l.line).sort((a, b) => a - b);
}

/** One row per line Kalshi quotes (over side), ascending, with the time of its newest quote. Our chance only where altReading has one. Pure (`now` is a parameter). */
export function rungRows(board: Pick<ApiBoard, "lines">, p: AltSubject, now: number = Date.now()): RungRow[] {
  const rows: RungRow[] = [];
  for (const l of board.lines) {
    const q = kalshiQuote(board, l.line, "over");
    if (q === null) continue;
    const ageMin = q.ms === null ? null : Math.max(0, Math.floor((now - q.ms) / 60_000));
    rows.push({ line: l.line, ask: q.ask, at: q.utc, ageMin, old: q.ms === null || now - q.ms > DEFAULT_MAX_QUOTE_AGE_MS, ours: altReading(p, l.line).over });
  }
  return rows.sort((a, b) => a.line - b.line);
}

/** An age in words: "under a minute old", "38 min old", "2 h old", "1 h 35 min old", "3 days old". */
export function ageText(min: number): string {
  if (min < 1) return "under a minute old";
  if (min < 60) return `${min.toString()} min old`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 48) return m === 0 ? `${h.toString()} h old` : `${h.toString()} h ${m.toString()} min old`;
  return `${Math.floor(h / 24).toString()} days old`;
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
            <span class={`muted num${r.old ? " ra-old" : ""}`}>
              {r.at === null || r.ageMin === null ? "time not stored" : `as of ${stampShort(r.at)}, ${ageText(r.ageMin)}`}
            </span>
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

/** The clock the ages are read against, advanced once a minute so an open page re-ages its rows. */
export const AGE_TICK_MS = 60_000;

export function RungAsks(props: { gameId: string; playerId: number; stat: AltSubject["stat"]; p: AltSubject }) {
  const lens = useLens();
  const [board, setBoard] = useState<ApiBoard | "loading" | "none">("loading");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
    }, AGE_TICK_MS);
    return () => {
      clearInterval(t);
    };
  }, []);
  useEffect(() => {
    let live = true;
    setBoard("loading");
    getJson<ApiBoard>(`/api/betting/board/${encodeURIComponent(props.gameId)}/${encodeURIComponent(props.playerId.toString())}/${encodeURIComponent(props.stat)}`).then(
      (r) => {
        if (live) {
          setNow(Date.now());
          setBoard(r.data);
        }
      },
      () => {
        if (live) setBoard("none");
      },
    );
    return () => {
      live = false;
    };
  }, [props.gameId, props.playerId, props.stat]);
  if (lens !== "market" || board === "none") return null; // the same rule as AddToSlip: with the Market side hidden, no venue price is drawn
  return (
    <section class="ph-bet ra" aria-label="Kalshi's ask at each line">
      <h3 class="ra-h">Kalshi's ask at each line</h3>
      {board === "loading" ? (
        <p class="small muted" role="status">Looking up Kalshi's asks...</p>
      ) : (
        <RungAsksBody rows={rungRows(board, props.p, now)} missing={missingAsks(board, props.p)} stat={props.stat} />
      )}
    </section>
  );
}
