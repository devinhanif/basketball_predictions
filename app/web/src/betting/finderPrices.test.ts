import { describe, expect, it } from "vitest";
import { combinedAsk, kalshiAsk } from "./FinderPrices";

const q = (provider: string, side: "over" | "under", pct: number, usable = true, t = "2026-12-01T20:00:00Z") => ({
  quote_id: 1, provider, side, price_american: -150, implied_prob_raw: pct, snapshot_utc: t, minutes_before_tip: 60, is_alternate: true, usable, unusable_reason: null,
});
describe("finder prices (betting switch on only)", () => {
  it("takes the newest usable Kalshi quote at exactly the leg's line and side", () => {
    const board = { lines: [{ line: 14.5, quotes: [q("kalshi", "over", 0.6, true, "2026-12-01T19:00:00Z"), q("kalshi", "over", 0.62), q("draftkings", "over", 0.5), q("kalshi", "under", 0.4)] }, { line: 15.5, quotes: [q("kalshi", "over", 0.5)] }] };
    expect(kalshiAsk(board, 14.5, "over")).toBeCloseTo(0.62, 6);
    expect(kalshiAsk(board, 14.5, "under")).toBeCloseTo(0.4, 6);
    expect(kalshiAsk(board, 13.5, "over")).toBeNull();
    expect(kalshiAsk({ lines: [{ line: 14.5, quotes: [q("kalshi", "over", 0.6, false)] }] }, 14.5, "over")).toBeNull();
  });
  it("the combined price is the product of the asks, and none unless every leg has one", () => {
    expect(combinedAsk([0.5, 0.8])).toBeCloseTo(0.4, 12);
    expect(combinedAsk([0.5, null])).toBeNull();
    expect(combinedAsk([])).toBeNull();
  });
});
