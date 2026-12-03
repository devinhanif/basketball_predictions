// WAVE 2 FIX ROUND (adversary review 2026-12-02, WOUNDED), group 1.
// B1: wherever a prop's chance is in the open, the forecast's made-at line is in the open too (not inside a closed <details>), in both looks.
// Minor 1: the card's main prop and the line slider are swept at a bound (they were unguarded: mutants M1, M3, M11 survived).
// Synthetic inputs on the committed 2024-25 combo fixture only (no export, no season 2025).
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import night from "../../fixtures/combo/combo_2024-11-12.json";
import { LineSlider } from "./CardDetail";
import { chanceText } from "./format";
import { BOUND_REASON } from "./leg";
import { resetPrefsCache, setPref } from "./prefs";
import { Headline, madeLine } from "./pages/LegLine";
import { AltBlock, PropBlock } from "./pages/PlayerCard";
import { attrs, boundTokens, strip } from "./boundSweep";
import { SCRIPTS } from "./combo/types";
import type { ComboPayload } from "./combo/types";
import type { CardProp } from "./combo/playerCard";
import type { CardView, PropView } from "./types";
import type { LegBreakdown } from "./legTypes";

const P = night as unknown as ComboPayload;
const G = P.games[0];
if (G === undefined) throw new Error("fixture has no game");
const MADE = "synthetic fixture stamp; made 2024-11-12T20:00:00Z";
/** What a reader sees without opening anything: the markup with every <details> body removed (its <summary> stays). */
const open = (html: string): string => html.replace(/<details[\s\S]*?<\/details>/g, (d) => (/<summary[\s\S]*?<\/summary>/.exec(d) ?? [""])[0]);

const leg = (p: number): LegBreakdown =>
  ({
    game_id: "g",
    player_id: 1,
    player: "Synthetic Star",
    team: "HOM",
    opponent: "AWY",
    stat: "pts",
    label: "points",
    line: 20.5,
    side: "over",
    model: { available: true, p_hit: p, p_over: p, p_under: 1 - p, p_push: 0, mean: 21, typical: 21, extrapolated: false, p_source: "line_cal", no_cal_here: false, stamp: MADE, source: "synthetic", source_label: "Synthetic", say: "", reason: "" },
    ladder: [],
    ladder_n10: 10,
    ladder_n5: 5,
    last10: { hits: 6, n: 10, avg: 21, values: [] },
    last5: { hits: 3, n: 5, avg: 21, values: [] },
    prices: { books: [] },
    role: { say: "" },
    season: { hits: 0, n: 0, avg: null },
  }) as unknown as LegBreakdown;

const gp = (p: number): PropView =>
  ({
    line: 20.5,
    line_source: "posted",
    q: [10, 12, 14, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 34, 37],
    taus: [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95],
    model_p_over: p,
    model_p_under: 1 - p,
    extrapolated: false,
    model_p_source: "line_cal",
    forecast_stamp: MADE,
    model_label: "Fixture model",
    forecast_mean: 22,
    forecast_sd: 6,
    rung_cal: { book: "draftkings", main_line: 20.5, price_at: null, map_version: "rung_cal_map_v1", map_sha8: "116f4480", lines: [{ line: 14.5, p_over: 0.97 }, { line: 20.5, p_over: p }, { line: 30.5, p_over: 0.03 }] },
  }) as unknown as PropView;

const cardProp = (over: number): CardProp => ({
  stat: "pts",
  line: 20.5,
  now: { over, under: 1 - over },
  // the game-shape chances are kept off the bounds here, so the sweep isolates the main prop's own chance (the shapes are the B2 group)
  script: Object.fromEntries(SCRIPTS.map((s) => [s, { over: { p: 0.5, change: 0.5 - over }, under: { p: 0.5, change: over - 0.5 } }])) as CardProp["script"],
});
const propBlock = (over: number, side: "over" | "under", analyst = false): string =>
  render(h(PropBlock, { stat: "pts", prop: cardProp(over), side, game: G, shared: P.shared, gp: gp(over), analyst, highlight: null, playerId: 1, minutes: null, pPlay: null }));

