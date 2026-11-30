import { useState } from "preact/hooks";
import { api } from "../api";
import { AltLine } from "../AltLine";
import { RoleSection } from "../RoleSection";
import { SteadyBadge } from "../RoleCards";
import { Avatar } from "../Avatar";
import { CalTag, DistBar, DistLegend, Explain, ModelNote, TeamTag, View, WinBars, WinLegend } from "../components";
import { OnItChip } from "../SharedUI";
import { useLens, useMode, type Lens, type Mode } from "../prefs";
import { GameKnowsPanel } from "../Knows";
import { GameLive } from "../LiveParts";
import { IS_ARTIFACT } from "../env";
import { plainPlay } from "../plain";
import { priceText, bookName, lineText, longDate, num, pct, pctBounded, tipTime } from "../format";
import { legHref, propsHref, teamsHref, topHref, playerHref } from "../router";
import { Door, DoorGroup } from "../Doors";
import { Chips } from "../Viz";
import { useLoad } from "../useLoad";
import type { GameDetail, GameResult, PlayerView, PropView, Stat } from "../types";
import { STATS, STAT_LABEL, STAT_SHORT } from "../types";
import { RESULT_HIDDEN, isLockedNight } from "../record";
import { chanceSentence, didText, rangeSentence, winSentence } from "../words";
import { OnThisPage, PageHead, SoWhat, Tabs } from "../ui";
import { count } from "../format";
import { SourceButton } from "../Provenance";
import { AddToSlipSlot } from "../BetSlots";

function PropBlock(props: { gameId: string; playerId: number; player: string; prop: PropView; actual: number | undefined; hidden: boolean; lens: Lens; analyst?: boolean }) {
  const { prop, player, actual } = props;
  const qn = (name: string): string => (props.analyst ? ` (${name})` : "");
  const market = props.lens === "market";
  const q = prop.q;
  return (
    <div class="prop-block">
      <div class="row between wrap">
        <strong>{STAT_LABEL[prop.stat]}</strong>
        <span class="small muted num">
          {prop.line_source === "reference"
            ? `Reference line ${lineText(prop.line)} (no usable sportsbook line)`
            : !market
              ? `Line ${lineText(prop.line)}`
              : prop.over_price !== null && prop.under_price !== null
              ? `Line ${lineText(prop.line)} · Over ${priceText(prop.over_price)} · Under ${priceText(prop.under_price)}${prop.price_book ? ` (${bookName(prop.price_book)})` : ""}`
              : `Line ${lineText(prop.line)} (no usable price for both sides)`}
        </span>
      </div>
      <p class="row wrap" style={{ margin: "6px 0" }}>
        <a class="btn leg-open" href={legHref(props.gameId, props.playerId, prop.stat)}>
          Full breakdown: last 10, splits, teammates out
        </a>
        {props.lens !== "market" && !IS_ARTIFACT ? (
          <a class="btn leg-open" href={legHref(props.gameId, props.playerId, prop.stat)}>
            Move the line and the minutes
          </a>
        ) : null}
        <AddToSlipSlot gameId={props.gameId} playerId={props.playerId} stat={prop.stat} side={null} line={prop.line} from="game" />
      </p>
      <OnItChip propId={prop.prop_id} />
      <p class="prop-say">
        {prop.line_source === "reference"
          ? `${rangeSentence(prop.stat, num(q[9] ?? 0), num(q[4] ?? 0), num(q[14] ?? 0))}.`
          : `${chanceSentence(player, prop.stat, prop.line, "over", prop.model_p_over, prop.extrapolated)}.`}
      </p>
      <DistBar player={player} prop={prop} actual={actual} />
      {prop.line_source === "posted" ? (
        <div class="kv num">
          <span>
            Our model: <b>{pctBounded(prop.model_p_over, prop.extrapolated)}</b> to go over <CalTag source={prop.model_p_source} />
          </span>
          {market && prop.market_p_over !== null ? (
            <span>
              {prop.price_book ? bookName(prop.price_book) : "Sportsbook"}: <b>{pct(prop.market_p_over)}</b>
            </span>
          ) : null}
          {prop.model_p_push > 0.005 ? <span>Exactly on the line: {pct(prop.model_p_push)}</span> : null}
        </div>
      ) : null}
      <div class="kv num">
        <span>
          Typical night{qn("q50")}: <b>{num(q[9] ?? 0)}</b>
        </span>
        <span>
          Half of nights{qn("q25 to q75")}: <b>{num(q[4] ?? 0)}</b> to <b>{num(q[14] ?? 0)}</b>
        </span>
        <span>
          Nine in ten{qn("q5 to q95")}: <b>{num(q[0] ?? 0)}</b> to <b>{num(q[18] ?? 0)}</b>
        </span>
      </div>
      {props.analyst ? (
        <p class="small muted prop-model">
          Model <span class="mono">{prop.model_source}</span>
        </p>
      ) : null}
      <Chips model="" stampText={prop.forecast_stamp} tipUtc={null} />
      {prop.p_play !== null && prop.p_play_label ? (
        <p class="small muted" data-model-source={prop.model_source} title={`${prop.model_label} ${prop.p_play_label}`}>
          {pct(prop.p_play)} chance to play. {plainPlay(prop.p_play_label)}
        </p>
      ) : null}
      <AltLine gameId={props.gameId} playerId={props.playerId} player={player} prop={prop} showPrices={market} />
      {props.hidden ? <p class="result-line small muted">{RESULT_HIDDEN}</p> : null}
      {actual !== undefined ? (
        <p class="result-line">
          <span class="label">Final</span> {player} {didText(prop.stat, actual)}:{" "}
          <b>{actual === prop.line ? "right on the line, a push" : actual > prop.line ? `over the ${lineText(prop.line)} line` : `under the ${lineText(prop.line)} line`}</b>
        </p>
      ) : null}
    </div>
  );
}

