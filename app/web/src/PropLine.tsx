// One row format for every player with a prop on a game card, the Props screen and Tonight:
//   with a line:     "Points over 22.5 · 49%"   (the 49% is a button: tap for the usual range; the thin "i" says which model, when and how sure)
//   without a line:  "31 pts · half his nights 26–37"
// The whole row opens the player card (a stretched link; the buttons sit above it). Sorted by distance from 50%, most interesting first.
import { hasChecked, previewText } from "./altLines";
import type { ComponentChildren } from "preact";
import { Avatar } from "./Avatar";
import { ChanceTap, InfoTap } from "./Chance";
import { CalTag } from "./components";
import { lineText, num, pct, pctBounded } from "./format";
import { STAT_AXIS } from "./combo/DotPlot";
import type { Dotplot } from "./combo/dots";
import { chanceDotplot, dotRanges, splitDisagrees } from "./propRun";
import { PlusSlip } from "./combo/PlusSlip";
import { madeAtOf, STAT_SWING_WORD, statusOfSource, sureWords, usuallyText } from "./info";
import { useMode } from "./prefs";
import { playerHref } from "./router";
import { STAT_LABEL, STAT_SHORT, STATS, type KeyProp, type PlayerView } from "./types";

/** A row a chance list may show: a posted line only with a checked chance (Devin, 12-01: a line without one is not listed); a prop with no posted line states no chance and stays. */
export const listable = (p: Pick<KeyProp, "line_source" | "model_p_source">): boolean => p.line_source === "reference" || hasChecked(p);

/** Most interesting first: a chance furthest from 50% leads; rows without a line follow, biggest forecast first. Posted rows with no checked chance are dropped. */
export function byInterest(rows: readonly KeyProp[]): KeyProp[] {
  const dist = (p: KeyProp): number => (!hasChecked(p) ? -1 : Math.abs(p.model_p_over - 0.5));
  return rows.filter(listable).sort((a, b) => dist(b) - dist(a) || b.q50 - a.q50);
}

export function propLineText(p: KeyProp): string {
  return p.line_source === "reference"
    ? `${num(p.q50, 0)} ${STAT_SHORT[p.stat]} \u00b7 ${usuallyText(p.q25, p.q75, "") ?? "range not recorded"}`
    : `${STAT_LABEL[p.stat]} over ${lineText(p.line)}`;
}

/** The 20 dots for a row: the checked chance split at the line, each side's spread from the forecast's own stored quantiles (propRun.chanceDotplot), on the stat's shared axis. */
export function dotsFor(p: KeyProp): { plot: Dotplot; side: "over"; rerun: string; domain: readonly [number, number] } | null {
  if (!hasChecked(p)) return null;
  const plot = chanceDotplot({ q: p.q }, p.line, p.model_p_over, "over");
  return plot === null ? null : { plot, side: "over", rerun: `over|${p.line.toString()}|${p.model_p_over.toFixed(4)}`, domain: STAT_AXIS[p.stat] ?? [0, 10] };
}

/** The Analyst row's quartiles: the stored ones, or read off the 20 dots where the stored range's own split is more than a dot from the checked chance. */
function quartiles(p: KeyProp, plot: Dotplot | null): [number, number, number] {
  const r = plot !== null && splitDisagrees(plot) ? dotRanges(plot.dots) : null;
  return r === null ? [p.q25, p.q50, p.q75] : [r.half[0], r.mid, r.half[1]];
}

/** "Alt lines 15+ 81% · 17+ 72%": only on a row whose export carries checked chances below the book's line; nothing otherwise. */
function AltHint(props: { p: KeyProp }) {
  const text = previewText(props.p);
  if (text === null) return null;
  return (
    <span class="pl-alt small" title="Other checked lines for this player: open the card to pick one">
      <span class="muted">alt lines </span>
      <span class="num">{text}</span>
      <span class="muted" aria-hidden="true"> {"\u203a"}</span>
    </span>
  );
}

