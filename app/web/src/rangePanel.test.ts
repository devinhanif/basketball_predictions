import { readFileSync } from "node:fs";
import { join } from "node:path";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { RangeBody } from "./Chance";
import { bandsFromQ, rawDotplot } from "./combo/dots";
import { SeasonTab, seasonCaption } from "./combo/SeasonDots";
import { bandLines, NOT_RECORDED, whyLine } from "./info";
import type { SeasonGame } from "./types";

// A synthetic star-shaped points forecast (stored quantiles at taus 0.05 to 0.95) and a chance near it. Not a real player.
const Q = [12, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 34, 37];
const p = 0.4855;
const plot = rawDotplot(Q, 22.5, p);
const b = bandsFromQ(Q);
if (b === null) throw new Error("no bands");
const detail = { unit: "pts", statWord: "scoring", q10: b.q10, q25: b.q25, q50: b.q50, q75: b.q75, q90: b.q90, mean: 23.4, sd: 7.04 };

describe("the 'how wide, and why' panel", () => {
  it("both bands are always labelled, even with nothing recorded, and are ordered half inside 8 in 10", () => {
    const empty = bandLines({ unit: "pts", statWord: "scoring", q10: null, q25: null, q50: null, q75: null, q90: null, mean: null, sd: null });
    expect(empty.map((l) => l.label)).toEqual(["Half his nights", "8 in 10 nights"]);
    for (const l of empty) expect(l.value).toBe(NOT_RECORDED);
    expect(b.q10 <= b.q25 && b.q25 <= b.q50 && b.q50 <= b.q75 && b.q75 <= b.q90).toBe(true);
    expect(bandLines(detail).map((l) => l.value)).toEqual(["18\u201328 pts", "15\u201334 pts"]);
    for (const l of bandLines(detail)) expect(l.value).toMatch(/^\d+(–\d+)? pts$/);
  });
  it("the why line uses the player's own spread, never a constant, and is absent without one", () => {
    expect(whyLine({ ...detail, sd: 7.04 })).toContain("about 7 pts");
    expect(whyLine({ ...detail, sd: 11.6 })).toContain("about 12 pts");
    expect(whyLine({ ...detail, sd: 1.46, unit: "ast", statWord: "assisting" })).toContain("about 1.5 ast");
    expect(whyLine({ ...detail, sd: null })).toBeNull();
  });
  it("rendered: labelled bands, the dot caption, the why line and the chips; never 'confidence interval' or 'uncertainty'", () => {
    const html = render(
      h(RangeBody, {
        text: `${Math.round(p * 100).toString()}%`,
        what: "Chance of the over",
        range: null,
        sure: "Calibrated: this kind of chance has been checked against results.",
        dots: plot === null ? null : { plot, side: "over" },
        detail,
        chips: [{ label: "34 min lately (last 15 games)" }, { label: "Game script: blowouts cut starters' minutes", href: "#/player/g/1" }],
      }),
    );
    expect(html).toContain("Half his nights");
    expect(html).toContain("8 in 10 nights");
    expect(html).toMatch(/of 20 nights like tonight/);
    expect(html).toMatch(/That(&#39;|&#x27;|')s normal\./);
    expect(html).toContain("What moves it");
    expect(html).toContain('href="#/player/g/1"');
    expect(html).not.toMatch(/confidence|uncertain/i);
    const src = readFileSync(join(import.meta.dirname, "Chance.tsx"), "utf8") + readFileSync(join(import.meta.dirname, "info.ts"), "utf8");
    expect(src).not.toMatch(/confidence interval|model's uncertainty|model.s uncertainty/i);
  });
  it("Analyst adds the spread, the percentiles, the model and when it was made", () => {
    const html = render(h(RangeBody, { text: "49%", what: "x", range: null, sure: "s", detail, analyst: true, modelLine: "AVG", madeAt: "2026-11-30T18:20:07Z" }));
    expect(html).toMatch(/sd \d+\.\d/);
    expect(html).toContain("q10");
    expect(html).toContain("model AVG");
    expect(html).toContain("12:20 PM CT");
  });
});

describe("His season: real nights only", () => {
  const games: SeasonGame[] = [30, 22, 41, 17, 26, 33].map((pts, i) => ({ date: `2024-11-0${(i + 1).toString()}`, opp: "AAA", minutes: 30 + i, pts, reb: i, ast: 2 * i, fg3m: i % 3 }));
  it("shows the games as dots and a plain caption, with no percent sign, chance, line, hit or miss", () => {
    const markup = render(h(SeasonTab, { name: "Test Player", games }));
    const html = markup.replace(/<[^>]*>/g, " "); // the words on screen (an svg width="100%" is not a number shown)
    expect(html).toContain("6 games: 17 to 41 pts");
    expect(html).not.toContain("%");
    expect(html).not.toMatch(/chance|calibrated|model only|\bhit\b|\bmiss|line \d|over \d|under \d|forecast:/i);
    expect(html).toContain("no forecast and no line on this tab");
    expect(seasonCaption("pts", [])).toBe("No games yet this season.");
  });
  it("the card's season tab asks only the season-log route and the tab file imports no model code", () => {
    const tab = readFileSync(join(import.meta.dirname, "combo", "SeasonDots.tsx"), "utf8");
    expect(tab).not.toMatch(/engine|playerCard|evaluateGameLegs|dotplot\(/);
    expect(readFileSync(join(import.meta.dirname, "pages", "PlayerCard.tsx"), "utf8")).toContain("api.seasonLog(");
  });
});
