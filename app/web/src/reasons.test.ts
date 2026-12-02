// Unit 3 (round 2b), the screen half: the block shows the API's items and nothing else. The templates and their guards are pinned in
// app/api/tests/test_reasons.py at the API boundary.
import { readFileSync } from "node:fs";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { ReasonsList, knownText } from "./pages/ForecastInputs";
import type { Reasons } from "./types";

const read = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");
const API_SRC = readFileSync(new URL("../../api/src/parlayhitters_api/reasons.py", import.meta.url), "utf8");
const HEADING = "What the forecast is looking at";
const NOTE = "These are the inputs we can show, not a full account. Most of what moves a player's night is minutes, and nobody knows those before tip.";
const R: Reasons = {
  game_id: "g",
  player_id: 7,
  stat: "pts",
  available: true,
  heading: HEADING,
  note: NOTE,
  made_at: "2026-12-01T14:00:27Z",
  items: [
    { kind: "minutes", text: "Projected for 33 minutes tonight; he has averaged 34 over his last 10 games.", known_at: "2026-12-01T14:00:27Z", source: "prop_grids.proj_minutes, box_scores" },
    { kind: "role", text: "Started 10 of his last 10 games.", known_at: "2026-11-29", source: "box_scores" },
    { kind: "teammate_out", text: "Dennis Schröder is out tonight, per the 5:15 pm ET report.", known_at: "2026-11-25T22:15:00+00:00", source: "injury_report" },
  ],
};
const text = (s: string): string => s.replace(/<[^>]*>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ");

describe("the block", () => {
  it("has the fixed heading and the fixed sentence, which are the API's", () => {
    expect(API_SRC).toContain(`HEADING = "${HEADING}"`);
    const block = /NOTE = \(([\s\S]*?)\n\)/.exec(API_SRC)?.[1] ?? "";
    expect([...block.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).join("")).toBe(NOTE);
    const t = text(render(h(ReasonsList, { r: R })));
    expect(t).toContain(HEADING);
    expect(t).toContain(NOTE);
    expect(t).not.toMatch(/\bwhy\b/i);
  });
  it("lists the items in the API's order, each with its time, and no percent", () => {
    const html = render(h(ReasonsList, { r: R }));
    const t = text(html);
    expect(html.match(/class="fi-item"/g)).toHaveLength(3);
    expect(t.indexOf("Projected for 33")).toBeLessThan(t.indexOf("Started 10"));
    expect(t.indexOf("Started 10")).toBeLessThan(t.indexOf("is out tonight"));
    expect(t).not.toMatch(/pace/i); // B-2: the opponent's pace is not an input of the prop model
    expect(t).toContain("known Dec 1, 9:00 AM ET");
    expect(t).toContain("games through Nov 29, 2026");
    expect(t).not.toContain("%");
  });
  it("is absent when the API says it is not available or has no item", () => {
    expect(render(h(ReasonsList, { r: { ...R, available: false, items: [] } }))).toBe("");
    expect(render(h(ReasonsList, { r: { ...R, items: [] } }))).toBe("");
  });
  it("folds under its heading on the card and stays open on the leg page", () => {
    expect(render(h(ReasonsList, { r: R, level: 3, collapsible: true }))).toMatch(/<details[^>]*><summary><h3[^>]*>What the forecast is looking at/);
    expect(render(h(ReasonsList, { r: R }))).toMatch(/<section[^>]*><h2/);
  });
  it("reads an instant and a date", () => {
    expect(knownText("2026-12-01T22:45:00+00:00")).toBe("known Dec 1, 5:45 PM ET");
    expect(knownText("2026-11-30")).toBe("games through Nov 30, 2026");
  });
});

describe("the screens only carry what the API sends", () => {
  it("the component holds no template words of its own", () => {
    const src = read("./pages/ForecastInputs.tsx");
    for (const w of ["Projected for", "Started", "out tonight", "fastest pace", "averaged", "forecast for him"]) expect(src.includes(w), w).toBe(false);
  });
  it("is on the leg page (model stats, not the snapshot) and on each prop of the player card (open props, not the snapshot)", () => {
    expect(read("./pages/Leg.tsx")).toContain("modelStat && !IS_ARTIFACT ? <ForecastInputs");
    const card = read("./pages/PlayerCard.tsx");
    expect(card.match(/<ForecastInputs/g)).toHaveLength(2);
    expect(card.match(/open && !IS_ARTIFACT \? <ForecastInputs/g)).toHaveLength(2);
  });
  it("asks the API with a GET and treats a 404 as not available", () => {
    const api = read("./api.ts");
    expect(api).toContain("reasons: (g: string, p: number, s: string) => getOptional<Reasons>(`/api/reasons/");
  });
});
