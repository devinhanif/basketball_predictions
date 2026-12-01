// Framing 4, build your own, as a search (Devin, 2026-12-01): type a player or a team, tap a line chip to put the leg on the slip, flip a leg
// over or under on the slip itself. Every offered line has a checked chance: the book's own line and the Kalshi-grid rungs the export covers.
// Legs in one game are tied together by the model; legs in different games are independent (the file stores no link between games).
import { useMemo, useState } from "preact/hooks";
import { ALT_LABEL, nPlus, onKalshiGrid, rungMap } from "../altLines";
import { useMode } from "../prefs";
import type { GameDetail, Stat } from "../types";
import { useEffect } from "preact/hooks";
import { Card } from "../ui";
import { CLOSED_SENTENCE, Face, Faces, HowToRead, teamName, OUT_OF_RANGE_NOTE, ResultBlock, legWords, matchup, pc, type Ctx } from "./Bits";
import { searchRank, searchScore, teamWords } from "./buildSearch";
import { PlayNights } from "./PlayNights";
import { evaluateCombo, evaluateGiven, intervalProb, lineToBounds, pWin, statEntries } from "./engine";
import { winLegsOf, useNight } from "./useCandidates";
import { SCRIPT_TITLE, STAT_NAME, offerableLines, scriptGeneric } from "./script";
import { MAX_SLIP_LEGS, dropGames, removeLeg, removeWin, setSide, toggleGiven, toggleLeg, toggleWin, useSlip, useWins, sameLeg, clearSlip } from "./slipStore";
import { SCRIPTS, type ComboResult, type ComboShared, type ComboGame, type ComboPlayer, type Leg, type PlayerLeg, type ScriptName, type TeamWinLeg } from "./types";

const STATS = ["pts", "reb", "ast", "fg3m"] as const;
const isStat = (s: string): s is Stat => (STATS as readonly string[]).includes(s);
const SHOWN_WHEN_EMPTY = 3;

/** One tappable line: its leg, and the checked chance of that leg on its own. */
export interface Chip {
  stat: string;
  line: number;
  kind: "posted" | "alt";
  leg: PlayerLeg;
  p: number;
}
export interface Cand {
  game: ComboGame;
  player: ComboPlayer;
  team: string;
  searchTeams: string[];
  chips: Chip[];
}

/**
 * The searchable players of one game and the lines each offers (all with a checked chance): the book's posted line (over or under), and
 * the Kalshi-grid rungs below it from the export's rung_cal (over only). `detail` is the game page's forecast (null: not loaded or failed,
 * then only the combo file's own posted lines are offered).
 */
export function candidatesOf(ctx: Ctx, game: ComboGame, pgame: ComboGame, detail: GameDetail | null): Cand[] {
  return pgame.players.flatMap((player) => {
    const orig = game.players.find((x) => x.player_id === player.player_id);
    const chips: Chip[] = [];
    for (const [st, grid] of statEntries(player)) {
      const main = grid.main_line;
      const gp = detail?.players.find((x) => x.player_id === player.player_id)?.props[st as Stat];
      const bookLine = gp !== undefined && gp.line_source === "posted" ? gp.line : null;
      if (main !== null && offerableLines(grid).length > 0) {
        const leg: PlayerLeg = { kind: "player", game_id: game.game_id, player_id: player.player_id, stat: st, line: main, side: "over" };
        const [lo, hi] = lineToBounds(main, "over");
        chips.push({ stat: st, line: main, kind: "posted", leg, p: intervalProb(grid, lo, hi) });
      }
      const og = orig?.stats[st as keyof typeof orig.stats];
      if (gp !== undefined && og !== undefined && og.main_line !== null && gp.rung_cal && Math.abs(gp.rung_cal.main_line - og.main_line) < 1e-9 && isStat(st)) {
        for (const [l, p] of rungMap(gp)) {
          if ((main !== null && Math.abs(l - main) < 1e-9) || !onKalshiGrid(st, l)) continue;
          const leg: PlayerLeg = { kind: "player", game_id: game.game_id, player_id: player.player_id, stat: st, line: l, side: "over", p_checked: p, ...(bookLine !== null && Math.abs(l - bookLine) < 1e-9 ? { is_book_line: true } : {}) };
          chips.push({ stat: st, line: l, kind: "alt", leg, p });
        }
      }
    }
    if (chips.length === 0) return [];
    const team = teamName(ctx, player.team);
    chips.sort((a, b) => STATS.indexOf(a.stat as Stat) - STATS.indexOf(b.stat as Stat) || a.line - b.line);
    return [{ game, player, team, searchTeams: [team, ...teamWords(team)], chips }];
  });
}

