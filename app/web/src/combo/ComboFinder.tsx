// The parlay finder (Devin, 2026-12-01): say what you think (a team wins, or nothing), how many legs, and get up to five parlays across tonight's
// games, alt lines included. A betting assistant's analysis: chances only (prices appear only with the betting switch on, in a separate slot).
import { useMemo, useState } from "preact/hooks";
import { Q } from "../questions";
import { nPlus } from "../altLines";
import { FinderPricesSlot } from "../BetSlots";
import { useMode } from "../prefs";
import { Card } from "../ui";
import { WHATIF_SENTENCE } from "./ComboBuild";
import { CLOSED_SENTENCE, HowToRead, matchup, pc, teamName, type Ctx } from "./Bits";
import { teamWords } from "./buildSearch";
import { BEST_OF_MANY_SENTENCE, DEFAULT_LEGS, FINDER_RULE_SENTENCE, MAX_LEGS, MIN_LEGS, PRESETS, PRESET_BAND, PRESET_TITLE, MOVES_BELIEF, finderCandidates, runFinder, slipIsParlay, type FinderParlay, type Preset } from "./finder";
import { STAT_NAME } from "./script";
import { addLeg, clearSlip, useSlip } from "./slipStore";
import type { ComboGame, PlayerLeg, TeamWinLeg } from "./types";
import { useNight, winLegsOf } from "./useCandidates";

const teamLong = (ctx: Ctx, id: number): string => teamWords(teamName(ctx, id))[0] ?? teamName(ctx, id);

/** "Jokic 25+ points" (an alt line or a posted over), "Jokic under 24.5 points" (a posted under). */
function legText(l: PlayerLeg, name: string): string {
  const stat = STAT_NAME[l.stat] ?? l.stat;
  return l.side === "under" ? `${name} under ${l.line.toString()} ${stat}` : `${name} ${nPlus(l.line).toString()}+ ${stat}`;
}

/** The "I think this team wins" chips: the team's code and nothing else. The game model's win number is not a checked chance, so no percent is printed here. */
export function BeliefChips(props: { ctx: Ctx; wins: readonly TeamWinLeg[]; games: Readonly<Record<string, ComboGame>>; beliefs: readonly TeamWinLeg[]; onToggle: (w: TeamWinLeg) => void }) {
  const { ctx } = props;
  return (
    <span class="cb-chips" role="group" aria-labelledby="cf-belief-l">
      {props.wins.map((w) => {
        const g = props.games[w.game_id] as ComboGame;
        const on = props.beliefs.some((x) => x.game_id === w.game_id && x.team === w.team);
        return (
          <button key={`${w.game_id}|${w.team.toString()}`} type="button" class="cb-linechip" aria-pressed={on} onClick={() => { props.onToggle(w); }} aria-label={`${on ? "Remove" : "I think"} ${teamLong(ctx, w.team)} wins, ${matchup(ctx, g)}`}>
            <b class="num">{teamName(ctx, w.team)}</b>
          </button>
        );
      })}
    </span>
  );
}

/** "then 61% if you are right" beside a leg, only when the belief moves that leg by at least MOVES_BELIEF (half a point); a smaller lift prints nothing. */
export function IfRight(props: { pIfRight: number | null; lift: number; text: (x: number) => string }) {
  if (props.pIfRight === null || !(Math.abs(props.lift) >= MOVES_BELIEF)) return null;
  return <span class="num muted"> then {props.text(props.pIfRight)} if you are right</span>;
}

