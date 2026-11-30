import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import night from "../../../fixtures/combo/combo_2024-11-12.json";
import { EARLY_ANALYST, EARLY_SIMPLE } from "../Early";
import { evaluateGameLegs } from "../combo/engine";
import { resetPrefsCache, setPref } from "../prefs";
import type { ComboPayload } from "../combo/types";
import type { GameDetail, PropView } from "../types";
import { PlayerCardBody } from "./PlayerCard";

const P = night as unknown as ComboPayload;
const G = P.games[0];
if (G === undefined) throw new Error("fixture has no game");
const star = G.players.find((p) => p.stats.pts?.main_line != null && p.stats.reb?.main_line != null);
if (star === undefined) throw new Error("fixture has no player with lines");

// The page shows the engine's chance at the book's line (a synthetic line equal to the fixture's main line here), so the row and the card agree.
const chanceAt = (stat: "pts" | "reb", line: number): number =>
  evaluateGameLegs([{ kind: "player", game_id: G.game_id, player_id: star.player_id, stat, line, side: "over" }], G, P.shared).p_joint;
const prop = (line: number, p: number): PropView =>
  ({
    line,
    line_source: "posted",
    q: [10, 12, 14, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 34, 37],
    taus: [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95],
    model_p_over: p,
    model_p_under: 1 - p,
    extrapolated: false,
    model_p_source: "line_cal",
    forecast_stamp: "synthetic fixture stamp; made 2024-11-12T20:00:00Z",
    model_label: "Fixture model",
    p_play: 0.97,
    over_price: -110,
    under_price: -110,
  }) as unknown as PropView;

const gd = {
  game_id: G.game_id,
  date: G.date,
  tip_utc: G.tip_utc,
  arena: null,
  home: { id: G.home_team, abbr: "HOM", city: "Home", name: "Hosts" },
  away: { id: G.away_team, abbr: "AWY", city: "Away", name: "Guests" },
  win_probability: {},
  clock_utc: "2024-11-12T00:00:00Z",
  final: false,
  players: [{ player_id: star.player_id, name: star.name, side: "home", props: { pts: prop(star.stats.pts?.main_line ?? 20.5, chanceAt("pts", star.stats.pts?.main_line ?? 20.5)), reb: prop(star.stats.reb?.main_line ?? 5.5, chanceAt("reb", star.stats.reb?.main_line ?? 5.5)) } }],
  notes: [],
} as unknown as GameDetail;

const combo = { game: G, shared: P.shared, clock: "2024-11-12T00:00:00Z" };
const html = (): string => render(h(PlayerCardBody, { gd, combo, playerId: star.player_id, stat: null, side: "over", script: null }));

describe("the player card page", () => {
  beforeEach(() => {
    resetPrefsCache();
  });
  it("Simple: shows the plain early-guess line exactly once, the four scripts for every prop, and real buttons for the chance and the i", () => {
    setPref("mode", "simple");
    const out = html();
    expect(out.split(EARLY_SIMPLE).length - 1).toBe(1);
    expect(out).not.toContain(EARLY_ANALYST);
    for (const s of ["Blowout", "Close game", "Shootout", "Grind"]) expect(out).toContain(s);
    expect(out).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-label="Chance of the over/);
    expect(out).toMatch(/<button[^>]*aria-label="About this number/);
    expect(out).toMatch(/\d+ in 100 (more|less) often|about the same/);
  });
  it("Analyst: the status label and the fitted counts instead of the plain line, plus the script rules", () => {
    setPref("mode", "analyst");
    const out = html();
    expect(out).toContain(EARLY_ANALYST);
    expect(out).not.toContain(EARLY_SIMPLE);
    expect(out).toMatch(/decided by \d+ or more/);
    expect(out).toMatch(/[+−]\d+\.\d%/);
  });
  it("keeps the locks: no price, no season count, no 'pts' written for a percentage change, and no result", () => {
    for (const mode of ["simple", "analyst"] as const) {
      setPref("mode", mode);
      const out = html();
      expect(out).not.toMatch(/price|odds|-110|k_all|n_all|of \d+ games|this season/i);
      expect(out).not.toMatch(/[+−-]\d+(\.\d)? ?pts/);
    }
  });
});
