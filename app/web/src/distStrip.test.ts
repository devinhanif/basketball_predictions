// One screen, one answer (UX playbook U9) for the what-if lab and the line slider: the strip's bars past the line hold exactly the chance the
// screen shows in that state (the checked one; under the minutes what-if, the labelled model-only one read off the same table), and with no
// checked chance no side is coloured. Before 2026-12-02 the strip coloured the RAW stored table's split beside the checked chance (two answers).
import { h } from "preact";
import { render } from "preact-render-to-string";
import { readFileSync, writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { LineSlider } from "./CardDetail";
import { Lab } from "./Explore";
import { resetPrefsCache, setPref } from "./prefs";
import { offeredLines, read } from "./slider";
import type { CardView } from "./types";
import { splitAtChance, stripBars } from "./Viz";

// synthetic, not from any season: the stored table says 65% over 2.5; the checked chance at 2.5 is 60%
const PGE = [1, 0.95, 0.85, 0.65, 0.35, 0.15, 0.05, 0.01, 0.0005];
const card = (checked: boolean): CardView =>
  ({
    prop_id: "p", game_id: "g", player_id: 1, player: "Synthetic Star", team: "HOM", opponent: "AWY", home: true, stat: "fg3m", line: 2.5,
    line_source: "posted", over_price: null, under_price: null, price_book: null, book_main_line: 2.5,
    rung_cal: checked ? { book: "draftkings", main_line: 2.5, price_at: null, map_version: "rung_cal_map_v1", map_sha8: "116f4480", lines: [{ line: 2.5, p_over: 0.6 }] } : null,
    line_cal: null, line_cal_null_reason: checked ? null : "no_book_line",
    dist: { method: "exact", n: 100, p_ge: PGE, line_min: 0.5, line_max: 5.5, mean: 2.9 }, stats: null, forecast_stamp: "x", model_label: "Synthetic",
    model_source: "fixture", tip_utc: "2024-11-12T00:00:00Z", minutes: null,
  }) as unknown as CardView;

/** The over share of the bars the strip draws for a chance (the strip trims the last 1% of each tail, so it is the chance up to that trim). */
const share = (chance: number | null): number => {
  const b = stripBars(PGE, 2.5, chance).bars;
  return b.filter((x) => x.over).reduce((t, x) => t + x.mass, 0) / b.reduce((t, x) => t + x.mass, 0);
};

/** The share of the drawn bar height that is coloured over (every bar of this table is drawn, so it is the over mass). */
function drawnOverShare(html: string): number | null {
  const svg = /<svg class="diststrip"[\s\S]*?<\/svg>/.exec(html)?.[0];
  if (svg === undefined) return null;
  let over = 0;
  let all = 0;
  for (const m of svg.matchAll(/<rect [^>]*height="([\d.]+)"[^>]*class="(ds-bar[^"]*)"/g)) {
    const v = Number(m[1]);
    all += v;
    if ((m[2] ?? "").includes("over")) over += v;
  }
  return all > 0 ? over / all : null;
}

describe("the strip agrees with the chance on screen", () => {
  beforeEach(() => {
    resetPrefsCache();
  });
  it("split at the line: the over side holds exactly the chance, each side keeps the stored shape, and the chance the table gives leaves it unchanged", () => {
    const t = splitAtChance(PGE, 2.5, 0.6);
    expect(t).not.toBeNull();
    expect(t?.[3]).toBeCloseTo(0.6, 12);
    expect(t?.[0]).toBeCloseTo(1, 12);
    // shape inside the over side: ratios unchanged
    expect((t?.[4] ?? 0) / (t?.[3] ?? 1)).toBeCloseTo(0.35 / 0.65, 12);
    expect(splitAtChance(PGE, 2.5, 0.65)?.map((v) => Number(v.toFixed(12)))).toEqual(PGE.map((v) => Number(v.toFixed(12))));
    expect(splitAtChance(PGE, 2.5, null)).toBeNull();
    expect(splitAtChance(PGE, 3, 0.6)).toBeNull();
    expect(stripBars(PGE, 2.5, null).bars.some((b) => b.over)).toBe(false);
  });
  it("the what-if lab (Analyst, where the strip is drawn): the coloured share of the strip is the checked 60%, not the stored 65%", () => {
    setPref("mode", "analyst");
    const html = render(h(Lab, { card: card(true), lens: "base" }));
    expect(html).toContain("60%");
    expect(share(0.6)).toBeCloseTo(0.6, 2);
    expect(Math.abs(share(0.6) - share(0.65))).toBeGreaterThan(0.03);
    expect(drawnOverShare(html)).toBeCloseTo(share(0.6), 6);
  });
  it("the what-if lab in Simple ends on the 20 dots of its state: round(20 x 60%) = 12 filled, no strip", () => {
    setPref("mode", "simple");
    const html = render(h(Lab, { card: card(true), lens: "base" }));
    expect(html).not.toContain('class="diststrip"');
    expect((html.match(/class="dot on"/g) ?? []).length).toBe(12);
    expect((html.match(/class="dot( on)?"/g) ?? []).length).toBe(20);
  });
  it("the line slider: the same", () => {
    const html = render(h(LineSlider, { card: card(true) }));
    expect(drawnOverShare(html)).toBeCloseTo(share(0.6), 6);
  });
  it("no checked chance in the state: no side is coloured, and the key says so", () => {
    setPref("mode", "analyst");
    for (const html of [render(h(Lab, { card: card(false), lens: "base" })), render(h(LineSlider, { card: card(false) }))]) {
      expect(html).toContain('data-coloured="0"');
      expect(html).not.toContain("ds-bar over");
      expect(html).toContain("No side is coloured");
    }
  });
  it.skipIf(!process.env.CARDS_REAL)("every checked line of every real card: the strip's over side is the chance the lab shows", () => {
    const cards = JSON.parse(readFileSync(process.env.CARDS_REAL as string, "utf8")) as CardView[];
    let n = 0;
    let empty = 0;
    for (const c of cards) {
      const input = { p_ge: c.dist.p_ge, method: c.dist.method, posted_line: c.line_source === "posted" ? c.line : null, book_main_line: c.book_main_line ?? c.line_cal?.main_line ?? c.rung_cal?.main_line ?? null, rung_cal: c.rung_cal, line_cal: c.line_cal ?? null, line_cal_null_reason: c.line_cal_null_reason ?? null };
      for (const line of offeredLines(input, c.stat)) {
        const r = read(input, line);
        if (r.p_over === null) continue;
        const t = splitAtChance(c.dist.p_ge, line, r.p_over);
        const raw = c.dist.p_ge[Math.floor(line) + 1] ?? 0;
        n++;
        if (t === null) {
          // only when the stored table puts nothing on a side the checked chance needs: then no side is coloured (and the screen says so)
          expect(raw === 0 || raw === 1, `${c.player} ${c.stat} ${line.toString()}`).toBe(true);
          expect(stripBars(c.dist.p_ge, line, r.p_over).bars.some((b) => b.over)).toBe(false);
          empty++;
          continue;
        }
        expect(t[Math.floor(line) + 1]).toBeCloseTo(r.p_over, 9);
      }
    }
    expect(n).toBeGreaterThan(1000);
    if (process.env.STRIP_COUNTS) writeFileSync(process.env.STRIP_COUNTS, JSON.stringify({ readings: n, sideEmpty: empty }));
  });
});
