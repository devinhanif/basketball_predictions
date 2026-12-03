// "How these teams play" on the game page, in both lenses and both looks: the four factors and pace as dots on one scale (position, not bar length), the league's value
// marked, the games each number rests on beside it. Facts about games already played, never a forecast.
import { InfoGlyph, Pop } from "../ui/Pop";
import { Q } from "../questions";
import { api } from "../api";
import { longDate } from "../format";
import { useMode } from "../prefs";
import { allowedOf, axisOf, EARLY_GAMES, FACTORS, factorText, placeOn, valueOf, type FactorDef } from "../teamFactors";
import type { FactorLeague, FactorsView, FactorTeam } from "../types";
import { useLoad } from "../useLoad";

function gamesText(n: number): string {
  return `${n.toString()} ${n === 1 ? "game" : "games"}`;
}

function FactorRow(props: { def: FactorDef; teams: readonly FactorTeam[]; league: FactorLeague | null; played: readonly FactorTeam[]; showPlayed: boolean; analyst: boolean }) {
  const { def, teams, league } = props;
  const lg = league === null ? null : valueOf(league, def.key);
  const axis = axisOf([...teams.map((t) => valueOf(t, def.key)), lg]);
  if (axis === null) return null;
  const name = `${def.name} (${def.formal.toLowerCase()})`;
  return (
    <li class="hf-row">
      <div class="hf-head">
        <b class="hf-name">{def.name}</b>
        <Pop kind="info" trigger={<InfoGlyph />} label={`What ${def.name.toLowerCase()} means`} align="end">
          <b class="pop-title">{def.formal}</b>
          <span class="pop-line">{def.says}</span>
          <span class="pop-line">
            <span class="pop-k">How it is worked out</span> {def.how}
          </span>
          <span class="pop-line">A dot's place on its scale is the value; only the position is read.</span>
        </Pop>
      </div>
      {props.analyst ? <p class="hf-says small muted">{def.says}</p> : null}
      <div class="hf-bars" role="group" aria-label={name}>
        {teams.map((t) => {
          const v = valueOf(t, def.key);
          const w = v === null ? 0 : placeOn(axis, v);
          const game = props.played.find((p) => p.side === t.side);
          const gv = game === undefined ? null : valueOf(game, def.key);
          const allows = props.analyst ? allowedOf(t, def.key) : null;
          return (
            <div class="hf-bar" key={t.side} data-side={t.side}>
              <span class="hf-team">{t.team.abbr}</span>
              <span
                class="hf-track"
                role="img"
                aria-label={`${t.team.abbr} ${factorText(v, def.unit)}${lg === null ? "" : `, league ${factorText(lg, def.unit)}`}`}
              >
                <span class="hf-dot" style={{ left: `${w.toFixed(1)}%` }} />
                {lg === null ? null : <span class="hf-lg" style={{ left: `${placeOn(axis, lg).toFixed(1)}%` }} />}
              </span>
              <span class="hf-val num">{factorText(v, def.unit)}</span>
              {props.showPlayed && gv !== null ? (
                <span class="hf-played num small">this game {factorText(gv, def.unit)}</span>
              ) : null}
              {allows !== null ? <span class="hf-allows num small">opponents {factorText(allows, def.unit)}</span> : null}
            </div>
          );
        })}
      </div>
      {props.analyst ? (
        <p class="hf-scale small muted num">
          scale runs from {factorText(axis.lo, def.unit)} to {factorText(axis.hi, def.unit)}; a dot's place on it is the value, so only the position is read
          {lg === null ? "" : ` · tick: league ${factorText(lg, def.unit)}`}
        </p>
      ) : lg === null ? null : (
        <p class="hf-scale small muted num">tick: league {factorText(lg, def.unit)}</p>
      )}
    </li>
  );
}

export function FactorsBody(props: { f: FactorsView; showPlayed: boolean }) {
  const { f } = props;
  const analyst = useMode() === "analyst";
  // away first, as the page's title reads: away at home
  const teams = [...f.season].sort((a, b) => (a.side === "away" ? -1 : 1) - (b.side === "away" ? -1 : 1));
  const played = props.showPlayed ? f.played : [];
  const early = teams.filter((t) => t.n_games < EARLY_GAMES);
  return (
    <>
      <p class="hf-through small">
        Season so far, from games played before <b>{longDate(f.before_date)}</b>:{" "}
        <span class="num">{teams.map((t) => `${t.team.abbr} ${gamesText(t.n_games)}`).join(", ")}</span>
        {f.league === null ? "" : <span class="num">; the league's {f.league.n_teams.toString()} teams over the same games</span>}.
      </p>
      {early.length > 0 ? (
        <p class="hf-early small" role="note">
          Early in the season: {early.map((t) => `${t.team.abbr} has played ${gamesText(t.n_games)}`).join(", ")}, so its numbers can move a lot.
        </p>
      ) : null}
      {teams.length < 2 ? (
        <p class="muted small">Only {teams.length === 0 ? "no team" : (teams[0]?.team.abbr ?? "one team")} has a game on record before this date, so there is nothing to put side by side.</p>
      ) : (
        <>
        {analyst ? null : <p class="small muted hf-key">Each row is a scale: a dot's place on it is the value; the tick is the league.</p>}
        <ul class="plain hf-list">
          {FACTORS.map((def) => (
            <FactorRow key={def.key} def={def} teams={teams} league={f.league} played={played} showPlayed={props.showPlayed} analyst={analyst} />
          ))}
        </ul>
        </>
      )}
      {props.showPlayed && f.final && f.played.length === 0 ? (
        <p class="small muted">The game's own numbers are not in this copy of the data yet.</p>
      ) : null}
      {analyst ? (
        <p class="small muted">
          Facts about games already played. They describe how each team has played; they do not say who wins a game.
        </p>
      ) : null}
      <details class="explain">
        <summary>How these are worked out</summary>
        <div class="explain-body">
          {analyst ? null : <p>Facts about games already played. They describe how each team has played; they do not say who wins a game.</p>}
          <p>
            Each number is added up over every game the team played before this one (counts first, then the rate, so a big night counts for what it
            was). The league's mark is the same arithmetic over all {f.league?.n_teams.toString() ?? "the"} teams' games.
          </p>
          {f.notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      </details>
    </>
  );
}

/** Nothing renders until the table has answered, and nothing renders if this copy of the data does not carry it. */
export function HowTheyPlay(props: { gameId: string; showPlayed: boolean }) {
  const [state, reload] = useLoad(() => api.gameFactors(props.gameId), [props.gameId]);
  if (state.status === "loading") return null;
  if (state.status === "error") {
    return (
      <section class="panel hf" aria-labelledby="hf-title">
        <h2 id="hf-title">{Q("game-teams")}</h2>
        <p class="muted small" role="status">
          Could not load this section. <button type="button" class="btn" onClick={reload}>Try again</button>
        </p>
      </section>
    );
  }
  if (!state.data.available) return null;
  return (
    <section class="panel hf" aria-labelledby="hf-title">
      <h2 id="hf-title">{Q("game-teams")}</h2>
      <FactorsBody f={state.data} showPlayed={props.showPlayed} />
    </section>
  );
}
