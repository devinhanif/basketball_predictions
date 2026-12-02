// The sportsbooks' prices on the game page: words and arithmetic for the market's own numbers. Pure; no UI.
// Every chance here is the MARKET's (the books' price with their margin taken out). We have no number for any market but the winner, and
// the winner's own number is the game model's win_probability (not checked against results), shown by the page beside this, never computed here.
import { MINUS } from "./format";
import type { MarketConsensus, MarketSection, MarketSide } from "./types";

export const PERIODS: readonly { key: MarketSection["period"]; title: string }[] = [
  { key: "game", title: "Full game" },
  { key: "h1", title: "First half" },
  { key: "h2", title: "Second half" },
];

export interface Names {
  home: string;
  away: string;
}

/** The side as the page names it: the team's code, or over / under / draw. */
export function sideName(side: MarketSide["side"], n: Names): string {
  return side === "home" ? n.home : side === "away" ? n.away : side;
}

/** A handicap with its sign: +3.5, −3.5, and 0 as "pick'em" (0). */
export function signedPoint(x: number): string {
  if (x === 0) return "0";
  const s = Math.abs(x).toFixed(Number.isInteger(x) ? 0 : 1);
  return x < 0 ? `${MINUS}${s}` : `+${s}`;
}

/** A side with its line: "HOM −3.5", "over 225.5", or just the name for a moneyline. */
export function sideWithPoint(kind: MarketSection["kind"], side: MarketSide["side"], point: number | null, n: Names): string {
  const name = sideName(side, n);
  if (point === null) return name;
  return kind === "spread" ? `${name} ${signedPoint(point)}` : `${name} ${Number.isInteger(point) ? point.toFixed(0) : point.toFixed(1)}`;
}

/** "61%" from a 0 to 1 chance. */
export function pctText(p: number): string {
  return `${Math.round(p * 100).toString()}%`;
}

/** The consensus in words, every chance named as the market's: "the market's price implies HOM −3.5 51%, AWY +3.5 49%". */
export function consensusSentence(s: MarketSection, c: MarketConsensus, n: Names): string {
  const parts = c.sides.map((x) => `${sideWithPoint(s.kind, x.side, x.point, n)} ${pctText(x.p)}`);
  return `the market's price implies ${parts.join(", ")}`;
}

/** What the books are counted as: "33 books" (the books that quote every side at the consensus line). */
export function booksText(nb: number | null): string {
  return nb === null ? "the books that quote this line" : `${nb.toString()} ${nb === 1 ? "book" : "books"}`;
}

/** The sections of one period, in the page's order. */
export function ofPeriod(sections: readonly MarketSection[], p: MarketSection["period"]): MarketSection[] {
  return sections.filter((s) => s.period === p);
}

/** The market's own line: "Sportsbook consensus of 12 books (12 of the 25 books quote this exact line)", or, for one book, no consensus at all. */
export function consensusLead(nb: number | null, listed: number): string {
  if (nb === 1) return "One book's price, not a consensus";
  const base = `Sportsbook consensus of ${booksText(nb)}`;
  return nb !== null && listed > nb ? `${base} (${nb.toString()} of the ${listed.toString()} books quote this exact line)` : base;
}

/** Said under our game model's number, beside the market's (T235 and T236: the market's price was the better forecast of who wins in both seasons). */
export const MARKET_BETTER_SENTENCE =
  "In our tests on past games the market's price was the better forecast of who wins. Our model's number is here for comparison, not as a tip.";