export function FinderTab(props: { ctx: Ctx }) {
  const { ctx } = props;
  const analyst = useMode() === "analyst";
  const night = useNight(ctx);
  const slip = useSlip();
  const [beliefs, setBeliefs] = useState<TeamWinLeg[]>([]);
  const [nLegs, setNLegs] = useState(DEFAULT_LEGS);
  const [preset, setPreset] = useState<Preset>("balanced");
  const [useAlt, setUseAlt] = useState(true);
  const [only, setOnly] = useState<string[]>([]);
  const [must, setMust] = useState("");
  const [out, setOut] = useState("");
  const [asked, setAsked] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [asking, setAsking] = useState<number | null>(null);
  const pp = (x: number): string => pc(x, analyst ? 1 : 0);

  const gamesById = useMemo(() => Object.fromEntries(night.open.map((g) => [g.game_id, g])), [night.open]);
  const winLegs = useMemo(() => night.open.flatMap((g) => winLegsOf(g, night.details[g.game_id] ?? null)), [night.open, night.details]);
  const cands = useMemo(() => finderCandidates(night.cands), [night.cands]);
  const players = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of night.cands) m.set(c.player.player_id, `${c.player.name} (${c.team})`);
    return [...m].sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  }, [night.cands]);
  const nameOf = (id: number): string => night.cands.find((c) => c.player.player_id === id)?.player.name ?? `player ${id.toString()}`;

  const result = useMemo(() => {
    if (!asked || !night.loaded) return null;
    return runFinder({
      cands,
      games: gamesById,
      shared: ctx.payload.shared,
      beliefs,
      nLegs,
      preset,
      useAlt,
      onlyGames: only.length === 0 ? null : only,
      mustInclude: must === "" ? null : { player_id: Number(must) },
      leaveOut: out === "" ? [] : [Number(out)],
    });
  }, [asked, night.loaded, cands, gamesById, ctx.payload.shared, beliefs, nLegs, preset, useAlt, only, must, out]);

  if (night.open.length === 0) {
    return (
      <section class="panel" role="note">
        <p>{CLOSED_SENTENCE}</p>
      </section>
    );
  }
  const reset = (): void => {
    setAsked(false);
    setAdded(null);
    setAsking(null);
  };
  const toggleBelief = (w: TeamWinLeg): void => {
    setBeliefs((b) => (b.some((x) => x.game_id === w.game_id && x.team === w.team) ? b.filter((x) => x.game_id !== w.game_id) : [...b.filter((x) => x.game_id !== w.game_id), w]));
    reset();
  };
  const toggleOnly = (id: string): void => {
    setOnly((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
    reset();
  };
  const beliefNames = beliefs.map((b) => teamLong(ctx, b.team));
  const [lo, hi] = PRESET_BAND[preset];

  // m-D: a parlay replaces the slip (it is not merged into it, which would make a hybrid that is neither parlay). When the slip holds anything else
  // the first tap asks.
  const put = (pz: FinderParlay, i: number): void => {
    const same = slipIsParlay(slip, pz.legs.map((l) => l.leg));
    if (slip.length > 0 && !same && asking !== i) {
      setAsking(i);
      return;
    }
    clearSlip();
    for (const l of pz.legs) addLeg(l.leg);
    setAsking(null);
    setAdded(`parlay ${(i + 1).toString()}`);
  };

  return (
    <div class="stack cb-finder">
      <section class="panel" aria-labelledby="cf-h">
        <h2 id="cf-h">{Q("finder")}</h2>
        <p class="small muted">Say what you think, or nothing, and how many legs. You get up to five parlays across tonight's games, using lines with a checked chance.</p>

        <div class="field">
          <span id="cf-belief-l">I think this team wins (optional)</span>
          {winLegs.length === 0 ? (
            <p class="small muted">{night.loaded ? "No game tonight has a game forecast yet, so there is no team to pick. Parlays can still be found without one." : "Loading the games..."}</p>
          ) : (
            <BeliefChips ctx={ctx} wins={winLegs} games={gamesById} beliefs={beliefs} onToggle={toggleBelief} />
          )}
          <span class="small muted">One team per game. This is a what-if, not a leg. {WHATIF_SENTENCE}</span>
        </div>

        <div class="field">
          <span id="cf-n-l">Number of legs</span>
          <span class="seg" role="group" aria-labelledby="cf-n-l">
            {Array.from({ length: MAX_LEGS - MIN_LEGS + 1 }, (_, i) => MIN_LEGS + i).map((n) => (
              <button key={n} type="button" class="seg-btn" aria-pressed={nLegs === n} onClick={() => { setNLegs(n); reset(); }}>
                {n}
              </button>
            ))}
          </span>
        </div>

        <div class="field">
          <span id="cf-p-l">How bold</span>
          <span class="seg" role="group" aria-labelledby="cf-p-l">
            {PRESETS.map((p) => (
              <button key={p} type="button" class="seg-btn" aria-pressed={preset === p} onClick={() => { setPreset(p); reset(); }}>
                {PRESET_TITLE[p]}
              </button>
            ))}
          </span>
          <span class="small muted">Each leg has to sit between {pc(lo, 0)} and {pc(hi, 0)} on its own.</span>
        </div>

        <label class="field cf-check">
          <span>
            <input type="checkbox" checked={useAlt} onChange={(e) => { setUseAlt(e.currentTarget.checked); reset(); }} /> Use alt lines
          </span>
          <span class="small muted">Other lines in the usual steps, where the check covers them.</span>
        </label>

        <details class="cf-more">
          <summary>Steer it: only these games, must include, leave out</summary>
          <div class="field">
            <span id="cf-g-l">Only these games (none ticked means all)</span>
            <span class="cb-chips" role="group" aria-labelledby="cf-g-l">
              {night.open.map((g) => (
                <button key={g.game_id} type="button" class="cb-linechip" aria-pressed={only.includes(g.game_id)} onClick={() => { toggleOnly(g.game_id); }}>
                  {matchup(ctx, g)}
                </button>
              ))}
            </span>
          </div>
          <label class="field">
            <span>Must include this player (optional)</span>
            <select value={must} onChange={(e) => { setMust(e.currentTarget.value); reset(); }}>
              <option value="">Nobody in particular</option>
              {players.map(([id, n]) => (
                <option key={id} value={id.toString()}>{n}</option>
              ))}
            </select>
          </label>
          <label class="field">
            <span>Leave this player out (optional)</span>
            <select value={out} onChange={(e) => { setOut(e.currentTarget.value); reset(); }}>
              <option value="">Nobody</option>
              {players.map(([id, n]) => (
                <option key={id} value={id.toString()}>{n}</option>
              ))}
            </select>
          </label>
        </details>

        <p>
          <button type="button" class="btn" disabled={!night.loaded} onClick={() => { setAsked(true); setAdded(null); }}>
            {night.loaded ? "Find parlays" : "Loading the book's lines..."}
          </button>
        </p>
        {night.closed > 0 ? <p class="small muted">{night.closed.toString()} game{night.closed === 1 ? " has" : "s have"} tipped and {night.closed === 1 ? "is" : "are"} not offered.</p> : null}
      </section>

      {result === null ? null : result.parlays.length === 0 ? (
        <section class="panel cf-none" role="status" aria-label="No parlay found">
          <h3>No parlay fits</h3>
          <p>{result.reason ?? "Nothing fits these settings."}</p>
        </section>
      ) : (
        <>
          <section class="panel" aria-labelledby="cf-res-h">
            <h3 id="cf-res-h">
              {result.parlays.length.toString()} parlay{result.parlays.length === 1 ? "" : "s"}, {nLegs.toString()} legs{beliefNames.length > 0 ? `, if ${beliefNames.join(" and ")} win${beliefNames.length === 1 ? "s" : ""}` : ""}
            </h3>
            <p class="small">{FINDER_RULE_SENTENCE}</p>
            <p class="small" role="note">{BEST_OF_MANY_SENTENCE}</p>
            <p class="small muted">Legs in different games are treated as independent. Chances are for if every player named plays.</p>
          </section>
          {result.parlays.map((pz, i) => {
            const lean = [...pz.legs].filter((l) => Math.abs(l.lift) >= MOVES_BELIEF).sort((a, b) => Math.abs(b.lift) - Math.abs(a.lift)).slice(0, 2);
            return (
              <Card key={pz.legs.map((l) => `${l.leg.player_id.toString()}${l.leg.stat}${l.leg.line.toString()}`).join("-")} title={`Parlay ${(i + 1).toString()}`}>
                <ul class="plain cf-legs">
                  {pz.legs.map((l) => (
                    <li key={`${l.leg.player_id.toString()}|${l.leg.stat}`} class="small">
                      {legText(l.leg, nameOf(l.leg.player_id))}{" "}
                      <span class="muted">({matchup(ctx, gamesById[l.leg.game_id] as ComboGame)}{l.kind === "alt" ? ", alt line" : ""})</span>{" "}
                      <span class="num">{pp(l.p)}</span>
                      <IfRight pIfRight={pz.p_if_right === null ? null : l.p_if_right} lift={l.lift} text={pp} />
                    </li>
                  ))}
                </ul>
                {pz.p_if_right !== null ? (
                  <p class="cb-big num">
                    <span class="small">If you are right about {beliefNames.join(" and ")}: </span>
                    {pp(pz.p_if_right)}
                  </p>
                ) : null}
                <p class={pz.p_if_right === null ? "cb-big num" : "num"}>
                  <span class="small">Overall: </span>
                  {pp(pz.p_overall)}
                </p>
                {pz.p_if_right === null && pz.together_games > 0 ? (
                  <p class="small">
                    These legs move together: <span class="num">{pp(pz.p_overall)}</span> together vs <span class="num">{pp(pz.p_independent)}</span> if they were unrelated.
                  </p>
                ) : null}
                {lean.length > 0 ? (
                  <p class="small">
                    Depends most on your belief:{" "}
                    {lean.map((l, k) => (
                      <span key={k}>
                        {k > 0 ? "; " : ""}
                        {nameOf(l.leg.player_id)} {STAT_NAME[l.leg.stat] ?? l.leg.stat} <span class="num">{l.lift >= 0 ? "+" : "-"}{Math.abs(l.lift * 100).toFixed(1)} points</span>
                      </span>
                    ))}
                    .
                  </p>
                ) : pz.p_if_right !== null ? (
                  <p class="small muted">No leg moves more than half a point on your belief; its chance is mostly its own.</p>
                ) : null}
                <FinderPricesSlot legs={pz.legs.map((l) => l.leg)} />
                <p>
                  <button type="button" class="btn small" onClick={() => { put(pz, i); }}>
                    {asking === i ? `Replace the ${slip.length.toString()} ${slip.length === 1 ? "leg" : "legs"} on your slip` : "Put on the slip"}
                  </button>{" "}
                  {asking === i ? (
                    <button type="button" class="linklike small" onClick={() => { setAsking(null); }}>
                      Keep my slip
                    </button>
                  ) : null}
                  {asking === i ? <span class="small" role="status"> Your slip has other legs. This parlay would replace them.</span> : null}
                  {added === `parlay ${(i + 1).toString()}` ? <span class="small" role="status">On the slip. See the Build tab.</span> : null}
                </p>
              </Card>
            );
          })}
        </>
      )}
      <HowToRead ctx={ctx}>
        <p>
          The finder only uses lines with a checked chance. With a team picked, it keeps legs the team winning does not hurt, and shows each leg's chance if you are right next to its own. The link between a team winning and one player's stat is real but small, so most legs move by a point or two at most. It is a way to explore, not a promise.
        </p>
      </HowToRead>
    </div>
  );
}
