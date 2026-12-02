// Unit 3: Kalshi's ask at every rung, switch ON only. Our checked chance appears only where the check covers the line; no model field otherwise.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AltSubject } from "./altLines";
import { RUNG_ASKS_NOTE, RungAsksBody, rungRows } from "./betting/RungAsks";
import type { ApiBoard } from "./betting/snapshots";

const q = (line: number, provider: string, ask: number) => ({ provider, side: "over", usable: true, price_american: -150, implied_prob_raw: ask, snapshot_utc: "2026-12-01T22:00:00Z", line }) as never;
const board = (rows: { line: number; ask: number | null; provider?: string }[]): Pick<ApiBoard, "lines"> =>
  ({ lines: rows.map((r) => ({ line: r.line, quotes: r.ask === null ? [] : [q(r.line, r.provider ?? "kalshi", r.ask)] })) });
// a points prop at 15.5 with checked rungs at 9.5 and 14.5 (inside the fit range), nothing at 4.5 (below the points floor) or 24.5 (above)
const P: AltSubject = {
  stat: "pts",
  line: 15.5,
  line_source: "posted",
  model_p_over: 0.5,
  model_p_source: "line_cal",
  rung_cal: { book: "draftkings", main_line: 15.5, price_at: null, map_version: "v", map_sha8: "x", lines: [{ line: 9.5, p_over: 0.8 }, { line: 14.5, p_over: 0.55 }] },
  q: [4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28],
} as never;

describe("rungRows", () => {
  const b = board([{ line: 24.5, ask: 0.1 }, { line: 4.5, ask: 0.95 }, { line: 9.5, ask: 0.8 }, { line: 14.5, ask: 0.6 }, { line: 19.5, ask: null }, { line: 12.5, ask: 0.7, provider: "draftkings" }]);
  const rows = rungRows(b, P);
  it("one row per line Kalshi quotes, ascending; a line with no Kalshi quote has none", () => {
    expect(rows.map((r) => r.line)).toEqual([4.5, 9.5, 14.5, 24.5]);
    expect(rows.map((r) => r.ask)).toEqual([0.95, 0.8, 0.6, 0.1]);
  });
  it("our chance only where the check covers the line: inside the fit range", () => {
    expect(rows.find((r) => r.line === 9.5)?.ours).toBeCloseTo(0.8);
    expect(rows.find((r) => r.line === 14.5)?.ours).toBeCloseTo(0.55);
    expect(rows.find((r) => r.line === 4.5)?.ours).toBeNull(); // below the points floor
    expect(rows.find((r) => r.line === 24.5)?.ours).toBeNull(); // not in the export's list
  });
  it("a prop with no posted line has no chance of ours at any rung", () => {
    const none = rungRows(b, { ...P, line_source: "reference" });
    expect(none.every((r) => r.ours === null)).toBe(true);
  });
});

describe("the ladder text", () => {
  const out = render(h(RungAsksBody, { rows: rungRows(board([{ line: 9.5, ask: 0.8 }, { line: 24.5, ask: 0.1 }]), P), stat: "pts" }));
  it("shows the ask for each rung and says plainly where we have no chance", () => {
    expect(out).toContain("Kalshi ask 80");
    expect(out).toContain("our checked chance 80%");
    expect(out).toContain("no checked chance of ours at this line");
    expect(out.replace(/&#39;/g, "'")).toContain(RUNG_ASKS_NOTE);
  });
  it("makes no claim about value: no edge, cheap, dear, value or pick words, and no raw model number", () => {
    expect(out.toLowerCase().replace(/<[^>]*>/g, " ")).not.toMatch(/\bedge\b|cheap|dear|value|\bpick\b|\bmodel only\b|expected/);
  });
  it("an empty board says so", () => {
    expect(render(h(RungAsksBody, { rows: [], stat: "pts" }))).toContain("no stored ask");
  });
});

describe("gating: the switch", () => {
  it("is mounted through BetSlots only, and the slot renders nothing with the switch off", () => {
    const slots = readFileSync(join(__dirname, "BetSlots.tsx"), "utf8");
    expect(slots).toMatch(/export function RungAsksSlot[\s\S]*if \(!BETTING\) return null;/);
    const card = readFileSync(join(__dirname, "pages", "PlayerCard.tsx"), "utf8");
    expect(card).toContain("RungAsksSlot");
    expect(card).not.toMatch(/from "\.\.\/betting\//);
    expect(card).not.toContain("/api/betting");
  });
  it("its marker is registered, so the parity check proves the OFF build leaves it out", () => {
    const m = (JSON.parse(readFileSync(join(__dirname, "betting", "markers.json"), "utf8")) as { markers: string[] }).markers;
    expect(m).toContain("Kalshi's ask at each line");
  });
});
