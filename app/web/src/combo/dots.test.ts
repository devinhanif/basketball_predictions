import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dotColumns } from "./DotPlot";
import { bandsFromQ, dotCaption, N_DOTS, qAt, rawDotplot, TAUS } from "./dots";
import { bandLines, whyLine } from "../info";

// A synthetic points forecast shaped like a star's (stored-quantile style: 19 values at taus 0.05 to 0.95). Not a real player.
const Q = [12, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 34, 37];

describe("the 20-dot plot takes its shape from the stored quantiles and its colour from the chance shown (UX playbook U9)", () => {
  it("interpolates the grid and holds flat past its ends", () => {
    expect(TAUS.length).toBe(19);
    expect(qAt(Q, TAUS, 0.5)).toBe(23);
    expect(qAt(Q, TAUS, 0.01)).toBe(12);
    expect(qAt(Q, TAUS, 0.99)).toBe(37);
    expect(qAt(Q, TAUS, 0.475)).toBeCloseTo(22.5, 9);
  });
  it("the filled count is round(20 x the displayed chance) whenever a plot is drawn", () => {
    let drawn = 0;
    for (const line of [14.5, 18.5, 20.5, 22.5, 24.5, 27.5, 30.5]) {
      for (let p = 0.02; p < 0.99; p += 0.01) {
        const plot = rawDotplot(Q, line, p);
        if (plot === null) continue;
        drawn += 1;
        expect(plot.over).toBe(Math.round(N_DOTS * p));
        expect(plot.dots).toHaveLength(N_DOTS);
        expect(Math.abs(plot.rawOver - plot.over)).toBeLessThanOrEqual(1);
      }
    }
    expect(drawn).toBeGreaterThan(50);
  });
  it("a raw distribution more than one dot from the chance suppresses the plot", () => {
    const rawAt = rawDotplot(Q, 22.5, 0.5);
    expect(rawAt).not.toBeNull();
    const raw = rawAt?.rawOver ?? 0;
    expect(rawDotplot(Q, 22.5, (raw + 3) / N_DOTS)).toBeNull();
    expect(rawDotplot(Q, 22.5, Math.max(0, raw - 3) / N_DOTS)).toBeNull();
    expect(rawDotplot(Q, 22.5, 1.2)).toBeNull();
    expect(rawDotplot(Q, 22.5, Number.NaN)).toBeNull();
    expect(rawDotplot(undefined, 22.5, 0.5)).toBeNull();
    expect(rawDotplot(Q.slice(0, 5), 22.5, 0.5)).toBeNull();
  });
  it("by value: filled dots are exactly those past the line, none on the wrong side, no column holds both sides (every line, every chance)", () => {
    let checked = 0;
    let nudged = 0;
    for (const line of [14.5, 18.5, 20.5, 22.5, 23.5, 24.5, 27.5, 30.5]) {
      for (let p = 0.02; p < 0.99; p += 0.01) {
        const plot = rawDotplot(Q, line, p);
        if (plot === null) continue;
        checked += 1;
        if (plot.nudged) nudged += 1;
        const past = plot.dots.filter((d) => d > line).length;
        expect(past).toBe(plot.over); // value count equals the caption count equals round(20 x chance)
        expect(plot.over).toBe(Math.round(N_DOTS * p));
        // positional fill (the top `over` dots) lands on exactly the dots past the line
        plot.dots.forEach((d, i) => { expect(i >= N_DOTS - plot.over).toBe(d > line); });
        expect([...plot.dots].sort((a, b) => a - b)).toEqual(plot.dots);
        const { col } = dotColumns(plot.dots, line);
        const leftCols = new Set(col.filter((_, i) => (plot.dots[i] ?? 0) <= line));
        const rightCols = new Set(col.filter((_, i) => (plot.dots[i] ?? 0) > line));
        for (const c of leftCols) expect(rightCols.has(c)).toBe(false);
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(nudged).toBeGreaterThan(0);
  });
  it("a nudge moves only the boundary dot next to the line", () => {
    const first = rawDotplot(Q, 22.5, 0.5);
    if (first === null) throw new Error("expected a plot");
    const exact = rawDotplot(Q, 22.5, first.rawOver / N_DOTS); // the chance equal to the raw count: nothing to nudge
    if (exact === null) throw new Error("expected a plot");
    expect(exact.nudged).toBe(false);
    const p = (exact.rawOver + 1) / N_DOTS; // one more than the raw count
    const n = rawDotplot(Q, 22.5, p);
    expect(n?.nudged).toBe(true);
    const changed = (n?.dots ?? []).filter((d, i) => d !== exact.dots[i]);
    expect(changed).toHaveLength(1);
    expect(changed[0]).toBe(23);
    const m = rawDotplot(Q, 22.5, (exact.rawOver - 1) / N_DOTS);
    expect((m?.dots ?? []).filter((d, i) => d !== exact.dots[i])).toEqual([22]);
  });
  it("the caption counts the nights and names the line", () => {
    const plot = rawDotplot(Q, 22.5, 0.49);
    if (plot === null) throw new Error("expected a plot");
    expect(dotCaption(plot, "over")).toBe(`Over 22.5 in ${plot.over.toString()} of 20 nights like tonight`);
    expect(dotCaption(plot, "under")).toBe(`Under 22.5 in ${(20 - plot.over).toString()} of 20 nights like tonight`);
  });
});

describe("no band edge, spread or dot comes from the calibrated survival grid", () => {
  it("bands are the stored percentiles at exact taus (the 11-30 Anthony Davis points row: 18-28 and 15-34)", () => {
    expect(bandsFromQ(Q)).toEqual({ q10: 15, q25: 18, q50: 23, q75: 28, q90: 34 });
    expect(bandsFromQ(Q.slice(1))).toBeNull();
    expect(bandsFromQ(undefined)).toBeNull();
    const b = bandsFromQ(Q);
    const lines = bandLines({ unit: "pts", statWord: "scoring", q10: b?.q10 ?? null, q25: b?.q25 ?? null, q50: b?.q50 ?? null, q75: b?.q75 ?? null, q90: b?.q90 ?? null, mean: 23.4, sd: 7.04 });
    expect(lines.map((l) => l.value)).toEqual(["18–28 pts", "15–34 pts"]);
    expect(whyLine({ unit: "pts", statWord: "scoring", q10: 15, q25: 18, q50: 23, q75: 28, q90: 34, mean: 23.4, sd: 7.04 })).toContain("about 7 pts");
  });
  it("the files that draw the range panel never read the survival grid", () => {
    const here = import.meta.dirname;
    for (const f of [join(here, "dots.ts"), join(here, "DotPlot.tsx"), join(here, "..", "Chance.tsx"), join(here, "..", "info.ts"), join(here, "..", "PropLine.tsx"), join(here, "..", "pages", "PlayerCard.tsx")]) {
      const code = readFileSync(f, "utf8")
        .split("\n")
        .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
        .join("\n");
      expect(code, f).not.toMatch(/\bsurv\b|survAt|gridQuantile|gridBands|gridMoments|\.surv\b/);
    }
  });
});

// The real export through the running read-only API (season 2026, never committed). Set PH_API (e.g. http://127.0.0.1:8041).
const api = process.env["PH_API"] ?? "";
describe.skipIf(api === "")("the real 2026-11-30 export", () => {
  interface P {
    line: number;
    line_source: string;
    q: number[];
    taus: number[];
    model_p_over: number;
    forecast_sd: number | null;
  }
  const get = async (path: string): Promise<unknown> => (await fetch(api + path)).json();
  it("every posted prop: a plot is drawn only when its filled dots equal round(20 x the displayed chance); Anthony Davis points is 18-28, 15-34, about 7", async () => {
    const slate = (await get("/api/slates/2026-11-30")) as { games: { game_id: string }[] };
    let total = 0;
    let drawn = 0;
    const off: string[] = [];
    let ad: P | null = null;
    for (const g of slate.games) {
      const d = (await get(`/api/games/${g.game_id}`)) as { players: { player_id: number; name: string; props: Record<string, P> }[] };
      for (const pl of d.players) {
        for (const [stat, pr] of Object.entries(pl.props)) {
          if (pr.line_source !== "posted") continue;
          total += 1;
          const plot = rawDotplot(pr.q, pr.line, pr.model_p_over, pr.taus);
          if (plot === null) off.push(`${pl.name} ${stat}`);
          else {
            drawn += 1;
            expect(plot.over).toBe(Math.round(20 * pr.model_p_over));
          }
          if (pl.player_id === 203076 && stat === "pts") ad = pr;
        }
      }
    }
    console.log(`11-30: ${total.toString()} posted props, ${drawn.toString()} with a dotplot, ${off.length.toString()} labelled bands only`);
    expect(total).toBeGreaterThan(100);
    expect(ad).not.toBeNull();
    const b = bandsFromQ(ad?.q, ad?.taus);
    expect(b).toMatchObject({ q10: 15, q25: 18, q50: 23, q75: 28, q90: 34 });
    expect(Math.round(ad?.forecast_sd ?? 0)).toBe(7);
  });
});

describe("tapping a dot (Devin, 2026-12-01)", () => {
  it("season dots: the last 5 games solid, older ones fade and shrink; the legend says so; a tap names the game", async () => {
    const { renderToString } = await import("preact-render-to-string");
    const { h } = await import("preact");
    const { SeasonTab, gameText } = await import("./SeasonDots");
    const { dotOpacity, RECENT_GAMES } = await import("./DotPlot");
    const games = Array.from({ length: 12 }, (_, i) => ({ date: `2024-11-${String(i + 1).padStart(2, "0")}`, opp: "BOS", minutes: 30.4, pts: 10 + i, reb: 4, ast: 3, fg3m: 1 }));
    const out = renderToString(h(SeasonTab, { name: "Synthetic Star", games }));
    expect(out).toContain("the last 5 games");
    expect(out).toContain("Tap a dot to see what it is.");
    expect(out.match(/class="dot recent"/g)?.length).toBe(4 * RECENT_GAMES);
    expect(out.match(/class="dot old"/g)?.length).toBe(4 * 7);
    expect(out).toContain('aria-label="Next dot"');
    expect(dotOpacity(0, 11)).toBe(1);
    expect(dotOpacity(5, 11)).toBe(0.85);
    expect(dotOpacity(11, 11)).toBe(0.4);
    expect(gameText(games[11] as (typeof games)[number], "pts")).toBe("2024-11-12, against BOS: 21 pts in 30 minutes.");
    expect(out.replace(/<[^>]*>/g, "")).not.toMatch(/\d+%/);
  });
  it("forecast dots: no recency, one plain sentence", async () => {
    const { renderToString } = await import("preact-render-to-string");
    const { h } = await import("preact");
    const { DotPlot } = await import("./DotPlot");
    const plot = rawDotplot(Array.from({ length: 19 }, (_, i) => 10 + i), 20.5, 0.45);
    if (plot === null) throw new Error("no plot");
    const out = renderToString(h(DotPlot, { plot, side: "over", unit: "points" }));
    expect(out).not.toContain("the last 5 games");
    expect(out).not.toContain("dot recent");
    expect(out).toContain("Tap a dot to see what it is.");
  });
});
