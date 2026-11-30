import { describe, expect, it } from "vitest";
import night from "../../../fixtures/combo/combo_2024-11-12.json";
import { evaluateGameLegs } from "./engine";
import { playerCard, topMovers } from "./playerCard";
import { scriptView } from "./script";
import { SCRIPTS, type ComboPayload } from "./types";
import { changeInHundred, changePct } from "../format";

const P = night as unknown as ComboPayload;
const G = P.games[0];
if (G === undefined) throw new Error("fixture has no game");
const shared = P.shared;

describe("player card: script chances are the combo screen's numbers", () => {
  it("every prop, script and side equals the scripts view's row for the same leg", () => {
    let checked = 0;
    for (const s of SCRIPTS) {
      const v = scriptView(G, shared, s);
      for (const r of [...v.more, ...v.less]) {
        const card = playerCard(G, shared, r.player.player_id);
        const prop = card?.props.find((p) => p.stat === r.stat);
        expect(prop).toBeDefined();
        expect(prop?.line).toBe(r.line);
        expect(prop?.now[r.side]).toBeCloseTo(r.p_now, 12);
        expect(prop?.script[s][r.side].p).toBeCloseTo(r.p_script, 12);
        expect(prop?.script[s][r.side].change).toBeCloseTo(r.change, 12);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
  it("the chance tonight is the engine's marginal, with no script", () => {
    const pl = G.players.find((p) => Object.values(p.stats).some((g) => g.main_line !== null));
    const card = playerCard(G, shared, pl?.player_id ?? 0);
    const prop = card?.props[0];
    expect(prop).toBeDefined();
    if (prop === undefined) return;
    const l = { kind: "player" as const, game_id: G.game_id, player_id: pl?.player_id ?? 0, stat: prop.stat, line: prop.line, side: "over" as const };
    expect(prop.now.over).toBeCloseTo(evaluateGameLegs([l], G, shared).p_joint, 12);
  });
  it("an unknown player gives no card, and a card never carries a count or a price", () => {
    expect(playerCard(G, shared, -1)).toBeNull();
    const pl = G.players.find((p) => Object.values(p.stats).some((g) => g.main_line !== null));
    const text = JSON.stringify(playerCard(G, shared, pl?.player_id ?? 0));
    expect(text).not.toMatch(/hist|price|odds|k_all|n_all/);
  });
  it("top movers: pre-tip games only, one per player, biggest rise first, each a row of the scripts view", () => {
    const before = "2024-11-12T00:00:00Z";
    const m = topMovers(P.games, shared, before, 3);
    expect(m.length).toBeGreaterThan(0);
    expect(new Set(m.map((x) => x.player.player_id)).size).toBe(m.length);
    for (let i = 1; i < m.length; i++) expect((m[i - 1]?.change ?? 0) >= (m[i]?.change ?? 0)).toBe(true);
    for (const x of m) {
      const row = scriptView(x.game, shared, x.script).more.find((r) => r.player.player_id === x.player.player_id && r.stat === x.stat && r.side === x.side);
      expect(row?.p_script).toBeCloseTo(x.after, 12);
      expect(x.change).toBeGreaterThan(0);
    }
    // after every tip nothing is offered
    expect(topMovers(P.games, shared, "2030-01-01T00:00:00Z", 3)).toEqual([]);
  });
});

describe("a change between two chances is never written pts", () => {
  it("changePct and changeInHundred", () => {
    expect(changePct(0.063)).toBe("+6.3%");
    expect(changePct(-0.02)).toBe("−2.0%");
    expect(changeInHundred(0.063)).toBe("6 in 100 more often");
    expect(changeInHundred(-0.021)).toBe("2 in 100 less often");
    expect(changeInHundred(0.001)).toBe("about the same");
    for (const d of [0.063, -0.02, 0.2]) {
      expect(changePct(d)).not.toMatch(/pts|points/i);
      expect(changeInHundred(d)).not.toMatch(/pts|points/i);
    }
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { topMoversAt, type BookLines } from "./playerCard";
import { lineInRange } from "./script";

describe("one line everywhere: the card reads the book's line, never the combo's main line", () => {
  const pl = G.players.find((p) => p.stats.pts !== undefined && p.stats.pts.main_line !== null);
  const grid = pl?.stats.pts;
  if (pl === undefined || grid === undefined || grid.main_line === null) throw new Error("fixture has no points line");
  const main = grid.main_line;
  const at = (line: number): number => evaluateGameLegs([{ kind: "player", game_id: G.game_id, player_id: pl.player_id, stat: "pts", line, side: "over" }], G, shared).p_joint;

  it("at a book line equal to the main line it is the same numbers as the scripts view", () => {
    const book: BookLines = { pts: { line: main, shownP: at(main) } };
    const card = playerCard(G, shared, pl.player_id, book);
    expect(card?.props.map((p) => [p.stat, p.line])).toEqual([["pts", main]]);
    expect(card?.skipped).toEqual([]);
    const row = scriptView(G, shared, "blowout").more.concat(scriptView(G, shared, "blowout").less).find((r) => r.player.player_id === pl.player_id && r.stat === "pts" && r.side === "over");
    expect(card?.props[0]?.script.blowout.over.p).toBeCloseTo(row?.p_script ?? -1, 12);
  });
  it("a line outside cal_k shows no chance and no bars, and does NOT fall back to the main line", () => {
    const out = grid.cal_k[1] + 4.5; // a rung past the checked range
    expect(lineInRange(grid, out)).toBe(false);
    const card = playerCard(G, shared, pl.player_id, { pts: { line: out, shownP: 0.3 } });
    expect(card?.props).toEqual([]);
    expect(card?.skipped).toEqual([{ stat: "pts", line: out, why: "outside_cal_k" }]);
  });
  it("a whole-number line, or a chance that disagrees with the page's, is skipped with its reason", () => {
    expect(playerCard(G, shared, pl.player_id, { pts: { line: 22, shownP: 0.5 } })?.skipped[0]?.why).toBe("not_half_line");
    const card = playerCard(G, shared, pl.player_id, { pts: { line: main, shownP: at(main) + 0.08 } });
    expect(card?.props).toEqual([]);
    expect(card?.skipped[0]?.why).toBe("disagrees");
  });
  it("a stat with no book line is not shown at all (no silent main-line fallback)", () => {
    const card = playerCard(G, shared, pl.player_id, { pts: { line: main, shownP: at(main) } });
    expect(card?.props.every((p) => p.stat === "pts")).toBe(true);
    expect(playerCard(G, shared, pl.player_id, {})?.props).toEqual([]);
  });
  it("Worth a look at the book's line: only included players, the book's line, pre-tip, one per player; the filter changes the pool", () => {
    const bookOf = (g: string, p: number): BookLines | null => {
      const gm = P.games.find((x) => x.game_id === g);
      const pp = gm?.players.find((x) => x.player_id === p);
      const m = pp?.stats.pts?.main_line;
      return m === null || m === undefined ? null : { pts: { line: m, shownP: evaluateGameLegs([{ kind: "player", game_id: g, player_id: p, stat: "pts", line: m, side: "over" }], gm ?? G, shared).p_joint } };
    };
    const everyone = topMoversAt(P.games, shared, "2024-11-12T00:00:00Z", 3, bookOf, () => true);
    expect(everyone.length).toBeGreaterThan(0);
    const ids = new Set(everyone.map((m) => m.player.player_id));
    expect(ids.size).toBe(everyone.length);
    const first = everyone[0];
    const filtered = topMoversAt(P.games, shared, "2024-11-12T00:00:00Z", 3, bookOf, (_g, p) => p !== first?.player.player_id);
    expect(filtered.some((m) => m.player.player_id === first?.player.player_id)).toBe(false);
    expect(topMoversAt(P.games, shared, "2030-01-01T00:00:00Z", 3, bookOf, () => true)).toEqual([]);
    for (const m of everyone) expect(m.line).toBe(m.player.stats.pts?.main_line);
  });
  it("the home list is filtered by default to players over 20 minutes and has a visible toggle", () => {
    const home = readFileSync(join(import.meta.dirname, "..", "pages", "Today.tsx"), "utf8");
    expect(home).toContain("MOVER_MIN_MINUTES = 20");
    expect(home).toContain("useState(false)");
    expect(home).toContain("Show all movers");
    expect(home).toContain("avg_minutes");
    expect(home).toContain("topMoversAt(");
  });
});

// Real export (PH_API): Trae Young points reads 16.5 on the row and on the card, and nothing on the card uses his 15.5 main line.
const api = process.env["PH_API"] ?? "";
describe.skipIf(api === "")("the real 2026-11-30 export, one line", () => {
  it("Trae Young pts: the book line 16.5 on the row and on the card; no prop on any card is at a line other than the book's", async () => {
    const get = async (path: string): Promise<unknown> => (await fetch(api + path)).json();
    const co = (await get("/api/combo/2026-11-30")) as { combo: ComboPayload };
    let seen = false;
    for (const g of co.combo.games) {
      const d = (await get(`/api/games/${g.game_id}`)) as { players: { player_id: number; name: string; props: Record<string, { line: number; line_source: string; model_p_over: number }> }[] };
      for (const pv of d.players) {
        const book: BookLines = {};
        for (const [st, pr] of Object.entries(pv.props)) if (pr.line_source === "posted" && (st === "pts" || st === "reb" || st === "ast" || st === "fg3m")) book[st] = { line: pr.line, shownP: pr.model_p_over };
        const card = playerCard(g, co.combo.shared, pv.player_id, book);
        for (const prop of card?.props ?? []) expect(prop.line).toBe(book[prop.stat]?.line);
        if (pv.name === "Trae Young") {
          seen = true;
          expect(pv.props["pts"]?.line).toBe(16.5);
          const pts = card?.props.find((p) => p.stat === "pts");
          expect(pts === undefined || pts.line === 16.5).toBe(true);
          expect(card?.props.some((p) => p.stat === "pts" && p.line === 15.5)).toBe(false);
        }
      }
    }
    expect(seen).toBe(true);
  });
});
