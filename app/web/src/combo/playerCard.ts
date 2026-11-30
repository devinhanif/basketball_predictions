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

/** A prop the card could not show at the book's line, and why: never a silent fall back to another line. */
export interface Skipped {
  stat: ComboStat;
  line: number;
  why: "outside_cal_k" | "not_half_line" | "no_grid" | "disagrees";
}

/** The book's line for a stat and the chance the page already shows for it (the Props row's number). */
export type BookLines = Partial<Record<ComboStat, { line: number; shownP: number }>>;

export interface CardData {
  player: CardPlayer;
  props: CardProp[];
  skipped: Skipped[];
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

/**
 * One player's card. Without `book` it is the combo screen's own view (each stat at its posted main line, in the checked range).
 * With `book` (one line everywhere, 2026-11-30): each stat at the BOOK's line, the same engine path (survival at ceil(line)), and only
 * when (a) the line is a half line, (b) its rung is inside the stat's cal_k, and (c) the engine's chance there shows the same whole
 * percent as the page does for that line. Otherwise the stat goes to `skipped` with the reason: no chance and no script bars, and never
 * a silent fall back to the combo main line. (c) matters because the combo grid is calibrated only at its main line and flat off it.
 */
export function playerCard(game: ComboGame, shared: ComboShared, playerId: number, book?: BookLines): CardData | null {
  const player = game.players.find((p) => p.player_id === playerId);
  if (player === undefined) return null;
  const props: CardProp[] = [];
  const skipped: Skipped[] = [];
  let dropped = 0;
  for (const [stat, grid] of statEntries(player)) {
    const st = stat as ComboStat;
    let ml = grid.main_line;
    if (book !== undefined) {
      const b = book[st];
      if (b === undefined) continue;
      ml = b.line;
      if (Math.abs(ml - Math.floor(ml) - 0.5) > 1e-9) {
        skipped.push({ stat: st, line: ml, why: "not_half_line" });
        continue;
      }
    }
    if (ml === null) continue;
    if (!lineInRange(grid, ml)) {
      if (book !== undefined) skipped.push({ stat: st, line: ml, why: "outside_cal_k" });
      dropped += 1;
      continue;
    }
    const now = {
      over: evaluateGameLegs([leg(game, player, stat, ml, "over")], game, shared).p_joint,
      under: evaluateGameLegs([leg(game, player, stat, ml, "under")], game, shared).p_joint,
    };
    const shown = book?.[st]?.shownP;
    if (shown !== undefined && Math.round(now.over * 100) !== Math.round(shown * 100)) {
      skipped.push({ stat: st, line: ml, why: "disagrees" });
      continue;
    }
    const script = {} as CardProp["script"];
    for (const s of SCRIPTS) {
      const one = (side: Side): ScriptChance => {
        const p = evaluateGameLegs([leg(game, player, stat, ml, side)], game, shared, s).p_joint;
        return { p, change: p - now[side] };
      };
      script[s] = { over: one("over"), under: one("under") };
    }
    props.push({ stat: st, line: ml, now, script });
  }
  return { player: { player_id: player.player_id, name: player.name, team: player.team, p_play: player.p_play, starter: player.starter }, props, skipped, dropped };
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

/**
 * Worth a look at the book's line: for every player `include` lets through, the leg whose chance rises most when a script happens, at the
 * same line the Props rows show (cards built with `playerCard(..., book)`), one per player, biggest rise first, pre-tip games only.
 */
export function topMoversAt(
  games: readonly ComboGame[],
  shared: ComboShared,
  clockUtc: string,
  n: number,
  bookOf: (gameId: string, playerId: number) => BookLines | null,
  include: (gameId: string, playerId: number) => boolean,
): Mover[] {
  const all: Mover[] = [];
  for (const game of games) {
    if (hasTipped(game, clockUtc)) continue;
    for (const pl of game.players) {
      if (!include(game.game_id, pl.player_id)) continue;
      const book = bookOf(game.game_id, pl.player_id);
      if (book === null) continue;
      const card = playerCard(game, shared, pl.player_id, book);
      if (card === null) continue;
      for (const prop of card.props) {
        for (const script of SCRIPTS) {
          for (const side of ["over", "under"] as const) {
            const c = prop.script[script][side];
            if (c.change > 0) all.push({ game, player: pl, stat: prop.stat, side, line: prop.line, script, now: prop.now[side], after: c.p, change: c.change });
          }
        }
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
