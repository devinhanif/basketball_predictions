// Unit 1 (round 2b): "Eight ways a game goes". The numbers are the study's, quoted from its rows; the data file may not drift from them.
import { readFileSync } from "node:fs";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import { Shapes } from "./pages/Shapes";
import { resetPrefsCache, setPref } from "./prefs";
import { parse, shapesHref } from "./router";
import { exampleText, SHAPES, SHAPES_FRAME, SHAPES_SOURCE, signedPts } from "./shapes";

// The rows, as the study prints them: docs/reviews/script_count_eda_2026-12-01.md at 03783c1b, "The best stable set (k-means 8) in plain words",
// with each row's cluster in reports/script_count_eda_2026-12-01/followup/{cluster_profiles_2024,shifts_2022_23_raw_units,examples_kmeans_8}.csv.
// [id, cluster, n_games (cluster_profiles_2024.csv), share % (table), starters d_pts (table; csv raw), starter n (shifts csv), example (table, winner first)]
const STUDY: ReadonlyArray<readonly [string, number, number, number, number, number, string]> = [
  ["low-scoring-grind", 0, 194, 16, -0.7, 3353, "Thunder 104, Heat 97"],
  ["back-and-forth", 1, 138, 12, 0.7, 2465, "Pistons 123, Raptors 114"],
  ["underdog-rout", 2, 92, 8, -1.1, 1758, "76ers 111, Pistons 96"],
  ["favorite-comfortable", 3, 165, 14, -0.3, 3010, "Grizzlies 124, 76ers 107"],
  ["overtime-thriller", 4, 57, 5, 2.2, 1150, "Pistons 123, Heat 121 (OT)"],
  ["ordinary-slow", 5, 208, 18, 0.4, 3553, "Cavaliers 122, Trail Blazers 111"],
  ["favorite-rout", 6, 138, 12, -2.0, 2047, "Mavericks 137, Wizards 101"],
  ["fast-high-scoring", 7, 190, 16, 1.2, 3338, "Warriors 120, Mavericks 117"],
];
const DATES: Record<string, string> = {
  "low-scoring-grind": "2024-12-20", "back-and-forth": "2025-01-11", "underdog-rout": "2024-11-30", "favorite-comfortable": "2024-11-02",
  "overtime-thriller": "2024-11-12", "ordinary-slow": "2025-03-25", "favorite-rout": "2024-12-05", "fast-high-scoring": "2024-11-12",
};

const html = (): string => render(h(Shapes, {}));
const text = (s: string): string => s.replace(/<[^>]*>/g, " ").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ");

beforeEach(() => {
  resetPrefsCache();
});

describe("the eight shapes match the study's rows", () => {
  it("there are eight, one per cluster, each once", () => {
    expect(SHAPES).toHaveLength(8);
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(8);
    expect(STUDY.map((r) => r[0]).sort()).toEqual(SHAPES.map((s) => s.id).sort());
  });
  it("every share, shift, n and example is the study's", () => {
    for (const [id, , , share, shift, n, example] of STUDY) {
      const s = SHAPES.find((x) => x.id === id);
      expect(s, id).toBeDefined();
      expect(s?.sharePct, `${id} share`).toBe(share);
      expect(s?.startersPts, `${id} starters`).toBe(shift);
      expect(s?.startersN, `${id} n`).toBe(n);
      expect(s === undefined ? "" : exampleText(s.example), `${id} example`).toBe(example);
      expect(s?.example.date, `${id} date`).toBe(DATES[id]);
    }
  });
  it("the favorite rout's bench shift is the study's +1.2, and no other card has one", () => {
    expect(SHAPES.find((s) => s.id === "favorite-rout")?.benchPts).toBe(1.2);
    expect(SHAPES.filter((s) => s.benchPts !== undefined)).toHaveLength(1);
  });
  it("each share is the rounded n_games over the season's games, and the games add to the stated n", () => {
    const total = STUDY.reduce((a, r) => a + r[2], 0);
    expect(total).toBe(SHAPES_SOURCE.shareGames);
    for (const [id, , n, share] of STUDY) expect(Math.round((100 * n) / total), id).toBe(share);
  });
  it("the frame's numbers are the study's: about 1% after the game, 0% before tip, 1,158 games, 23,528 player-games", () => {
    expect(SHAPES_SOURCE.afterTheGameU).toBe(0.0072);
    expect(SHAPES_SOURCE.fourLabelsU).toBe(0.0108);
    expect(SHAPES_SOURCE.beforeTipPct).toBe(0);
    expect(SHAPES_SOURCE.usefulnessGames).toBe(1158);
    expect(SHAPES_SOURCE.usefulnessPlayerGames).toBe(23528);
    expect(SHAPES_FRAME.after).toContain("less than 1%");
    expect(SHAPES_FRAME.after).not.toContain("about 1%");
    // m-1: the four labels carry a little MORE than the eight (0.0108 against 0.0072), never "the same"
    expect(SHAPES_FRAME.fourLabels).toContain("a little more of that information than the eight do (1.08% against 0.72%, 1,158 games)");
    expect(SHAPES_FRAME.fourLabels).not.toMatch(/same information/);
    expect(SHAPES_SOURCE.fourLabelsU).toBeGreaterThan(SHAPES_SOURCE.afterTheGameU);
    expect(SHAPES_FRAME.before).toContain("(0%)");
  });
  it("the source path and commit are named in the data file", () => {
    const src = readFileSync(new URL("./shapes.ts", import.meta.url), "utf8");
    expect(src).toContain("docs/reviews/script_count_eda_2026-12-01.md");
    expect(src).toContain("03783c1b");
    expect(SHAPES_SOURCE.commit).toBe("03783c1b");
  });
  it("signed numbers carry a sign and the unit", () => {
    expect(signedPts(-0.7)).toBe("−0.7 pts");
    expect(signedPts(2.2)).toBe("+2.2 pts");
  });
});

