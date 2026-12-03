// Times and dates live in time.ts (one module for every conversion); re-exported here for existing imports.
import { getPrefs } from "./prefs";
import { stamp } from "./time";
export { STALE_AFTER_HOURS, ageNote, deskStamp, longDate, stamp, tipTime } from "./time";

export function pct(p: number, digits = 0): string {
  return `${(p * 100).toFixed(digits)}%`;
}

/** Where a MODEL-ONLY chance stops being printed as a point: the stored grid stops at 5% and 95%, so a model-only number there reads "95%+" or "<5%". */
export const BOUND_HI = 0.95;
export const BOUND_LO = 0.05;

/**
 * THE printer of a prop chance (one player, one stat, one line, one side). Devin, 2026-12-03 ("Exact number"): a CHECKED chance prints as its
 * exact percent everywhere (97% is 97%); only a MODEL-ONLY number (the minutes what-if, and any other labelled model-only chance) keeps the bound,
 * because its grid stops at 5% and 95%. Every screen that prints a prop chance goes through here, as does the API's sentence
 * (breakdown_pure.chance_text), so the ring, the bars, the dots, the words and the aria text of one state say one number.
 */
export function chanceText(p: number, digits = 0, modelOnly = false): string {
  if (modelOnly) {
    if (p >= BOUND_HI - 1e-9) return "95%+";
    if (p <= BOUND_LO + 1e-9) return "<5%";
  }
  return digits === 0 ? `${Math.round(p * 100).toString()}%` : pct(p, digits);
}

/** A model-only chance at a bound: printed as the bound, with no run and no dots drawn for it. */
export function atModelBound(p: number | null, modelOnly: boolean): boolean {
  return modelOnly && p !== null && isBoundText(chanceText(p, 0, true));
}

/** Is a printed chance a bound rather than a point? (Only a model-only chance is ever printed as one.) */
export function isBoundText(text: string): boolean {
  return /^(<\s?5%|95%\+)$/.test(text.trim());
}

/** Kept for existing callers: a checked chance, exact (chanceText). */
export function pctBounded(p: number): string {
  return chanceText(p);
}

export function american(price: number): string {
  return price > 0 ? `+${price}` : `${price}`;
}

const BOOKS: Record<string, string> = {
  draftkings: "DraftKings",
  fanduel: "FanDuel",
  betmgm: "BetMGM",
  caesars: "Caesars",
  espnbet: "ESPN Bet",
  fanatics: "Fanatics",
  kalshi: "Kalshi",
  novig: "Novig",
  polymarket: "Polymarket",
  polymarket_us: "Polymarket US",
};

