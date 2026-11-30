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
