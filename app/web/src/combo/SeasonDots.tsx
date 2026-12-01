// "His season": a player's actual games this season as dots, one per game, on the same kind of axis as the range panel. Real nights
// only. Under the LINE_CAL_LIVE display lock nothing modelled and no line-hit count or percent appears on this tab: no chance, no line,
// no hit or miss, no percent sign at all. The data is the box score (GET /api/season-log).
import { STAT_NAME } from "./script";
import { DotRender, type DotInfo } from "./DotPlot";
import type { SeasonGame } from "../types";

const STATS = ["pts", "reb", "ast", "fg3m"] as const;
const UNIT: Record<(typeof STATS)[number], string> = { pts: "pts", reb: "reb", ast: "ast", fg3m: "3PM" };

/** The p-th percentile of real values (linear between neighbours), a whole number. */
function pctile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const x = p * (sorted.length - 1);
  const lo = Math.floor(x);
  const hi = Math.ceil(x);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? a;
  return Math.round(a + (b - a) * (x - lo));
}

export function seasonSummary(values: readonly number[]): { n: number; lo: number; hi: number; q25: number; q75: number } | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  return { n: s.length, lo: s[0] ?? 0, hi: s[s.length - 1] ?? 0, q25: pctile(s, 0.25), q75: pctile(s, 0.75) };
}

export function seasonCaption(stat: (typeof STATS)[number], values: readonly number[]): string {
  const m = seasonSummary(values);
  if (m === null) return `No games yet this season.`;
  const range = m.lo === m.hi ? m.lo.toString() : `${m.lo.toString()} to ${m.hi.toString()}`;
  return `${m.n.toString()} ${m.n === 1 ? "game" : "games"}: ${range} ${UNIT[stat]}. Half of them ${m.q25 === m.q75 ? m.q25.toString() : `${m.q25.toString()}–${m.q75.toString()}`}.`;
}

/** What a tapped real game says: facts only, from the box score. */
export function gameText(g: SeasonGame, stat: (typeof STATS)[number]): string {
  return `${g.date}, ${g.opp.length > 0 ? `against ${g.opp}` : "opponent not recorded"}: ${g[stat].toString()} ${UNIT[stat]} in ${Math.round(g.minutes).toString()} minutes.`;
}

export function SeasonTab(props: { name: string; games: readonly SeasonGame[] }) {
  return (
    <div class="stack season">
      <p class="small muted">
        {props.name}'s real games this season, one dot each. These are box-score nights only: no forecast and no line on this tab.
      </p>
      {STATS.map((stat) => {
        const values = props.games.map((g) => g[stat]);
        // newest game first: age 0 is the latest date; each dot keeps its game so a tap can say which one it is
        const byDate = [...props.games].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
        const dotsAsc = byDate.map((g, age) => ({ g, age, v: g[stat] })).sort((a, b) => a.v - b.v || b.age - a.age);
        const sorted = dotsAsc.map((d) => d.v);
        const info: DotInfo[] = dotsAsc.map((d) => ({ age: d.age, text: gameText(d.g, stat) }));
        return (
          <section class="panel season-stat" key={stat}>
            <h2 class="pc-prop-title">{STAT_NAME[stat]?.replace(/^./, (c) => c.toUpperCase())}</h2>
            {values.length > 0 ? <DotRender dots={sorted} line={null} fill={null} caption={seasonCaption(stat, values)} info={info} /> : null}
            <p class="pop-line season-cap">{seasonCaption(stat, values)}</p>
            {values.length > 0 && values.length < 5 ? <p class="small muted">Only {values.length.toString()} games so far.</p> : null}
          </section>
        );
      })}
    </div>
  );
}
