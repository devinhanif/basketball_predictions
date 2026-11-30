// Framing 1, game-script lift: which combos of main-line legs move together most, with the reason.
import { useEffect, useMemo, useState } from "preact/hooks";
import { Card } from "../ui";
import { useMode } from "../prefs";
import { Faces, HowToRead, LegChips, OUT_OF_RANGE_NOTE, PlayLine, SIMPLE_SLIP_NOTES, SimError, legWords, pc, togetherWords, type Ctx } from "./Bits";
import { EarlyNote } from "../Early";
import { liftRanking } from "./engine";
import { lineInRange, postedLineCount } from "./script";
import type { ComboGame, RankedCombo } from "./types";

/** The game with every posted line that is outside the calibrated range switched off; the count says how many. */
export function calibratedOnly(game: ComboGame): { game: ComboGame; dropped: number } {
  let dropped = 0;
  const players = game.players.map((p) => ({
    ...p,
    stats: Object.fromEntries(
      Object.entries(p.stats).map(([k, g]) => {
        if (g.main_line !== null && !lineInRange(g, g.main_line)) {
          dropped += 1;
          return [k, { ...g, main_line: null }];
        }
        return [k, g];
      }),
    ),
  }));
  return { game: { ...game, players }, dropped };
}

export function LiftTab(props: { ctx: Ctx; game: ComboGame }) {
  const { ctx, game } = props;
  const analyst = useMode() === "analyst";
  const cal = useMemo(() => calibratedOnly(game), [game]);
  const [rows, setRows] = useState<RankedCombo[] | null>(null);
  useEffect(() => {
    setRows(null);
    const t = window.setTimeout(() => {
      setRows(liftRanking(cal.game, ctx.payload.shared, 10));
    }, 20);
    return () => {
      window.clearTimeout(t);
    };
  }, [cal, ctx.payload.shared]);
  return (
    <div class="stack">
      {rows === null ? (
        <p class="small muted" role="status">Working it out…</p>
      ) : rows.length === 0 ? (
        <p class="panel" role="note">
          {postedLineCount(cal.game) === 0
            ? "This game has no usable posted lines, so there is nothing to rank."
            : "No combo cleared the 2% floor for this game."}
        </p>
      ) : (
        <>
          {analyst ? null : (
            <div class="cb-once">
              {SIMPLE_SLIP_NOTES.map((n) => (
                <p class="small muted" key={n}>
                  {n}
                </p>
              ))}
              <EarlyNote analyst={false} />
            </div>
          )}
        <ol class="plain cb-rank">
          {rows.map((r) => (
            <li key={r.legs.map((l) => `${l.player_id.toString()}${l.stat}`).join("|") + r.side}>
              <Card flat>
                {analyst ? (
                  <>
                    <p class="cb-row-top">
                      <Faces legs={r.legs} game={game} ctx={ctx} />
                      <strong>{r.legs.map((l) => legWords(l, game)).join(" and ")}</strong>
                    </p>
                    <p class="cb-row-nums num">
                      <span>
                        together <b>{pc(r.p_joint)}</b>
                        {r.method === "qmc" && r.range_2se !== null ? <SimError se={r.se} /> : null}
                      </span>
                      <span>
                        unrelated <b>{pc(r.p_independent)}</b>
                      </span>
                      <span>
                        factor <b>{r.lift.toFixed(2)}</b>
                      </span>
                    </p>
                    <PlayLine legs={r.legs} game={game} pJoint={r.p_joint} />
                    <p class="small">{r.reason}</p>
                    {r.label !== null ? <p class="small cb-estimate"><strong>{r.label}.</strong></p> : null}
                    {r.above_tested_range ? <p class="small cb-warn"><strong>Above the tested range, likely too high.</strong></p> : null}
                  </>
                ) : (
                  <>
                    <LegChips legs={r.legs} game={game} ctx={ctx} />
                    <p class="cb-simple-nums">
                      Together <b class="num">{pc(r.p_joint, 0)}</b> vs <b class="num">{pc(r.p_independent, 0)}</b> if unrelated: {togetherWords(r.lift)}
                    </p>
                    {r.above_tested_range ? <p class="small cb-warn"><strong>Likely too high: above the range we have tested.</strong></p> : null}
                  </>
                )}
              </Card>
            </li>
          ))}
        </ol>
        </>
      )}
      <HowToRead ctx={ctx}>
        <p>
          Pairs, and triples that hold one player's different stats, at the posted numbers (all overs or all unders), ranked by how much more often the legs hit together than if they
          were unrelated. Combos under 2% are left out. The same player's different stats lead the list; different players sit at about 1.00. A larger factor does not make a combo
          likely or worth anything, only more tied together.
        </p>
        <p>
          {OUT_OF_RANGE_NOTE}
          {cal.dropped > 0 ? ` ${cal.dropped.toString()} posted lines in this game were left out for that reason.` : " None of this game's posted lines were left out."}
        </p>
      </HowToRead>
    </div>
  );
}
