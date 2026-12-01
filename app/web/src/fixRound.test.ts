import { h } from "preact";
import { render } from "preact-render-to-string";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { hasChecked } from "./altLines";
import { dotColumns } from "./combo/DotPlot";
import { N_DOTS, rawDotplot } from "./combo/dots";
import { withBookLines } from "./combo/bookLines";
import { scriptView } from "./combo/script";
import { statEntries } from "./combo/engine";
import { playerCard } from "./combo/playerCard";
import type { ComboEnvelope } from "./combo/types";
import { moverText, scriptFrequency } from "./home";
import { keyPropOf, PropLineRow, byInterest } from "./PropLine";
import { PlayerCardBody } from "./pages/PlayerCard";
import { resetPrefsCache, setPref } from "./prefs";
import type { GameDetail, PropView } from "./types";

const here = import.meta.dirname;
const src = (f: string): string => readFileSync(join(here, f), "utf8");

const Q = [10, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 28, 30, 32, 34];
const TAUS = Array.from({ length: 19 }, (_, i) => Math.round((i + 1) * 5) / 100);
const prop = (over: Partial<PropView>): PropView =>
  ({ stat: "pts", line: 20.5, line_source: "posted", q: Q, taus: TAUS, forecast_mean: 21, forecast_sd: 6, model_p_over: 0.4916, model_p_under: 0.5084, model_p_push: 0, extrapolated: false, model_p_source: "line_cal", forecast_stamp: "x; made 2026-11-30T18:20:07Z", model_label: "Synthetic", market_p_over: null, over_price: null, under_price: null, rung_cal: null, ...over }) as unknown as PropView;

describe("M4: a raw model chance is never shown (Devin, 2026-11-30)", () => {
  beforeEach(() => {
    resetPrefsCache();
    setPref("mode", "simple");
  });
  const row = (p: PropView): string => {
    const kp = keyPropOf({ player_id: 1, name: "Synthetic Star", side: "home", props: { pts: p } }, "HOM");
    if (kp === null) throw new Error("no key prop");
    return render(h(PropLineRow, { gameId: "g", p: kp, team: "HOM" }));
  };
  it("hasChecked: only a posted line with line_cal or rung_cal", () => {
    expect(hasChecked(prop({}))).toBe(true);
    expect(hasChecked(prop({ model_p_source: "rung_cal" }))).toBe(true);
    expect(hasChecked(prop({ model_p_source: "model" }))).toBe(false);
    expect(hasChecked(prop({ line_source: "reference" }))).toBe(false);
  });
  it("a model-only row is not listed at all (12-01): no row, no sentence, no percent; a checked row still shows its number", () => {
    for (const mode of ["simple", "analyst"] as const) {
      setPref("mode", mode);
      expect(keyPropOf({ player_id: 1, name: "Synthetic Star", side: "home", props: { pts: prop({ model_p_source: "model", model_p_over: 0.5123 }) } }, "HOM")).toBeNull();
      // his points prop has no checked chance but his rebounds do: the card row uses the rebounds
      const kp = keyPropOf({ player_id: 1, name: "Synthetic Star", side: "home", props: { pts: prop({ model_p_source: "model" }), reb: prop({ stat: "reb", line: 6.5 }) } }, "HOM");
      expect(kp?.stat).toBe("reb");
    }
    expect(row(prop({}))).toMatch(/49%/);
  });
  it("byInterest drops posted rows with no checked chance and keeps the checked ones, most interesting first", () => {
    const mk = (id: number, p: number, source: "line_cal" | "model") => ({ ...(keyPropOf({ player_id: id, name: `P${id.toString()}`, side: "home", props: { pts: prop({ model_p_over: p, model_p_source: source === "model" ? "line_cal" : source }) } }, "HOM") as NonNullable<ReturnType<typeof keyPropOf>>), ...(source === "model" ? { model_p_source: "model" as const } : {}) });
    const order = byInterest([mk(1, 0.99, "model"), mk(2, 0.55, "line_cal"), mk(3, 0.7, "line_cal")]).map((x) => x.player_id);
    expect(order).toEqual([3, 2]);
  });
  it("the source files that print a chance have no model-only branch left", () => {
    expect(src("pages/PlayerCard.tsx")).not.toContain("model only");
    expect(src("combo/bookLines.ts")).toContain("hasChecked");
    expect(src("pages/Today.tsx")).toContain("hasChecked(x)");
  });
});

