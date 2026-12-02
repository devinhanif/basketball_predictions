// Unit 3: Kalshi's ask at every rung, switch ON only. Our checked chance appears only where the check covers the line; no model field otherwise.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { altReading, type AltSubject } from "./altLines";
import { AGE_TICK_MS, OLD_PRICE_MINUTES, RUNG_ASKS_NOTE, ageText, RungAsks, RungAsksBody, missingAsks, rungRows } from "./betting/RungAsks";
import { FinderPrices } from "./betting/FinderPrices";
import { resetPrefsCache, setPref } from "./prefs";
import type { ApiBoard } from "./betting/snapshots";

const QUOTED = "2026-12-01T22:00:00Z"; // 5:00 PM ET
const NOW = Date.parse(QUOTED) + 5 * 60_000; // five minutes later: a fresh price
const q = (line: number, provider: string, ask: number, at: string = QUOTED) => ({ provider, side: "over", usable: true, price_american: -150, implied_prob_raw: ask, snapshot_utc: at, line }) as never;
const board = (rows: { line: number; ask: number | null; provider?: string; at?: string }[]): Pick<ApiBoard, "lines"> =>
  ({ lines: rows.map((r) => ({ line: r.line, quotes: r.ask === null ? [] : [q(r.line, r.provider ?? "kalshi", r.ask, r.at)] })) });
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
  const rows = rungRows(b, P, NOW);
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
    const none = rungRows(b, { ...P, line_source: "reference" }, NOW);
    expect(none.every((r) => r.ours === null)).toBe(true);
  });
});

