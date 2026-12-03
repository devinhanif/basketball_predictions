import { Q } from "../questions";
import { useEffect, useMemo, useState } from "preact/hooks";
import { api, warmGames, type ComboResultState } from "../api";
import { Avatar } from "../Avatar";
import { Briefing } from "../Briefing";
import { InfoTap } from "../Chance";
import { EarlyNote } from "../Early";
import { madeAtOf, trainedOn } from "../info";
import { ModelNote, TeamTag, View, WinBar, WinBars, WinCaveat } from "../components";
import { changePct, longDate, tipTime } from "../format";
import { headline } from "../headline";
import { briefingText, moverText } from "../home";
import { byInterest, PropLineRow } from "../PropLine";
import { liveHref, playerHref, propsHref, topHref } from "../router";
import { clockLabel, type LiveGameSummary } from "../live";
import { useLiveList } from "../useLiveData";
import { chronological, defaultNight, engineSpeaksFor } from "../nights";
import { useLens, useMode, type Mode } from "../prefs";
import { useLoad, type LoadState } from "../useLoad";
import { useCurrentTab } from "../useCurrentTab";
import type { GameSummary, ParlayState, Slate } from "../types";
import { VerdictStrip } from "../VerdictStrip";
import { TodaysPicks } from "../TodaysPicks";
import { pickHero } from "../discover";
import { Court, DeskTiles, Discipline, Hero, Insight, Radar, useRadar } from "./DiscoverParts";
import { topMoversAt, type BookLines } from "../combo/playerCard";
import { scriptPrior } from "../combo/engine";
import { scriptSampleRange } from "../combo/script";
import { SectionHead } from "../ui";
import { instantMs } from "../time";
import { hasChecked } from "../altLines";

/** The live state of one game, when the live feed has it: a word and the clock, never a score (the score would sit next to chances). */
function StateChip({ live }: { live: LiveGameSummary | null }) {
  if (live === null || live.state === "pre") return null;
  return (
    <span class={`game-state ${live.state}`}>{live.state === "in" ? `Live ${clockLabel(live.status, live.state)}` : "Final"}</span>
  );
}

/** Live made findable from Discover: one tap from tonight's games to the live view. */
export function LiveStrip({ date, games }: { date: string; games: LiveGameSummary[] }) {
  if (games.length === 0) return null;
  const inPlay = games.filter((g) => g.state === "in");
  const pre = games.filter((g) => g.state === "pre").length;
  const post = games.filter((g) => g.state === "post").length;
  const only = inPlay.length === 1 ? inPlay[0] : undefined;
  const href = only ? liveHref(only.game_id, date) : liveHref(null, date);
  const rest = [post > 0 ? `${post.toString()} final` : "", pre > 0 ? `${pre.toString()} not started` : ""].filter(Boolean).join(", ");
  return (
    <a class={`live-strip${inPlay.length === 0 ? " quiet" : ""}`} href={href}>
      <span class="ls-text">
        <strong>
          <i class="live-dot" aria-hidden="true" />
          {inPlay.length > 0
            ? `${inPlay.length.toString()} ${inPlay.length === 1 ? "game" : "games"} live now`
            : post > 0 && pre === 0
              ? "Tonight's games are over"
              : "Live scores and play by play"}
        </strong>
        <span>{rest !== "" ? `${rest}. ` : ""}Plays and player stats.</span>
      </span>
      <span class="btn primary">{inPlay.length > 0 ? "Watch live" : "Plays"}</span>
    </a>
  );
}

/**
 * One game card. The top (teams, tip, win bars) opens the game page; each player row opens the player card; `chips` (Teams only) puts
 * two small coloured chips inside the card: PROPS (the player lines) and EXPLORE (if the game goes a certain way). The card is a box,
 * not a link, so the rows and chips inside it are real links.
 */
