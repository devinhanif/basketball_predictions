// PROPS: is this player's line good? Each game's key lines with the stored chance (the same fields and the same
// calibrated-or-model tag the Discover list shows), and a door back to the game and on to the slip check. A row opens the
// player's page. No new data and no price: a price never appears in the Learn or Explore lens, as everywhere.
import { api } from "../api";
import { Q } from "../questions";
import { View } from "../components";
import { byInterest, PropLineRow } from "../PropLine";
import { Door, DoorGroup } from "../Doors";
import { longDate, tipTime } from "../format";
import { chronological, defaultNight } from "../nights";
import { JOBS } from "../jobs";
import { gameHref, propsHref } from "../router";
import { useLoad } from "../useLoad";
import { useMode } from "../prefs";
import { PageHead, StateBlock } from "../ui";
import type { GameSummary } from "../types";
import { JobNights } from "./Teams";

function GameProps({ g }: { g: GameSummary }) {
  const analyst = useMode() === "analyst";
  return (
    <section class="props-game" aria-labelledby={`pg-${g.game_id}`}>
      <div class="props-game-head">
        <h2 id={`pg-${g.game_id}`}>
          {g.away.abbr} at {g.home.abbr}
        </h2>
        <span class="muted num">{tipTime(g.tip_utc)}</span>
      </div>
      {g.key_props.length === 0 ? (
        <p class="muted small">No player lines for this game.</p>
      ) : (
        <ul class="pl-list plain">
          {byInterest(g.key_props).map((p) => (
            <PropLineRow key={`${p.player_id.toString()}-${p.stat}`} gameId={g.game_id} p={p} team={p.team === g.home.abbr ? g.home.abbr : g.away.abbr} />
          ))}
        </ul>
      )}
      <DoorGroup label={`Go deeper on ${g.away.abbr} at ${g.home.abbr}`} class="inline">
        <Door to="teams" href={gameHref(g.game_id)}>
          {analyst ? "the game, its win chances and every player" : "the whole game"}
        </Door>
      </DoorGroup>
    </section>
  );
}

function PropsNight(props: { date: string; nights: string[]; game: string | null; onStale: (s: boolean) => void }) {
  const { date } = props;
  const [slate, reload] = useLoad(() => api.slate(date), [date]);
  return (
    <>
      <PageHead
        kicker={`${longDate(date)} · NBA`}
        title={Q("props")}
        description="One player, one line, one chance. The ones furthest from 50% come first."
      />
      <JobNights dates={props.nights} date={date} base="#/props" />
      <View state={slate} reload={reload} onStale={props.onStale} what="tonight's lines" errorLevel={2}>
        {(s) => {
          const games = props.game === null ? s.games : s.games.filter((g) => g.game_id === props.game);
          if (games.length === 0) {
            return (
              <StateBlock
                kind="empty"
                title={props.game === null ? "No games this night" : "That game is not on this night"}
                action={props.game === null ? undefined : <a class="btn" href={propsHref()}>All games</a>}
              >
                {props.game === null ? `The data holds no games for ${longDate(date)}.` : "Nothing is shown in its place."}
              </StateBlock>
            );
          }
          return (
            <>
              {props.game !== null ? (
                <p class="small">
                  <a href={propsHref()}>Show every game</a>
                </p>
              ) : null}
              <p class="small muted legend-line">The chance is for the over. Tap a chance for its usual range; tap a player for their card. Most interesting first.</p>
              {games.map((g) => (
                <GameProps key={g.game_id} g={g} />
              ))}
              <DoorGroup label="Check a slip">
                <Door to="slip" href={JOBS.slip.href}>
                  does a parlay hold together?
                </Door>
              </DoorGroup>
            </>
          );
        }}
      </View>
    </>
  );
}

export function Props(props: { date: string | null; game: string | null; onStale: (s: boolean) => void }) {
  const [list, reload] = useLoad(() => api.slates(), []);
  return (
    <div class="stack">
      <View state={list} reload={reload} onStale={props.onStale} what="the list of nights">
        {(raw) => {
          const slates = chronological(raw);
          const date = props.date ?? defaultNight(slates);
          return date ? (
            <PropsNight date={date} nights={slates.map((s) => s.date)} game={props.game} onStale={props.onStale} />
          ) : (
            <>
              <PageHead title={Q("props")} description="One player, one line, one chance." />
              <StateBlock kind="empty" title="No nights are loaded">
                This copy of the data holds no slates, so there is nothing to show yet. Nothing is broken; check back after the nightly run.
              </StateBlock>
            </>
          );
        }}
      </View>
    </div>
  );
}