describe("the ladder text", () => {
  const out = render(h(RungAsksBody, { rows: rungRows(board([{ line: 9.5, ask: 0.8 }, { line: 24.5, ask: 0.1 }]), P, NOW), stat: "pts" }));
  it("shows the ask for each rung and says plainly where we have no chance", () => {
    expect(out).toContain("Kalshi ask 80");
    expect(out).toContain("our checked chance 80%");
    expect(out).toContain("no checked chance of ours at this line");
    expect(out.replace(/&#39;/g, "'").replace(/&quot;/g, "\"")).toContain(RUNG_ASKS_NOTE);
  });
  it("makes no claim about value: no edge, cheap, dear, value or pick words, and no raw model number", () => {
    expect(out.toLowerCase().replace(/<[^>]*>/g, " ")).not.toMatch(/\bedge\b|cheap|dear|value|\bpick\b|\bmodel only\b|expected/);
  });
  it("an empty board says so", () => {
    expect(render(h(RungAsksBody, { rows: [], stat: "pts" }))).toContain("no stored ask");
  });
});

describe("M-3 and n-6: each ask shows when it was quoted and how old it is; a missing quote is marked missing", () => {
  // The row text prints a bare clock time only when the quote is from "today" (stampShort), so the clock is pinned to the test's own NOW:
  // without this the test failed after midnight Eastern, whatever the date it was run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  afterAll(() => {
    vi.useRealTimers();
  });
  const OLD = "2026-12-01T16:00:00Z"; // six hours before NOW
  const mixed = board([{ line: 9.5, ask: 0.8 }, { line: 14.5, ask: 0.6, at: OLD }]);
  const rows = rungRows(mixed, P, NOW);
  const out = render(h(RungAsksBody, { rows, stat: "pts" })).replace(/&#39;/g, "'");
  it("two asks of different age show both ages in words, each with its time", () => {
    expect(rows.map((r) => r.ageMin)).toEqual([5, 365]);
    expect(rows.map((r) => r.at)).toEqual([QUOTED, OLD]);
    const li = (out.split("</ul>")[0] ?? "").split("<li").slice(1);
    expect(li[0]).toContain("as of 5:00 PM ET, 5 min old");
    expect(li[1]).toContain("as of 11:00 AM ET, 6 h 5 min old");
    expect(out).not.toContain("old price"); // no flag: the age itself is the mark
  });
  it("ages in words", () => {
    expect([0, 1, 38, 59, 60, 95, 120, 47 * 60, 49 * 60].map(ageText)).toEqual(["under a minute old", "1 min old", "38 min old", "59 min old", "1 h old", "1 h 35 min old", "2 h old", "47 h old", "2 days old"]);
  });
  it("the same ask re-ages with the clock: a later `now` gives a larger age (the page ticks once a minute)", () => {
    const at = (min: number) => rungRows(board([{ line: 9.5, ask: 0.8 }]), P, Date.parse(QUOTED) + min * 60_000)[0]?.ageMin;
    expect([at(5), at(6), at(125)]).toEqual([5, 6, 125]);
    expect(AGE_TICK_MS).toBe(60_000);
    const src = readFileSync(join(__dirname, "betting", "RungAsks.tsx"), "utf8");
    expect(src).toMatch(/setInterval\([\s\S]*AGE_TICK_MS\)/);
    expect(src).toContain("rungRows(board, props.p, now)"); // rows are recomputed from the ticking clock, not frozen at load
  });
  it("the venue board's stale rule (15 minutes) still decides `old`, which only styles the age", () => {
    expect(OLD_PRICE_MINUTES).toBe(15);
    const edge = (min: number) => rungRows(board([{ line: 9.5, ask: 0.8 }]), P, Date.parse(QUOTED) + min * 60_000)[0]?.old;
    expect(edge(15)).toBe(false);
    expect(edge(16)).toBe(true);
    expect(RUNG_ASKS_NOTE).toContain("how old it is");
    const html = render(h(RungAsksBody, { rows, stat: "pts" }));
    expect((html.match(/ra-old/g) ?? []).length).toBe(1); // the 5-minute ask is fresh, the 6-hour ask is not
  });
  it("an ask with an unreadable time says so (and counts as stale)", () => {
    const r = rungRows(board([{ line: 9.5, ask: 0.8, at: "garbled" }]), P, NOW);
    expect(r[0]?.at).toBeNull();
    expect(r[0]?.old).toBe(true);
    const text = render(h(RungAsksBody, { rows: r, stat: "pts" }));
    expect(text).toContain("time not stored");
    expect(text).not.toContain("min old");
  });
  it("a line our check covers where Kalshi has no stored ask is said to be missing, once, not drawn as a blank row", () => {
    const b2 = board([{ line: 9.5, ask: null }, { line: 14.5, ask: 0.6 }, { line: 19.5, ask: null }]);
    expect(missingAsks(b2, P)).toEqual([9.5]); // 19.5 has no checked chance either, so it is not named
    const r = rungRows(b2, P, NOW);
    expect(r.map((x) => x.line)).toEqual([14.5]);
    const text = render(h(RungAsksBody, { rows: r, stat: "pts", missing: missingAsks(b2, P) })).replace(/&#39;/g, "'");
    expect(text).toContain("Kalshi has no stored ask: 10+ points");
    expect(text).not.toMatch(/Kalshi ask 0/);
    expect(render(h(RungAsksBody, { rows: r, stat: "pts", missing: [] }))).not.toContain("no stored ask:");
  });
  it("n-5: the missing-ask sentence names only lines on Kalshi's own grid; a checked rung off the grid (13+ points) is not named", () => {
    const withOffGrid = { ...P, rung_cal: { ...(P.rung_cal as NonNullable<AltSubject["rung_cal"]>), lines: [{ line: 9.5, p_over: 0.8 }, { line: 12.5, p_over: 0.65 }, { line: 14.5, p_over: 0.55 }] } } as AltSubject;
    const b3 = board([{ line: 9.5, ask: null }, { line: 12.5, ask: null }, { line: 14.5, ask: 0.6 }]);
    expect(altReading(withOffGrid, 12.5).over).not.toBeNull(); // we do have a checked chance at 13+
    expect(missingAsks(b3, withOffGrid)).toEqual([9.5]);
  });
  it("with no ask anywhere, the ladder says there is none", () => {
    const r = rungRows(board([{ line: 9.5, ask: null }]), P, NOW);
    expect(r).toEqual([]);
    expect(render(h(RungAsksBody, { rows: r, stat: "pts" }))).toContain("no stored ask");
  });
});

describe("m-4: with the Market side hidden, no Kalshi price is drawn (the rule AddToSlip follows)", () => {
  beforeEach(() => {
    resetPrefsCache();
  });
  it("the ladder renders nothing in the Base lens and its heading in the Market lens", () => {
    setPref("lens", "base");
    expect(render(h(RungAsks, { gameId: "g", playerId: 1, stat: "pts", p: P }))).toBe("");
    setPref("lens", "market");
    expect(render(h(RungAsks, { gameId: "g", playerId: 1, stat: "pts", p: P }))).toContain("Kalshi's ask at each line");
  });
  it("the finder's Kalshi prices follow the same rule", () => {
    const leg = { kind: "player", game_id: "g", player_id: 1, stat: "pts", line: 9.5, side: "over" } as never;
    setPref("lens", "base");
    expect(render(h(FinderPrices, { legs: [leg] }))).toBe("");
    setPref("lens", "market");
    expect(render(h(FinderPrices, { legs: [leg] }))).toContain("Looking up Kalshi");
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