function PlayerRow(props: { open: boolean; team: string; gameId: string; p: PlayerView; result: GameResult | null; final: boolean; locked: boolean; mode: Mode; lens: Lens }) {
  const first = STATS.map((s) => props.p.props[s]).find((x) => x !== undefined);
  const res = props.result?.players.find((r) => r.player_id === props.p.player_id);
  const lead = props.p.props.pts ?? first;
  return (
    <details class="player" open={props.open ? true : undefined}>
      <summary>
        <span class="player-sum">
          <span class="player-name">
            <Avatar name={props.p.name} team={props.team} playerId={props.p.player_id} size="sm" remote />
            {props.p.name}
            {res?.starter ? <span class="tag">Starter</span> : null}
            {props.p.role ? (
              <span class="player-role">
                <SteadyBadge s={props.p.role.steadiness} />
              </span>
            ) : null}
          </span>
          {lead ? (
            <span class="player-lead num">
              {lead.line_source === "reference" ? (
                <>
                  <span class="muted small nowrap">Typical {STAT_SHORT[lead.stat]}</span>
                  <span class="big-num">{(lead.q[9] ?? 0).toFixed(1)}</span>
                </>
              ) : (
                <>
                  <span class="muted small nowrap">
                    Over {lineText(lead.line)} {STAT_SHORT[lead.stat]}
                  </span>
                  <span class="big-num">{pctBounded(lead.model_p_over, lead.extrapolated)}</span>
                  <CalTag source={lead.model_p_source} />
                </>
              )}
            </span>
          ) : null}
        </span>
      </summary>
      <p class="player-card-link">
        <a class="btn small" href={playerHref(props.gameId, props.p.player_id)}>
          Open {props.p.name}'s card
        </a>
      </p>
      {res ? (
        <p class="small muted">
          Played {res.minutes === null ? "no recorded minutes" : `${num(res.minutes)} minutes`}
          {res.starter === null ? "" : res.starter ? " and started" : " off the bench"}. We do not forecast minutes yet.
        </p>
      ) : props.final ? (
        <p class="small muted">We do not forecast minutes yet. Show the final score above to see how long he played.</p>
      ) : (
        <p class="small muted">We do not forecast minutes yet.</p>
      )}
      {props.p.role ? <RoleSection role={props.p.role} player={props.p.name} /> : null}
      <div class="prop-grid">
      {STATS.map((s: Stat) => {
        const prop = props.p.props[s];
        return prop ? <PropBlock key={s} gameId={props.gameId} playerId={props.p.player_id} player={props.p.name} prop={prop} actual={props.locked ? undefined : res?.actual[s]} hidden={props.locked && res?.actual[s] !== undefined} lens={props.lens} analyst={props.mode === "analyst"} /> : null;
      })}
      </div>
    </details>
  );
}

function Body({ g }: { g: GameDetail }) {
  const [show, setShow] = useState(false);
  const [result, reloadResult] = useLoad(() => (show ? api.gameResult(g.game_id) : Promise.resolve({ data: null, fromCache: false })), [g.game_id, show]);
  const res: GameResult | null = result.status === "ready" ? result.data : null;
  const [side, setSide] = useState<"away" | "home">("away");
  // Analyst opens the three top scorers of a team; the rest wait for a tap, or "Open all". Sixteen open players were 38,000 px on a phone.
  const [openAll, setOpenAll] = useState<boolean | null>(null);
  const mode = useMode();
  const lens = useLens();
  const team = side === "home" ? g.home : g.away;
  const players = g.players.filter((p) => p.side === side);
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
        <WinLegend showBook={lens === "market"} />
        <Explain label="Where did this forecast come from?">
          <p>
            Forecast stamp: <span class="mono">{g.win_probability.model_stamp ?? "none"}</span>. In plain terms, the model was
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
            <h2>How it ended</h2>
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

      <section class="panel">
        <div class="row between wrap">
          <h2>Player lines</h2>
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
          Tap a name to open them up.
        </p>
        {mode === "analyst" && players.length > 3 ? (
          <p class="row wrap" style={{ margin: 0 }}>
            <button type="button" class="btn quiet" onClick={() => { setOpenAll(true); }}>
              Open all {count(players.length)} players
            </button>
            <button type="button" class="btn quiet" onClick={() => { setOpenAll(false); }}>
              Close all
            </button>
          </p>
        ) : null}
        <ModelNote items={g.players.flatMap((p) => Object.values(p.props).map((x) => ({ source: x.model_source, label: x.model_label })))} />
        <DistLegend reference={g.players.some((p) => Object.values(p.props).some((x) => x.line_source === "reference"))} />
        <div class="players" role="tabpanel" id="game-team-panel" aria-labelledby={`game-team-tab-${side}`}>
          {players.length === 0 ? (
            <p class="muted">We have no forecasts for this team in this game.</p>
          ) : (
            players.map((p, i) => <PlayerRow open={openAll ?? (mode === "analyst" && i < 3)} team={(side === "home" ? g.home : g.away).abbr} key={`${p.player_id.toString()}-${mode}-${String(openAll)}`} gameId={g.game_id} p={p} result={res} final={g.final} locked={isLockedNight(g.date)} mode={mode} lens={lens} />)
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