describe("the page", () => {
  it("states the honest frame before the first card", () => {
    const t = text(html());
    const frame = t.indexOf("These are descriptions of games that already happened");
    const firstCard = t.indexOf(SHAPES[0]?.name ?? "?");
    expect(frame).toBeGreaterThan(-1);
    expect(firstCard).toBeGreaterThan(frame);
    for (const part of [SHAPES_FRAME.lead, SHAPES_FRAME.after, SHAPES_FRAME.before, SHAPES_FRAME.fourLabels]) expect(t.indexOf(part.replace(/'/g, "'"))).toBeGreaterThan(-1);
    expect(t).toContain("1,158 games");
    expect(t).toContain("23,528 player-games");
  });
  it("says its n and seasons once: shares from 1,182 games of 2024-25, shifts from 2022-23 and 2023-24", () => {
    const t = text(html());
    expect(t.match(/1,182 games/g)).toHaveLength(1);
    expect(t.match(/2022-23 and 2023-24/g)).toHaveLength(1);
    expect(t.match(/2024-25/g)?.length).toBeGreaterThanOrEqual(2);
  });
  it("draws eight cards with name, share, line, signed shift with unit, n and example", () => {
    const h8 = html();
    expect(h8.match(/class="shape-card"/g)).toHaveLength(8);
    const t = text(h8);
    for (const s of SHAPES) {
      expect(t, s.id).toContain(s.name);
      expect(t, s.id).toContain(`${s.sharePct.toString()}% of games`);
      expect(t, s.id).toContain(signedPts(s.startersPts));
      expect(t, s.id).toContain(exampleText(s.example));
    }
    expect(t).toContain("+1.2 pts");
  });
  it("gives no chance for tonight, no 'likely', no price word, no 'checked', and no link to a player, a leg or props", () => {
    const h8 = html();
    const t = text(h8);
    expect(t).not.toMatch(/likely|\bodds\b|\bprice|\bstake|\bpayout|\bbet\b|checked|\bedge\b|\bparlay/i);
    // "tonight" appears once, in the sentence that says the page has no chance for tonight.
    expect(t.match(/tonight/gi)).toHaveLength(1);
    expect(t).toContain("nothing on this page is a chance for tonight");
    expect(h8).not.toMatch(/href="#\/(player|leg|props|game)/);
    const links = [...h8.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(links).toEqual(["#/combo"]);
  });
  it("is the same in both looks (no per-look number; Simple only folds the page's description behind a tap)", () => {
    const nums = (x: string): string[] => x.replace(/<[^>]+>/g, " ").match(/\d[\d.,]*%?/g) ?? [];
    const base = html();
    setPref("mode", "analyst");
    expect(nums(html())).toEqual(nums(base));
  });
});

describe("reachable", () => {
  it("has its own route and nothing extra parses", () => {
    expect(parse(shapesHref(false))).toEqual({ name: "shapes" });
    expect(parse("#/shapes/extra").name).toBe("notfound");
    expect(parse("#/shapes?x=1").name).toBe("notfound");
  });
  it("is linked from the 'If the game goes like this' screen, the key terms page and the search index", () => {
    const rd = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");
    expect(rd("./combo/ComboScript.tsx")).toContain("shapesHref()");
    expect(rd("./pages/Terms.tsx")).toContain("shapesHref()");
    expect(rd("./shellData.ts")).toContain("shapesHref()");
  });
  it("the page file makes no API call and reads nothing about tonight", () => {
    const src = readFileSync(new URL("./pages/Shapes.tsx", import.meta.url), "utf8") + readFileSync(new URL("./shapes.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/useLoad|fetch\(|api\.|from "\.\.\/api"|from "\.\/api"/);
  });
});
