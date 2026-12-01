// ONE LINE EVERYWHERE for the combo screens (DECISIONS 2026-11-30 14:30): the combo file carries its own `main_line` per stat (the DraftKings
// main), the Props rows and the player card use the BOOK's posted line from the game page. The two differ on about one prop in eight. This
// re-points a combo game's grids at the book's line, so the slip, Scripts, Together and Target all offer the line the rest of the app calls
// the book's line, never the combo's. Where the combo engine has no checked chance at that line (outside the calibrated rung range, or its
// whole percent differs from the page's: the player card's rule) the stat has NO line here (main_line null) and is left out, the existing
// "no checked chance at this line" rule, never a silent fall back to the other line.
import { evaluateGameLegs, statEntries, withMainLine } from "./engine";
import { hasChecked } from "../altLines";
import { lineInRange } from "./script";
import type { ComboGame, ComboShared, PlayerLeg, StatGrid } from "./types";
import type { GameDetail, Stat } from "../types";

const isHalf = (l: number): boolean => Math.abs(l - Math.floor(l) - 0.5) < 1e-9;

export function withBookLines(game: ComboGame, detail: GameDetail, shared: ComboShared): ComboGame {
  const players = game.players.map((pl) => {
    const pv = detail.players.find((x) => x.player_id === pl.player_id);
    const stats: Record<string, StatGrid> = {};
    for (const [st, grid] of statEntries(pl)) {
      const gp = pv?.props[st as Stat];
      if (gp !== undefined && !hasChecked(gp)) {
        // no checked chance at the book's line: no posted leg here (a raw model number is never offered or shown); alt lines can still be offered
        stats[st] = withMainLine(grid, null);
        continue;
      }
      if (gp === undefined) {
        stats[st] = grid; // nothing to compare
        continue;
      }
      let line: number | null = null;
      // one rule for same-line and re-pointed stats: the whole percent must agree with the page's (the player card's rule)
      if (gp.line_source === "posted" && isHalf(gp.line) && lineInRange(grid, gp.line)) {
        const leg: PlayerLeg = { kind: "player", game_id: game.game_id, player_id: pl.player_id, stat: st, line: gp.line, side: "over" };
        const p = evaluateGameLegs([leg], game, shared).p_joint;
        if (Math.round(p * 100) === Math.round(gp.model_p_over * 100)) line = gp.line;
      }
      stats[st] = line !== null && grid.main_line !== null && Math.abs(line - grid.main_line) < 1e-9 ? grid : withMainLine(grid, line);
    }
    return { ...pl, stats };
  });
  return { ...game, players };
}
