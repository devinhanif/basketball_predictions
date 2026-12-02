// B-1 whole-screen pin (fix batch 3): the Teams screen itself, rendered, says what it answers and says that our game model's number is not checked
// against results, in the plain look and with the lens on. The slate fetch is mocked at the load hook (the page tests here render synchronously,
// so a real fetch would leave the screen on "loading").
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrefsCache, setPref } from "./prefs";
import type { GameSummary, Slate } from "./types";

const game = {
  game_id: "g1",
  date: "2024-11-12",
  tip_utc: "2024-11-13T00:00:00Z",
  arena: null,
  home: { id: 1, abbr: "HOM", city: "Home", name: "Hosts" },
  away: { id: 2, abbr: "AWY", city: "Away", name: "Guests" },
  win_probability: { model_home: 0.62, market_home: 0.58, market_name: "Sportsbooks (consensus of 3, de-vigged)", market_snapshot_utc: "2024-11-12T22:00:00Z", model_stamp: "synthetic" },
  key_props: [],
} as unknown as GameSummary;
const SLATE: Slate = { date: "2024-11-12", label: "x", clock_utc: "2024-11-12T12:00:00Z", mode: "replay", counts: { games: 1, players: 0, props: 0 }, games: [game] };

vi.mock("./useLoad", () => ({ useLoad: () => [{ status: "ready", data: SLATE, fromCache: false }, () => undefined] }));
vi.mock("./useLiveData", () => ({ useLiveList: () => ({ lists: [] }) }));

const { TeamsNight } = await import("./pages/Teams");
const html = (): string => render(h(TeamsNight, { date: "2024-11-12", nights: ["2024-11-12"], onStale: () => undefined })).replace(/&#39;/g, "'");
const open = (s: string): string => s.replace(/<details[\s\S]*?<\/details>/g, "");

beforeEach(() => {
  resetPrefsCache();
});

describe("the Teams screen, rendered", () => {
  it("plain look: the heading and the sentence in the open", () => {
    setPref("lens", "base");
    const out = html();
    expect(out).toContain("<h1");
    expect(out).toContain("Who does our model favor tonight?");
    expect(open(out)).toContain("Our game model's number is not checked against results.");
    expect(out).toContain("Our model");
  });
  it("lens on: the same heading and sentence, beside the sportsbook bar", () => {
    setPref("lens", "market");
    const out = html();
    expect(out).toContain("Who does our model favor tonight?");
    expect(open(out)).toContain("Our game model's number is not checked against results.");
    expect(out).toMatch(/Sportsbook/i);
  });
  it("the sentence is drawn once, above the list of bars (n-2), in both looks", () => {
    for (const lens of ["base", "market"] as const) {
      setPref("lens", lens);
      const out = open(html());
      expect(out.match(/is not checked against results\./g), lens).toHaveLength(1);
      expect(out.indexOf("is not checked against results."), lens).toBeLessThan(out.indexOf('class="games"'));
      expect(out.indexOf("is not checked against results."), lens).toBeLessThan(out.indexOf("Our model"));
    }
  });
});
