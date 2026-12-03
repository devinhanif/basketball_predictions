// Unit 1: how each team plays. The numbers come from the API's rows and nothing else; no chance, no edge, no claim about tonight.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import { resetPrefsCache, setPref } from "./prefs";
import { axisOf, FACTORS, factorText, placeOn } from "./teamFactors";
import type { FactorsView, FactorTeam } from "./types";
import { FactorsBody } from "./pages/GameTeams";

const team = (side: "home" | "away", abbr: string, n: number, over: Partial<FactorTeam> = {}): FactorTeam => ({
  side,
  team: { id: side === "home" ? 1 : 2, abbr },
  n_games: n,
  poss_source: "pbp",
  pace: 99.5,
  efg_pct: 0.541,
  tov_pct: 0.123,
  oreb_pct: 0.271,
  ft_rate: 0.213,
  opp_efg_pct: 0.52,
  opp_tov_pct: 0.14,
  opp_oreb_pct: 0.26,
  opp_ft_rate: 0.2,
  ...over,
});
const VIEW: FactorsView = {
  game_id: "g",
  available: true,
  before_date: "2026-12-01",
  season: [team("home", "HOM", 21), team("away", "AWY", 3, { efg_pct: 0.487, pace: 103.2 })],
  league: { n_teams: 30, pace: 100.4, efg_pct: 0.535, tov_pct: 0.13, oreb_pct: 0.265, ft_rate: 0.22 },
  final: false,
  played: [],
  notes: ["A caveat that came from the API."],
};
const html = (f: FactorsView, showPlayed = false): string => render(h(FactorsBody, { f, showPlayed }));

beforeEach(() => {
  resetPrefsCache();
});

describe("axis and words", () => {
  it("an axis has room on both sides and the value sits inside it", () => {
    const a = axisOf([0.5, 0.55, 0.53]);
    expect(a).not.toBeNull();
    if (a === null) return;
    expect(a.lo).toBeLessThan(0.5);
    expect(a.hi).toBeGreaterThan(0.55);
    expect(placeOn(a, 0.5)).toBeGreaterThan(0);
    expect(placeOn(a, 0.55)).toBeLessThan(100);
    expect(placeOn(a, 9)).toBe(100);
  });
  it("nothing to draw gives no axis; equal values still do", () => {
    expect(axisOf([null, null])).toBeNull();
    expect(axisOf([0.5, 0.5])).not.toBeNull();
  });
  it("rates read as percents, pace as a plain number, a missing value as not stored", () => {
    expect(factorText(0.5413, "pct")).toBe("54.1%");
    expect(factorText(101.26, "poss")).toBe("101.3");
    expect(factorText(null, "pct")).toBe("not stored");
  });
  it("each factor has a plain name, one line and its formula", () => {
    expect(FACTORS.map((f) => f.key)).toEqual(["efg_pct", "tov_pct", "oreb_pct", "ft_rate", "pace"]);
    for (const f of FACTORS) {
      expect(f.name.length).toBeGreaterThan(3);
      expect(f.says.endsWith(".")).toBe(true);
      expect(f.says.includes("\n")).toBe(false);
    }
  });
});

describe("the section", () => {
  it("shows both teams for all five facts, the league mark, and the through-date with each team's games", () => {
    const out = html(VIEW);
    for (const f of FACTORS) expect(out).toContain(f.name);
    for (const s of ["54.1%", "48.7%", "103.2", "league 53.5%", "HOM 21 games", "AWY 3 games", "30 teams"]) expect(out).toContain(s);
    expect(out).toContain("Dec 1, 2026");
    expect((out.match(/class="hf-lg"/g) ?? []).length).toBe(10);
    expect((out.match(/class="hf-row"/g) ?? []).length).toBe(5);
  });
  it("m-3: values are dots on one scale, never bars: no filled length is drawn, and the scale says position is the value", () => {
    const out = html(VIEW);
    expect(out).not.toContain("hf-fill");
    expect(out).not.toMatch(/class="hf-dot" style="width/);
    expect((out.match(/class="hf-dot"/g) ?? []).length).toBe(10);
    expect(out).toContain("a dot's place on it is the value");
  });
  it("a team with few games keeps its count and the page says it is early", () => {
    const out = html(VIEW);
    expect(out).toContain("AWY has played 3 games");
    expect(out).toContain("can move a lot");
    expect(html({ ...VIEW, season: [team("home", "HOM", 21), team("away", "AWY", 1)] })).toContain("AWY has played 1 game,");
  });
  it("every bar is named: a label, a value and the info button", () => {
    const out = html(VIEW);
    expect(out).toContain('aria-label="What shooting means"');
    expect((out.match(/role="img"/g) ?? []).length).toBe(10);
    // Analyst keeps each row's own scale line; Simple says how to read the scales once (soft orbit, fewer words)
    expect(out).not.toMatch(/scale runs from/);
    setPref("mode", "analyst");
    expect(html(VIEW)).toMatch(/scale runs from/);
  });
  it("is facts: no chance, edge, pick or tonight-claim words", () => {
    const out = html(VIEW).toLowerCase().replace(/<[^>]*>/g, " ");
    expect(out).not.toMatch(/\bedge\b|\bpick\b|\bchance\b|\bexpected\b|\bpredict|\bbet\b/);
    expect(out).toContain("they do not say who wins a game");
  });
  it("the game's own rows appear only when asked for, beside the season rows", () => {
    const played = [team("home", "HOM", 1, { efg_pct: 0.6 }), team("away", "AWY", 1, { efg_pct: 0.4 })];
    const v = { ...VIEW, final: true, played };
    expect(html(v, false)).not.toContain("this game");
    const shown = html(v, true);
    expect(shown).toContain("this game 60.0%");
    expect(shown).toContain("this game 40.0%");
    expect(html({ ...v, played: [] }, true)).toContain("not in this copy of the data yet");
  });
  it("opponents' numbers appear in the Analyst look only", () => {
    expect(html(VIEW)).not.toContain("opponents ");
    setPref("mode", "analyst");
    expect(html(VIEW)).toContain("opponents 52.0%");
  });
  it("one team on record is said plainly, not drawn", () => {
    const out = html({ ...VIEW, season: [team("home", "HOM", 4)] });
    expect(out).toContain("nothing to put side by side");
    expect(out).not.toContain("hf-row");
  });
});
