// B1 (adversary 2026-12-01): no screen offers a rung outside the map's fit range. A points rung at 4.5 is below the 5.5 floor.
import { describe, expect, it } from "vitest";
import { offeredLegLines } from "./leg";
import { offeredLines, type SliderInput } from "./slider";

const input: SliderInput = {
  p_ge: [1, 0.99, 0.97, 0.94, 0.9, 0.85, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.12, 0.07, 0.04, 0.02, 0.01],
  method: "exact",
  posted_line: 14.5,
  book_main_line: 14.5,
  rung_cal: { book: "draftkings", main_line: 14.5, price_at: null, map_version: "v", map_sha8: "x", lines: [4.5, 9.5, 14.5].map((line) => ({ line, p_over: line === 4.5 ? 0.87 : line === 9.5 ? 0.7 : 0.5 })) },
  line_cal: null,
  line_cal_null_reason: null,
};
describe("the fit range", () => {
  it("Swipe and Explore do not offer a 4.5-points rung", () => {
    const lines = offeredLines(input, "pts");
    expect(lines).not.toContain(4.5);
    expect(lines).toContain(9.5);
  });
  it("the leg page does not offer a 4.5-points rung", () => {
    const row = (line: number) => ({ line, model_source: "rung_cal", model_over: 0.8 }) as never;
    const lines = offeredLegLines({ stat: "pts", line: 14.5, model: { available: true }, prices: { posted_line: 14.5 }, ladder: [row(4.5), row(9.5), row(14.5)] });
    expect(lines).toEqual([9.5, 14.5]);
  });
});