/** The book's name as people write it; an unknown key is shown as the vendor sent it. */
export function bookName(key: string): string {
  return BOOKS[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ");
}

export function num(x: number, digits = 1): string {
  return x.toFixed(digits).replace(/\.0$/, "");
}

export function lineText(line: number): string {
  return Number.isInteger(line) ? line.toFixed(0) : line.toFixed(1);
}

export function signed(x: number, digits = 4): string {
  return `${x >= 0 ? "+" : "-"}${Math.abs(x).toFixed(digits)}`;
}

/* ------------------------------------------------------------------ the one number formatter
   Every function below takes a stored number and only formats it: no arithmetic beyond unit conversion for display.
   A missing value (null, undefined, NaN, Infinity) is shown as MISSING, never as 0. Negative zero is shown as zero.
   Negative numbers carry a real minus sign (U+2212), which screen readers say as "minus". */

/** What a missing number looks like on screen. */
export const MISSING = "—";
/** The minus sign used for negative numbers. */
export const MINUS = "−";

export type OddsFormat = "american" | "decimal";

function ok(x: number | null | undefined): x is number {
  return typeof x === "number" && Number.isFinite(x);
}

/** Fixed digits with no "-0" and a real minus sign. */
function fixed(x: number, digits: number): string {
  const s = Math.abs(x).toFixed(digits);
  const zero = Number(s) === 0;
  return x < 0 && !zero ? `${MINUS}${s}` : s;
}

/** A chance (0..1) as a percent: 0.3649 -> "36%"; digits after the point on request. */
export function percent(p: number | null | undefined, digits = 0): string {
  return ok(p) ? `${fixed(p * 100, digits)}%` : MISSING;
}

/** A plain number with up to `digits` decimals, trailing ".0" dropped: 26.04 -> "26", -1.5 -> "−1.5". */
export function decimal(x: number | null | undefined, digits = 1): string {
  return ok(x) ? fixed(x, digits).replace(/\.0+$/, "") : MISSING;
}

/** A signed change: always a sign, "+" for positive, U+2212 for negative, none for zero. */
export function delta(x: number | null | undefined, digits = 1, unit = ""): string {
  if (!ok(x)) return MISSING;
  const body = Math.abs(x).toFixed(digits);
  if (Number(body) === 0) return `${body}${unit}`;
  return `${x < 0 ? MINUS : "+"}${body}${unit}`;
}

/** An amount already in cents: 51.4 -> "51.4c", 51 -> "51c". */
export function centsText(c: number | null | undefined, digits = 1): string {
  return ok(c) ? `${fixed(c, digits).replace(/\.0+$/, "")}c` : MISSING;
}

/** A signed amount already in cents: -7.5 -> "−7.5c", 3 -> "+3c". */
export function deltaCents(c: number | null | undefined, digits = 1): string {
  if (!ok(c)) return MISSING;
  return delta(c, digits).replace(/\.0+$/, "") + "c";
}

/** A count with thousands separators, as an integer: 12345 -> "12,345". */
export function count(n: number | null | undefined): string {
  if (!ok(n)) return MISSING;
  const r = Math.round(n);
  const s = Math.abs(r).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return r < 0 ? `${MINUS}${s}` : s;
}

/** "n = 1,234": the sample size beside a claim. */
export function nText(n: number | null | undefined): string {
  return `n = ${count(n)}`;
}

/** An American price shown in the visitor's chosen format. Decimal is the same price written as total return per 1. */
export function odds(price: number | null | undefined, format: OddsFormat = "american"): string {
  if (!ok(price) || price === 0) return MISSING;
  if (format === "american") return price > 0 ? `+${Math.round(price).toString()}` : `${MINUS}${Math.abs(Math.round(price)).toString()}`;
  const dec = price > 0 ? 1 + price / 100 : 1 + 100 / -price;
  return dec.toFixed(2);
}

/** A posted American price in the format chosen in Preferences (American by default). */
export function priceText(price: number | null | undefined): string {
  return odds(price, getPrefs().odds);
}

/**
 * Dollars to the cent with thousands separators: 24.5 -> "$24.50", 1234 -> "$1,234.00", -7 -> "−$7.00". With `signed`, a
 * net result always shows its sign: "+$7.00", "−$40.00", and zero as "$0.00". Missing stays MISSING, never "$0.00".
 */
export function dollars(x: number | null | undefined, opts: { signed?: boolean } = {}): string {
  if (!ok(x)) return MISSING;
  const s = Math.abs(x).toFixed(2);
  const [whole = "0", cents = "00"] = s.split(".");
  const body = `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
  if (Number(s) === 0) return body;
  if (x < 0) return `${MINUS}${body}`;
  return opts.signed ? `+${body}` : body;
}

/**
 * A change between two chances, written as a signed percent of the whole ("+6.3%", "−2.0%"). Never "pts": that word is a
 * points prop on this app, and a gap between two chances is not basketball points. `d` is a fraction (0.063 = 6.3%).
 */
export function changePct(d: number, digits = 1): string {
  const body = Math.abs(d * 100).toFixed(digits);
  if (Number(body) === 0) return `${body}%`;
  return `${d < 0 ? MINUS : "+"}${body}%`;
}

/** The same change in plain words for Simple: "6 in 100 more often", "2 in 100 less often", "about the same". */
export function changeInHundred(d: number): string {
  const n = Math.round(Math.abs(d) * 100);
  if (n === 0) return "about the same";
  return `${n.toString()} in 100 ${d > 0 ? "more" : "less"} often`;
}

/**
 * ONE WAY to say which book a line is from (Devin, 2026-12-01): "DraftKings line, as of Dec 1, 3:20 PM ET". Market lens only (a book's name is a
 * market word); the time is the quote's snapshot where the screen carries it.
 */
export function bookLineLabel(book: string | null, snapshotUtc: string | null): string | null {
  if (book === null) return null;
  return snapshotUtc === null ? `${bookName(book)} line` : `${bookName(book)} line, as of ${stamp(snapshotUtc)}`;
}
