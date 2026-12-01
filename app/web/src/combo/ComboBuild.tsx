// Framing 4, build your own: any calibrated lines, any games that have not tipped; live chance, unrelated chance, lift.
import { useEffect, useMemo, useState } from "preact/hooks";
import { ALT_LABEL, NO_CHECKED, nPlus, rungMap } from "../altLines";
import { api } from "../api";
import { useMode } from "../prefs";
import type { GameDetail, Stat } from "../types";
import { Card } from "../ui";
import { CLOSED_SENTENCE, Face, Faces, HowToRead, teamName, OUT_OF_RANGE_NOTE, ResultBlock, legKey, legWords, matchup, pc, type Ctx } from "./Bits";
import { PlayNights } from "./PlayNights";
import { withBookLines } from "./bookLines";
import { evaluateCombo, intervalProb, lineToBounds, statEntries } from "./engine";
import { SCRIPT_TITLE, STAT_NAME, hasTipped, offerableLines, postedLineCount, scriptGeneric } from "./script";
import { SCRIPTS, type ComboGame, type ComboStat, type PlayerLeg, type ScriptName, type StatGrid } from "./types";

const MAX_LEGS = 8;

export function BuildTab(props: { ctx: Ctx; game: ComboGame }) {
  const { ctx } = props;
  const analyst = useMode() === "analyst";
  const open = useMemo(() => ctx.payload.games.filter((g) => !hasTipped(g, ctx.clock)), [ctx]);
  const closed = ctx.payload.games.length - open.length;
  const [gid, setGid] = useState(
    (open.find((g) => g.game_id === props.game.game_id && postedLineCount(g) > 0) ?? open.find((g) => postedLineCount(g) > 0) ?? open[0])?.game_id ?? "",
  );
  const game = open.find((g) => g.game_id === gid);
  const [pid, setPid] = useState<number | null>(null);
  // The game page's forecast carries the checked chances below the book's line (rung_cal); without it only the posted lines are offered.
  const [detail, setDetail] = useState<{ gid: string; g: GameDetail } | null>(null);
  const gameId = game?.game_id;
  useEffect(() => {
    if (gameId === undefined) return;
    let live = true;
    api.game(gameId).then(
      (r) => {
        if (live) setDetail({ gid: gameId, g: r.data });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [gameId]);
  // One line everywhere: the posted line offered here is the book's (the game page's), not the combo file's own main line.
  const pgame = useMemo(() => (game !== undefined && detail !== null && detail.gid === gameId ? withBookLines(game, detail.g, ctx.payload.shared) : game), [game, detail, gameId, ctx.payload.shared]);
  /** The checked chances of one player-stat, only when rung_cal is anchored to the combo file's main line (the DraftKings main both share). */
  const rungOf = (playerId: number, st: string): Map<number, number> => {
    const orig = game?.players.find((x) => x.player_id === playerId)?.stats[st as ComboStat];
    if (detail === null || detail.gid !== gameId || orig === undefined || orig.main_line === null) return new Map<number, number>();
    const pr = detail.g.players.find((x) => x.player_id === playerId)?.props[st as Stat];
    return pr?.rung_cal && Math.abs(pr.rung_cal.main_line - orig.main_line) < 1e-9 ? rungMap(pr) : new Map<number, number>();
  };
  const offered = (playerId: number, st: string, grid: StatGrid): boolean => offerableLines(grid).length > 0 || [...rungOf(playerId, st).keys()].some((l) => l !== grid.main_line);
  const withLines = (pgame?.players ?? []).filter((p) => statEntries(p).some(([st, g]) => offered(p.player_id, st, g)));
  const player = withLines.find((p) => p.player_id === pid) ?? withLines[0];
  const stats = player === undefined ? [] : statEntries(player).filter(([st, g]) => offered(player.player_id, st, g));
  const [stat, setStat] = useState("pts");
  const entry = stats.find((s) => s[0] === stat) ?? stats[0];
  const rung = useMemo(() => (entry === undefined || player === undefined ? new Map<number, number>() : rungOf(player.player_id, entry[0])), [entry, player, detail, gameId]);
  const posted = useMemo(() => (entry === undefined ? [] : offerableLines(entry[1])), [entry]);
  // Every line the picker offers: the book's posted line, checked lines around it (rung_cal), and two above that say "no checked chance".
  const options = useMemo(() => {
    const main = entry?.[1].main_line ?? null;
    const out: { line: number; kind: "posted" | "alt" | "none" }[] = posted.map((l) => ({ line: l, kind: "posted" as const }));
    for (const l of rung.keys()) if (main === null || Math.abs(l - main) > 1e-9) out.push({ line: l, kind: "alt" });
    if (rung.size > 0) for (const d of [1, 2]) out.push({ line: Math.max(main ?? 0, ...rung.keys()) + d, kind: "none" });
    return out.sort((a, b) => a.line - b.line);
  }, [entry, posted, rung]);
  const lines = options.map((o) => o.line);
  // A rung line that is the book's own posted line (its main line differs from the combo file's) is the book's line, not an "alt line".
  const bookLine = entry === undefined || player === undefined || detail === null || detail.gid !== gameId ? null : (() => {
    const gp = detail.g.players.find((x) => x.player_id === player.player_id)?.props[entry[0] as Stat];
    return gp !== undefined && gp.line_source === "posted" ? gp.line : null;
  })();
  const [lineSel, setLineSel] = useState<number | null>(null);
  const line = lineSel !== null && lines.includes(lineSel) ? lineSel : (entry?.[1].main_line != null && lines.includes(entry[1].main_line) ? entry[1].main_line : posted[0] ?? lines[Math.floor(lines.length / 2)]);
  const kind = options.find((o) => o.line === line)?.kind;
  const [side, setSide] = useState<"over" | "under">("over");
  const [legs, setLegs] = useState<PlayerLeg[]>([]);
  const [scriptSel, setScript] = useState<ScriptName | "">("");
  // The script model is checked at the book's line only: with an alt-line leg on the slip there is no script (no conditional ladder is invented).
  const script: ScriptName | "" = legs.some((l) => l.p_checked !== undefined) ? "" : scriptSel;

  const gamesById = useMemo(() => Object.fromEntries(open.map((g) => [g.game_id, g])), [open]);
  const preview = useMemo(() => {
    if (game === undefined || player === undefined || entry === undefined || line === undefined) return null;
    if (kind === "alt") return rung.get(line) ?? null;
    if (kind === "none") return null;
    const [lo, hi] = lineToBounds(line, side);
    return intervalProb(entry[1], lo, hi);
  }, [game, player, entry, line, side, kind, rung]);
  const hasAlt = legs.some((l) => l.p_checked !== undefined);
  const result = useMemo(() => {
    if (legs.length === 0) return null;
    try {
      return evaluateCombo(legs, gamesById, ctx.payload.shared, script === "" ? null : script);
    } catch {
      return null;
    }
  }, [legs, gamesById, ctx.payload.shared, script]);
  const sameGame = new Set(legs.map((l) => l.game_id)).size <= 1;

  if (open.length === 0) {
    return (
      <section class="panel" role="note">
        <p>{CLOSED_SENTENCE}</p>
      </section>
    );
  }
  // A leg with no checked chance cannot be added, and the button says why.
  const blocked: string | null =
    kind === "none"
      ? `${NO_CHECKED}: lines above the book's line are not checked, so this leg cannot be added.`
      : kind === "alt" && side === "under"
        ? "Alt lines are added as \"N+\" (over) legs only: pick over."
        : kind === "alt" && legs.some((l) => l.game_id === game?.game_id && l.player_id === player?.player_id && l.stat === entry?.[0])
          ? "This player's stat is already on the slip, and an alt-line leg cannot share it with another leg."
          : kind === "posted" && legs.some((l) => l.p_checked !== undefined && l.game_id === game?.game_id && l.player_id === player?.player_id && l.stat === entry?.[0])
            ? "This player's stat is already on the slip as an alt-line leg."
            : null;
  const add = (): void => {
    if (game === undefined || player === undefined || entry === undefined || line === undefined || legs.length >= MAX_LEGS || blocked !== null) return;
    const p = kind === "alt" ? rung.get(line) : undefined;
    if (kind === "alt" && p === undefined) return;
    const leg: PlayerLeg = { kind: "player", game_id: game.game_id, player_id: player.player_id, stat: entry[0], line, side, ...(p === undefined ? {} : { p_checked: p }), ...(p !== undefined && bookLine !== null && Math.abs(line - bookLine) < 1e-9 ? { is_book_line: true } : {}) };
    if (legs.some((l) => legKey(l) === legKey(leg))) return;
    setLegs([...legs, leg]);
  };
  return (
    <div class="stack">
      <section class="panel" aria-labelledby="cb-b-h">
        <h2 id="cb-b-h">Build your own</h2>
        <div class="cb-controls">
          <label class="field">
            <span>Game</span>
            <select value={gid} onChange={(e) => { setGid(e.currentTarget.value); setPid(null); setLineSel(null); }}>
              {open.map((g) => (
                <option key={g.game_id} value={g.game_id}>
                  {matchup(ctx, g)}
                </option>
              ))}
            </select>
          </label>
          {player !== undefined ? (
            <span class="cb-pickface">
              <Face name={player.name} team={teamName(ctx, player.team)} playerId={player.player_id} size="sm" />
            </span>
          ) : null}
          <label class="field">
            <span>Player</span>
            <select value={player?.player_id.toString() ?? ""} onChange={(e) => { setPid(Number(e.currentTarget.value)); setLineSel(null); }}>
              {withLines.map((p) => (
                <option key={p.player_id} value={p.player_id.toString()}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label class="field">
            <span>Stat</span>
            <select value={entry?.[0] ?? ""} onChange={(e) => { setStat(e.currentTarget.value); setLineSel(null); }}>
              {stats.map(([s]) => (
                <option key={s} value={s}>
                  {STAT_NAME[s] ?? s}
                </option>
              ))}
            </select>
          </label>
          <label class="field">
            <span>Side</span>
            <select value={side} onChange={(e) => { setSide(e.currentTarget.value === "under" ? "under" : "over"); }}>
              <option value="over">over</option>
              <option value="under">under</option>
            </select>
          </label>
          <label class="field">
            <span>Line</span>
            <select value={line?.toString() ?? ""} onChange={(e) => { setLineSel(Number(e.currentTarget.value)); }} disabled={lines.length === 0}>
              {lines.map((l) => (
                <option key={l} value={l.toString()}>
                  {l.toString()}
                  {options.find((o) => o.line === l)?.kind === "posted" ? " (posted)" : options.find((o) => o.line === l)?.kind === "alt" ? (bookLine !== null && Math.abs(l - bookLine) < 1e-9 ? " (posted)" : ` (${nPlus(l).toString()}+, alt line)`) : " (no checked chance)"}
                </option>
              ))}
            </select>
          </label>
        </div>
        {rung.size > 0 ? <p class="small muted">{ALT_LABEL}</p> : null}
        {withLines.length === 0 ? (
          <p class="small" role="note">
            <strong>No posted lines for this game.</strong> The file holds no posted line for any player in it, so there is nothing to build from here. Try another game.
          </p>
        ) : null}
        <p class="small">
          {preview !== null && line !== undefined ? (
            <>
              This leg alone: <b class="num">{pc(preview, analyst ? 1 : 0)}</b> ({kind === "alt" ? "calibrated using the book's main line" : "calibrated"}).{" "}
            </>
          ) : null}
          <button type="button" class="btn small" onClick={add} disabled={legs.length >= MAX_LEGS || line === undefined || blocked !== null} aria-describedby={blocked === null ? undefined : "cb-blocked"}>
            Add leg
          </button>
          {blocked === null ? null : (
            <span id="cb-blocked" class="muted" role="note">
              {" "}
              {blocked}
            </span>
          )}
          {legs.length >= MAX_LEGS ? <span class="muted"> Eight legs is the most.</span> : null}
        </p>
      </section>

      <section class="panel" aria-labelledby="cb-legs-h">
        <h3 id="cb-legs-h">Your legs</h3>
        {legs.length === 0 ? (
          <p class="small muted">No legs yet. Add one above.</p>
        ) : (
          <ul class="plain cb-legs">
            {legs.map((l) => {
              const g = gamesById[l.game_id];
              return (
                <li key={legKey(l)} class="cb-leg">
                  <span class="cb-legline">
                    {g === undefined ? null : <Faces legs={[l]} game={g} ctx={ctx} />}
                    {g === undefined ? l.game_id : legWords(l, g)} <span class="muted small">({g === undefined ? "" : matchup(ctx, g)})</span>
                  </span>
                  <button type="button" class="btn small" onClick={() => { setLegs(legs.filter((x) => legKey(x) !== legKey(l))); }} aria-label={`Remove ${g === undefined ? "leg" : legWords(l, g)}`}>
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <label class="field">
          <span>If the game goes like this (optional)</span>
          <select value={script} disabled={hasAlt} onChange={(e) => { setScript(e.currentTarget.value as ScriptName | ""); }}>
            <option value="">No script (chances as they stand)</option>
            {SCRIPTS.map((s) => (
              <option key={s} value={s}>
                {SCRIPT_TITLE[s]}: {scriptGeneric(s, ctx.payload.shared)} (exploratory)
              </option>
            ))}
          </select>
        </label>
        {hasAlt ? <p class="small muted">Game scripts are checked at the book's line only, so they are off while an alt-line leg is on the slip.</p> : null}
        {script !== "" ? <p class="small muted">Exploratory: the script's effect is an estimate. It is applied to every game in the combo, each using its own expected total where the script is about total points.</p> : null}
      </section>

      {result !== null ? (
        <Card title="The combined chance" tone="verdict">
          <ResultBlock r={result} sameGame={sameGame} />
          <PlayNights legs={legs} gamesById={gamesById} shared={ctx.payload.shared} script={script} pJoint={result.p_joint} pIndependent={result.p_independent} />
        </Card>
      ) : null}
      <HowToRead ctx={ctx}>
        <p >
          Pick calibrated lines from any game that has not tipped. Legs in one game are tied together by the model; legs in different games are treated as
          independent. Each player's posted line is offered, over or under. Where a checked chance exists below it, those lines are offered as "N+" legs (over only); lines above the posted line have no checked chance yet. {OUT_OF_RANGE_NOTE}
          {closed > 0 ? ` ${closed.toString()} game${closed === 1 ? " has" : "s have"} tipped and ${closed === 1 ? "is" : "are"} not offered.` : ""}
        </p>
      </HowToRead>
    </div>
  );
}
