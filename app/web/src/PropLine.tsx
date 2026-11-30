// One row format for every player with a prop on a game card, the Props screen and Tonight:
//   with a line:     "Points over 22.5 · 49%"   (the 49% is a button: tap for the usual range; the thin "i" says which model, when and how sure)
//   without a line:  "31 pts · half his nights 26–37"
// The whole row opens the player card (a stretched link; the buttons sit above it). Sorted by distance from 50%, most interesting first.
import { Avatar } from "./Avatar";
import { ChanceTap, InfoTap } from "./Chance";
import { CalTag } from "./components";
import { lineText, num, pct, pctBounded } from "./format";
import { madeAtOf, statusOfSource, sureWords, usuallyText } from "./info";
import { useMode } from "./prefs";
import { playerHref } from "./router";
import { STAT_LABEL, STAT_SHORT, type KeyProp } from "./types";

/** Most interesting first: a chance furthest from 50% leads; rows without a line follow, biggest forecast first. */
export function byInterest(rows: readonly KeyProp[]): KeyProp[] {
  const dist = (p: KeyProp): number => (p.line_source === "reference" ? -1 : Math.abs(p.model_p_over - 0.5));
  return [...rows].sort((a, b) => dist(b) - dist(a) || b.q50 - a.q50);
}

export function propLineText(p: KeyProp): string {
  return p.line_source === "reference"
    ? `${num(p.q50, 0)} ${STAT_SHORT[p.stat]} \u00b7 ${usuallyText(p.q25, p.q75, "") ?? "range not recorded"}`
    : `${STAT_LABEL[p.stat]} over ${lineText(p.line)}`;
}

export function PropLineRow(props: { gameId: string; p: KeyProp; team: string; size?: "sm" | "md"; market?: boolean }) {
  const { p } = props;
  const analyst = useMode() === "analyst";
  const reference = p.line_source === "reference";
  const href = playerHref(props.gameId, p.player_id, { stat: p.stat });
  const what = `${p.name}, ${STAT_LABEL[p.stat]} over ${lineText(p.line)}`;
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
          {analyst && !reference ? <span class="pl-q muted small"> q25 {num(p.q25, 0)} · q50 {num(p.q50, 0)} · q75 {num(p.q75, 0)}</span> : null}
        </span>
      </span>
    </li>
  );
}
