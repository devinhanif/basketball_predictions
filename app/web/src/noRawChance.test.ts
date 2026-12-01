// Devin, 2026-11-30 (M4, re-review N1): a raw "model only" chance is hidden everywhere, on the leg page, the Swipe slider and the Explore
// leg view alike. Synthetic inputs only (no export, no season 2025); a calibrated source still prints its number.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import { LineSlider } from "./CardDetail";
import { Lab } from "./Explore";
import { Body as DistributionBody } from "./Distribution";
import { legWords } from "./combo/Bits";
import { CardRowView } from "./LiveCardParts";
import { emptyBook, type CardRow, type LiveCard } from "./liveCard";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Ladder, ModelPanel } from "./pages/LegHistory";
import { resetPrefsCache, setPref } from "./prefs";
import { withMainLine } from "./combo/engine";
import { read } from "./slider";
import type { StatGrid } from "./combo/types";
import type { CardView } from "./types";
import type { LegBreakdown } from "./legTypes";
import type { Distribution } from "./honesty";
import type { ComboGame, PlayerLeg } from "./combo/types";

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
    stat: "fg3m",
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
    stat: "fg3m",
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
      // 12-01: a line with no checked chance is not listed at all, so a ladder of model-only rows is not drawn: no row, no dash, no sentence
      expect(table).toBe("");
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
    expect(out).not.toContain("No checked chance");
    expect(out).not.toContain("ls-controls"); // no offered line, so no stepper
    expect(out).not.toContain("big-num");
    expect(chances(out)).toEqual([]);
    expect(chances(render(h(LineSlider, { card: card(true) })))).toContain("60%");
  });
  it("Explore leg view: no percent for a model-only card, a calibrated card prints its 60%", () => {
    for (const lens of ["base", "market"] as const) {
      const out = render(h(Lab, { card: card(false), lens }));
      expect(out).not.toContain("No checked chance");
      expect(out).not.toContain('class="ls-controls"');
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

const dist = (): Distribution =>
  ({
    game_id: "g",
    player_id: 1,
    stat: "pts",
    available: true,
    locked: false,
    lock_text: null,
    model_name: "synthetic",
    version: "v0",
    made_at: null,
    taus: Array.from({ length: 19 }, (_, i) => (i + 1) / 20),
    q_grid: Array.from({ length: 19 }, (_, i) => i / 2),
    mean: 4.5,
    std: 2,
    support: null,
    p_ge_full: { n: 199, counts: [199, 180, 140, 86, 40, 10], k_from: 1 },
    p_play: { value: null, source: null, detail: null },
    proj_minutes: 30,
    conditional: { p_play_used: 0.9, p_ge_given_plays: { "4": 0.43 }, p_ge_unconditional: { "4": 0.39 }, mean_given_plays: 5, mean_unconditional: 4.5 },
    kalshi_dnp_note: null,
    missing: [],
  });

describe("N6: the whole-forecast panel states no raw chance at the line for a model-only source", () => {
  for (const analyst of [false, true]) {
    it(`model source (${analyst ? "analyst" : "simple"}): no count of samples, no percent table, the no-checked-chance text, bands kept`, () => {
      const out = render(h(DistributionBody, { d: dist(), line: 3.5, market: false, analyst, source: "model" }));
      expect(out).not.toMatch(/\d+ of \d+/);
      expect(out).not.toContain("86");
      expect(out).not.toContain("Reaches");
      expect(out).not.toContain("the over side of");
      expect(out).toContain("No checked chance at this line yet");
      expect(out).toContain("Half of the stored range sits between");
    });
    it(`calibrated or absent source (${analyst ? "analyst" : "simple"}): the panel is unchanged`, () => {
      for (const source of ["line_cal", "rung_cal", undefined] as const) {
        const out = render(h(DistributionBody, { d: dist(), line: 3.5, market: false, analyst, ...(source === undefined ? {} : { source }) }));
        expect(out).toContain("86 of 199");
        expect(out).toContain("the over side of 3.5");
        expect(out).toContain("Reaches");
        expect(out).not.toContain("No checked chance");
      }
    });
  }
});

describe("N4': the slip words a rung leg at the book's own line as posted", () => {
  const g = { players: [{ player_id: 1, name: "Synthetic Star" }] } as unknown as ComboGame;
  const base = { kind: "player", game_id: "g", player_id: 1, stat: "pts", line: 16.5, side: "over", p_checked: 0.6 } as unknown as PlayerLeg;
  it("posted flag says posted; otherwise alt line", () => {
    expect(legWords({ ...base, is_book_line: true }, g)).toContain("(posted, over 16.5)");
    expect(legWords({ ...base, is_book_line: true }, g)).not.toContain("alt line");
    expect(legWords(base, g)).toContain("(alt line, over 16.5)");
  });
});

describe("12-01: a prop with no checked chance at any line has no line control and no sentence about it; only covered lines step", () => {
  it("model-only card: Swipe and Explore show neither a stepper nor a no-chance sentence", () => {
    for (const out of [render(h(LineSlider, { card: card(false) })), render(h(Lab, { card: card(false), lens: "base" }))]) {
      expect(out).not.toContain("No checked chance");
      expect(out).not.toContain("Step back");
      expect(out).not.toContain("No calibrated number");
    }
  });
  it("calibrated card: the stepper offers only the covered line, even when the card's own line was moved off it", () => {
    const off = card(true);
    const moved = { ...off, dist: { ...off.dist, p_ge: PGE }, line: 4.5 };
    const out = render(h(LineSlider, { card: moved }));
    expect(out).not.toContain("Step back");
    expect(out).not.toContain("No checked chance");
    expect(chances(out)).toContain("60%");
  });
});

describe("Devin 2026-12-01: the live card prints no percent from the in-game model", () => {
  const r = {
    key: "1|pts", player_id: 1, name: "Synthetic Star", team: "HOM", side: "home", stat: "pts", line: 24.5, cur: 18, need: 7, cleared: false,
    minutes: 28, fouls: 2, starter: true, status: "playing", reason: null, chance: null, chance_source: null, price: null,
    in_game: { chance: 0.62, label: "Experimental, not yet tested", known_at: "", age_s: 90, as_of: "Q3 3:39" },
  } as unknown as CardRow;
  const lc = { game_id: "g", date: "2024-11-12", state: "in", regulation_left_min: 14.2, overtime: false, status: { period: 3, clock: "4:12", detail: "", elapsed_min: 33.8 } } as unknown as LiveCard;
  for (const mode of ["simple", "analyst"] as const) {
    for (const lens of ["base", "market"] as const) {
      {
        it(`${mode}, ${lens}: no percent chance, plain sentence, score and pace kept`, () => {
          resetPrefsCache();
          setPref("mode", mode);
          setPref("lens", lens);
          const out = render(h(CardRowView, { r, card: lc, book: emptyBook(), bookKey: "g", now: 0 }));
          expect(chances(out)).toEqual([]);
          expect(out).not.toContain("62");
          expect(out).toContain("No checked in-game chance yet");
          expect(out).toContain("18 of 24.5 points");
        });
      }
    }
  }
  it("the checkpoint panel source never reads p_model", () => {
    const src = readFileSync(join(__dirname, "LiveParts.tsx"), "utf8").replace(/\/\/.*$/gm, "");
    expect(src).not.toContain("p_model");
    expect(src).toContain("NO_IN_GAME_CHANCE");
  });
});
