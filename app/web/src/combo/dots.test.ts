import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import night from "../../../fixtures/combo/combo_2024-11-12.json";
import { evaluateGameLegs, statEntries } from "./engine";
import { dotCaption, dotplot, N_DOTS } from "./dots";
import { lineInRange } from "./script";
import type { ComboPayload, PlayerLeg } from "./types";

const P = night as unknown as ComboPayload;

function everyProp(payload: ComboPayload): { n: number; bad: string[]; none: string[]; maxStack: number } {
  let n = 0;
  const bad: string[] = [];
  const none: string[] = [];
  let maxStack = 0;
  for (const g of payload.games) {
    for (const pl of g.players) {
      for (const [stat, grid] of statEntries(pl)) {
        const ml = grid.main_line;
        if (ml === null || !lineInRange(grid, ml)) continue;
        const leg: PlayerLeg = { kind: "player", game_id: g.game_id, player_id: pl.player_id, stat, line: ml, side: "over" };
        const p = evaluateGameLegs([leg], g, payload.shared).p_joint;
        const plot = dotplot(grid, ml, p);
        n += 1;
        if (plot === null) {
          none.push(`${pl.name} ${stat} ${ml.toString()}`);
          continue;
        }
        maxStack = Math.max(maxStack, plot.maxStack);
        if (plot.dots.length !== N_DOTS || plot.over !== Math.round(N_DOTS * p)) bad.push(`${pl.name} ${stat} ${ml.toString()}: ${plot.over.toString()} vs ${(N_DOTS * p).toFixed(2)}`);
        const filled = plot.columns.filter((c) => c.over).reduce((a, c) => a + c.n, 0);
        if (filled !== plot.over) bad.push(`${pl.name} ${stat}: columns disagree`);
      }
    }
  }
  return { n, bad, none, maxStack };
}

describe("the 20-dot plot agrees with the chance shown (UX playbook U9)", () => {
  it("fixture night: for every prop the filled dots equal round(20 x the displayed chance)", () => {
    const r = everyProp(P);
    expect(r.n).toBeGreaterThan(20);
    expect(r.bad).toEqual([]);
    // a plot is drawn for (almost) every prop; any that is not is a tie at exactly a half dot, never a disagreement
    expect(r.none.length).toBeLessThanOrEqual(Math.ceil(r.n * 0.05));
  });
  it("a distribution that disagrees with the displayed chance suppresses the plot", () => {
    const g = P.games[0];
    const pl = g?.players.find((p) => statEntries(p).some(([, gr]) => gr.main_line !== null));
    const [, grid] = statEntries(pl ?? ({ stats: {} } as never)).find(([, gr]) => gr.main_line !== null) ?? [];
    if (grid === undefined || grid.main_line === null) throw new Error("fixture has no line");
    const p = grid.surv[Math.floor(grid.main_line) + 1 - grid.k0] ?? 0.5;
    expect(dotplot(grid, grid.main_line, Math.min(1, p + 0.2))).toBeNull();
    expect(dotplot(grid, grid.main_line, Math.max(0, p - 0.2))).toBeNull();
    expect(dotplot(grid, grid.main_line, Number.NaN)).toBeNull();
  });
  it("the caption counts the nights and names the line", () => {
    const g = P.games[0];
    for (const pl of g?.players ?? []) {
      for (const [, grid] of statEntries(pl)) {
        if (grid.main_line === null || !lineInRange(grid, grid.main_line)) continue;
        const p = grid.surv[Math.floor(grid.main_line) + 1 - grid.k0] ?? 0;
        const plot = dotplot(grid, grid.main_line, p);
        if (plot === null) continue;
        expect(dotCaption(plot, "over")).toBe(`Over ${grid.main_line.toString()} in ${plot.over.toString()} of 20 nights like tonight`);
        expect(dotCaption(plot, "under")).toBe(`Under ${grid.main_line.toString()} in ${(20 - plot.over).toString()} of 20 nights like tonight`);
        return;
      }
    }
    throw new Error("no prop found");
  });
});

// The real export (season 2026, never committed): runs only when APP_EXPORT_DIR points at an export that carries a combo file.
const dir = process.env["APP_EXPORT_DIR"] ?? "";
const comboFile = dir !== "" && existsSync(dir) ? readdirSync(dir).find((f) => /^combo_.*\.json$/.test(f)) : undefined;
describe.skipIf(comboFile === undefined)("the real export's combo file", () => {
  it("every prop: filled dots equal round(20 x the displayed chance)", () => {
    const payload = JSON.parse(readFileSync(join(dir, comboFile ?? ""), "utf8")) as ComboPayload;
    const r = everyProp(payload);
    console.log(`real export ${payload.night}: ${r.n.toString()} props, ${r.none.length.toString()} without a plot, max stack ${r.maxStack.toString()}`);
    expect(r.n).toBeGreaterThan(100);
    expect(r.bad).toEqual([]);
  });
});
