import { h } from "preact";
import { render } from "preact-render-to-string";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import night from "../../../fixtures/combo/combo_2024-11-12.json";
import { evaluateCombo } from "./engine";
import { NIGHTS, drawNights, playReducer, rng, seedOf, slipSim, twentyNights, type PlayState } from "./nights";
import { PlayNights, playBlocked } from "./PlayNights";
import { resetPrefsCache, setPref } from "../prefs";
import type { ComboPayload, PlayerLeg } from "./types";

const P = night as unknown as ComboPayload;
const G = P.games[0];
if (G === undefined) throw new Error("fixture has no game");
const games = { [G.game_id]: G, other: { ...G, game_id: "other" } };
const leg = (player_id: number, stat: string, line: number, side: "over" | "under" = "over", p_checked?: number, game_id = G.game_id): PlayerLeg => ({
  kind: "player",
  game_id,
  player_id,
  stat,
  line,
  side,
  ...(p_checked === undefined ? {} : { p_checked }),
});
const SLIPS: Record<string, PlayerLeg[]> = {
  one: [leg(101, "pts", 24.5)],
  two: [leg(101, "pts", 24.5), leg(103, "pts", 21.5)],
  three: [leg(101, "pts", 24.5), leg(101, "reb", 6.5), leg(103, "ast", 3.5, "under")],
  alt: [leg(101, "pts", 14.5, "over", 0.8143), leg(102, "pts", 6.5, "over", 0.7731)],
  games: [leg(101, "pts", 24.5), leg(103, "pts", 14.5, "over", 0.8, "other")],
  six: [leg(101, "pts", 20.5), leg(101, "reb", 4.5), leg(102, "pts", 5.5), leg(103, "pts", 17.5), leg(103, "reb", 6.5), leg(104, "ast", 1.5)],
};
const joint = (legs: PlayerLeg[]): number => evaluateCombo(legs, games, P.shared).p_joint;

describe("the nights are the copula's own", () => {
  it("each leg's hit rate over many seeds equals its marginal (statistical tolerance), alt legs included", () => {
    for (const name of ["two", "three", "alt", "games"]) {
      const legs = SLIPS[name] as PlayerLeg[];
      const sim = slipSim(legs, games, P.shared);
      const want = legs.map((_, i) => {
        for (const g of sim) {
          const j = g.idx.indexOf(i);
          if (j >= 0) return g.spec.legs[j]?.p ?? NaN;
        }
        return NaN;
      });
      const n = 8000;
      const seeds = [1, 2, 3, 4, 5];
      const hits = legs.map(() => 0);
      for (const s of seeds) for (const night of drawNights(sim, legs.length, n, rng(s))) night.forEach((h, i) => (hits[i] = (hits[i] ?? 0) + (h ? 1 : 0)));
      const tot = n * seeds.length;
      hits.forEach((c, i) => {
        const p = want[i] ?? NaN;
        expect(Math.abs(c / tot - p), `${name} leg ${i.toString()}`).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / tot) + 1e-3);
      });
    }
  });
  it("the raw all-hit rate equals the engine's joint chance (the number on screen)", () => {
    for (const name of Object.keys(SLIPS)) {
      const legs = SLIPS[name] as PlayerLeg[];
      const sim = slipSim(legs, games, P.shared);
      const tot = 40000;
      const c = drawNights(sim, legs.length, tot, rng(99)).filter((x) => x.every(Boolean)).length;
      const p = joint(legs);
      expect(Math.abs(c / tot - p), name).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / tot) + 0.004);
    }
  });
});

describe("the 20 frames never contradict the number", () => {
  it("the all-hit count is round(20 x the joint chance shown), for one to six legs, same game and two games", () => {
    for (const name of Object.keys(SLIPS)) {
      const legs = SLIPS[name] as PlayerLeg[];
      const p = joint(legs);
      const nights = twentyNights(slipSim(legs, games, P.shared), legs.length, p, seedOf(name));
      expect(nights).toHaveLength(NIGHTS);
      expect(nights.filter((x) => x.all).length, `${name} p=${p.toFixed(3)}`).toBe(Math.round(NIGHTS * p));
      for (const x of nights) expect(x.all).toBe(x.hits.every(Boolean));
    }
  });
  it("also for a spread of stated chances", () => {
    const legs = SLIPS["two"] as PlayerLeg[];
    const sim = slipSim(legs, games, P.shared);
    for (const p of [0.03, 0.12, 0.26, 0.5, 0.74, 0.91]) expect(twentyNights(sim, 2, p, 7).filter((x) => x.all).length).toBe(Math.round(NIGHTS * p));
  });
  it("the same slip always shows the same nights; another seed shows others", () => {
    const legs = SLIPS["three"] as PlayerLeg[];
    const sim = slipSim(legs, games, P.shared);
    const a = twentyNights(sim, 3, 0.3, 11);
    expect(twentyNights(sim, 3, 0.3, 11)).toEqual(a);
    expect(twentyNights(sim, 3, 0.3, 12)).not.toEqual(a);
  });
  it("a one-leg slip hits in about its chance, a game-by-game slip multiplies across games", () => {
    expect(joint(SLIPS["games"] as PlayerLeg[])).toBeCloseTo(joint([leg(101, "pts", 24.5)]) * 0.8, 6);
  });
});

