// The player card's numbers: for each posted main-line prop of one player, the chance tonight and the chance if the game goes
// each of the four ways. Every figure comes from the SAME call the combo screen's scripts view makes (scriptView in ./script:
// evaluateGameLegs on one player leg, with and without the script), so a card and the combo screen can never disagree. No
// price, no count, no new formula. Also: the biggest script movers of a night, for the home screen's "worth a look".
import { evaluateGameLegs, statEntries } from "./engine";
import { hasTipped, lineInRange, MAIN_LINE_ONLY, scriptView } from "./script";
import { SCRIPTS, type ComboGame, type ComboPlayer, type ComboShared, type ComboStat, type PlayerLeg, type ScriptName } from "./types";

export type Side = "over" | "under";

export interface ScriptChance {
  /** the chance if the game goes this way */
  p: number;
  /** p minus the chance tonight, as a fraction */
  change: number;
}

export interface CardProp {
  stat: ComboStat;
  line: number;
  /** chance tonight, per side */
  now: Record<Side, number>;
  /** per script, per side */
  script: Record<ScriptName, Record<Side, ScriptChance>>;
}

/** The player's identity only: the raw grids (and their season counts) never travel with a card. */
export interface CardPlayer {
  player_id: number;
  name: string;
  team: number;
  p_play: number | null;
  starter: 0 | 1;
}

export interface CardData {
  player: CardPlayer;
  props: CardProp[];
  /** posted lines left out because they sit outside the range the calibration was checked on */
  dropped: number;
}

const leg = (game: ComboGame, player: ComboPlayer, stat: string, line: number, side: Side): PlayerLeg => ({
  kind: "player",
  game_id: game.game_id,
  player_id: player.player_id,
  stat,
  line,
  side,
});

/** One player's card. Null when the player is not in the game's file. */
export function playerCard(game: ComboGame, shared: ComboShared, playerId: number): CardData | null {
  const player = game.players.find((p) => p.player_id === playerId);
  if (player === undefined) return null;
  const props: CardProp[] = [];
  let dropped = 0;
  for (const [stat, grid] of statEntries(player)) {
    const ml = grid.main_line;
    if (ml === null) continue;
    if (!lineInRange(grid, ml)) {
      dropped += 1;
      continue;
    }
    const now = {
      over: evaluateGameLegs([leg(game, player, stat, ml, "over")], game, shared).p_joint,
      under: evaluateGameLegs([leg(game, player, stat, ml, "under")], game, shared).p_joint,
    };
    const script = {} as CardProp["script"];
    for (const s of SCRIPTS) {
      const one = (side: Side): ScriptChance => {
        const p = evaluateGameLegs([leg(game, player, stat, ml, side)], game, shared, s).p_joint;
        return { p, change: p - now[side] };
      };
      script[s] = { over: one("over"), under: one("under") };
    }
    props.push({ stat: stat as ComboStat, line: ml, now, script });
  }
  return { player: { player_id: player.player_id, name: player.name, team: player.team, p_play: player.p_play, starter: player.starter }, props, dropped };
}

export interface Mover {
  game: ComboGame;
  player: ComboPlayer;
  stat: ComboStat;
  side: Side;
  line: number;
  script: ScriptName;
  now: number;
  after: number;
  change: number;
}

/**
 * The biggest script movers of a night: across every game that has not tipped, the leg whose chance rises the most when a
 * script happens (the side that rises, over or under), one per player, biggest change first. The rows are the scripts view's own.
 */
export function topMovers(games: readonly ComboGame[], shared: ComboShared, clockUtc: string, n = 3): Mover[] {
  const all: Mover[] = [];
  for (const game of games) {
    if (hasTipped(game, clockUtc)) continue;
    for (const script of SCRIPTS) {
      for (const r of scriptView(game, shared, script).more) {
        all.push({ game, player: r.player, stat: r.stat as ComboStat, side: r.side, line: r.line, script, now: r.p_now, after: r.p_script, change: r.change });
      }
    }
  }
  all.sort((a, b) => b.change - a.change || a.player.player_id - b.player.player_id);
  const seen = new Set<number>();
  const out: Mover[] = [];
  for (const m of all) {
    if (seen.has(m.player.player_id)) continue;
    seen.add(m.player.player_id);
    out.push(m);
    if (out.length === n) break;
  }
  return out;
}

export { MAIN_LINE_ONLY };