function ChipButton(props: { chip: Chip; on: boolean; analyst: boolean; onTap: () => void; full: boolean }) {
  const { chip } = props;
  return (
    <button type="button" class="cb-linechip" aria-pressed={props.on} disabled={props.full && !props.on} onClick={props.onTap} aria-label={`${props.on ? "Remove" : "Add"} ${nPlus(chip.line).toString()}+ ${STAT_NAME[chip.stat] ?? chip.stat}, chance ${pc(chip.p, props.analyst ? 1 : 0)}`}>
      <b class="num">{nPlus(chip.line).toString()}+</b>
      <span class="num small">{pc(chip.p, props.analyst ? 1 : 0)}</span>
      {chip.kind === "posted" ? <span class="small muted">book</span> : null}
    </button>
  );
}

/** The slip's combined chance, or a failure that is said out loud (M1, adversary 2026-12-01): the card never just vanishes. */
export function combineSlip(
  legs: readonly Leg[],
  games: Readonly<Record<string, ComboGame>>,
  shared: ComboShared,
  script: ScriptName | null,
  evaluate: typeof evaluateCombo = evaluateCombo,
): { value: ComboResult | null; failed: boolean } {
  if (legs.length === 0) return { value: null, failed: false };
  try {
    return { value: evaluate(legs, games, shared, script), failed: false };
  } catch (e) {
    console.error("could not combine the slip", e);
    return { value: null, failed: true };
  }
}
/** m4 (adversary 2026-12-01): legs taken off because their game has tipped are counted out loud, not dropped silently. */
export const droppedSentence = (n: number): string => `${n.toString()} ${n === 1 ? "leg was" : "legs were"} removed: their game has tipped`;
export function DroppedNote(props: { n: number }) {
  return props.n > 0 ? (
    <p class="small" role="status">
      {droppedSentence(props.n)}
    </p>
  ) : null;
}
/** m8 (adversary 2026-12-01): a real player with no checked line tonight is said so, not called a misspelling. */
function noCheckedLine(q: string, ctx: Ctx): string {
  const hit = ctx.payload.games.flatMap((g) => g.players).find((p) => searchScore(q, { name: p.name, teams: [] }) > 0);
  return hit !== undefined
    ? `No checked line for ${hit.name} tonight, so there is nothing to add.`
    : `Nobody with a checked line matches "${q.trim()}". Check the spelling, or try a team's three-letter code.`;
}
export const COMBINE_FAILED_SENTENCE = "We could not work out the chance of this combination. Take the last leg off, or clear the slip and start again.";