describe("the player: Pause, Step, Restart, and it stops at 20", () => {
  const S0: PlayState = { shown: 0, playing: false };
  it("play starts at night 1; ticks advance one a frame; the 20th stops it", () => {
    let s = playReducer(S0, "play");
    expect(s).toEqual({ shown: 1, playing: true });
    for (let i = 0; i < 40; i++) s = playReducer(s, "tick");
    expect(s).toEqual({ shown: NIGHTS, playing: false });
  });
  it("pause holds, a tick while paused does nothing, step moves one and pauses, restart starts over", () => {
    let s = playReducer(playReducer(S0, "play"), "tick");
    s = playReducer(s, "pause");
    expect(s).toEqual({ shown: 2, playing: false });
    expect(playReducer(s, "tick")).toEqual(s);
    expect(playReducer(s, "step")).toEqual({ shown: 3, playing: false });
    expect(playReducer(playReducer(s, "toggle"), "toggle").playing).toBe(false);
    expect(playReducer(s, "restart")).toEqual({ shown: 1, playing: true });
    expect(playReducer({ shown: NIGHTS, playing: false }, "step").shown).toBe(NIGHTS);
    expect(playReducer({ shown: NIGHTS, playing: false }, "play")).toEqual({ shown: 1, playing: true });
  });
});

describe("the panel", () => {
  beforeEach(() => {
    resetPrefsCache();
    setPref("mode", "simple");
  });
  const legs = SLIPS["two"] as PlayerLeg[];
  const panel = (extra: Record<string, unknown> = {}): string =>
    render(h(PlayNights, { legs, gamesById: games, shared: P.shared, script: "", pJoint: joint(legs), pIndependent: 0.25, ...extra }));
  it("closed it is one real button; with a script chosen or no joint it is disabled with the reason", () => {
    expect(panel()).toMatch(/<button[^>]*class="btn pn-open"[^>]*>Play 20 nights/);
    expect(panel({ script: "blowout" })).toContain("clear the game-script choice");
    expect(panel({ script: "blowout" })).toMatch(/pn-open"[^>]*disabled/);
    expect(playBlocked(legs, "", null)).toContain("no computable joint chance");
    expect(playBlocked([], "", 0.5)).toContain("Add a leg");
    expect(playBlocked(legs, "", 0.3)).toBeNull();
  });
  it("reduced motion renders the static grid of 20 nights, all counted, no controls", () => {
    const out = panel({ reduced: true, startOpen: true });
    expect(out.match(/class="pn-cell"/g)).toHaveLength(NIGHTS);
    expect(out).toContain(`All legs hit in ${Math.round(NIGHTS * joint(legs)).toString()} of 20 nights`);
    expect(out).not.toContain("pn-ctl");
    expect(out).toContain("less motion");
  });
  it("open (motion allowed): Play, Step and Restart are real buttons with key hints, the exact chance stays on screen, and the method is stated", () => {
    const out = panel({ reduced: false, startOpen: true });
    for (const w of ["Play", "Step", "Restart"]) expect(out).toMatch(new RegExp(`<button[^>]*class="btn pn-btn"[^>]*>${w}`));
    expect(out).toContain('aria-keyshortcuts="Space"');
    expect(out).toContain('aria-keyshortcuts="ArrowRight"');
    expect(out).toContain(`${Math.round(100 * joint(legs)).toString()}%`);
    expect(out).toContain("if unrelated");
    expect(out).toContain("picked so the count matches the chance");
    expect(out).toContain("not extra evidence");
  });
  it("Analyst adds the seed and each leg's chance", () => {
    setPref("mode", "analyst");
    const out = panel({ reduced: false, startOpen: true });
    expect(out).toContain(`seed ${seedOf(legs.map((l) => `${l.game_id}|${l.player_id.toString()}|${l.stat}|${l.side}|${l.line.toString()}`).sort().join("~")).toString()}`);
  });
  it("no audio, no confetti, no flashing: the sources carry none", () => {
    const here = new URL(".", import.meta.url).pathname;
    const src = ["PlayNights.tsx", "nights.ts"].map((f) => readFileSync(join(here, f), "utf8").replace(/\/\/.*$/gm, "")).join("\n");
    expect(src).not.toMatch(/<audio|new Audio|AudioContext|confetti|navigator\.vibrate|celebrat|animation:|@keyframes|transition/i);
    const css = readFileSync(join(here, "..", "uipass.css"), "utf8");
    const block = css.slice(css.indexOf("Play 20 nights (slip check)"));
    expect(block).not.toMatch(/animation|@keyframes|transition|box-shadow|filter/);
    expect(readdirSync(join(here, "..")).filter((f) => /\.(mp3|wav|ogg)$/.test(f))).toEqual([]);
    expect(panel({ reduced: false, startOpen: true })).not.toContain("<audio");
  });
});
