import { useState } from "preact/hooks";
import { Q } from "../questions";
import { AddToSlipSlot } from "../BetSlots";
import { byInterest, keyPropOf, PropLineRow } from "../PropLine";
import { api } from "../api";
import { Explain, ModelNote, TeamTag, View, WinBars, WinLegend } from "../components";
import { useLens } from "../prefs";
import { GameKnowsPanel } from "../Knows";
import { GameLive } from "../LiveParts";
import { IS_ARTIFACT } from "../env";
import { longDate, pct, tipTime } from "../format";
import { propsHref, teamsHref, topHref } from "../router";
import { Door, DoorGroup } from "../Doors";
import { useLoad } from "../useLoad";
import type { GameDetail, GameResult } from "../types";
import { winSentence } from "../words";
import { OnThisPage, PageHead, SoWhat, Tabs } from "../ui";
import { count } from "../format";
import { SourceButton } from "../Provenance";
import { HowTheyPlay } from "./GameTeams";
import { GameMarkets } from "./GameMarkets";

function Body({ g }: { g: GameDetail }) {
  const [show, setShow] = useState(false);
  const [result, reloadResult] = useLoad(() => (show ? api.gameResult(g.game_id) : Promise.resolve({ data: null, fromCache: false })), [g.game_id, show]);
  const res: GameResult | null = result.status === "ready" ? result.data : null;
  const [side, setSide] = useState<"away" | "home">("away");
  const lens = useLens();
  const team = side === "home" ? g.home : g.away;
  const players = g.players.filter((p) => p.side === side);
  const rowsOf = byInterest(players.flatMap((p) => { const k = keyPropOf(p, team.abbr); return k === null ? [] : [k]; }));
  const modelHome = g.win_probability.model_home;
  const winner = res ? (res.home_won ? g.home : g.away) : null;
  return (
    <div class="stack">
      <p class="back-row" style={{ margin: 0 }}>
        <a class="back-link" href={teamsHref(g.date)}>
          Back to team picks
        </a>
      </p>
      <PageHead
        class="game-head"
        kicker={`${longDate(g.date)} · tip-off ${tipTime(g.tip_utc)}`}
        title={`${g.away.city} ${g.away.name} at ${g.home.city} ${g.home.name}`}
      />
      <DoorGroup label="Go deeper on this game">
        <Door to="props" href={propsHref(g.game_id)}>
          every player line in this game
        </Door>
        <Door to="explore" href={topHref("combo")}>
          if the game goes a certain way
        </Door>
      </DoorGroup>
      <SoWhat>
        {modelHome === null
          ? `${g.away.name} at ${g.home.name}: we have no forecast for this game.`
          : `${g.away.name} at ${g.home.name}: by our model, ${winSentence(modelHome, g.home.name, g.away.name).replace(/^Close/, "close")}.`}{" "}
        {`${count(g.players.length)} ${g.players.length === 1 ? "player has" : "players have"} a forecast. Nothing here is a pick.`}
      </SoWhat>
      <OnThisPage />
      <section class="panel scoreboard">
        <div class="score-row">
          <div class="score-team">
            <TeamTag abbr={g.away.abbr} big />
            <span class="muted small">
              {g.away.city} {g.away.name}
            </span>
          </div>
          <div class="score-mid num">
            {res ? (
              <span class="final">
                {res.away_pts}
                <span class="dash">-</span>
                {res.home_pts}
              </span>
            ) : (
              <span class="at">at</span>
            )}
          </div>
          <div class="score-team right">
            <TeamTag abbr={g.home.abbr} big />
            <span class="muted small">
              {g.home.city} {g.home.name}
            </span>
          </div>
        </div>
        <p class="muted small center num">
          {res ? "Final" : `Tip-off ${tipTime(g.tip_utc)}`}
          {g.arena ? ` · ${g.arena}` : ""}
        </p>
        <WinBars wp={g.win_probability} home={g.home} away={g.away} showBook={lens === "market"} />
        <WinLegend showBook={lens === "market"} marketName={g.win_probability.market_name} />
        <Explain label="Where did this forecast come from?">
          <p>
            Forecast stamp: <span class="idtext">{g.win_probability.model_stamp ?? "none"}</span>. In plain terms, the model was
            built without ever seeing this game or any later one.
          </p>
        </Explain>
        {modelHome !== null ? (
          <p class="small score-foot">
            <SourceButton gameId={g.game_id} what="the win chance" />
            <span class="muted">the stored record behind this win chance</span>
          </p>
        ) : null}
      </section>

      {IS_ARTIFACT ? null : <GameLive g={g} />}

      {g.final ? (
      <section class="panel">
        <div class="row between wrap">
          <div>
            <h2>{Q("game-result")}</h2>
            <p class="small muted" style={{ margin: 0 }}>
              Spoilers are hidden so you can read the forecast first.
            </p>
          </div>
          <button type="button" class="btn" aria-pressed={show} onClick={() => { setShow(!show); }}>
            {show ? "Hide the score" : "Show the final score"}
          </button>
        </div>
        {show && result.status === "loading" ? <p class="muted">Loading...</p> : null}
        {show && result.status === "error" ? (
          <p role="alert">
            Could not load the score. <button type="button" class="btn" onClick={reloadResult}>Try again</button>
          </p>
        ) : null}
        {res && winner ? (
          <p class="num result-line">
            <b>
              {g.away.name} {res.away_pts}, {g.home.name} {res.home_pts}.
            </b>{" "}
            The {winner.name} won.
            {modelHome !== null
              ? ` Going in, our model gave them ${pct(res.home_won ? modelHome : 1 - modelHome)}.`
              : ""}
          </p>
        ) : null}
      </section>
      ) : null}

      <GameMarkets gameId={g.game_id} home={g.home} away={g.away} wp={g.win_probability} market={lens === "market"} />

      <HowTheyPlay gameId={g.game_id} showPlayed={show && g.final} />

      <section class="panel">
        <div class="row between wrap">
          <h2>{Q("game-lines")}</h2>
          <Tabs
            label="Team"
            idBase="game-team"
            value={side}
            onChange={setSide}
            tabs={[
              { key: "away", label: g.away.abbr },
              { key: "home", label: g.home.abbr },
            ]}
          />
        </div>
        <p class="small muted">
          {team.city} {team.name}: {players.length} players with {g.players.some((p) => p.props.pts?.line_source === "reference") ? "a forecast" : "a line from the sportsbook"}, highest forecast scorer first.
          Tap a player for their card.
        </p>
        <ModelNote items={g.players.flatMap((p) => Object.values(p.props).map((x) => ({ source: x.model_source, label: x.model_label })))} />
        <div class="players" role="tabpanel" id="game-team-panel" aria-labelledby={`game-team-tab-${side}`}>
          {rowsOf.length === 0 ? (
            <p class="muted">We have no forecasts for this team in this game.</p>
          ) : (
            <ul class="pl-list plain">
              {rowsOf.map((r) => (
                <PropLineRow key={r.player_id} gameId={g.game_id} p={r} team={team.abbr} market={lens === "market"} slot={<AddToSlipSlot gameId={g.game_id} playerId={r.player_id} stat={r.stat} side={null} line={r.line} from="game" />} />
              ))}
            </ul>
          )}
        </div>
        <ul class="plain small muted">
          {(lens === "market" ? g.notes : g.notes.filter((n) => !/\bprices?\b|quote|sportsbook/i.test(n))).map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>

      {/* Below the players: the page's main business is the player lines; the timeline is the depth behind them. */}
      {IS_ARTIFACT ? null : <GameKnowsPanel gameId={g.game_id} />}
    </div>
  );
}

export function Game({ id, onStale }: { id: string; onStale: (s: boolean) => void }) {
  const [state, reload] = useLoad(() => api.game(id), [id]);
  return (
    <View state={state} reload={reload} onStale={onStale} what="this game">
      {(g) => <Body g={g} />}
    </View>
  );
}
