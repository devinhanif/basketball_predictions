// WAVE 1 FIX ROUND (adversary review 2026-12-02, WOUNDED). One screen, one answer: the words under the 20 dots are the chance sentence's words (B1);
// the run calls a chance checked only where it is checked (B2); the Analyst q25 · q50 · q75 are the stored quantiles (B3). Fixture props are the
// committed 2024-25 nights; RUN_PROPS_REAL names a dump of a real export (scripts/dump_run_props.py) for the same sweep on it.
import { existsSync, readFileSync } from "node:fs";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import { hasChecked, isHalf, rungMap } from "./altLines";
import fixture from "./runProps.fixture.json";
import { resetPrefsCache, setPref } from "./prefs";
import { chanceSentence, inTenNights, RunBlock, TwentyDots, type RunState } from "./RunNights";
import { labState } from "./Explore";
import { keyPropOf, quartiles, PropLineRow } from "./PropLine";
import type { PlayerView, PropView } from "./types";

interface Row {
  name: string;
  game_id: string;
  player_id: number;
  stat: "pts" | "reb" | "ast" | "fg3m";
  view: PropView;
  table: { n: number; counts: number[] } | null;
}
const load = (rows: Row[]): Row[] => rows.map((r) => ({ ...r, view: { ...r.view, stat: r.stat } }));
const fx = load((fixture as unknown as { rows: Row[] }).rows);
const real: Row[] = (() => {
  const p = process.env["RUN_PROPS_REAL"];
  return p !== undefined && p !== "" && existsSync(p) ? load((JSON.parse(readFileSync(p, "utf8")) as { rows: Row[] }).rows) : [];
})();
const strip = (html: string): string => html.replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** Every checked state a screen can draw for a prop: the posted line and every checked rung, both sides. */
export function checkedStates(r: Row): RunState[] {
  const out: RunState[] = [];
  if (!(hasChecked(r.view) && isHalf(r.view.line) && r.view.line_source === "posted")) return out;
  const lines = new Map<number, number>([[r.view.line, r.view.model_p_over], ...rungMap(r.view)]);
  for (const [line, over] of lines) for (const side of ["over", "under"] as const) out.push({ key: `${line.toString()}${side}`, label: "", line, chance: side === "over" ? over : 1 - over, side });
  return out;
}

beforeEach(() => {
  resetPrefsCache();
  setPref("mode", "simple");
});

/** The words under the dots against the chance sentence's words, for every drawn state; returns [drawn, differing]. */
function wordsSweep(rows: Row[]): [number, number] {
  let drawn = 0;
  let differ = 0;
  for (const r of rows) {
    for (const s of checkedStates(r)) {
      const html = render(h(TwentyDots, { stored: { table: r.table }, state: s, unit: r.stat }));
      const m = /<p class="small run-dots-say"[^>]*>([^<]*)<\/p>/.exec(html);
      if (m === null) continue;
      drawn++;
      const said = strip(m[1] ?? "");
      const words = inTenNights(s.chance as number);
      if (!chanceSentence(s).includes(`: ${words} (`) || !said.endsWith(`: ${words}.`)) differ++;
    }
  }
  return [drawn, differ];
}

describe("B1: the dots' words are the chance sentence's words", () => {
  it("on every checked state of the fixtures (posted line and every checked rung, both sides)", () => {
    const [drawn, differ] = wordsSweep(fx);
    expect(drawn).toBeGreaterThan(10);
    expect(differ).toBe(0);
  });
  it.skipIf(real.length === 0)("on every checked state of a real export dump", () => {
    const [drawn, differ] = wordsSweep(real);
    console.log(`B1 recount on the real export: ${differ.toString()} of ${drawn.toString()} drawn states differ`);
    expect(differ).toBe(0);
  });
  it("an odd dot count that rounds the other way still reads the chance's words (33.3% is 7 of 20 and about 3 in 10)", () => {
    const r = fx.find((x) => x.table !== null && checkedStates(x).length > 0) as Row;
    const s: RunState = { ...(checkedStates(r)[0] as RunState), chance: 0.333 };
    const html = strip(render(h(TwentyDots, { stored: { table: r.table }, state: s, unit: r.stat })));
    if (html !== "") expect(html).toContain("about 3 in 10 nights.");
  });
});

describe("B2: the run says checked only where the chance is checked", () => {
  const r = fx.find((x) => x.table !== null && checkedStates(x).length > 0) as Row;
  const run = (s: RunState): string => strip(render(h(RunBlock, { stat: r.stat, states: [s], stored: { table: r.table }, startOpen: true, seed: 3, animate: false })));
  it("a checked state says checked", () => {
    expect(run(checkedStates(r)[0] as RunState)).toMatch(/our checked chance/);
  });
  it("the minutes what-if (moved minutes) never says checked, says model only, and its 20-dot words repeat the label", () => {
    const base = checkedStates(r)[0] as RunState;
    const moved = labState(base.line, 0.42, false, 31);
    expect(moved.modelOnly).toBe(true);
    const out = run(moved);
    expect(out).not.toMatch(/checked/i);
    expect(out).toContain("The split at the line is the model-only chance, scaled to 31 minutes.");
    const dots = strip(render(h(TwentyDots, { stored: { table: r.table }, state: moved, unit: r.stat })));
    if (dots !== "") expect(dots).toContain("Model-only chance, scaled to 31 minutes");
  });
  it("the lab at its stored minutes is the checked chance", () => {
    const base = checkedStates(r)[0] as RunState;
    expect(run(labState(base.line, base.chance, true, 31))).toMatch(/our checked chance/);
  });
});

describe("B3: the Analyst q25 · q50 · q75 are the stored quantiles", () => {
  const sweep = (rows: Row[]): number => {
    setPref("mode", "analyst");
    let n = 0;
    for (const r of rows) {
      if (r.view.line_source === "reference") continue;
      const pv = { player_id: r.player_id, name: r.name, props: { [r.stat]: r.view } } as unknown as PlayerView;
      const p = keyPropOf(pv, "AAA");
      if (p === null || p.stat !== r.stat) continue;
      const at = (t: number): number => r.view.q[r.view.taus.findIndex((x) => Math.abs(x - t) < 1e-9)] as number;
      expect(quartiles(p)).toEqual([at(0.25), at(0.5), at(0.75)]);
      const html = strip(render(h(PropLineRow, { gameId: r.game_id, p, team: "AAA" })));
      if (html === "") continue;
      const f = (v: number): string => Math.round(v).toString();
      expect(html).toContain(`q25 ${f(at(0.25))} · q50 ${f(at(0.5))} · q75 ${f(at(0.75))}`);
      n++;
    }
    return n;
  };
  it("for every listed prop in the fixtures", () => {
    expect(sweep(fx)).toBeGreaterThan(0);
  });
  it.skipIf(real.length === 0)("for every listed prop of a real export dump", () => {
    expect(sweep(real)).toBeGreaterThan(1000);
  });
});
