import { describe, expect, it } from "vitest";
import { infoLines, madeAtOf, NOT_RECORDED, statusOfSource, sureWords, usuallyText } from "./info";

describe("the i: only what the export carries, else 'not recorded'", () => {
  it("every absent field reads 'not recorded', and nothing is filled in", () => {
    const lines = infoLines({ model: null, madeAt: null, rests: null, status: null });
    expect(lines.map((l) => l.label)).toEqual(["Model", "Made", "Rests on", "Status"]);
    for (const l of lines) expect(l.value).toBe(NOT_RECORDED);
  });
  it("present fields are shown: made-at in Central, status in the two plain phrases", () => {
    const lines = infoLines({ model: "Model: AVG", madeAt: "2026-11-30T18:20:07Z", rests: "5,669 lines", status: "calibrated" });
    expect(lines[0]?.value).toBe("AVG");
    expect(lines[1]?.value).toBe("Nov 30, 12:20 PM CT");
    expect(lines[2]?.value).toBe("5,669 lines");
    expect(lines[3]?.value).toBe("calibrated (checked against results)");
    expect(infoLines({ model: "m", madeAt: "x", rests: "r", status: "exploratory" })[3]?.value).toBe("exploratory (not checked against results)");
  });
  it("the made-at instant is read from a stamp only when the stamp has one; a source maps to a status only when known", () => {
    expect(madeAtOf("props_avg_live2 avg-live2; fit through 2026-10-31; made 2026-11-30T18:20:07Z")).toBe("2026-11-30T18:20:07Z");
    expect(madeAtOf("no instant here")).toBeNull();
    expect(madeAtOf(undefined)).toBeNull();
    expect(statusOfSource("line_cal")).toBe("calibrated");
    expect(statusOfSource("model")).toBe("exploratory");
    expect(statusOfSource(null)).toBeNull();
  });
  it("a range is always labelled (never a bare 26-37), and how-sure words say 'not recorded' with no source", () => {
    expect(usuallyText(26.2, 36.8, "pts")).toBe("half his nights 26–37 pts");
    expect(usuallyText(null, 3, "pts")).toBeNull();
    expect(sureWords(null, false)).toContain(NOT_RECORDED);
    expect(sureWords("model", false)).toMatch(/not checked against results/);
    expect(sureWords("line_cal", true)).toMatch(/rough guess/);
  });
});

describe("the win chance's i", () => {
  it("reads the training count only from the stamp's own n_train", async () => {
    const { trainedOn } = await import("./info");
    expect(trainedOn("rung0_injury_elo v2; fit through 2026-11-29; n_train 5575; weights x")).toBe("5,575 training games");
    expect(trainedOn("no count here")).toBeNull();
    expect(trainedOn(null)).toBeNull();
  });
});