describe("B1: the forecast's made-at line is in the open wherever the chance is", () => {
  beforeEach(() => {
    resetPrefsCache();
  });
  it("says when, in plain words, from the stored stamp", () => {
    expect(madeLine(MADE)).toMatch(/^Forecast made Nov 12, \d+:\d\d (AM|PM) ET, before tip$/);
    expect(madeLine("no time here")).toBeNull();
  });
  for (const mode of ["simple", "analyst"] as const) {
    it(`${mode}: the one-line page's headline chance sits beside its made-at line, outside any fold`, () => {
      setPref("mode", mode);
      const out = open(render(h(Headline, { data: leg(0.62), row: null, side: "over", line: 20.5, fresh: true, market: false })));
      expect(out).toMatch(/62%/);
      expect(strip(out)).toContain(madeLine(MADE) ?? "missing");
    });
    it(`${mode}: the card's main prop and a picked line show their chance with the made-at line, outside any fold`, () => {
      setPref("mode", mode);
      for (const out of [propBlock(0.62, "over", mode === "analyst"), render(h(AltBlock, { gameId: "g", playerId: 1, stat: "pts", gp: gp(0.62), line: 20.5, side: "over", analyst: mode === "analyst", picker: null }))]) {
        expect(out).toContain("62%");
        expect(strip(open(out))).toContain(madeLine(MADE) ?? "missing");
      }
    });
  }
});

describe("R1 on the card's main prop and the line slider: a checked chance prints exact at the ends (Devin, 2026-12-03)", () => {
  beforeEach(() => {
    resetPrefsCache();
    setPref("mode", "simple");
  });
  for (const [over, side] of [
    [0.97, "over"],
    [0.97, "under"],
    [0.03, "over"],
  ] as const) {
    it(`main prop at ${chanceText(side === "over" ? over : 1 - over)} (${side}): the exact number in the text, on the chance's button and in the bars' aria text, and the run is offered`, () => {
      const raw = propBlock(over, side);
      const chance = side === "over" ? over : 1 - over;
      expect(strip(raw)).toContain(chanceText(chance));
      expect(boundTokens(strip(raw))).toEqual([]);
      expect(boundTokens(attrs(raw))).toEqual([]);
      const button = (/aria-label="(Chance of the [^"]*)"/.exec(raw)?.[1] ?? "").replace(/&lt;/g, "<");
      expect(button).toContain(chanceText(chance));
      // the game-shape bars speak tonight's number too, and it is the same exact number
      expect(attrs(raw)).toContain(`than tonight's ${chanceText(chance)}`);
      expect(strip(raw)).not.toContain(BOUND_REASON);
      expect(raw).toMatch(/Run 1,000 nights/);
    });
  }
  it("the line slider's big numbers and its bar say the exact checked number at an end line", () => {
    const card = {
      prop_id: "p",
      game_id: "g",
      player_id: 1,
      player: "Synthetic Star",
      team: "HOM",
      opponent: "AWY",
      home: true,
      stat: "fg3m",
      line: 2.5,
      line_source: "posted",
      over_price: null,
      under_price: null,
      price_book: null,
      book_main_line: 2.5,
      rung_cal: { book: "draftkings", main_line: 2.5, price_at: null, map_version: "rung_cal_map_v1", map_sha8: "116f4480", lines: [{ line: 2.5, p_over: 0.97 }] },
      line_cal: null,
      line_cal_null_reason: null,
      dist: { method: "exact", n: 100, p_ge: [1, 0.99, 0.98, 0.97, 0.5, 0.2, 0.05], line_min: 0.5, line_max: 5.5, mean: 3.4 },
      stats: null,
      forecast_stamp: MADE,
      model_label: "Synthetic",
      model_source: "fixture",
      tip_utc: "2024-11-12T00:00:00Z",
      minutes: null,
    } as unknown as CardView;
    const raw = render(h(LineSlider, { card }));
    const big = [...raw.matchAll(/class="big-num num">([^<]*)</g)].map((m) => m[1]);
    expect(big).toEqual(["97%", "3%"]);
    expect(boundTokens(strip(raw))).toEqual([]);
    expect(boundTokens(attrs(raw))).toEqual([]);
    expect(attrs(raw)).toContain("over 97%, under 3%");
  });
});
