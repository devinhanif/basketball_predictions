// Framing 4, build your own, as a search (Devin, 2026-12-01): type a player or a team, tap a line chip to put the leg on the slip, flip a leg
// over or under on the slip itself. Every offered line has a checked chance: the book's own line and the Kalshi-grid rungs the export covers.
// Legs in one game are tied together by the model; legs in different games are independent (the file stores no link between games).
import { useEffect, useMemo, useState } from "preact/hooks";
import { ALT_LABEL, nPlus, onKalshiGrid, rungMap } from "../altLines";
import { api } from "../api";
import { useMode } from "../prefs";
import type { GameDetail, Stat } from "../types";
import { Card } from "../ui";
import { CLOSED_SENTENCE, Face, Faces, HowToRead, teamName, OUT_OF_RANGE_NOTE, ResultBlock, legWords, matchup, pc, type Ctx } from "./Bits";
import { searchRank, teamWords } from "./buildSearch";
import { PlayNights } from "./PlayNights";
import { withBookLines } from "./bookLines";
import { evaluateCombo, intervalProb, lineToBounds, statEntries } from "./engine";
import { SCRIPT_TITLE, STAT_NAME, hasTipped, offerableLines, scriptGeneric } from "./script";
import { MAX_SLIP_LEGS, dropGames, removeLeg, setSide, toggleLeg, useSlip, sameLeg, clearSlip } from "./slipStore";
import { SCRIPTS, type ComboGame, type ComboPlayer, type PlayerLeg, type ScriptName } from "./types";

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

export function BuildTab(props: { ctx: Ctx; game: ComboGame }) {
  const { ctx } = props;
  const analyst = useMode() === "analyst";
  const open = useMemo(() => ctx.payload.games.filter((g) => !hasTipped(g, ctx.clock)), [ctx]);
  const closed = ctx.payload.games.length - open.length;
  const legs = useSlip();
  const [q, setQ] = useState("");
  const [details, setDetails] = useState<Record<string, GameDetail | null>>({});
  const openIds = open.map((g) => g.game_id).join(",");
  useEffect(() => {
    dropGames(new Set(open.map((g) => g.game_id)));
    let live = true;
    for (const g of open) {
      api.game(g.game_id).then(
        (r) => {
          if (live) setDetails((d) => ({ ...d, [g.game_id]: r.data }));
        },
        () => {
          if (live) setDetails((d) => ({ ...d, [g.game_id]: null }));
        },
      );
    }
    return () => {
      live = false;
    };
  }, [openIds]);
  const loaded = open.every((g) => g.game_id in details);
  const cands = useMemo(
    () =>
      open.flatMap((g) => {
        const d = details[g.game_id] ?? null;
        const pg = d === null ? g : withBookLines(g, d, ctx.payload.shared);
        return candidatesOf(ctx, g, pg, d);
      }),
    [open, details, ctx],
  );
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
  const groups = open.map((g) => ({ g, rows: hits.filter((h) => h.game.game_id === g.game_id) })).filter((x) => x.rows.length > 0);

  const [scriptSel, setScript] = useState<ScriptName | "">("");
  const hasAlt = legs.some((l) => l.p_checked !== undefined);
  // The script model is checked at the book's line only: with an alt-line leg on the slip there is no script (no conditional ladder is invented).
  const script: ScriptName | "" = hasAlt ? "" : scriptSel;
  const gamesById = useMemo(() => Object.fromEntries(open.map((g) => [g.game_id, g])), [open]);
  const live = legs.filter((l) => gamesById[l.game_id]?.players.some((p) => p.player_id === l.player_id && statEntries(p).some(([st]) => st === l.stat)) === true);
  const result = useMemo(() => {
    if (live.length === 0) return null;
    try {
      return evaluateCombo(live, gamesById, ctx.payload.shared, script === "" ? null : script);
    } catch {
      return null;
    }
  }, [live, gamesById, ctx.payload.shared, script]);
  const sameGame = new Set(live.map((l) => l.game_id)).size <= 1;
  const full = legs.length >= MAX_SLIP_LEGS;

  if (open.length === 0) {
    return (
      <section class="panel" role="note">
        <p>{CLOSED_SENTENCE}</p>
      </section>
    );
  }
  const rungsExist = cands.some((c) => c.chips.some((x) => x.kind === "alt"));
  return (
    <div class="stack cb-build">
      <section class="panel" aria-labelledby="cb-b-h">
        <h2 id="cb-b-h">Build your own</h2>
        <label class="field cb-search">
          <span>Find a player or a team</span>
          <input type="search" value={q} placeholder="for example: jokic, lakers, BOS" autocomplete="off" autocapitalize="off" spellcheck={false} enterkeyhint="search" onInput={(e) => { setQ(e.currentTarget.value); }} />
        </label>
        {rungsExist ? <p class="small muted">{ALT_LABEL}</p> : null}
        {!loaded ? <p class="small muted" role="status">Loading the book's lines...</p> : null}
        {groups.length === 0 ? (
          <p class="small" role="status">
            {q.trim() === "" ? "No player in tonight's games has a line with a checked chance yet." : `Nobody matches "${q.trim()}". Check the spelling, or try a team's three-letter code.`}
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
      </section>

      <section class="panel" aria-labelledby="cb-legs-h">
        <h3 id="cb-legs-h">Your slip</h3>
        {legs.length === 0 ? (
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
                      <button type="button" class="seg-btn" aria-pressed={l.side === "under"} disabled={alt} title={alt ? "A line below the book's line is checked for the over only." : undefined} onClick={() => { setSide(l, "under"); }}>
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
        {legs.length > 0 ? (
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

      {result !== null ? (
        <Card title="The combined chance" tone="verdict">
          <ResultBlock r={result} sameGame={sameGame} />
          <PlayNights legs={live} gamesById={gamesById} shared={ctx.payload.shared} script={script} pJoint={result.p_joint} pIndependent={result.p_independent} />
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
