// How each team plays: the five facts (four factors and pace), the words for them, and the bar geometry. Pure; no UI.
// These are descriptions of games already played. Nothing here forecasts: no chance, no "edge", no "expected tonight".
import type { FactorLeague, FactorTeam } from "./types";

export type FactorKey = "efg_pct" | "tov_pct" | "oreb_pct" | "ft_rate" | "pace";

export interface FactorDef {
  key: FactorKey;
  /** the name in plain words */
  name: string;
  /** the textbook name, for the info popover and the Analyst look */
  formal: string;
  /** one line: what it means */
  says: string;
  /** how it is worked out, for the popover */
  how: string;
  unit: "pct" | "poss";
}

export const FACTORS: readonly FactorDef[] = [
  {
    key: "efg_pct",
    name: "Shooting",
    formal: "Effective field-goal percentage",
    says: "How accurate the team's shots are, with a three counted as worth one and a half twos.",
    how: "(made shots + half the made threes) / shots tried",
    unit: "pct",
  },
  {
    key: "tov_pct",
    name: "Giveaways",
    formal: "Turnover rate",
    says: "The share of the team's trips down the floor that end in a turnover.",
    how: "turnovers / (shots tried + 0.44 x free throws tried + turnovers)",
    unit: "pct",
  },
  {
    key: "oreb_pct",
    name: "Second chances",
    formal: "Offensive rebound rate",
    says: "Of the rebounds available after the team's own misses, the share it grabs.",
    how: "offensive rebounds / (offensive rebounds + the opponent's defensive rebounds)",
    unit: "pct",
  },
  {
    key: "ft_rate",
    name: "Getting to the line",
    formal: "Free-throw rate",
    says: "How many free throws the team tries for every shot from the floor.",
    how: "free throws tried / shots tried",
    unit: "pct",
  },
  {
    key: "pace",
    name: "Pace",
    formal: "Possessions per 48 minutes",
    says: "How many trips down the floor the team plays in a full game.",
    how: "48 x (the two teams' possessions, averaged) / (player-minutes / 5)",
    unit: "poss",
  },
];

/** A season-so-far count worth reading as a small sample: the number is always shown, and below this the page says it is early. */
export const EARLY_GAMES = 10;

export function valueOf(t: FactorTeam | FactorLeague, k: FactorKey): number | null {
  const v = t[k];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** What the team's opponents did against it: the same factor, defence side (not defined for pace). */
export function allowedOf(t: FactorTeam, k: FactorKey): number | null {
  if (k === "pace") return null;
  const v = t[`opp_${k}`];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** "54.1%" for a rate, "101.3" for pace. */
export function factorText(v: number | null, unit: FactorDef["unit"]): string {
  if (v === null) return "not stored";
  return unit === "pct" ? `${(v * 100).toFixed(1)}%` : v.toFixed(1);
}

/**
 * The scale one factor's dots share: the values (both teams and the league) with room either side, so a difference is visible and
 * nothing sits on the edge. It does NOT start at zero, which is why a value is drawn as a DOT (read by position on a common scale) and never as a
 * bar (read by length; a bar on a cut-off axis would draw a 1.03x gap as 1.45x). The page prints the scale's two ends. Null when there is nothing to draw.
 */
export function axisOf(values: readonly (number | null)[]): { lo: number; hi: number } | null {
  const v = values.filter((x): x is number => x !== null);
  if (v.length === 0) return null;
  const mn = Math.min(...v);
  const mx = Math.max(...v);
  const span = Math.max(mx - mn, Math.abs(mx) * 0.03, 1e-9);
  return { lo: Math.max(0, mn - span), hi: mx + span };
}

/** Where a value sits on the axis, 0 to 100 (clamped). */
export function placeOn(axis: { lo: number; hi: number }, v: number): number {
  return Math.min(100, Math.max(0, ((v - axis.lo) / (axis.hi - axis.lo)) * 100));
}