export function GameRow({ g, market, live, chips }: { g: GameSummary; mode?: Mode; market: boolean; learn?: boolean; live: LiveGameSummary | null; chips?: boolean }) {
  const analyst = useMode() === "analyst";
  return (
    <div class="game">
      <a class="game-link" href={`#/game/${g.game_id}`} aria-label={`${g.away.city} ${g.away.name} at ${g.home.city} ${g.home.name}, open game`}>
        <div class="game-top">
          <div class="matchup">
            <TeamTag abbr={g.away.abbr} big />
            <span class="at">at</span>
            <TeamTag abbr={g.home.abbr} big />
          </div>
          <span class="game-side">
            <span class="tip num">{tipTime(g.tip_utc)}</span>
            <StateChip live={live} />
          </span>
        </div>
        {analyst ? (
          <div class="muted small">
            {g.away.city} {g.away.name} at {g.home.city} {g.home.name}
          </div>
        ) : null}
        <WinBars wp={g.win_probability} home={g.home} away={g.away} showBook={market} />
      </a>
      {g.win_probability.model_home !== null ? (
        <p class="game-info small muted">
          Win chances
          <InfoTap
            what={`${g.away.abbr} at ${g.home.abbr} win chances`}
            align="start"
            fields={{
              model: g.win_probability.model_name || null,
              madeAt: madeAtOf(g.win_probability.model_stamp),
              rests: trainedOn(g.win_probability.model_stamp),
              status: null,
            }}
          />
        </p>
      ) : null}
      {g.key_props.length > 0 ? (
        <ul class="pl-list plain" aria-label="Top scorers, by our forecast">
          {byInterest(g.key_props).map((p) => (
            <PropLineRow key={`${p.player_id.toString()}-${p.stat}`} gameId={g.game_id} p={p} team={p.team === g.home.abbr ? g.home.abbr : g.away.abbr} size="sm" market={market} />
          ))}
        </ul>
      ) : null}
      {chips ? (
        <div class="game-chips">
          <a class="chip-link" data-to="props" href={propsHref(g.game_id)}>
            Props
          </a>
          <a class="chip-link" data-to="explore" href={topHref("combo")}>
            Explore
          </a>
        </div>
      ) : null}
    </div>
  );
}

function Tile(props: { value: string; label: string; note?: string }) {
  return (
    <div class="tile">
      <div class="tile-v num">{props.value}</div>
      <div class="tile-l">{props.label}</div>
      {props.note ? <div class="tile-n muted">{props.note}</div> : null}
    </div>
  );
}

export function Today(props: { date: string | null; onStale: (s: boolean) => void }) {
  const [list, reloadList] = useLoad(() => api.slates(), []);
  return (
    <div class="stack">
      <View state={list} reload={reloadList} onStale={props.onStale} what="the list of nights">
        {(raw) => {
          const slates = chronological(raw);
          const date = props.date ?? defaultNight(slates);
          return date ? (
            <Night date={date} nights={slates.map((s) => s.date)} onStale={props.onStale} />
          ) : (
            <div class="panel empty" role="status">
              <h1>No nights are loaded</h1>
              <p>This copy of the data holds no slates, so there is nothing to show yet. Nothing is broken; check back after the nightly run.</p>
            </div>
          );
        }}
      </View>
    </div>
  );
}

function Night(props: { date: string; nights: string[]; onStale: (s: boolean) => void }) {
  const { date } = props;
  const mode = useMode();
  const [slate, reloadSlate] = useLoad(() => api.slate(date), [date]);
  const [eng, reloadEng] = useLoad(() => api.parlay(), []);
  const [tp, reloadTp] = useLoad(() => api.topParlays(date), [date]);
  const [combo] = useLoad(() => api.combo(date), [date]);
  const engine: ParlayState | null = eng.status === "ready" ? eng.data : null;
  const speaks = engine !== null && engineSpeaksFor(date, engine.report_date);
  const radar = useRadar(date, engine);
  const featured =
    slate.status === "ready" ? (slate.data.games.find((g) => g.game_id === pickHero(radar.rows)?.gameId) ?? slate.data.games[0] ?? null) : null;
  // The stored night list says how many of this night's games have a final score: when it says none, do not ask the
  // result route for a game (it answers 404 for an unfinished game). Without that field, fall back to the clock.
  const [nightList] = useLoad(() => api.slates(), []);
  const storedFinished = nightList.status === "ready" ? nightList.data.find((n) => n.date === date)?.finished : undefined;
  const listSettled = nightList.status !== "loading";
  const played = featured !== null && listSettled && storedFinished !== 0 && instantMs(featured.tip_utc) < Date.now() - 3.5 * 3600 * 1000;
  const lens = useLens();
  const tabsRef = useCurrentTab(date);
  const liveSt = useLiveList([date], 20000);
  const liveGames = liveSt.lists[0]?.games ?? [];
  const market = lens === "market";
  const liveCounts = { live: liveGames.filter((g) => g.state === "in").length, final: liveGames.filter((g) => g.state === "post").length };
  // The briefing carries the verdict, once. Outside the Market lens that is all it needs; the Market lens keeps its own headline.
  const head =
    slate.status === "ready" && (!market || (eng.status !== "loading" && tp.status !== "loading"))
      ? market
        ? headline({ games: slate.data.counts.games, engine, speaks, tickets: tp.status === "ready" ? tp.data : null, live: liveCounts }).text
        : briefingText(slate.data.counts.games, slate.data.games.map((g) => g.tip_utc), liveCounts)
      : null;
  return (
    <>
      <header class="page-head today-head page-heading">
        <div class="page-heading-text">
          <div class="kicker">
            <span class="tonight-dot" aria-hidden="true" />
            {longDate(date)} · NBA
          </div>
          <h1 class="page-heading-title today-q">{Q("tonight")}</h1>
          {head ? <Briefing text={head.replace(/ · /g, "\u00a0· ")} /> : <p class="answer pending">Reading the night&hellip;</p>}
        </div>
      </header>
      <div class="disc-toolbar">
        <nav class="tabs" aria-label="Choose a night" ref={tabsRef}>
          {props.nights.map((d) => (
            <a key={d} class="tab" href={`#/?date=${d}`} aria-current={d === date ? "true" : undefined}>
              {longDate(d).replace(/, \d{4}$/, "")}
            </a>
          ))}
        </nav>
      </div>
      {slate.status === "ready" && slate.data.games.length > 0 ? <WinCaveat /> : null}
      <LiveStrip date={date} games={liveGames} />
      {market ? <VerdictStrip date={date} eng={eng} tp={tp} reloadEng={reloadEng} reloadTp={reloadTp} /> : null}
      {market ? (
        <div class="two-col disc-feature">
          <Hero row={pickHero(radar.rows)} nPriced={radar.nPriced} fixture={radar.desk?.fixture != null} desk={radar.desk} />
          <Court game={featured} final_={played} market />
        </div>
      ) : null}
      {/* Prices, fees and a book's name: never outside the Market lens (scripts/learn-dom.mjs). */}
      {!market ? null : <TodaysPicks date={date} engine={engine} onStale={props.onStale} />}
      {market && radar.desk ? <DeskTiles desk={radar.desk} date={date} /> : null}
      {market ? (
        <div class="two-col wide-left">
          <Radar rows={radar.rows} loading={radar.loading} />
          <div class="stack side-col">
            <Insight desk={radar.desk} />
            <Discipline desk={radar.desk} engine={engine} />
          </div>
        </div>
      ) : null}
      <WorthALook combo={combo} slate={slate} />
      <View state={slate} reload={reloadSlate} onStale={props.onStale} what="tonight's games">
        {(s) => <SlateBody s={s} engine={engine} speaks={speaks} mode={mode} market={market} liveGames={liveGames} />}
      </View>
    </>
  );
}

