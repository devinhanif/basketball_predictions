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

/** The evidence behind MARKET_BETTER_SENTENCE: ledger T235 and T236, written here exactly. Log loss difference = our game model's minus the market's (above 0 = the market was better); game-clustered 95% intervals; the market is Pinnacle's de-vigged price 60 minutes before tip. */
export const MARKET_EVIDENCE = [
  { ledger: "T235", season: "2023-24", games: 1318, diff: 0.021, lo: 0.013, hi: 0.03 },
  { ledger: "T236", season: "2024-25", games: 1315, diff: 0.011, lo: 0.001, hi: 0.021 },
] as const;

/** The plain sentence (Simple look and the start of the Analyst look). */
export const MARKET_EVIDENCE_PLAIN = "Two past seasons, about 1,300 games each: the market's forecast of the winner scored better than our game model's in both.";

/** One season's numbers: "2023-24 (T235): 1,318 games, log loss difference +0.021 [0.013, 0.030]". */
export function evidenceLine(e: (typeof MARKET_EVIDENCE)[number]): string {
  const f = (x: number): string => x.toFixed(3);
  return `${e.season} (${e.ledger}): ${e.games.toLocaleString("en-US")} games, log loss difference +${f(e.diff)} [${f(e.lo)}, ${f(e.hi)}]`;
}

export const MARKET_EVIDENCE_METHOD =
  "Log loss difference is our game model's minus the market's, so above 0 means the market was better. Intervals are game-clustered 95% intervals, against Pinnacle's de-vigged price 60 minutes before tip (a consensus of other books for the 51 and 36 games Pinnacle did not price).";
