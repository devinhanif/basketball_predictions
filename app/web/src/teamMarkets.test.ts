// Unit 2: the sportsbooks' prices on the game page. Every chance is the market's; ours sits beside the winner only; the second half says
// "2 books"; nothing is drawn or fetched with the Market side hidden; the section knows nothing of exchanges or venues.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { GameMarkets, MarketsBody, loadMarkets } from "./pages/GameMarkets";
import { resetPrefsCache, setPref } from "./prefs";
import { consensusSentence, ofPeriod, signedPoint, sideWithPoint } from "./teamMarkets";
import type { MarketBook, MarketSection, MarketsView, Team, WinProbability } from "./types";

const HOME: Team = { id: 1, abbr: "HOM", city: "Home", name: "Hosts" };
const AWAY: Team = { id: 2, abbr: "AWY", city: "Away", name: "Guests" };
const NAMES = { home: "HOM", away: "AWY" };
const WP: WinProbability = { model_home: 0.67, model_name: "m", model_stamp: null, market_home: 0.61, market_name: "Sportsbooks (consensus of 33, de-vigged)", market_snapshot_utc: "2026-12-01T22:55:03Z" };
const T = "2026-12-01T22:55:03Z";
const book = (label: string, kind: MarketSection["kind"], pts: [number | null, number | null], prices: [number, number], ps: [number, number]): MarketBook => ({
  book: label.toLowerCase(),
  label,
  snapshot_utc: T,
  sides: [
    { side: kind === "total" ? "over" : "home", point: pts[0], price_american: prices[0], p: ps[0] },
    { side: kind === "total" ? "under" : "away", point: pts[1], price_american: prices[1], p: ps[1] },
  ],
});
const sec = (market: string, period: MarketSection["period"], kind: MarketSection["kind"], title: string, over: Partial<MarketSection> = {}): MarketSection => ({
  market,
  period,
  kind,
  title,
  few_books: period === "h2",
  few_books_note: period === "h2" ? "pre-game price, 2 books" : null,
  consensus: { n_books: 33, snapshot_utc: T, sides: [{ side: kind === "total" ? "over" : "home", point: kind === "spread" ? -3.5 : kind === "total" ? 225.5 : null, p: 0.61 }, { side: kind === "total" ? "under" : "away", point: kind === "spread" ? 3.5 : kind === "total" ? 225.5 : null, p: 0.39 }] },
  books: [book("DraftKings", kind, kind === "spread" ? [-3.5, 3.5] : [null, null], [-150, 130], [0.58, 0.42]), book("FanDuel", kind, kind === "spread" ? [-4, 4] : [null, null], [-160, 135], [0.6, 0.4])],
  ...over,
});
const VIEW: MarketsView = {
  game_id: "g",
  available: true,
  note: "These are the market's numbers, not ours. We have a checked chance for the game winner only: for the spread, the total and the halves we have none, so none is shown.",
  sections: [sec("h2h", "game", "moneyline", "Winner"), sec("spreads", "game", "spread", "Spread"), sec("totals", "game", "total", "Total"), sec("h2h_h1", "h1", "moneyline", "First half: winner"), sec("h2h_h2", "h2", "moneyline", "Second half: winner")],
};
const html = (m: MarketsView = VIEW): string => render(h(MarketsBody, { m, home: HOME, away: AWAY, wp: WP }));

beforeEach(() => {
  resetPrefsCache();
  setPref("mode", "simple");
});