/** Players averaging over this many minutes in their last games are the default pool for "Worth a look" (Devin, 2026-11-30). */
export const MOVER_MIN_MINUTES = 20;

/**
 * The biggest script movers of the night: up to three, no prices, a tap opens that player's card. Each is read at the BOOK's line (the
 * line the Props rows show), only where the combo grid's chance there matches the page's. By default only players averaging over 20
 * minutes (the "min lately, last 15 games" figure) are considered; "Show all movers" lifts that. Hidden quietly with no combo file.
 */
function WorthALook({ combo, slate }: { combo: LoadState<ComboResultState>; slate: LoadState<Slate> }) {
  const analyst = useMode() === "analyst";
  const [all, setAll] = useState(false);
  const env = combo.status === "ready" && combo.data.kind === "ok" ? combo.data.data : null;
  const ids = slate.status === "ready" ? slate.data.games.map((g) => g.game_id) : [];
  const [details] = useLoad(async () => ({ data: await Promise.all(ids.map(async (id) => (await api.game(id)).data)), fromCache: false }), [ids.join(",")]);
  const byGame = useMemo(() => new Map((details.status === "ready" ? details.data : []).map((d) => [d.game_id, d])), [details]);
  const movers = useMemo(() => {
    if (env === null || byGame.size === 0) return [];
    const pv = (g: string, p: number) => byGame.get(g)?.players.find((x) => x.player_id === p);
    return topMoversAt(
      env.combo.games,
      env.combo.shared,
      env.clock_utc,
      3,
      (g, p) => {
        const out: BookLines = {};
        for (const st of ["pts", "reb", "ast", "fg3m"] as const) {
          const x = pv(g, p)?.props[st];
          if (x !== undefined && hasChecked(x)) out[st] = { line: x.line, shownP: x.model_p_over };
        }
        return out;
      },
      (g, p) => all || (pv(g, p)?.role?.steadiness.avg_minutes ?? 0) > MOVER_MIN_MINUTES,
    );
  }, [env, byGame, all]);
  if (env === null || (movers.length === 0 && !all && byGame.size === 0)) return null;
  const sample = scriptSampleRange(env.combo.shared, "blowout");
  const abbr = (id: number, fallback: string): string => (slate.status === "ready" ? ([...slate.data.games.flatMap((g) => [g.home, g.away])].find((t) => t.id === id)?.abbr ?? fallback) : fallback);
  return (
    <section class="worth" aria-labelledby="worth-h">
      <SectionHead id="worth-h" title="Worth a look" sub={all ? "If a game goes a certain way, these chances move the most." : `Players averaging over ${MOVER_MIN_MINUTES.toString()} minutes. If a game goes a certain way, these chances move the most.`} />
      <EarlyNote
        analyst={analyst}
        rests={sample ? `each shift fitted on ${sample[0].toLocaleString("en-US")}\u2013${sample[1].toLocaleString("en-US")} player-games` : null}
      />
      {movers.length === 0 ? (
        <p class="small muted">No mover clears the bar tonight.</p>
      ) : (
        <ul class="plain worth-list">
          {movers.map((m) => (
            <li key={m.player.player_id}>
              <a class="worth-item" href={playerHref(m.game.game_id, m.player.player_id, { stat: m.stat, side: m.side, script: m.script })}>
                <Avatar name={m.player.name} team={abbr(m.player.team, "")} playerId={m.player.player_id} size="md" remote />
                <span class="worth-text">{moverText(m, scriptPrior(m.script, m.game, env.combo.shared))}</span>
                <span class="worth-change num">{analyst ? changePct(m.change) : ""}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <button type="button" class="btn small worth-toggle" aria-pressed={all} onClick={() => { setAll(!all); }}>
        {all ? `Only players over ${MOVER_MIN_MINUTES.toString()} min` : "Show all movers"}
      </button>
    </section>
  );
}

function WarmCache({ ids }: { ids: string[] }) {
  const key = ids.join(",");
  useEffect(() => {
    void warmGames(ids);
  }, [key]);
  return null;
}

/** Tonight's games, compact: teams, tip and the win bar. Teams holds the full card with the players. */
export function CompactGame({ g, live }: { g: GameSummary; live: LiveGameSummary | null }) {
  const wp = g.win_probability.model_home;
  return (
    <li>
      <a class="cgame" href={`#/game/${g.game_id}`} aria-label={`${g.away.city} ${g.away.name} at ${g.home.city} ${g.home.name}, open game`}>
        <span class="cgame-top">
          <span class="matchup">
            <TeamTag abbr={g.away.abbr} />
            <span class="at">at</span>
            <TeamTag abbr={g.home.abbr} />
          </span>
          <span class="game-side">
            <span class="tip num">{tipTime(g.tip_utc)}</span>
            <StateChip live={live} />
          </span>
        </span>
        {wp !== null ? <WinBar wp={g.win_probability} home={g.home} away={g.away} /> : <span class="muted small">No forecast for this game.</span>}
      </a>
    </li>
  );
}

function SlateBody(props: { s: Slate; engine: ParlayState | null; speaks: boolean; mode: Mode; market: boolean; liveGames: LiveGameSummary[] }) {
  const { s, engine, speaks, mode, market } = props;
  const liveOf = (g: GameSummary): LiveGameSummary | null => props.liveGames.find((l) => l.home.abbr === g.home.abbr && l.away.abbr === g.away.abbr) ?? null;
  const priced = market && speaks && engine ? engine.counts["n_contracts"] : undefined;
  const flagged = market && speaks && engine ? engine.counts["n_flagged_positive"] : undefined;
  return (
    <>
      <section class="disc-games" aria-labelledby="disc-games-h">
        <SectionHead id="disc-games-h" title="The games" sub={mode === "analyst" ? "Win chances from our model. The Teams tab has every game in full." : "Who is favoured. Tap a game; the Teams tab has the full cards."} />
        {market ? (
          <div class="games">
            {s.games.map((g) => (
              <GameRow key={g.game_id} g={g} market={market} live={liveOf(g)} />
            ))}
          </div>
        ) : (
          <ul class="cgames plain">
            {s.games.map((g) => (
              <CompactGame key={g.game_id} g={g} live={liveOf(g)} />
            ))}
          </ul>
        )}
      </section>
      {market ? (
        <section class="tiles" aria-label="The night in numbers">
          <Tile value={s.counts.games.toLocaleString("en-US")} label={s.counts.games === 1 ? "game" : "games"} />
          <Tile value={s.counts.props.toLocaleString("en-US")} label={s.mode === "fixture_replay" ? "player lines" : "player forecasts"} />
          {priced !== undefined ? <Tile value={priced.toLocaleString("en-US")} label="contracts priced" note="at the ask, with fees" /> : null}
          {flagged !== undefined ? <Tile value={flagged.toLocaleString("en-US")} label="clear an edge after fees" /> : null}
        </section>
      ) : null}
      <p class="small muted quiet-note">
        {s.mode === "fixture_replay"
          ? "A replay of a real night from the 2024-25 season, not tonight's slate. Every forecast was made before tip, using only what was known then."
          : "Every forecast is the last one stored before tip. Our model has no live track record yet, so nothing here is a pick."}
      </p>
      {mode === "analyst" ? <ModelNote items={s.games.flatMap((g) => g.key_props.map((p) => ({ source: p.model_source, label: p.model_label })))} /> : null}
      <p class="small muted more-leagues">NBA only for now.</p>
      <WarmCache ids={s.games.map((g) => g.game_id)} />
    </>
  );
}
