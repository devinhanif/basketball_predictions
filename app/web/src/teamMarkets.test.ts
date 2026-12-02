// Unit 2: the sportsbooks' prices on the game page. Every chance is the market's; ours sits beside the winner only and is the game model's,
// not checked against results; the second half says the real count of books; nothing is drawn or fetched with the Market side hidden; the section knows nothing of exchanges or venues.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { WinBars } from "./components";
import { GameMarkets, MarketsBody, loadMarkets } from "./pages/GameMarkets";
import { MISSING } from "./format";
import { resetPrefsCache, setPref } from "./prefs";
import { MARKET_EVIDENCE, MARKET_EVIDENCE_METHOD, MARKET_EVIDENCE_PLAIN, evidenceLine, consensusLead, consensusSentence, MARKET_BETTER_SENTENCE, ofPeriod, signedPoint, sideWithPoint } from "./teamMarkets";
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
  few_books_note: period === "h2" ? "pre-game price; 2 books post this market" : null,
  consensus: { n_books: 33, snapshot_utc: T, sides: [{ side: kind === "total" ? "over" : "home", point: kind === "spread" ? -3.5 : kind === "total" ? 225.5 : null, p: 0.61 }, { side: kind === "total" ? "under" : "away", point: kind === "spread" ? 3.5 : kind === "total" ? 225.5 : null, p: 0.39 }] },
  books: [book("DraftKings", kind, kind === "spread" ? [-3.5, 3.5] : [null, null], [-150, 130], [0.58, 0.42]), book("FanDuel", kind, kind === "spread" ? [-4, 4] : [null, null], [-160, 135], [0.6, 0.4])],
  ...over,
});
const NOTE =
  "These are the market's prices and what they imply, not ours. Beside the winner we show our game model's number, which is not checked against results; for the spread, the total and the halves we have no number of ours.";
