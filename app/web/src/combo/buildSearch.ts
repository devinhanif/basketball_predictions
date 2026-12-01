// Search for the slip builder: a player or a team, typed, forgiving of partial names, accents, case and punctuation.
export const norm = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export interface Searchable {
  name: string;
  /** team abbreviations and any longer names the screen knows ("BOS", "Boston Celtics") */
  teams: readonly string[];
}

/** 0 = no match; larger is a better match. Every typed word must match: a prefix of a name word or team word scores 3, anywhere in the name 1 (3+ letters). */
export function searchScore(query: string, c: Searchable): number {
  const q = norm(query);
  if (q === "") return 0;
  const nameWords = norm(c.name).split(" ");
  const teamWords = c.teams.flatMap((t) => norm(t).split(" "));
  const codes = c.teams.map((t) => norm(t)).filter((t) => t.length === 3); // a team's three-letter code, typed whole, outranks a name prefix (m5)
  const whole = norm(c.name);
  let total = 0;
  for (const w of q.split(" ")) {
    if (w.length === 3 && codes.includes(w)) total += 4;
    else if (nameWords.some((x) => x.startsWith(w))) total += 3;
    else if (teamWords.some((x) => x.startsWith(w))) total += 2;
    else if (w.length >= 3 && whole.includes(w)) total += 1;
    else return 0;
  }
  return total;
}

/** The candidates that match, best first (ties keep their given order). */
export function searchRank<T extends Searchable>(query: string, items: readonly T[]): T[] {
  return items
    .map((it, i) => ({ it, i, s: searchScore(query, it) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.it);
}

/** Nicknames for the search ("celtics" finds BOS): static names, no numbers. */
const NAMES: Record<string, string> = {
  ATL: "Atlanta Hawks", BOS: "Boston Celtics", BKN: "Brooklyn Nets", CHA: "Charlotte Hornets", CHI: "Chicago Bulls", CLE: "Cleveland Cavaliers",
  DAL: "Dallas Mavericks", DEN: "Denver Nuggets", DET: "Detroit Pistons", GSW: "Golden State Warriors", HOU: "Houston Rockets", IND: "Indiana Pacers",
  LAC: "Los Angeles Clippers", LAL: "Los Angeles Lakers", MEM: "Memphis Grizzlies", MIA: "Miami Heat", MIL: "Milwaukee Bucks", MIN: "Minnesota Timberwolves",
  NOP: "New Orleans Pelicans", NYK: "New York Knicks", OKC: "Oklahoma City Thunder", ORL: "Orlando Magic", PHI: "Philadelphia 76ers", PHX: "Phoenix Suns",
  POR: "Portland Trail Blazers", SAC: "Sacramento Kings", SAS: "San Antonio Spurs", TOR: "Toronto Raptors", UTA: "Utah Jazz", WAS: "Washington Wizards",
};
export const teamWords = (abbr: string): string[] => (NAMES[abbr] === undefined ? [] : [NAMES[abbr]]);
