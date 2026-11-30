// Pure wording for the Tonight screen: the one-line briefing and the "worth a look" sentences. Every number is from the stored
// slate or the combo file; nothing is invented. No price anywhere.
import { tipTime } from "./format";
import { gamesPhrase, stateSuffix, type LiveCounts } from "./headline";
import { instantMs } from "./time";
import { STAT_NAME } from "./combo/script";
import { pct } from "./format";
import type { Mover } from "./combo/playerCard";
import type { ScriptName } from "./combo/types";

/** The earliest tip of the night, or null when there is no game. */
export function firstTip(tips: readonly string[]): string | null {
  let best: string | null = null;
  let bestMs = Infinity;
  for (const t of tips) {
    const ms = instantMs(t);
    if (!Number.isNaN(ms) && ms < bestMs) {
      best = t;
      bestMs = ms;
    }
  }
  return best;
}

/**
 * "7 games tonight · first tip 7:00 PM ET · forecasts only, keep your money". "Keep your money" is said here once and nowhere else
 * on the screen (the verdict has no track record behind it yet).
 */
export function briefingText(games: number, tips: readonly string[], live?: LiveCounts, keep = true): string {
  const tip = firstTip(tips);
  const parts = [`${gamesPhrase(games)} tonight${stateSuffix(live)}`];
  if (tip !== null) parts.push(`first tip ${tipTime(tip)}`);
  parts.push(keep ? "forecasts only, keep your money" : "forecasts only");
  return parts.join(" · ");
}

const IF: Record<ScriptName, string> = { blowout: "If it's a blowout", close: "If it's a close game", shootout: "If it's a shootout", grind: "If it's a grind" };

/** "If it's a blowout, Anthony Davis under 22.5 points goes 51% → 57%". */
export function moverText(m: Mover): string {
  return `${IF[m.script]}, ${m.player.name} ${m.side} ${m.line.toString()} ${STAT_NAME[m.stat] ?? m.stat} goes ${pct(m.now)} → ${pct(m.after)}`;
}