const VIEW: MarketsView = {
  game_id: "g",
  available: true,
  note: NOTE,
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
  it("B-1: says once that our winner number is the game model's and not checked, and that the other markets have none of ours; no checked-chance claim; every consensus names the market; each book has a price, a chance and a time", () => {
    const out = html().replace(/&#39;/g, "'");
    expect(out.split(NOTE).length - 1).toBe(1);
    expect(out).not.toMatch(/checked (win )?chance for the (game )?winner|winner'?s? (chance )?is checked|checked win/i);
    // the only "checked" in the section is the one negation the note pins, plus the model line's own negation
    expect(out.replace(NOTE, "").replace("(not checked against results)", "")).not.toMatch(/checked/i);
    expect((out.match(/Sportsbook consensus of 33 books[^<]*: <b class="num">the market's price implies/g) ?? []).length).toBe(5);
    expect(out).toContain("Sportsbook consensus of 33 books");
    expect(out).toContain("DraftKings");
    expect(out).toContain("−150");
    expect(out).toContain("→ 58%");
    expect(out).toContain("PM ET");
    // m-5: every book's time and the consensus time are drawn: 5 sections x (1 consensus + 2 books)
    expect((out.match(/PM ET/g) ?? []).length).toBe(15);
    expect(out.replace(/<[^>]*>/g, " ")).not.toContain(MISSING);
    expect(out).toContain("the market's price implies (its margin taken out)");
  });
  it("our model appears beside the winner only, under its existing label", () => {
    const out = html();
    expect((out.match(/Our game model, from the bar above/g) ?? []).length).toBe(1);
    expect(out).toContain("HOM 67%");
    expect(out).toContain("Our game model, from the bar above (not checked against results)");
    const spread = out.slice(out.indexOf("Spread"), out.indexOf("Total"));
    expect(spread).not.toContain("Our model");
    expect(spread).not.toContain("67%");
    expect(out).not.toMatch(/checked chance of ours|our checked/i);
  });
  it("M-1: beside the model's number, the market's price is said to be the better forecast of who wins in past games; nothing says neither is better", () => {
    const out = html().replace(/&#39;/g, "'");
    expect(out).toContain(MARKET_BETTER_SENTENCE);
    expect(MARKET_BETTER_SENTENCE).toBe("In our tests on past games the market's price was the better forecast of who wins. Our model's number is here for comparison, not as a tip.");
    expect(out).not.toMatch(/do not claim either/i);
    // only beside the winner
    const spread = out.slice(out.indexOf("Spread"), out.indexOf("Total"));
    expect(spread).not.toContain("better forecast");
  });
  it("n-7: the claim has its evidence one tap away; the numbers are T235 and T236 exactly", () => {
    expect(MARKET_EVIDENCE.map(evidenceLine)).toEqual([
      "2023-24 (T235): 1,318 games, log loss difference +0.021 [0.013, 0.030]",
      "2024-25 (T236): 1,315 games, log loss difference +0.011 [0.001, 0.021]",
    ]);
    expect(MARKET_EVIDENCE_PLAIN).toBe("Two past seasons, about 1,300 games each: the market's forecast of the winner scored better than our game model's in both.");
    expect(MARKET_EVIDENCE_METHOD).toContain("game-clustered 95% intervals");
    expect(MARKET_EVIDENCE_METHOD).toContain("Pinnacle's de-vigged price 60 minutes before tip");
    expect(MARKET_EVIDENCE_METHOD).toContain("above 0 means the market was better");
    // the sentence is followed by the info button, in both looks, beside the winner only
    for (const mode of ["simple", "analyst"] as const) {
      setPref("mode", mode);
      const out = html().replace(/&#39;/g, "'");
      expect((out.match(/aria-label="Where this comes from"/g) ?? []).length).toBe(1);
      expect(out.indexOf("not as a tip.")).toBeLessThan(out.indexOf('aria-label="Where this comes from"'));
    }
  });
  it("the second half says it is a pre-game price and how many books post it, and not the halftime market", () => {
    const out = html();
    expect(out).toContain("Pre-game price; 2 books post this market");
    expect(out).toContain("not the price at halftime");
    expect(html({ ...VIEW, sections: [VIEW.sections[0] as MarketSection] })).not.toContain("Pre-game price");
  });
  it("m-1: a consensus of one book is said to be one book's price; m-2: the books that quote another point are counted", () => {
    expect(consensusLead(1, 2)).toBe("One book's price, not a consensus");
    expect(consensusLead(12, 25)).toBe("Sportsbook consensus of 12 books (12 of the 25 books quote this exact line)");
    expect(consensusLead(2, 2)).toBe("Sportsbook consensus of 2 books");
    expect(consensusLead(null, 3)).toBe("Sportsbook consensus of the books that quote this line");
    const one = sec("spreads_h2", "h2", "spread", "Second half: spread", { consensus: { n_books: 1, snapshot_utc: T, sides: [{ side: "home", point: -1.5, p: 0.5 }, { side: "away", point: 1.5, p: 0.5 }] }, few_books_note: "pre-game price; 1 book posts this market", books: [book("DraftKings", "spread", [-1.5, 1.5], [-110, -110], [0.5, 0.5])] });
    const out = html({ ...VIEW, sections: [one] });
    expect(out).toContain("One book's price, not a consensus");
    expect(out).not.toContain("consensus of 1 book");
    expect(out).toContain("Pre-game price; 1 book posts this market");
    const wide = html({ ...VIEW, sections: [sec("totals", "game", "total", "Total", { consensus: { n_books: 1 + 1, snapshot_utc: T, sides: [{ side: "over", point: 225.5, p: 0.5 }, { side: "under", point: 225.5, p: 0.5 }] }, books: [book("A", "total", [225.5, 225.5], [-110, -110], [0.5, 0.5]), book("B", "total", [225.5, 225.5], [-110, -110], [0.5, 0.5]), book("C", "total", [226.5, 226.5], [-110, -110], [0.5, 0.5])] })] });
    expect(wide).toContain("2 of the 3 books quote this exact line");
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

describe("m-12: the market's number on the slate cards names its source and time", () => {
  it("with the Market side shown, the sportsbook row has a source line; with it hidden, no market number and no source line", () => {
    const on = render(h(WinBars, { wp: WP, home: HOME, away: AWAY, showBook: true }));
    expect(on).toContain("Sportsbooks (consensus of 33, de-vigged), as of");
    expect(on).toContain("PM ET");
    const off = render(h(WinBars, { wp: WP, home: HOME, away: AWAY, showBook: false }));
    expect(off).not.toContain("Sportsbook");
    expect(off).not.toContain("61%");
    const noTime = render(h(WinBars, { wp: { ...WP, market_snapshot_utc: null }, home: HOME, away: AWAY, showBook: true }));
    expect(noTime).toContain("de-vigged)</p>");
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
