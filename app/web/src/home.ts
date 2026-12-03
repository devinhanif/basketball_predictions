// Pure wording for the Tonight screen: the one-line briefing and the "worth a look" sentences. Every number is from the stored
// slate or the combo file; nothing is invented. No price anywhere.
import { tipTime } from "./format";
import { gamesPhrase, stateSuffix, type LiveCounts } from "./headline";
import { instantMs } from "./time";
import { STAT_NAME } from "./combo/script";
import { chanceText, pct } from "./format";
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

const A: Record<ScriptName, string> = { blowout: "A blowout", close: "A close game", shootout: "A shootout", grind: "A grind" };

/** A script's chance as a frequency (UX playbook U1): "about 1 in 4" under one half, "about 6 in 10" from one half up. */
export function scriptFrequency(p: number): string {
  if (!(p > 0) || p >= 1) return "not known";
  if (p < 0.5) return `about 1 in ${Math.max(2, Math.round(1 / p)).toString()}`;
  return `about ${Math.round(p * 10).toString()} in 10`;
}

/** "A grind is about 1 in 4 tonight. If it happens, Daniss Jenkins under 16.5 points goes 53% \u2192 62%." The script's own chance comes first. */
export function moverText(m: Mover, prior: number): string {
  return `${A[m.script]} is ${scriptFrequency(prior)} tonight. If it happens, ${m.player.name} ${m.side} ${m.line.toString()} ${STAT_NAME[m.stat] ?? m.stat} goes ${chanceText(m.now)} \u2192 ${pct(m.after)}.`;
}