export function BuildTab(props: { ctx: Ctx; game: ComboGame; onFinder?: () => void }) {
  const { ctx } = props;
  const analyst = useMode() === "analyst";
  const { open, closed, details, loaded, cands } = useNight(ctx);
  const legs = useSlip();
  const { wins, given } = useWins();
  const [q, setQ] = useState("");
  const [dropped, setDropped] = useState(0);
  useEffect(() => {
    const n = dropGames(new Set(open.map((g) => g.game_id)));
    if (n > 0) setDropped((d) => d + n);
  }, [open]);
  const hits = useMemo(() => {
    if (q.trim() !== "") return searchRank(q, cands.map((c) => ({ ...c, name: c.player.name, teams: c.searchTeams })));
    // nothing typed: a few players per game, so the screen is not empty
    const per = new Map<string, number>();
    return cands
      .filter((c) => {
        const n = per.get(c.game.game_id) ?? 0;
        per.set(c.game.game_id, n + 1);
        return n < SHOWN_WHEN_EMPTY;
      })
      .map((c) => ({ ...c, name: c.player.name, teams: c.searchTeams }));
  }, [q, cands]);
  const teamRows = useMemo(() => {
    if (q.trim() === "") return [];
    const items = open.flatMap((g) =>
      winLegsOf(g, details[g.game_id] ?? null).map((w) => {
        const abbr = teamName(ctx, w.team);
        return { w, g, abbr, name: teamWords(abbr)[0] ?? abbr, teams: [abbr] };
      }),
    );
    return searchRank(q, items);
  }, [q, open, details, ctx]);
  const groups = open.map((g) => ({ g, rows: hits.filter((h) => h.game.game_id === g.game_id) })).filter((x) => x.rows.length > 0);

  const [scriptSel, setScript] = useState<ScriptName | "">("");
  const hasAlt = legs.some((l) => l.p_checked !== undefined);
  const hasWin = wins.length > 0;
  // The script model is checked at the book's line only: with an alt-line leg on the slip there is no script (no conditional ladder is invented).
  const script: ScriptName | "" = hasAlt || hasWin ? "" : scriptSel;
  const gamesById = useMemo(() => Object.fromEntries(open.map((g) => [g.game_id, g])), [open]);
  const live = legs.filter((l) => gamesById[l.game_id]?.players.some((p) => p.player_id === l.player_id && statEntries(p).some(([st]) => st === l.stat)) === true);
  const liveWins = wins.filter((w) => gamesById[w.game_id] !== undefined);
  const combined = useMemo(
    () => combineSlip([...live, ...liveWins], gamesById, ctx.payload.shared, script === "" ? null : script),
    [live, liveWins.length, wins, gamesById, ctx.payload.shared, script],
  );
  const result = combined.value;
  const sameGame = new Set([...live, ...liveWins].map((l) => l.game_id)).size <= 1;
  const full = legs.length >= MAX_SLIP_LEGS;

  const gameOptions = [...new Set(live.map((l) => l.game_id))].flatMap((id) => {
    const g = gamesById[id];
    return g === undefined ? [] : [{ g, ws: winLegsOf(g, details[id] ?? null) }];
  }).filter((x) => x.ws.length > 0);
  const givenNow = given.filter((w) => live.some((l) => l.game_id === w.game_id));
  const givenResult = useMemo(() => {
    if (givenNow.length === 0 || live.length === 0) return null;
    try {
      return evaluateGiven(live, gamesById, ctx.payload.shared, givenNow);
    } catch {
      return null;
    }
  }, [live, givenNow.length, given, gamesById, ctx.payload.shared]);

  if (open.length === 0) {
    return (
      <>
        <DroppedNote n={dropped} />
        <section class="panel" role="note">
          <p>{CLOSED_SENTENCE}</p>
        </section>
      </>
    );
  }
  const rungsExist = cands.some((c) => c.chips.some((x) => x.kind === "alt"));
  return (
    <div class="stack cb-build">
      <DroppedNote n={dropped} />
      <section class="panel" aria-labelledby="cb-b-h">
        <h2 id="cb-b-h">Build your own</h2>
        <label class="field cb-search">
          <span>Find a player or a team</span>
          <input type="search" value={q} placeholder="for example: jokic, lakers, BOS" autocomplete="off" autocapitalize="off" spellcheck={false} enterkeyhint="search" onInput={(e) => { setQ(e.currentTarget.value); }} />
        </label>
        {rungsExist ? <p class="small muted">{ALT_LABEL}</p> : null}
        {!loaded ? <p class="small muted" role="status">Loading the book's lines...</p> : null}
        {teamRows.length > 0 ? (
          <section class="cb-sgroup" aria-label="Teams">
            <h3 class="cb-sgroup-h">Teams</h3>
            <ul class="plain cb-sresults">
              {teamRows.map((t) => {
                const on = wins.some((x) => x.game_id === t.w.game_id && x.team === t.w.team);
                const p = pWin(t.w, t.g);
                return (
                  <li class="cb-sres" key={`${t.w.game_id}|${t.w.team.toString()}`}>
                    <div class="cb-sres-who">
                      <span>
                        <strong>{t.name}</strong> <span class="muted small">{matchup(ctx, t.g)}</span>
                      </span>
                    </div>
                    <span class="cb-chips">
                      <button type="button" class="cb-linechip" aria-pressed={on} disabled={full && !on} onClick={() => { toggleWin(t.w); }} aria-label={`${on ? "Remove" : "Add"} ${t.name} to win, chance ${pc(p, analyst ? 1 : 0)}`}>
                        <b class="num">to win</b>
                        <span class="num small">{pc(p, analyst ? 1 : 0)}</span>
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        {groups.length === 0 && teamRows.length === 0 ? (
          <p class="small" role="status">
            {q.trim() === "" ? "No player in tonight's games has a line with a checked chance yet." : noCheckedLine(q, ctx)}
          </p>
        ) : (
          groups.map(({ g, rows }) => (
            <section class="cb-sgroup" key={g.game_id} aria-label={matchup(ctx, g)}>
              <h3 class="cb-sgroup-h">{matchup(ctx, g)}</h3>
              <ul class="plain cb-sresults">
                {rows.map((c) => (
                  <li class="cb-sres" key={c.player.player_id}>
                    <div class="cb-sres-who">
                      <Face name={c.player.name} team={c.team} playerId={c.player.player_id} size="sm" />
                      <span>
                        <strong>{c.player.name}</strong> <span class="muted small">{c.team}</span>
                      </span>
                    </div>
                    {STATS.filter((s) => c.chips.some((x) => x.stat === s)).map((s) => (
                      <div class="cb-sstat" key={s} role="group" aria-label={STAT_NAME[s] ?? s}>
                        <span class="cb-sstat-n small">{STAT_NAME[s]}</span>
                        <span class="cb-chips">
                          {c.chips.filter((x) => x.stat === s).map((x) => (
                            <ChipButton key={x.line} chip={x} analyst={analyst} full={full} on={legs.some((l) => sameLeg(l, x.leg))} onTap={() => { toggleLeg(x.leg); }} />
                          ))}
                        </span>
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        {q.trim() === "" && cands.length > hits.length ? <p class="small muted">A few players per game are shown. Type a name or a team to find the rest.</p> : null}
        {full ? <p class="small muted">Eight legs is the most.</p> : null}
        {props.onFinder !== undefined ? (
          <p class="small">
            Not sure what to pick?{" "}
            <button type="button" class="linklike" onClick={props.onFinder}>
              Find a parlay for a team you think wins
            </button>
          </p>
        ) : null}
      </section>

      <section class="panel" aria-labelledby="cb-legs-h">
        <h3 id="cb-legs-h">Your slip</h3>
        {legs.length === 0 && wins.length === 0 ? (
          <p class="small muted">No legs yet. Tap a line above.</p>
        ) : (
          <ul class="plain cb-legs">
            {legs.map((l) => {
              const g = gamesById[l.game_id];
              if (g === undefined || !live.includes(l)) return null;
              const alt = l.p_checked !== undefined;
              return (
                <li key={`${l.game_id}|${l.player_id.toString()}|${l.stat}`} class="cb-leg cb-leg2">
                  <span class="cb-legline">
                    <Faces legs={[l]} game={g} ctx={ctx} />
                    {legWords(l, g)} <span class="muted small">({matchup(ctx, g)})</span>
                  </span>
                  <span class="cb-legtools">
                    <span class="seg" role="group" aria-label="Over or under">
                      <button type="button" class="seg-btn" aria-pressed={l.side === "over"} onClick={() => { setSide(l, "over"); }}>
                        over
                      </button>
                      <button type="button" class="seg-btn" aria-pressed={l.side === "under"} disabled={alt} title={alt ? "A line other than the book's line is checked for the over only." : undefined} onClick={() => { setSide(l, "under"); }}>
                        under
                      </button>
                    </span>
                    <button type="button" class="btn small" onClick={() => { removeLeg(l); }} aria-label={`Remove ${legWords(l, g)}`}>
                      Remove
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {liveWins.length > 0 ? (
          <ul class="plain cb-legs">
            {liveWins.map((w) => {
              const g = gamesById[w.game_id] as ComboGame;
              return (
                <li key={`win|${w.game_id}`} class="cb-leg cb-leg2">
                  <span class="cb-legline">
                    {teamWords(teamName(ctx, w.team))[0] ?? teamName(ctx, w.team)} to win <span class="muted small">({matchup(ctx, g)}, {pc(pWin(w, g), 0)})</span>
                  </span>
                  <span class="cb-legtools">
                    <button type="button" class="btn small" onClick={() => { removeWin(w.game_id); }} aria-label={`Remove ${teamName(ctx, w.team)} to win`}>
                      Remove
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
        {liveWins.length > 0 ? <p class="small muted">A team to win uses the same win chance as the game page. It is tied to the players in its game; other games stay independent.</p> : null}
        {legs.length + wins.length > 0 ? (
          <p class="small">
            <button type="button" class="linklike" onClick={clearSlip}>
              Clear the slip
            </button>
          </p>
        ) : null}
        <div class="field">
          <span id="cb-script-l">If the game goes like this (optional)</span>
          <span class="seg cb-script-seg" role="group" aria-labelledby="cb-script-l">
            <button type="button" class="seg-btn" aria-pressed={script === ""} onClick={() => { setScript(""); }}>
              No script
            </button>
            {SCRIPTS.map((s) => (
              <button key={s} type="button" class="seg-btn" aria-pressed={script === s} disabled={hasAlt} onClick={() => { setScript(s); }}>
                {SCRIPT_TITLE[s].replace(/^A /, "")}
              </button>
            ))}
          </span>
        </div>
        {script !== "" ? <p class="small muted">{SCRIPT_TITLE[script]}: {scriptGeneric(script, ctx.payload.shared)} (exploratory). The script's effect is an estimate. It is applied to every game in the combo, each using its own expected total where the script is about total points.</p> : null}
        {hasAlt ? <p class="small muted">Game scripts are checked at the book's line only, so they are off while a line below the book's line is on the slip.</p> : null}
        {legs.length > live.length ? <p class="small muted" role="status">{(legs.length - live.length).toString()} leg{legs.length - live.length === 1 ? " is" : "s are"} not counted here: the game has tipped or the player is not in tonight's combo file.</p> : null}
        {live.length > 1 && !sameGame ? <p class="small muted">Legs in different games are treated as independent: the file stores no link between games.</p> : null}
      </section>

      {live.length > 0 && gameOptions.length > 0 ? (
        <section class="panel" aria-labelledby="cb-given-h">
          <h3 id="cb-given-h">If a team wins</h3>
          <p class="small muted">Pick a team to see every leg in its game again, given that team wins. This is a what-if, not a leg.</p>
          {gameOptions.map(({ g, ws }) => (
            <div class="field" key={g.game_id}>
              <span class="small">{matchup(ctx, g)}</span>
              <span class="seg" role="group" aria-label={`If a team wins, ${matchup(ctx, g)}`}>
                {ws.map((w) => (
                  <button key={w.team} type="button" class="seg-btn" aria-pressed={given.some((x) => x.game_id === w.game_id && x.team === w.team)} onClick={() => { toggleGiven(w); }}>
                    If {teamName(ctx, w.team)} wins
                  </button>
                ))}
              </span>
            </div>
          ))}
          {givenResult !== null ? (
            <div class="cb-given" role="status">
              <ul class="plain">
                {live.map((l, i) => {
                  const r = givenResult.legs[i];
                  const g = gamesById[l.game_id];
                  if (r === undefined || g === undefined) return null;
                  const moved = given.some((x) => x.game_id === l.game_id);
                  return (
                    <li key={`${l.game_id}|${l.player_id.toString()}|${l.stat}`} class="small">
                      {legWords(l, g)}: <span class="num">{pc(r.p, analyst ? 1 : 0)}</span>
                      {moved ? (
                        <>
                          {" "}then <span class="num">{pc(r.p_given_win, analyst ? 1 : 0)}</span> if {teamName(ctx, (given.find((x) => x.game_id === l.game_id) as TeamWinLeg).team)} wins
                        </>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <p>
                All legs: <span class="num">{pc(givenResult.p_joint, analyst ? 1 : 0)}</span> overall, <span class="num">{pc(givenResult.p_given, analyst ? 1 : 0)}</span> given the win{given.length > 1 ? "s" : ""} you picked.
              </p>
              <p class="small muted">Legs in other games do not move: games are treated as independent.</p>
            </div>
          ) : null}
        </section>
      ) : null}
      {combined.failed ? (
        <section class="panel" role="status">
          <p>{COMBINE_FAILED_SENTENCE}</p>
        </section>
      ) : null}
      {result !== null ? (
        <Card title="The combined chance" tone="verdict">
          <ResultBlock r={result} sameGame={sameGame} />
          {liveWins.length > 0 ? null : <PlayNights legs={live} gamesById={gamesById} shared={ctx.payload.shared} script={script} pJoint={result.p_joint} pIndependent={result.p_independent} />}
        </Card>
      ) : null}
      <HowToRead ctx={ctx}>
        <p>
          Search for a player or a team and tap a line to add it. Only lines with a checked chance are offered: the book's own line (over or under) and, below it, the lines the check covers in the usual steps (points every 5, rebounds and assists every 2, threes every 1; over only).
          Legs in one game are tied together by the model; legs in different games are treated as independent. {OUT_OF_RANGE_NOTE}
          {closed > 0 ? ` ${closed.toString()} game${closed === 1 ? " has" : "s have"} tipped and ${closed === 1 ? "is" : "are"} not offered.` : ""}
        </p>
      </HowToRead>
    </div>
  );
}
