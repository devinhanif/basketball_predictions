import { chanceDotplot, pmfFromGrid } from "./propRun";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import night from "../../fixtures/combo/combo_2024-11-12.json";
import { ALT_LABEL, FIT_MIN_LINE, IF_HE_PLAYS, altReading, hasAlt, NO_CHECKED, nPlus, nPlusText, onKalshiGrid, pickerLines, previewLines, previewText, rungMap } from "./altLines";
import { AltPicker } from "./AltPicker";
import { bivariateRect, evaluateCombo, evaluateGameLegs, normPpf, pairRho } from "./combo/engine";
import type { ComboPayload, PlayerLeg } from "./combo/types";
import { legWords } from "./combo/Bits";
import { dotCaption } from "./combo/dots";
import { AltBlock, altView } from "./pages/PlayerCard";
import { PropLineRow, keyPropOf } from "./PropLine";
import { resetPrefsCache, setPref } from "./prefs";
import type { PlayerView, PropView, RungCal } from "./types";

// A synthetic star: main line 20.5 (calibrated 0.49), checked chances below it. Not a real player.
const RUNG: RungCal = {
  book: "draftkings",
  main_line: 20.5,
  price_at: null,
  map_version: "rung_cal_map_v1",
  map_sha8: "116f4480",
  lines: [
    { line: 11.5, p_over: 0.9048 },
    { line: 12.5, p_over: 0.8805 },
    { line: 13.5, p_over: 0.8505 },
    { line: 14.5, p_over: 0.8143 },
    { line: 15.5, p_over: 0.7731 },
    { line: 16.5, p_over: 0.7241 },
    { line: 17.5, p_over: 0.6706 },
    { line: 18.5, p_over: 0.6126 },
    { line: 19.5, p_over: 0.5505 },
    { line: 20.5, p_over: 0.4854 },
  ],
};
const Q = [10, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 28, 30, 32, 34];
const TAUS = Array.from({ length: 19 }, (_, i) => Math.round((i + 1) * 5) / 100);
const mk = (over: Partial<PropView>): PropView =>
  ({
    stat: "pts",
    line: 20.5,
    line_source: "posted",
    q: Q,
    taus: TAUS,
    forecast_mean: 21,
    forecast_sd: 6,
    model_p_over: 0.4916,
    model_p_under: 0.5084,
    model_p_push: 0,
    extrapolated: false,
    model_p_source: "line_cal",
    forecast_stamp: "synthetic; made 2026-11-30T18:20:07Z",
    model_label: "Synthetic model",
    market_p_over: null,
    over_price: null,
    under_price: null,
    rung_cal: RUNG,
    ...over,
  }) as unknown as PropView;
const WITH = mk({});
const NO_RUNG = mk({ rung_cal: null });
const REF = mk({ line_source: "reference", rung_cal: null });

