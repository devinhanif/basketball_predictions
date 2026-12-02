// n-1: Tonight draws win bars (compact in the plain look, full cards with the lens on, and the hero court), so the sentence must be there, once, above
// them, in both looks. The loads are mocked at the hook (see teamsScreen.test.ts): each api call returns a marker the mock turns into data.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrefsCache, setPref } from "./prefs";
import type { GameSummary } from "./types";

const game = {
  game_id: "g1",
  date: "2024-11-12",
  tip_utc: "2024-11-13T00:00:00Z",
  arena: null,
  home: { id: 1, abbr: "HOM", city: "Home", name: "Hosts" },
  away: { id: 2, abbr: "AWY", city: "Away", name: "Guests" },
  win_probability: { model_home: 0.62, market_home: 0.58, market_name: "Sportsbooks", market_snapshot_utc: "2024-11-12T22:00:00Z", model_stamp: "synthetic", model_name: "m" },
  key_props: [],
} as unknown as GameSummary;
const DATA: Record<string, unknown> = {
  slate: { date: "2024-11-12", label: "x", clock_utc: "2024-11-12T12:00:00Z", mode: "replay", counts: { games: 1, players: 0, props: 0 }, games: [game] },
  slates: [{ date: "2024-11-12", label: "x", games: 1, props: 0, finished: 0 }],
  parlay: { report_date: "2000-01-01", title: "No parlay", counts: {}, headline_verdict: "no_positive_ev_found", gate: null },
  top: { report_date: null, n_priced: 0, n_positive: 0, contracts: [] },
  missing: { kind: "missing" },
  none: null,
};
vi.mock("./api", async (original) => {
  const k = (kind: string) => () => ({ __k: kind });
  return { ...(await original<Record<string, unknown>>()), getTopContracts: k("top"), api: new Proxy({}, { get: (_t, name) => k(name === "slate" ? "slate" : name === "slates" ? "slates" : name === "parlay" ? "parlay" : name === "combo" || name === "topParlays" ? "missing" : "none") }) };
});
vi.mock("./useLoad", () => ({
  useLoad: (fn: () => { __k: string } | Promise<unknown>) => {
    const r = fn();
    // a load that builds its own promise (the per-game details) is an empty list here; the rest return a marker
    return [{ status: "ready", data: r instanceof Promise ? [] : (DATA[r.__k] ?? null), fromCache: false }, () => undefined];
  },
}));
vi.mock("./deskStore", async (original) => ({ ...(await original<Record<string, unknown>>()), useDesk: () => ({ kind: "absent" }) }));
vi.mock("./useLiveData", () => ({ useLiveList: () => ({ lists: [] }) }));

const { Today } = await import("./pages/Today");
const open = (s: string): string => s.replace(/<details[\s\S]*?<\/details>/g, "").replace(/&#39;/g, "'");

beforeEach(() => {
  resetPrefsCache();
});

describe("Tonight, rendered", () => {
  for (const lens of ["base", "market"] as const) {
    it(`${lens}: the win bars are drawn and the sentence is in the open, once, above the first bar`, () => {
      setPref("lens", lens);
      const out = open(render(h(Today, { date: "2024-11-12", onStale: () => undefined })));
      expect(out).toContain("Our model"); // a win bar is on the screen
      expect(out.match(/is not checked against results\./g)).toHaveLength(1);
      expect(out.indexOf("is not checked against results.")).toBeLessThan(out.indexOf("Our model"));
    });
  }
});