describe("M5: Worth a look states the script's chance first", () => {
  it("copy and frequency wording", () => {
    expect(scriptFrequency(0.26)).toBe("about 1 in 4");
    expect(scriptFrequency(0.31)).toBe("about 1 in 3");
    expect(scriptFrequency(0.55)).toBe("about 6 in 10");
    const m = { script: "grind", player: { name: "Daniss Jenkins" }, side: "under", line: 16.5, stat: "pts", now: 0.53, after: 0.62 } as unknown as Parameters<typeof moverText>[0];
    expect(moverText(m, 0.26)).toBe("A grind is about 1 in 4 tonight. If it happens, Daniss Jenkins under 16.5 points goes 53% → 62%.");
  });
});

describe("M3: keyboard focus", () => {
  it("the alt picker gives focus back after a step, and Play 20 nights moves focus in and pauses on Escape from anywhere", () => {
    const picker = src("AltPicker.tsx");
    expect(picker).toContain('data-ap="lower"');
    expect(picker).toContain('data-ap="higher"');
    expect(picker).toMatch(/\.focus\(\)/);
    const play = src("combo/PlayNights.tsx");
    expect(play).toContain('data-pn="toggle"');
    expect(play).toMatch(/document\.addEventListener\("keydown"/);
    expect(play).toMatch(/\.focus\(\)/);
  });
});

// The real 11-30 export through the running read-only API. Set PH_API (e.g. http://127.0.0.1:8462).
const api = process.env["PH_API"] ?? "";
describe.skipIf(api === "")("the real 2026-11-30 export (fix round)", () => {
  const get = async (path: string): Promise<unknown> => (await fetch(api + path)).json();
  const load = async (): Promise<{ games: GameDetail[]; combo: ComboEnvelope }> => {
    const slate = (await get("/api/slates/2026-11-30")) as { games: { game_id: string }[] };
    const games = await Promise.all(slate.games.map(async (g) => (await get(`/api/games/${g.game_id}`)) as GameDetail));
    return { games, combo: (await get("/api/combo/2026-11-30")) as ComboEnvelope };
  };
  it("M1: on every prop, 0 wrong-side dots, 0 mixed columns, caption count = filled = round(20 x chance)", async () => {
    const { games } = await load();
    let drawn = 0;
    let nudged = 0;
    let props = 0;
    for (const g of games) {
      for (const pl of g.players) {
        for (const pr of Object.values(pl.props)) {
          props += 1;
          if (!hasChecked(pr)) continue;
          const plot = rawDotplot(pr.q, pr.line, pr.model_p_over, pr.taus);
          if (plot === null) continue;
          drawn += 1;
          if (plot.nudged) nudged += 1;
          expect(plot.dots.filter((d) => d > pr.line).length).toBe(plot.over);
          expect(plot.over).toBe(Math.round(N_DOTS * pr.model_p_over));
          plot.dots.forEach((d, i) => { expect(i >= N_DOTS - plot.over).toBe(d > pr.line); });
          const { col } = dotColumns(plot.dots, pr.line);
          const left = new Set(col.filter((_, i) => (plot.dots[i] ?? 0) <= pr.line));
          for (const c of col.filter((_, i) => (plot.dots[i] ?? 0) > pr.line)) expect(left.has(c)).toBe(false);
        }
      }
    }
    console.log(`M1: ${props.toString()} props, ${drawn.toString()} plots, ${nudged.toString()} with one boundary dot moved, 0 wrong-side dots, 0 mixed columns`);
    expect(drawn).toBeGreaterThan(100);
  }, 120_000);
  it("M2: Trae Young pts is the book's line on Props, the card, the slip and Explore (or has no line there), never the combo's 15.5", async () => {
    const { games, combo } = await load();
    const g = games.find((x) => x.players.some((p) => p.name === "Trae Young"));
    const pv = g?.players.find((p) => p.name === "Trae Young");
    const pts = pv?.props.pts;
    if (g === undefined || pv === undefined || pts === undefined) throw new Error("Trae Young not on the export");
    const cg = combo.combo.games.find((x) => x.game_id === g.game_id);
    if (cg === undefined) throw new Error("no combo game");
    const orig = cg.players.find((p) => p.player_id === pv.player_id)?.stats.pts?.main_line;
    console.log(`Trae pts: book line ${pts.line.toString()} (${pts.model_p_source}), combo main ${String(orig)}`);
    // Props row
    expect(keyPropOf(pv, "ATL")?.line).toBe(pts.line);
    // the slip and Explore read the same re-pointed game
    const bg = withBookLines(cg, g, combo.combo.shared);
    const ml = bg.players.find((p) => p.player_id === pv.player_id)?.stats.pts?.main_line;
    expect(ml === pts.line || ml === null).toBe(true);
    expect(ml).not.toBe(15.5);
    // the card
    const card = playerCard(bg, combo.combo.shared, pv.player_id, { pts: { line: pts.line, shownP: pts.model_p_over } });
    for (const cp of card?.props ?? []) if (cp.stat === "pts") expect(cp.line).toBe(pts.line);
    // Explore rows (Scripts)
    for (const s of ["blowout", "close", "shootout", "grind"] as const) {
      const v = scriptView(bg, combo.combo.shared, s);
      for (const r of [...v.more, ...v.less]) if (r.player.player_id === pv.player_id && r.stat === "pts") expect(r.line).toBe(pts.line);
    }
  }, 60_000);
  it("M2 everywhere: no stat of any player offers a line other than the book's (or none)", async () => {
    const { games, combo } = await load();
    let moved = 0;
    for (const g of games) {
      const cg = combo.combo.games.find((x) => x.game_id === g.game_id);
      if (cg === undefined) continue;
      const bg = withBookLines(cg, g, combo.combo.shared);
      for (const pl of bg.players) {
        const pv = g.players.find((p) => p.player_id === pl.player_id);
        for (const [st, grid] of statEntries(pl)) {
          const gp = pv?.props[st as "pts"];
          if (gp !== undefined && grid.main_line !== null) {
            expect(grid.main_line).toBe(gp.line);
            expect(hasChecked(gp)).toBe(true);
            moved += 1;
          }
        }
      }
    }
    expect(moved).toBeGreaterThan(50);
  }, 60_000);
  it("M4: 0 rendered chances without a checked source (rows and the card) on every prop of the export", async () => {
    const { games, combo } = await load();
    resetPrefsCache();
    let rows = 0;
    let blocks = 0;
    let unchecked = 0;
    for (const mode of ["simple", "analyst"] as const) {
      setPref("mode", mode);
      for (const g of games) {
        const cg = combo.combo.games.find((x) => x.game_id === g.game_id);
        const env = cg ? { game: cg, shared: combo.combo.shared, clock: combo.clock_utc } : null;
        for (const pl of g.players) {
          for (const [st, pr] of Object.entries(pl.props)) {
            if (hasChecked(pr)) continue;
            unchecked += 1;
            if (st === "pts") {
              const kp = keyPropOf(pl, "X");
              if (kp !== null) {
                rows += 1;
                const out = render(h(PropLineRow, { gameId: g.game_id, p: kp, team: "X" }));
                expect(out, `${pl.name} row`).not.toMatch(/\d%/);
                expect(out).not.toContain("pop-btn-chance");
              }
            }
            const card = render(h(PlayerCardBody, { gd: g, combo: env, playerId: pl.player_id, stat: st, side: "over", script: null }));
            const section = new RegExp(`<section class="panel pc-prop[^"]*" aria-label="${pr.stat === "fg3m" ? "3-pointers" : pr.stat === "pts" ? "Points" : pr.stat === "reb" ? "Rebounds" : "Assists"} over ${pr.line.toString()}">([\\s\\S]*?)</section>`).exec(card);
            if (section !== null) {
              blocks += 1;
              expect(section[1], `${pl.name} ${st} card block`).not.toContain("pop-btn-chance");
              expect(section[1]).not.toMatch(/\d+%/);
            }
          }
        }
      }
    }
    console.log(`M4: ${unchecked.toString()} unchecked props x 2 modes, ${rows.toString()} rows and ${blocks.toString()} card blocks checked, 0 rendered chances`);
    expect(unchecked).toBeGreaterThan(50);
    expect(blocks).toBeGreaterThan(50);
  }, 240_000);
});