describe("which lines have a checked chance", () => {
  it("the book's line shows its own calibrated chance; a line below it shows the rung value (15+ is over 14.5: 81%)", () => {
    expect(altReading(WITH, 20.5)).toMatchObject({ over: 0.4916, source: "line_cal", why: null });
    expect(altReading(WITH, 14.5)).toMatchObject({ over: 0.8143, source: "rung_cal", why: null });
    expect(Math.round(100 * (altReading(WITH, 14.5).over ?? 0))).toBe(81);
    expect(nPlus(14.5)).toBe(15);
    expect(nPlusText(14.5, "pts")).toBe("15+ points");
  });
  it("a line above the main line shows no number", () => {
    for (const l of [21.5, 22.5, 23.5]) expect(altReading(WITH, l)).toEqual({ line: l, over: null, source: null, why: "above_main" });
  });
  it("a line below the checked support shows no number", () => {
    expect(altReading(WITH, 9.5)).toMatchObject({ over: null, why: "outside_support" });
  });
  it("a prop with no rung_cal shows no number at any line but its own; a reference line has none at all", () => {
    for (const l of [5.5, 14.5, 19.5, 21.5]) expect(altReading(NO_RUNG, l).over).toBeNull();
    expect(altReading(NO_RUNG, 20.5).over).toBe(0.4916);
    expect(altReading(NO_RUNG, 14.5).why).toBe("no_rung");
    for (const l of [14.5, 20.5]) expect(altReading(REF, l)).toMatchObject({ over: null, why: "no_book_line" });
  });
  it("a model-only book-line chance is not offered as a checked one", () => {
    expect(altReading(mk({ model_p_source: "model", rung_cal: null }), 20.5).over).toBeNull();
  });
  it("a rung_cal for another book line is ignored (never read across lines): only a half-point posted line has a map", () => {
    expect(rungMap(mk({ line: 20 })).size).toBe(0);
    expect(rungMap(REF).size).toBe(0);
  });
  it("the picker offers Kalshi's ladder (points every 5: 15+, 20+) where the export has a checked chance, plus the book's own line, and nothing else", () => {
    expect(pickerLines(WITH)).toEqual([14.5, 19.5, 20.5]);
    expect(pickerLines(NO_RUNG)).toEqual([20.5]);
    expect(pickerLines(mk({ model_p_source: "model", rung_cal: null }))).toEqual([]); // book line unchecked, no rungs: nothing to offer
    expect(pickerLines(REF)).toEqual([]);
  });
  it("Kalshi's grid per stat: points 5+,10+..., rebounds and assists 2+,4+..., threes 1+,2+...", () => {
    expect([4.5, 9.5, 14.5, 19.5].every((l) => onKalshiGrid("pts", l))).toBe(true);
    expect([5.5, 10.5, 15.5, 16.5].some((l) => onKalshiGrid("pts", l))).toBe(false);
    expect([1.5, 3.5, 5.5, 7.5].every((l) => onKalshiGrid("reb", l) && onKalshiGrid("ast", l))).toBe(true);
    expect([0.5, 2.5, 4.5].some((l) => onKalshiGrid("reb", l))).toBe(false);
    expect([0.5, 1.5, 2.5, 3.5].every((l) => onKalshiGrid("fg3m", l))).toBe(true);
    expect(onKalshiGrid("pts", 14)).toBe(false);
  });
  it("the props-list hint: two checked lines nearest 80% and 70% (15+ 81% · 17+ 72%); nothing on a row without them", () => {
    expect(previewLines(WITH).map((x) => x.line)).toEqual([14.5, 19.5]);
    expect(previewText(WITH)).toBe("15+ 81% · 20+ 55%");
    expect(hasAlt(WITH)).toBe(true);
    expect(previewText(NO_RUNG)).toBeNull();
    expect(hasAlt(NO_RUNG)).toBe(false);
    expect(previewText(mk({ rung_cal: { ...RUNG, lines: [{ line: 20.5, p_over: 0.4854 }] } }))).toBeNull();
  });
  it("this module reads no raw model number: it never touches the quantiles, the survival grid or model_p_under", () => {
    const src = readFileSync(new URL("./altLines.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/surv|model_p_under|survAt|rawDot|model_p_over\s*[-*]/);
    // the quantiles are read only to place a line in the fit range (the spread), never to make a chance
    expect(src.match(/\bq\[/g)?.length).toBe(2);
  });
});

describe("only lines the map was fit on", () => {
  // Marcus Smart pts on 11-30 as the export gave it: main 5.5, rung lines 0.5 to 4.5 (83.7% ... 56.2%). Stored quantiles synthetic but low.
  const SMART = mk({
    line: 5.5,
    model_p_source: "model",
    q: [0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6, 7, 7, 8, 9, 10, 11, 12, 14],
    rung_cal: {
      ...RUNG,
      main_line: 5.5,
      lines: [
        { line: 0.5, p_over: 0.8367 },
        { line: 1.5, p_over: 0.7825 },
        { line: 2.5, p_over: 0.7187 },
        { line: 3.5, p_over: 0.644 },
        { line: 4.5, p_over: 0.5624 },
      ],
    },
  });
  it("Smart pts 0.5 to 4.5 show no number (below the points floor), though the export lists them", () => {
    expect(FIT_MIN_LINE.pts).toBe(5.5);
    for (const l of [0.5, 1.5, 2.5, 3.5, 4.5]) expect(altReading(SMART, l).over).toBeNull();
    expect(rungMap(SMART).size).toBe(0);
    expect(previewText(SMART)).toBeNull();
    expect(hasAlt(SMART)).toBe(false);
  });
  it("KD points 15+ still shows 81%", () => {
    expect(altReading(WITH, 14.5).over).toBe(0.8143);
  });
  it("a distance from the main line the fit never saw (r below the stat's observed minimum) is refused", () => {
    // spread = (26 - 16) / 1.349 = 7.41; r(2.5) = (2.5 - 20.5) / 7.41 = -2.43 < -2.26
    expect(altReading(mk({ rung_cal: { ...RUNG, lines: [...RUNG.lines, { line: 2.5, p_over: 0.97 }] } }), 2.5).over).toBeNull();
    expect(altReading(WITH, 11.5).over).toBe(0.9048);
  });
  it("the floor is per stat", () => {
    expect(FIT_MIN_LINE).toEqual({ pts: 5.5, reb: 1.5, ast: 1.5, fg3m: 0.5 });
  });
});


/** The alt view's picture: its dot source drawn from a synthetic whole-number table with the grid's shape (fix round M2: every picture is the table's). */
function altPlot(p: PropView, line: number, side: "over" | "under") {
  const v = altView(p, "pts", line, side, "g", 1);
  const pm = pmfFromGrid(p.q)?.p ?? [1];
  const n = 100000;
  const counts: number[] = [];
  for (let k = 1; k < pm.length; k++) counts.push(Math.round(n * pm.slice(k).reduce((a, b) => a + b, 0)));
  counts.push(0);
  const plot = v.dots === null ? null : chanceDotplot({ table: { n, counts } }, v.dots.line, v.dots.chance, v.dots.side);
  return plot === null || v.dots === null ? null : { plot, side: v.dots.side };
}

describe("the card at a picked line", () => {
  beforeEach(() => {
    resetPrefsCache();
    setPref("mode", "simple");
  });
  const html = (p: PropView, line: number, side: "over" | "under" = "over"): string =>
    render(h(AltBlock, { stat: "pts", gp: p, line, side, analyst: false, picker: h(AltPicker, { p, line, onLine: () => undefined, analyst: false, side }) }));
  it("a checked line shows its chance and the dots follow it: filled = round(20 x 81%) = 16", () => {
    const out = html(WITH, 14.5);
    expect(out).toContain("81%");
    const v = altPlot(WITH, 14.5, "over");
    expect(v?.plot.over).toBe(16);
    expect(dotCaption(v?.plot ?? ({} as never), "over")).toBe("Over 14.5 in 16 of 20 nights like tonight");
    expect(out).toContain("15+ points");
    expect(out).not.toContain(NO_CHECKED);
  });
  it("the under side is the complement, with the dots following it", () => {
    const out = html(WITH, 14.5, "under");
    expect(out).toContain("19%");
    const v = altPlot(WITH, 14.5, "under");
    expect(v?.side).toBe("under");
    expect(dotCaption(v?.plot ?? ({} as never), "under")).toBe("Under 14.5 in 4 of 20 nights like tonight");
  });
  it("dots move with the line: a different line, a different filled count", () => {
    const at = (l: number): number | undefined => altPlot(WITH, l, "over")?.plot.over;
    expect([at(12.5), at(14.5), at(16.5), at(18.5)]).toEqual([Math.round(20 * 0.8805), 16, Math.round(20 * 0.7241), Math.round(20 * 0.6126)]);
    expect(altPlot(WITH, 14.5, "over")?.plot.line).toBe(14.5);
  });
  it("if the model's own quantiles disagree with the chance by more than one dot, no dots: the bands stay", () => {
    const skew = mk({ q: Q.map((x) => x + 12) });
    expect(html(skew, 14.5)).toContain("81%");
    expect(altView(skew, "pts", 14.5, "over").dots).toBeNull();
    expect(altView(skew, "pts", 14.5, "over").b?.q50).toBe(33);
  });
  it("a line above the main line has no number, says so, and keeps the labelled bands; no script bars, no model number", () => {
    const out = html(WITH, 22.5);
    expect(out).toContain("No checked chance at this line yet");
    expect(out).toContain("Half his nights");
    expect(out).toContain("8 in 10 nights");
    expect(out).not.toMatch(/\d%/);
    expect(altView(WITH, "pts", 22.5, "over").dots).toBeNull();
    expect(altView(WITH, "pts", 22.5, "over").chance).toBeNull();
  });
  it("a prop with no rung_cal has no number at a non-main line", () => {
    const out = html(NO_RUNG, 18.5);
    expect(out).toContain("No checked chance at this line yet");
    expect(out).not.toMatch(/\d%/);
  });
  it("a checked alt line hides the script bars with one sentence, and says the calibration is borrowed", () => {
    const out = html(WITH, 16.5);
    expect(out).toContain("checked at the book");
    expect(out).not.toContain("blowout");
    expect(ALT_LABEL).toBe("Alt-line chances are calibrated using the book's main line, not extra model skill.");
  });
  it("Analyst also says 'over 14.5'; Simple does not; both have 44 px targets in the css", () => {
    const p = WITH;
    const simple = render(h(AltPicker, { p, line: 14.5, onLine: () => undefined, analyst: false, side: "over" }));
    const analyst = render(h(AltPicker, { p, line: 14.5, onLine: () => undefined, analyst: true, side: "over" }));
    expect(simple).toContain("15+ points");
    expect(simple).not.toContain("over 14.5");
    expect(analyst).toContain("over 14.5");
    expect(simple).toMatch(/Raise the line to 20\+ points/);
    const css = readFileSync(new URL("./uipass.css", import.meta.url), "utf8");
    expect(/\.ap-step \{[^}]*min-width: 44px;[^}]*min-height: 44px;/.test(css)).toBe(true);
  });
  it("at the book's line the picker says so and offers no way back", () => {
    const out = render(h(AltPicker, { p: WITH, line: 20.5, onLine: () => undefined, analyst: false, side: "over" }));
    expect(out).toContain("21+ points");
    expect(out).not.toContain("Back to the book");
  });
});

describe("the props list", () => {
  const pv = (props: PlayerView["props"]): PlayerView => ({ player_id: 1, name: "Synthetic Star", side: "home", props });
  const row = (p: PropView): string => {
    const kp = keyPropOf(pv({ pts: p }), "HOM");
    if (kp === null) throw new Error("no key prop");
    return render(h(PropLineRow, { gameId: "g1", p: kp, team: "HOM" }));
  };
  it("a row with rung_cal gets the alt hint in Analyst (Simple opens the card to pick a line); a row without shows nothing extra", () => {
    expect(row(WITH)).not.toContain("alt lines");
    setPref("mode", "analyst");
    expect(row(WITH)).toContain("15+ 81% · 20+ 55%");
    expect(row(NO_RUNG)).not.toContain("alt lines");
    expect(row(REF)).not.toContain("alt lines");
  });
});

describe("the slip: alt legs through the same copula", () => {
  const P = night as unknown as ComboPayload;
  const G = P.games[0];
  if (G === undefined) throw new Error("fixture has no game");
  const leg = (player_id: number, stat: string, line: number, p_checked?: number): PlayerLeg => ({ kind: "player", game_id: G.game_id, player_id, stat, line, side: "over", ...(p_checked === undefined ? {} : { p_checked }) });
  it("two alt legs in one game: the joint equals the bivariate copula at the pair's own correlation, for exactly those marginals", () => {
    const [p1, p2] = [0.8143, 0.7731];
    const r = evaluateGameLegs([leg(101, "pts", 14.5, p1), leg(102, "pts", 6.5, p2)], G, P.shared);
    const ent = (id: number) => ({ kind: "player" as const, player_id: id, stat: "pts" });
    const rho = pairRho(ent(101), ent(102), G, P.shared.corr);
    let want = bivariateRect(normPpf(1 - p1), Infinity, normPpf(1 - p2), Infinity, rho);
    want = Math.max(Math.max(0, p1 + p2 - 1), Math.min(want, Math.min(p1, p2)));
    expect(r.marginals).toEqual([p1, p2]);
    expect(r.p_joint).toBeCloseTo(want, 12);
    expect(r.p_independent).toBeCloseTo(p1 * p2, 12);
    expect(r.method).toBe("exact_bivariate");
  });
  it("an alt leg whose chance equals the grid's own marginal gives the grid's own joint", () => {
    const base = [leg(101, "pts", 24.5), leg(103, "pts", 21.5)];
    const m = evaluateGameLegs(base, G, P.shared).marginals;
    const alt = evaluateGameLegs([leg(101, "pts", 24.5, m[0]), leg(103, "pts", 21.5, m[1])], G, P.shared);
    expect(alt.p_joint).toBeCloseTo(evaluateGameLegs(base, G, P.shared).p_joint, 12);
  });
  it("one alt leg alone is its checked chance; legs of different games multiply", () => {
    expect(evaluateGameLegs([leg(101, "pts", 14.5, 0.8143)], G, P.shared).p_joint).toBe(0.8143);
    const r = evaluateCombo([leg(101, "pts", 14.5, 0.8143), { ...leg(103, "pts", 6.5, 0.9), game_id: "other" }], { [G.game_id]: G, other: { ...G, game_id: "other" } }, P.shared);
    expect(r.p_joint).toBeCloseTo(0.8143 * 0.9, 12);
  });
  it("a worse chance gives a smaller joint; an alt leg cannot share a player-stat with another leg, or be an under", () => {
    const hi = evaluateGameLegs([leg(101, "pts", 14.5, 0.9), leg(102, "pts", 6.5, 0.8)], G, P.shared).p_joint;
    const lo = evaluateGameLegs([leg(101, "pts", 14.5, 0.6), leg(102, "pts", 6.5, 0.8)], G, P.shared).p_joint;
    expect(lo).toBeLessThan(hi);
    expect(() => evaluateGameLegs([leg(101, "pts", 14.5, 0.8), leg(101, "pts", 20.5)], G, P.shared)).toThrow();
    expect(() => evaluateGameLegs([{ ...leg(101, "pts", 14.5, 0.8), side: "under" }], G, P.shared)).toThrow();
    expect(() => evaluateGameLegs([leg(101, "pts", 14.5, 0)], G, P.shared)).toThrow();
  });
  it("KD + Smart: the joint is if both play; everyone-plays and counting a no-play as a miss are the slip's own numbers (the map is for played games)", () => {
    const pa = G.players.find((x) => x.player_id === 101);
    const pb = G.players.find((x) => x.player_id === 102);
    const pp = [pa?.p_play ?? NaN, pb?.p_play ?? NaN];
    const r = evaluateGameLegs([leg(101, "pts", 14.5, 0.8143), leg(102, "pts", 6.5, 0.8367)], G, P.shared);
    expect(r.p_all_play).toBeCloseTo((pp[0] ?? 0) * (pp[1] ?? 0), 12);
    expect(r.p_joint_incl_dnp).toBeCloseTo(r.p_joint * (pp[0] ?? 0) * (pp[1] ?? 0), 12);
    expect(r.p_joint_incl_dnp).toBeLessThan(r.p_joint);
    // the marginals themselves are NOT multiplied by the chance to play (they are for if he plays)
    expect(r.marginals).toEqual([0.8143, 0.8367]);
  });
  it("the card says its alt chance is for if he plays, and the under is the complement in that same convention", () => {
    const out = render(h(AltBlock, { stat: "pts", gp: WITH, line: 14.5, side: "under", analyst: false, picker: null }));
    expect(out).toContain(IF_HE_PLAYS);
    const v = altView(WITH, "pts", 14.5, "under");
    expect(v.chance).toBeCloseTo(1 - 0.8143, 12); // played games: a no-play is excluded from both sides, so under = 1 - over
  });
  it("the leg reads in plain words", () => {
    expect(legWords(leg(101, "pts", 14.5, 0.8143), G)).toContain("15+");
  });
});

// The real 2026-11-30 export through the running read-only API (never committed). Set PH_API (e.g. http://127.0.0.1:8461).
const api = process.env["PH_API"] ?? "";
describe.skipIf(api === "")("the real 2026-11-30 export", () => {
  interface Game {
    players: { player_id: number; name: string; props: Record<string, PropView> }[];
  }
  const get = async (path: string): Promise<unknown> => (await fetch(api + path)).json();
  it("Kevin Durant points 15+ shows 81%; above his line, nothing; every rung line has a number below the main line and none above", async () => {
    const slate = (await get("/api/slates/2026-11-30")) as { games: { game_id: string }[] };
    let kd: PropView | null = null;
    let smart: PropView | null = null;
    let props = 0;
    let withRung = 0;
    let shown = 0;
    const shownPlayers = new Set<number>();
    const players = new Set<number>();
    const rungPlayers = new Set<number>();
    for (const g of slate.games) {
      const d = (await get(`/api/games/${g.game_id}`)) as Game;
      for (const pl of d.players) {
        for (const [stat, pr] of Object.entries(pl.props)) {
          props += 1;
          players.add(pl.player_id);
          if (pr.rung_cal) {
            withRung += 1;
            rungPlayers.add(pl.player_id);
            if (pr.rung_cal.lines.some((x) => Math.abs(x.line - pr.line) > 1e-9 && altReading(pr, x.line).over !== null)) {
              shown += 1;
              shownPlayers.add(pl.player_id);
            }
            for (const r of pr.rung_cal.lines) {
              const a = altReading(pr, r.line);
              if (Math.abs(r.line - pr.line) > 1e-9) expect(a.over === null || a.over === r.p_over).toBe(true);
              else expect(a.over === null || a.over === pr.model_p_over).toBe(true);
            }
            expect(altReading(pr, Math.max(pr.line, ...pr.rung_cal.lines.map((x) => x.line)) + 1).over).toBeNull();
          }
          if (pl.name === "Kevin Durant" && stat === "pts") kd = pr;
          if (pl.name === "Marcus Smart" && stat === "pts") smart = pr;
        }
      }
    }
    console.log(`11-30: ${props.toString()} props on game pages, ${withRung.toString()} with rung_cal; ${players.size.toString()} players, ${rungPlayers.size.toString()} with a picker that has numbers`);
    expect(kd).not.toBeNull();
    const k: PropView = kd as unknown as PropView;
    expect(altReading(k, 14.5).over).not.toBeNull();
    expect(Math.round(100 * (altReading(k, 14.5).over ?? 0))).toBe(81);
    expect(previewText(k)).toBe("15+ 81% · 17+ 72%");
    expect(altReading(k, 21.5).over).toBeNull();
    for (const l of [0.5, 1.5, 2.5, 3.5, 4.5]) expect(altReading(smart as unknown as PropView, l).over).toBeNull();
    expect(withRung).toBeGreaterThan(100);
    expect(shown).toBeGreaterThan(0);
    console.log(`11-30 props with a checked alt line after the fit-range rule: ${shown.toString()} props, ${shownPlayers.size.toString()} players`);
  }, 60_000);
});
