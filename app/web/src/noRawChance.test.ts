// Devin, 2026-11-30 (M4, re-review N1): a raw "model only" chance is hidden everywhere, on the leg page, the Swipe slider and the Explore
// leg view alike. Synthetic inputs only (no export, no season 2025); a calibrated source still prints its number.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import { LineSlider } from "./CardDetail";
import { Lab } from "./Explore";
import { Ladder, ModelPanel } from "./pages/LegHistory";
import { resetPrefsCache, setPref } from "./prefs";
import { withMainLine } from "./combo/engine";
import { read } from "./slider";
import type { StatGrid } from "./combo/types";
import type { CardView } from "./types";
import type { LegBreakdown } from "./legTypes";

const PGE = [1, 0.95, 0.85, 0.65, 0.35, 0.15, 0.05];
const model = (source: "line_cal" | "rung_cal" | "model") => ({
  available: true,
  p_hit: 0.6173,
  p_over: 0.6173,
  p_under: 0.3827,
  p_push: 0,
  mean: 2.9,
  typical: 3,
  extrapolated: false,
  p_source: source,
  no_cal_here: false,
  stamp: "x",
  source: "synthetic",
  source_label: "Synthetic",
  say: "",
  reason: "",
});
const rows = (source: "line_cal" | "rung_cal" | "model") =>
  [1.5, 2.5, 3.5].map((line, i) => ({ line, l10_over: 5, l10_under: 5, l10_push: 0, l5_over: 2, l5_under: 3, l5_push: 0, model_over: 0.6173 - i * 0.1, model_under: 0.3827 + i * 0.1, model_source: source, over_price: null, under_price: null }));
const leg = (source: "line_cal" | "rung_cal" | "model"): LegBreakdown =>
  ({
    game_id: "g",
    player_id: 1,
    player: "Synthetic Star",
    team: "HOM",
    opponent: "AWY",
    stat: "pts",
    label: "points",
    line: 2.5,
    side: "over",
    model: model(source),
    ladder: rows(source),
    ladder_n10: 10,
    ladder_n5: 5,
    prices: { books: [] },
    role: { say: "" },
    season: { hits: 0, n: 0, avg: null },
  }) as unknown as LegBreakdown;
const card = (calibrated: boolean): CardView =>
  ({
    prop_id: "p",
    game_id: "g",
    player_id: 1,
    player: "Synthetic Star",
    team: "HOM",
    opponent: "AWY",
    home: true,
    stat: "pts",
    line: 2.5,
    line_source: "posted",
    over_price: null,
    under_price: null,
    price_book: null,
    book_main_line: 2.5,
    rung_cal: calibrated ? { book: "draftkings", main_line: 2.5, price_at: null, map_version: "rung_cal_map_v1", map_sha8: "116f4480", lines: [{ line: 2.5, p_over: 0.6 }] } : null,
    line_cal: null,
    line_cal_null_reason: calibrated ? null : "no_book_line",
    dist: { method: "exact", n: 100, p_ge: PGE, line_min: 0.5, line_max: 5.5, mean: 2.9 },
    stats: null,
    forecast_stamp: "x",
    model_label: "Synthetic",
    model_source: "fixture",
    tip_utc: "2024-11-12T00:00:00Z",
    minutes: null,
  }) as unknown as CardView;
/** Visible chances only: the sentence "the middle 80%" describes the bars, and style="..." holds bar geometry, neither is a chance. */
const chances = (html: string): string[] => html.replace(/ style="[^"]*"/g, "").replace(/middle 80%/g, "").match(/\d+(\.\d+)?%/g) ?? [];

describe("no raw model-only chance on the leg page, Swipe slider or Explore leg view", () => {
  beforeEach(() => {
    resetPrefsCache();
  });
  for (const mode of ["simple", "analyst"] as const) {
    it(`leg page, ${mode}: ModelPanel and Ladder print no percent for a model-only source and say why`, () => {
      setPref("mode", mode);
      const d = leg("model");
      const panel = render(h(ModelPanel, { data: d, side: "over", line: 2.5, row: d.ladder[1] ?? null }));
      expect(chances(panel)).toEqual([]);
      expect(panel).toContain("No checked chance at this line yet");
      expect(chances(render(h(ModelPanel, { data: d, side: "over", line: 2.5, row: null })))).toEqual([]);
      const table = render(h(Ladder, { data: d, line: 2.5, side: "over", onLine: () => undefined, market: false }));
      expect(chances(table)).toEqual([]);
      expect(table.match(/aria-label="No checked chance at this line yet"/g)?.length).toBe(3);
      expect(table).toContain("no checked chance at this line yet");
      expect(table).not.toContain("model only");
    });
    it(`leg page, ${mode}: a calibrated source still prints its number`, () => {
      setPref("mode", mode);
      const d = leg("line_cal");
      expect(render(h(ModelPanel, { data: d, side: "over", line: 2.5, row: d.ladder[1] ?? null }))).toMatch(/\d+%/);
      expect(render(h(Ladder, { data: d, line: 2.5, side: "over", onLine: () => undefined, market: false }))).toMatch(/\d+%/);
    });
  }
  it("slider read(): every model-only return is the hidden branch, with the reason kept", () => {
    const inp = { p_ge: PGE, method: "exact" as const, posted_line: 2.5, book_main_line: 2.5, rung_cal: null, line_cal: null, line_cal_null_reason: null };
    for (const l of [0.5, 1.5, 2.5, 3.5, 5.5]) {
      for (const method of ["exact", "quantile"] as const) {
        for (const reason of [null, "no_book_line", "grid_mismatch"]) {
          const r = read({ ...inp, method, line_cal_null_reason: reason }, l);
          expect(r.p_over).toBeNull();
          expect(r.p_under).toBeNull();
          expect(r.no_cal_here).toBe(true);
        }
      }
    }
  });
  it("Swipe slider: no percent for a model-only card, a calibrated card prints its 60%", () => {
    const out = render(h(LineSlider, { card: card(false) }));
    expect(out).toContain("ls-nocal");
    expect(out).not.toContain("big-num");
    expect(chances(out)).toEqual([]);
    expect(chances(render(h(LineSlider, { card: card(true) })))).toContain("60%");
  });
  it("Explore leg view: no percent for a model-only card, a calibrated card prints its 60%", () => {
    for (const lens of ["base", "market"] as const) {
      const out = render(h(Lab, { card: card(false), lens }));
      expect(out).toContain("ls-nocal");
      expect(out).not.toContain("big-num");
      expect(chances(out)).toEqual([]);
    }
    expect(chances(render(h(Lab, { card: card(true), lens: "base" })))).toContain("60%");
  });
});

describe("N2: no History counts under a line they were not taken at", () => {
  it("withMainLine drops hist when the line moves and keeps it when it does not", () => {
    const g = { main_line: 20.5, raw_at_main: 0.4, hist: { over: 3 } } as unknown as StatGrid;
    expect(withMainLine(g, 22.5).hist).toBeUndefined();
    expect(withMainLine(g, null).hist).toBeUndefined();
    expect(withMainLine(g, 20.5).hist).toEqual({ over: 3 });
  });
});