export function PropLineRow(props: { gameId: string; p: KeyProp; team: string; size?: "sm" | "md"; market?: boolean; slot?: ComponentChildren }) {
  const { p } = props;
  const analyst = useMode() === "analyst";
  const reference = p.line_source === "reference";
  if (!listable(p)) return null; // never listed: a posted line with no checked chance
  const href = playerHref(props.gameId, p.player_id, { stat: p.stat });
  const what = `${p.name}, ${STAT_LABEL[p.stat]} over ${lineText(p.line)}`;
  const dots = reference ? null : dotsFor(p);
  const [aq25, aq50, aq75] = quartiles(p, dots?.plot ?? null);
  return (
    <li class="pl">
      <Avatar name={p.name} team={props.team} playerId={p.player_id} size={props.size ?? "md"} remote />
      <span class="pl-main">
        <a class="pl-name" href={href}>
          {p.name} <span class="muted pl-team">{p.team}</span>
        </a>
        <span class="pl-say num">
          {reference ? (
            propLineText(p)
          ) : (
            <>
              {propLineText(p)} {"·"}{" "}
              <ChanceTap
                text={pctBounded(p.model_p_over, p.extrapolated)}
                what={`Chance of the over for ${what}`}
                range={usuallyText(p.q25, p.q75, STAT_SHORT[p.stat])}
                sure={sureWords(p.model_p_source, p.extrapolated)}
                align="start"
                analyst={analyst}
                modelLine={p.model_label || null}
                madeAt={madeAtOf(p.forecast_stamp)}
                dots={dots}
                detail={{ unit: STAT_SHORT[p.stat], statWord: STAT_SWING_WORD[p.stat] ?? p.stat, q10: p.q10 ?? null, q25: p.q25, q50: p.q50, q75: p.q75, q90: p.q90 ?? null, mean: p.forecast_mean, sd: p.forecast_sd ?? null }}
                chips={[{ label: "Game script: see the four bars", href: playerHref(props.gameId, p.player_id, { stat: p.stat, script: "blowout" }) }]}
              />
              <InfoTap
                what={what}
                align="start"
                fields={{ model: p.model_label || null, madeAt: madeAtOf(p.forecast_stamp), rests: null, status: statusOfSource(p.model_p_source) }}
              />
              <CalTag source={p.model_p_source} />
              {props.market && p.market_p_over !== null ? <span class="muted small"> book {pct(p.market_p_over)}</span> : null}
            </>
          )}
          {reference ? null : <AltHint p={p} />}
          {reference ? null : <PlusSlip gameId={props.gameId} playerId={p.player_id} p={p} name={p.name} />}
          {props.slot === undefined ? null : <span class="pl-slot">{props.slot}</span>}
          {analyst && !reference ? <span class="pl-q muted small"> q25 {num(aq25, 0)} · q50 {num(aq50, 0)} · q75 {num(aq75, 0)}</span> : null}
        </span>
      </span>
    </li>
  );
}

/** A game page player as the same row the Props screen shows: his points prop (else his first stat), from the game's own forecast. */
export function keyPropOf(pv: PlayerView, abbr: string): KeyProp | null {
  // his points prop, else his first stat; a posted line with no checked chance is skipped (it is not listed), the next stat with one is used
  const ok = (x: (typeof STATS)[number]): boolean => { const q = pv.props[x]; return q !== undefined && listable(q); };
  const stat = ok("pts") ? "pts" : STATS.find(ok);
  const pr = stat === undefined ? undefined : pv.props[stat];
  if (stat === undefined || pr === undefined) return null;
  const at = (t: number): number => pr.q[pr.taus.findIndex((x) => Math.abs(x - t) < 1e-9)] ?? Number.NaN;
  return {
    player_id: pv.player_id,
    name: pv.name,
    team: abbr,
    stat,
    line: pr.line,
    over_price: pr.over_price,
    under_price: pr.under_price,
    forecast_mean: pr.forecast_mean,
    forecast_sd: pr.forecast_sd ?? null,
    q: pr.q,
    q10: at(0.1),
    q25: at(0.25),
    q50: at(0.5),
    q75: at(0.75),
    q90: at(0.9),
    model_p_over: pr.model_p_over,
    model_p_source: pr.model_p_source,
    market_p_over: pr.market_p_over,
    line_source: pr.line_source,
    extrapolated: pr.extrapolated,
    model_source: pr.model_source,
    model_label: pr.model_label,
    forecast_stamp: pr.forecast_stamp,
    rung_cal: pr.rung_cal ?? null,
  };
}
