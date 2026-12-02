// "Eight ways a game goes": a static Learn page's content. Hindsight, not a forecast: every number describes games that were already played.
//
// Source: docs/reviews/script_count_eda_2026-12-01.md at commit 03783c1b (branch agent/modeler-script-count), section "The best stable set
// (k-means 8) in plain words", and its tables under reports/script_count_eda_2026-12-01/followup/ at the same commit:
//   cluster_profiles_2024.csv (labelling kmeans_8, n_games per cluster: the shares),
//   shifts_2022_23_raw_units.csv (labelling kmeans_8, starters, d_pts and n: the shifts),
//   examples_kmeans_8.csv (the example game for each cluster).
// Usefulness table of the same file: C9 (the four labels) U 0.0108, best stable set (k-means 8) U 0.0072, difference -0.0036 [-0.0052, -0.0019]; the Phone-length block says "about 1%" for scripts in general
// ("knowing the script after the game explains about 1% of a player's surprise") and "weighting the shifts by
// those chances explains 0% of player surprise" (2024, 1,158 games, 23,528 player-games).
// shapes.test.ts pins every number below against these rows so a later edit cannot drift from them. No API call, no tonight's data.

export const SHAPES_SOURCE = {
  doc: "docs/reviews/script_count_eda_2026-12-01.md",
  commit: "03783c1b",
  /** The 2024-25 regular season games the eight shapes were counted over (sum of n_games in cluster_profiles_2024.csv, kmeans_8). */
  shareGames: 1182,
  shareSeason: "2024-25",
  /** The seasons the starters' shifts were measured on (the study's "2022-23" shift window: seasons 2022 and 2023). */
  shiftSeasons: "2022-23 and 2023-24",
  /** The games and player-games behind the two hindsight/pre-game explained-variance figures (2024-25). */
  usefulnessGames: 1158,
  usefulnessPlayerGames: 23528,
  /** Share of a player's surprise explained by knowing the eight shapes after the game: U 0.0072 (k-means 8, 2024-25), under 1%. The study's "about 1%" is about scripts in general. */
  afterTheGameU: 0.0072,
  /** The same for the app's four labels combined (C9): U 0.0108, 1,158 games. */
  fourLabelsU: 0.0108,
  /** Share explained by the pre-game chances of each shape, weighted shifts (the study says 0%). */
  beforeTipPct: 0,
} as const;

export interface Shape {
  id: string;
  name: string;
  /** Share of the season's games, whole percent (rounded, as the study prints it). */
  sharePct: number;
  /** One plain line of what happens. */
  happens: string;
  /** Starters' points against their own trailing mean, signed, in points (starters, 2022-23 and 2023-24 games of this shape). */
  startersPts: number;
  /** Starter player-games the shift is the mean of. */
  startersN: number;
  /** Bench players' points shift, only where the study prints it. */
  benchPts?: number;
  /** Winner first, as the study prints it. */
  example: { winner: string; winnerPts: number; loser: string; loserPts: number; date: string; note?: string };
}

/** Most common first (a fixed order by share; ties keep the study's order). */
export const SHAPES: readonly Shape[] = [
  {
    id: "ordinary-slow",
    name: "Ordinary, slow",
    sharePct: 18,
    happens: "A slower game than expected (pace 3.5 under), with the total about as expected.",
    startersPts: 0.4,
    startersN: 3553,
    example: { winner: "Cavaliers", winnerPts: 122, loser: "Trail Blazers", loserPts: 111, date: "2025-03-25" },
  },
  {
    id: "low-scoring-grind",
    name: "Low-scoring grind",
    sharePct: 16,
    happens: "About 16 points under the expected total, and slow.",
    startersPts: -0.7,
    startersN: 3353,
    example: { winner: "Thunder", winnerPts: 104, loser: "Heat", loserPts: 97, date: "2024-12-20" },
  },
  {
    id: "fast-high-scoring",
    name: "Fast and high-scoring",
    sharePct: 16,
    happens: "About 14 points over the expected total, at a pace 3 above expectation.",
    startersPts: 1.2,
    startersN: 3338,
    example: { winner: "Warriors", winnerPts: 120, loser: "Mavericks", loserPts: 117, date: "2024-11-12" },
  },
  {
    id: "favorite-comfortable",
    name: "Favorite wins comfortably",
    sharePct: 14,
    happens: "The favorite wins by about 17, and it is decided by the second quarter.",
    startersPts: -0.3,
    startersN: 3010,
    example: { winner: "Grizzlies", winnerPts: 124, loser: "76ers", loserPts: 107, date: "2024-11-02" },
  },
  {
    id: "back-and-forth",
    name: "Back-and-forth",
    sharePct: 12,
    happens: "Around 17 lead changes, and it is decided at the end.",
    startersPts: 0.7,
    startersN: 2465,
    example: { winner: "Pistons", winnerPts: 123, loser: "Raptors", loserPts: 114, date: "2025-01-11" },
  },
  {
    id: "favorite-rout",
    name: "Favorite rout",
    sharePct: 12,
    happens: "The favorite wins by about 31, and it is decided by minute 13.",
    startersPts: -2.0,
    startersN: 2047,
    benchPts: 1.2,
    example: { winner: "Mavericks", winnerPts: 137, loser: "Wizards", loserPts: 101, date: "2024-12-05" },
  },
  {
    id: "underdog-rout",
    name: "Underdog rout",
    sharePct: 8,
    happens: "The expected underdog wins by about 21.",
    startersPts: -1.1,
    startersN: 1758,
    example: { winner: "76ers", winnerPts: 111, loser: "Pistons", loserPts: 96, date: "2024-11-30" },
  },
  {
    id: "overtime-thriller",
    name: "Overtime thriller",
    sharePct: 5,
    happens: "Goes to overtime, about 22 points over the expected total.",
    startersPts: 2.2,
    startersN: 1150,
    example: { winner: "Pistons", winnerPts: 123, loser: "Heat", loserPts: 121, date: "2024-11-12", note: "OT" },
  },
];

/** The signed number as printed on a card: a real minus sign, an explicit plus, the unit. */
export function signedPts(n: number): string {
  const body = Math.abs(n).toFixed(1);
  return `${n < 0 ? "−" : "+"}${body} pts`;
}

export function exampleText(e: Shape["example"]): string {
  return `${e.winner} ${e.winnerPts.toString()}, ${e.loser} ${e.loserPts.toString()}${e.note ? ` (${e.note})` : ""}`;
}

/** The frame, said before the cards. */
export const SHAPES_FRAME = {
  lead: "These are descriptions of games that already happened. They are not a forecast, and nothing on this page is a chance for tonight.",
  after: "Once a game is over, knowing which of the eight shapes it took explains less than 1% of how far players landed from their usual.",
  before: "Before tip, the chances of each shape add about nothing to a player forecast (0%).",
  fourLabels: "The app's four labels (blowout, close game, high-scoring, low-scoring) carry a little more of that information than the eight do (1.08% against 0.72%, 1,158 games), so the eight are for understanding.",
} as const;