describe("words", () => {
  it("a handicap has its sign, a side its line", () => {
    expect(signedPoint(-3.5)).toBe("−3.5");
    expect(signedPoint(4)).toBe("+4");
    expect(signedPoint(0)).toBe("0");
    expect(sideWithPoint("spread", "home", -3.5, NAMES)).toBe("HOM −3.5");
    expect(sideWithPoint("total", "over", 225.5, NAMES)).toBe("over 225.5");
    expect(sideWithPoint("moneyline", "away", null, NAMES)).toBe("AWY");
  });
  it("the consensus sentence names every chance as the market's", () => {
    const s = VIEW.sections[1] as MarketSection;
    expect(consensusSentence(s, s.consensus as NonNullable<MarketSection["consensus"]>, NAMES)).toBe("the market's price implies HOM −3.5 61%, AWY +3.5 39%");
  });
  it("sections group by period in the page's order", () => {
    expect(ofPeriod(VIEW.sections, "game").map((s) => s.market)).toEqual(["h2h", "spreads", "totals"]);
    expect(ofPeriod(VIEW.sections, "h2").map((s) => s.market)).toEqual(["h2h_h2"]);
  });
});

describe("the section", () => {
  it("says once that only the winner has a number of ours; every consensus names the market; each book has a price, a chance and a time", () => {
    const out = html();
    expect(out.split("We have a checked chance for the game winner only").length - 1).toBe(1);
    expect((out.match(/Sportsbook consensus of 33 books[^<]*: <b class="num">the market's price implies/g) ?? []).length).toBe(5);
    expect(out).toContain("Sportsbook consensus of 33 books");
    expect(out).toContain("DraftKings");
    expect(out).toContain("−150");
    expect(out).toContain("→ 58%");
    expect(out).toContain("PM ET");
    expect(out).toContain("the market's price implies (its margin taken out)");
  });
  it("our model appears beside the winner only, under its existing label", () => {
    const out = html();
    expect((out.match(/Our model, from the bar above/g) ?? []).length).toBe(1);
    expect(out).toContain("HOM 67%");
    const spread = out.slice(out.indexOf("Spread"), out.indexOf("Total"));
    expect(spread).not.toContain("Our model");
    expect(spread).not.toContain("67%");
    expect(out).not.toMatch(/checked chance of ours|our checked/i);
  });
  it("the second half says it is a pre-game price from 2 books, and not the halftime market", () => {
    const out = html();
    expect(out).toContain("Pre-game price, 2 books");
    expect(out).toContain("not the price at halftime");
    expect(html({ ...VIEW, sections: [VIEW.sections[0] as MarketSection] })).not.toContain("Pre-game price");
  });
  it("a book on its own line shows its own point (a half-point off the consensus)", () => {
    const out = html();
    expect(out).toContain("HOM −4");
    expect(out).toContain("HOM −3.5");
  });
  it("nothing about exchanges, venues, fees or orders", () => {
    const out = html().toLowerCase();
    expect(out).not.toMatch(/kalshi|polymarket|exchange|venue|\bfee|stake|\border\b|wager|\bbet\b/);
  });
});

describe("gating: the Market side only", () => {
  it("hidden: nothing is requested, nothing is drawn", async () => {
    const spy = vi.spyOn(api, "gameMarkets").mockResolvedValue({ data: VIEW, fromCache: false });
    expect(await loadMarkets(false, "g")).toEqual({ data: null, fromCache: false });
    expect(spy).not.toHaveBeenCalled();
    await loadMarkets(true, "g");
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    expect(render(h(GameMarkets, { gameId: "g", home: HOME, away: AWAY, wp: WP, market: false }))).toBe("");
  });
  it("the section's source holds no betting-module marker and no venue word", () => {
    const markers = (JSON.parse(readFileSync(join(__dirname, "betting", "markers.json"), "utf8")) as { markers: string[] }).markers;
    for (const f of ["pages/GameMarkets.tsx", "teamMarkets.ts"]) {
      const src = readFileSync(join(__dirname, f), "utf8");
      for (const m of markers) expect(src.includes(m), `${f} has the marker ${m}`).toBe(false);
      expect(src).not.toMatch(/\/api\/betting|BETTING|kalshi|polymarket/i);
    }
  });
  it("the game page mounts it with the Market side as its switch, beside no model chance for any other market", () => {
    const src = readFileSync(join(__dirname, "pages", "Game.tsx"), "utf8");
    expect(src).toMatch(/<GameMarkets[^>]*market=\{lens === "market"\}/);
  });
});
