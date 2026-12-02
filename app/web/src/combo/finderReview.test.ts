// Finder review fixes (adversary 2026-12-01): M-C odds text, m-A posted line, m-B M1's sentence, m-D put on the slip, m-F half a point, m-G wording,
// m-H pins for m1 (API, test_finder_review), m5 and m8.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import night from "../../../fixtures/combo/combo_2024-11-12.json";
import { FINDER_PRICE_NOTE, oddsText } from "../betting/FinderPrices";
import { offeredLegLines } from "../leg";
import { resetPrefsCache, setPref } from "../prefs";
import { offeredLines, type SliderInput } from "../slider";
import type { Ctx } from "./Bits";
import { COMBINE_FAILED_SENTENCE, BuildTab, noCheckedLine } from "./ComboBuild";
import { searchRank } from "./buildSearch";
import { MOVES_BELIEF, slipIsParlay } from "./finder";
import { addLeg, clearSlip } from "./slipStore";
import { IfRight } from "./ComboFinder";
import { isOnSlip } from "./PlusSlip";
import type { ComboPayload, PlayerLeg } from "./types";

const P = night as unknown as ComboPayload;
const ctx: Ctx = { payload: P, clock: "2024-11-12T12:00:00Z", teams: new Map() };
const G1 = P.games[0];
if (G1 === undefined) throw new Error("fixture has no game");

beforeEach(() => {
  clearSlip();
  resetPrefsCache();
  setPref("mode", "simple");
});

describe("M-C: the odds a combined price pays", () => {
  it("25 cents per $1 is 3 to 1, not 4 to 1; the note says the estimate is before fees", () => {
    expect(oddsText(0.25)).toBe("3.0 to 1");
    expect(oddsText(0.5)).toBe("1.0 to 1");
    expect(oddsText(0.1)).toBe("9.0 to 1");
    expect(FINDER_PRICE_NOTE).toContain("before Kalshi's fees");
  });
});

describe("m-A: the posted book line is checked by line_cal, not by the rung map, so the floor does not remove it", () => {
  const input: SliderInput = {
    p_ge: [1, 0.99, 0.97, 0.94, 0.9, 0.85, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.12, 0.07, 0.04, 0.02, 0.01],
    method: "exact",
    posted_line: 4.5,
    book_main_line: 4.5,
    rung_cal: null,
    line_cal: { main_line: 4.5, p_over_cal: 0.499 } as never,
    line_cal_null_reason: null,
  };
  it("Explore and the slider offer a posted 4.5-points line that line_cal checks", () => {
    expect(offeredLines(input, "pts")).toContain(4.5);
  });
  it("the leg page offers it too, and still refuses a 4.5 rung that is not the posted line", () => {
    const row = (line: number, src: string) => ({ line, model_source: src, model_over: 0.5 }) as never;
    expect(offeredLegLines({ stat: "pts", line: 4.5, model: { available: true }, prices: { posted_line: 4.5 }, ladder: [row(4.5, "line_cal")] })).toEqual([4.5]);
    expect(offeredLegLines({ stat: "pts", line: 14.5, model: { available: true }, prices: { posted_line: 14.5 }, ladder: [row(4.5, "rung_cal"), row(14.5, "line_cal")] })).toEqual([14.5]);
  });
});

describe("m-B: the combined-chance card shows the failed sentence", () => {
  it("a slip whose combining throws renders COMBINE_FAILED_SENTENCE (an invalid alt chance makes the engine throw)", async () => {
    const { vi } = await import("vitest");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const pl = G1.players.find((p) => p.stats.pts !== undefined);
    if (pl === undefined) throw new Error("no player");
    const bad: PlayerLeg = { kind: "player", game_id: G1.game_id, player_id: pl.player_id, stat: "pts", line: 4.5, side: "over", p_checked: 1.5 };
    addLeg(bad);
    const out = render(h(BuildTab, { ctx, game: G1 }));
    expect(out).toContain(COMBINE_FAILED_SENTENCE);
    expect(out).not.toContain("The combined chance");
    spy.mockRestore();
  });
});

describe("m-D, m-F, m-G", () => {
  const leg = (id: number): PlayerLeg => ({ kind: "player", game_id: "g", player_id: id, stat: "pts", line: 10.5, side: "over" });
  it("m-D: a slip that is exactly the parlay needs no question; any other slip is replaced only after one", () => {
    expect(slipIsParlay([leg(1), leg(2)], [leg(2), leg(1)])).toBe(true);
    expect(slipIsParlay([leg(1), leg(2), leg(3)], [leg(1), leg(2)])).toBe(false);
    expect(slipIsParlay([], [leg(1)])).toBe(false);
  });
  it("m-F: a lift under half a point is not listed as depending on the belief", () => {
    expect(MOVES_BELIEF).toBe(0.005);
    expect(Math.abs(0.004) >= MOVES_BELIEF).toBe(false);
    expect(Math.abs(-0.006) >= MOVES_BELIEF).toBe(true);
  });
  it("m-6 (render): a 0.2-point lift prints no 'if you are right'; a 0.6-point lift, up or down, prints it", () => {
    const text = (x: number): string => `${Math.round(x * 100).toString()}%`;
    expect(render(h(IfRight, { pIfRight: 0.502, lift: 0.002, text }))).toBe("");
    expect(render(h(IfRight, { pIfRight: 0.498, lift: -0.002, text }))).toBe("");
    expect(render(h(IfRight, { pIfRight: 0.506, lift: 0.006, text }))).toContain("then 51% if you are right");
    expect(render(h(IfRight, { pIfRight: 0.494, lift: -0.006, text }))).toContain("if you are right");
    expect(render(h(IfRight, { pIfRight: null, lift: 0.5, text }))).toBe("");
  });
  it("m-G: the alt-line description does not say 'below the book's line'", async () => {
    const { FinderTab } = await import("./ComboFinder");
    const out = render(h(FinderTab, { ctx }));
    expect(out).toContain("Other lines in the usual steps");
    expect(out).not.toContain("Lines below the book");
  });
});

describe("m-H: m5 and m8", () => {
  it("m5: a team code finds that team's players first, ahead of a name that merely starts with the letters", () => {
    const items = [
      { name: "Bosh Example", teams: ["Los Angeles Lakers"] },
      { name: "Sam Smith", teams: ["BOS", "Boston Celtics"] },
    ];
    expect(searchRank("bos", items)[0]?.name).toBe("Sam Smith");
  });
  it("m8: a real player with no checked line is told so, not called a misspelling", () => {
    const real = G1.players[0]?.name ?? "";
    const said = noCheckedLine(real.split(" ")[0] ?? real, ctx);
    expect(said).toMatch(/^No checked line for .+ tonight, so there is nothing to add\.$/);
    expect(noCheckedLine("zzzzqq", ctx)).toContain('Nobody with a checked line matches "zzzzqq"');
  });
});

describe("m-7: '+ slip' knows the side", () => {
  const leg = (side: "over" | "under"): PlayerLeg => ({ kind: "player", game_id: "g", player_id: 1, stat: "pts", line: 22.5, side });
  it("an over on the slip is not 'on the slip' when the card offers the under, and the same side is", () => {
    expect(isOnSlip([leg("over")], leg("under"))).toBe(false);
    expect(isOnSlip([leg("over")], leg("over"))).toBe(true);
    expect(isOnSlip([leg("under")], leg("under"))).toBe(true);
    expect(isOnSlip([], leg("over"))).toBe(false);
  });
  it("a different line of the same player-stat is not on the slip either", () => {
    expect(isOnSlip([{ ...leg("over"), line: 20.5 }], leg("over"))).toBe(false);
  });
});
