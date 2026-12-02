// Prices for a finder parlay, betting switch ON only: where the stored board has a Kalshi ask for a leg, show it, and an ESTIMATED combined
// price as the product of the legs' asks. Read-only GETs of the app's own API; nothing is placed or sent anywhere.
import { useEffect, useState } from "preact/hooks";
import { getJson } from "../api";
import { centsText } from "../format";
import { useLens } from "../prefs";
import { parseInstant } from "../time";
import type { PlayerLeg } from "../combo/types";
import { centsFromAmerican, type ApiBoard } from "./snapshots";

export const FINDER_PRICE_NOTE = "Estimate: priced leg by leg, before Kalshi's fees; a real parlay price will differ.";

/** One stored Kalshi ask: the price (0 to 1) and when it was quoted (`utc` and `ms` are null when the stored time is unreadable). */
export interface KalshiQuote {
  ask: number;
  utc: string | null;
  ms: number | null;
}

/**
 * The newest usable Kalshi quote at exactly this line and side, with its time; null when there is none. A quote whose time cannot be read is
 * kept (so it can be shown as "time not stored") unless `timed` is set, and ranks behind any quote with a readable time. Pure.
 */
export function kalshiQuote(board: Pick<ApiBoard, "lines">, line: number, side: "over" | "under", timed = false): KalshiQuote | null {
  let best: KalshiQuote | null = null;
  for (const l of board.lines) {
    if (l.line !== line) continue;
    for (const q of l.quotes) {
      if (q.provider !== "kalshi" || q.side !== side || !q.usable || q.price_american === null) continue;
      const c = centsFromAmerican(q);
      const ms = parseInstant(q.snapshot_utc)?.getTime() ?? null;
      if (c === null || (timed && ms === null)) continue;
      if (best === null || (ms !== null && (best.ms === null || ms > best.ms))) best = { ask: c / 100, utc: ms === null ? null : q.snapshot_utc, ms };
    }
  }
  return best;
}

/** The Kalshi ask for one leg (0 to 1) from a stored board: the newest usable quote at exactly this line and side; null when there is none. Pure. */
export function kalshiAsk(board: Pick<ApiBoard, "lines">, line: number, side: "over" | "under"): number | null {
  return kalshiQuote(board, line, side, true)?.ask ?? null;
}

/** The odds a combined price pays: at 25 cents per $1 of payout you win 75 for every 25 staked, 3 to 1. */
export function oddsText(all: number): string {
  return `${((1 - all) / all).toFixed(1)} to 1`;
}

/** The product of the asks (a number of dollars paid per $1 of payout), or null unless every leg has one. */
export function combinedAsk(asks: readonly (number | null)[]): number | null {
  if (asks.length === 0 || asks.some((a) => a === null)) return null;
  return asks.reduce<number>((p, a) => p * (a as number), 1);
}

export function FinderPrices(props: { legs: readonly PlayerLeg[] }) {
  const lens = useLens();
  const [asks, setAsks] = useState<(number | null)[] | "loading" | "none">("loading");
  const key = props.legs.map((l) => `${l.game_id}|${l.player_id.toString()}|${l.stat}|${l.line.toString()}|${l.side}`).join(";");
  useEffect(() => {
    let live = true;
    setAsks("loading");
    void Promise.all(
      props.legs.map((l) =>
        getJson<ApiBoard>(`/api/betting/board/${encodeURIComponent(l.game_id)}/${encodeURIComponent(l.player_id.toString())}/${encodeURIComponent(l.stat)}`).then(
          (r) => kalshiAsk(r.data, l.line, l.side),
          () => null,
        ),
      ),
    ).then((a) => {
      if (live) setAsks(a);
    });
    return () => {
      live = false;
    };
  }, [key]);
  if (lens !== "market") return null; // the same rule as AddToSlip: with the Market side hidden, no venue price is drawn
  if (asks === "loading") return <p class="small muted" role="status">Looking up Kalshi asks...</p>;
  if (asks === "none") return null;
  const all = combinedAsk(asks);
  return (
    <div class="ph-bet fp-prices">
      <ul class="plain">
        {props.legs.map((l, i) => (
          <li key={i} class="small">
            Leg {(i + 1).toString()}: {asks[i] === null || asks[i] === undefined ? "no Kalshi ask for this line" : <span class="num">Kalshi ask {centsText(asks[i] * 100, 0)}</span>}
          </li>
        ))}
      </ul>
      {all === null ? (
        <p class="small">No combined estimate: not every leg has a Kalshi ask. {FINDER_PRICE_NOTE}</p>
      ) : (
        <p class="small">
          Estimated combined price <span class="num">{centsText(all * 100, 1)}</span> per $1 of payout, about <span class="num">{oddsText(all)}</span>. {FINDER_PRICE_NOTE}
        </p>
      )}
    </div>
  );
}
