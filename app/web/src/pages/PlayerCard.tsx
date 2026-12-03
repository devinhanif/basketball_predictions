// THE PLAYER CARD: one player, every prop he has tonight, each with tonight's chance and, under it, what the chance becomes if the
// game goes four ways (blowout, close, shootout, grind). The script numbers are the combo screen's own (combo/playerCard.ts calls the
// same engine function the scripts view calls). Display locks kept: no prices, no season counts beside a model chance (SEPARATE_HISTORY),
// nothing after tip. Season counts are never drawn on the card (the combo History tab keeps them). A line the combo file does not carry shows its chance from the game page's forecast, with no script bars.
import { MadeLine } from "./LegLine";
import type { ComponentChildren } from "preact";
import { ForecastInputs } from "./ForecastInputs";
import { IS_ARTIFACT } from "../env";
import { Q } from "../questions";
import { useMemo, useState } from "preact/hooks";
import { ALT_LABEL, ALT_WHY, IF_HE_PLAYS, altReading, hasChecked, NO_CHECKED, NO_SCRIPT_AT_ALT, rungMap } from "../altLines";
import { AltPicker } from "../AltPicker";
import { RungAsksSlot } from "../BetSlots";
import { api } from "../api";
import { Avatar } from "../Avatar";
import { ChanceTap, InfoTap, type DotSource, type PanelChip } from "../Chance";
import { boundReason, isBoundPct } from "../leg";
import { TeamTag, View } from "../components";
import { EarlyNote } from "../Early";
import { bookLineLabel, lineText, longDate, pct, pctBounded, tipTime, chanceText } from "../format";
import { bandLines, madeAtOf, STAT_SWING_WORD, statusOfSource, sureWords, usuallyText, type InfoFields } from "../info";
import { useLens, useMode } from "../prefs";
import { gameHref, legHref, playerHref } from "../router";
import { StateBlock } from "../ui";
import { instantMs } from "../time";
import { useLoad } from "../useLoad";
import { useServerClock } from "../useServerClock";
import { closedSentence } from "../combo/Bits";
import { scriptPrior } from "../combo/engine";
import { playerCard, type BookLines, type CardProp, type Side, type Skipped } from "../combo/playerCard";
import { bandsFromQ } from "../combo/dots";
import { SeasonTab } from "../combo/SeasonDots";
import { PropRun } from "../PropRunBlock";
import type { RunState } from "../RunNights";
import { PlusSlip } from "../combo/PlusSlip";
import { ScriptBars } from "../combo/ScriptBars";
import { hasTipped, scriptSampleRange, scriptWords, SCRIPT_NAME } from "../combo/script";
import type { ComboGame, ComboShared, ComboStat, ScriptName } from "../combo/types";
import { SCRIPTS } from "../combo/types";
import { STAT_LABEL, STAT_SHORT, type GameDetail, type PlayerView, type PropView, type Stat } from "../types";

const STATS: readonly Stat[] = ["pts", "reb", "ast", "fg3m"];
const NONE = { stat: "pts", line: 0, line_source: "reference", model_p_over: 0, model_p_source: "model" } as const;

/** The usual range from the game page's stored quantiles (taus 0.25 and 0.75), or null. */
function usually(p: PropView | undefined, stat: Stat): string | null {
  if (!p) return null;
  const q25 = p.q[p.taus.indexOf(0.25)];
  const q75 = p.q[p.taus.indexOf(0.75)];
  return usuallyText(q25, q75, STAT_SHORT[stat]);
}

function infoFor(p: PropView | undefined, madeAt: string | null, rests: string | null, status: InfoFields["status"]): InfoFields {
  return { model: p?.model_label ?? null, madeAt: madeAt ?? madeAtOf(p?.forecast_stamp), rests, status };
}

/** Where the 20 dots of one prop in one state come from (the chance on screen, the side it is for): its stored whole-number table, fetched on the
 * first tap, the same picture the list row and the one-line page draw (fix round, M2). No game or player: no picture. */
export function dotsAt(gameId: string | undefined, playerId: number | undefined, line: number, chance: number | null, side: Side, stat: Stat): DotSource | null {
  return gameId === undefined || playerId === undefined || chance === null ? null : { gameId, playerId, stat, line, chance, side };
}

/** The run mirrors exactly the chance this card shows in each state: tonight's, and each game shape's own (the four mini bars). */
export function cardRunStates(prop: CardProp, side: Side): RunState[] {
  return [
    { key: "tonight", label: "Tonight", line: prop.line, chance: prop.now[side], side },
    ...SCRIPTS.map((s): RunState => ({ key: s, label: SCRIPT_NAME[s], line: prop.line, chance: prop.script[s][side].p, side, chanceLabel: `Our chance if the game goes ${SCRIPT_NAME[s].toLowerCase()}` })),
  ];
}

export function PropBlock(props: {
  stat: ComboStat;
  prop: CardProp;
  side: Side;
  game: ComboGame;
  shared: ComboShared;
  gp: PropView | undefined;
  analyst: boolean;
  highlight: string | null;
  playerId: number;
  minutes: string | null;
  pPlay: number | null;
  picker?: ComponentChildren;
}) {
  const { stat, prop, side, game, shared, gp, analyst } = props;
  // The spread on each side and the bands are the model's own stored quantiles (the game page's forecast), never the combo file's calibrated
  // grid, which is flat outside its checked range. The split at the line is the chance on screen (propRun.chanceDotplot): every checked prop draws.
  const q = gp !== undefined && gp.taus.length === 19 ? gp.q : null;
  const b = bandsFromQ(q);
  const chips: PanelChip[] = [];
  if (props.minutes !== null) chips.push({ label: props.minutes });
  chips.push({ label: "Game script: blowouts cut starters' minutes", href: playerHref(game.game_id, props.playerId, { stat, side, script: "blowout" }) });
  if (props.pPlay !== null && props.pPlay < 0.97) chips.push({ label: `${pct(props.pPlay)} chance to play` });
  const now = prop.now[side];
  const dots = dotsAt(game.game_id, props.playerId, prop.line, now, side, stat);
  const by = Object.fromEntries(SCRIPTS.map((s) => [s, prop.script[s][side]])) as Record<ScriptName, { p: number; change: number }>;
  const what = `${STAT_LABEL[stat]} ${side} ${lineText(prop.line)}`;
  const runStates = cardRunStates(prop, side);
  return (
    <section class="panel pc-prop" aria-label={what}>
      <div class="pc-prop-head">
        <h2 class="pc-prop-title">{what}</h2>
        <span class="pc-now">
          <ChanceTap
            text={chanceText(now)}
            ring={now}
            what={`Chance of the ${side} for ${what}`}
            range={usually(gp, stat)}
            sure={sureWords(gp?.model_p_source ?? "line_cal", gp?.extrapolated ?? false)}
            source={dots}
            analyst={analyst}
            modelLine={gp?.model_label ?? null}
            madeAt={game.made_at}
            chips={chips}
            detail={{ unit: STAT_SHORT[stat], statWord: STAT_SWING_WORD[stat] ?? stat, q10: b?.q10 ?? null, q25: b?.q25 ?? null, q50: b?.q50 ?? null, q75: b?.q75 ?? null, q90: b?.q90 ?? null, mean: gp?.forecast_mean ?? null, sd: gp?.forecast_sd ?? null }}
          />
          <InfoTap what={what} fields={infoFor(gp, game.made_at, null, "calibrated")} />
        </span>
      </div>
      <MadeLine stamp={gp?.forecast_stamp} />
      {props.picker}
      <p class="pc-sub small muted">tonight's chance</p>
      <ScriptBars
        now={now}
        byScript={by}
        analyst={analyst}
        highlight={props.highlight}
        rule={(s) => `${SCRIPT_NAME[s]}: ${scriptWords(s, game, shared)}; tonight ${pct(scriptPrior(s, game, shared))}`}
      />
      {isBoundPct(chanceText(now)) ? (
        <p class="small leg-bound" role="note">
          {boundReason()}
        </p>
      ) : (
        <PropRun gameId={game.game_id} playerId={props.playerId} stat={stat} states={runStates} />
      )}
    </section>
  );
}

/**
 * A prop with no script view. `why` says what stopped it: no combo file, or the book's line is outside the checked rung range or not a
 * half line (then NO chance is shown, only the labelled bands), or the combo grid's number at this line does not match the page's (then
 * the page's own chance is shown, as on the Props row, without script bars). Never a fall back to another line.
 */
function FallbackBlock(props: { gameId: string; playerId: number; stat: Stat; gp: PropView; side: Side; why: Skipped["why"] | "no_combo"; picker?: ComponentChildren }) {
  const { stat, gp, side, why } = props;
  const reference = gp.line_source === "reference";
  // no chance without a checked source: a model-only number is never shown (Devin, 2026-11-30)
  const noChance = reference || !hasChecked(gp) || why === "outside_cal_k" || why === "not_half_line";
  const p = side === "over" ? gp.model_p_over : gp.model_p_under;
  const what = reference ? STAT_LABEL[stat] : `${STAT_LABEL[stat]} ${side} ${lineText(gp.line)}`;
  const b = bandsFromQ(gp.taus.length === 19 ? gp.q : null);
  const bands = bandLines({ unit: STAT_SHORT[stat], statWord: STAT_SWING_WORD[stat] ?? stat, q10: b?.q10 ?? null, q25: b?.q25 ?? null, q50: b?.q50 ?? null, q75: b?.q75 ?? null, q90: b?.q90 ?? null, mean: gp.forecast_mean, sd: gp.forecast_sd ?? null });
  const dots = noChance ? null : dotsAt(props.gameId, props.playerId, gp.line, p, side, stat);
  return (
    <section class="panel pc-prop" aria-label={what}>
      <div class="pc-prop-head">
        <h2 class="pc-prop-title">{what}</h2>
        {noChance ? null : (
          <span class="pc-now">
            <ChanceTap
              text={pctBounded(p)}
              ring={p}
              what={`Chance of the ${side} for ${what}`}
              range={usually(gp, stat)}
              sure={sureWords(gp.model_p_source, gp.extrapolated)}
              source={dots}
              detail={{ unit: STAT_SHORT[stat], statWord: STAT_SWING_WORD[stat] ?? stat, q10: b?.q10 ?? null, q25: b?.q25 ?? null, q50: b?.q50 ?? null, q75: b?.q75 ?? null, q90: b?.q90 ?? null, mean: gp.forecast_mean, sd: gp.forecast_sd ?? null }}
            />
            <InfoTap what={what} fields={infoFor(gp, null, null, statusOfSource(gp.model_p_source))} />
          </span>
        )}
      </div>
      {noChance ? null : <MadeLine stamp={gp.forecast_stamp} />}
      {props.picker}
      {noChance && !reference ? null : (
        <p class="pc-sub small muted">
          {reference
            ? "No posted line tonight."
            : why === "no_combo"
              ? "tonight's chance. No script view: there is no combo file for this night."
              : "tonight's chance. No script view at this line: the script numbers are checked only at the combo file's main line."}
        </p>
      )}
      {noChance ? (
        <ul class="plain pc-bands">
          {bands.map((l) => (
            <li key={l.label}>
              <span class="pop-k">{l.label}</span> {l.value}
            </li>
          ))}
        </ul>
      ) : (
        isBoundPct(pctBounded(p)) ? (
          <p class="small leg-bound" role="note">
            {boundReason()}
          </p>
        ) : (
          <PropRun gameId={props.gameId} playerId={props.playerId} stat={stat} states={[{ key: "line", label: "At this line", line: gp.line, chance: p, side }]} />
        )
      )}
    </section>
  );
}

/** What a prop shows at a picked line: the checked chance (or none), the bands, and the dotplot only when its filled dots equal round(20 x the chance shown). */
export function altView(gp: PropView, stat: Stat, line: number, side: Side, gameId?: string, playerId?: number) {
  const r = altReading(gp, line);
  const what = `${STAT_LABEL[stat]} ${side} ${lineText(line)}`;
  const q = gp.taus.length === 19 ? gp.q : null;
  const b = bandsFromQ(q);
  const detail = { unit: STAT_SHORT[stat], statWord: STAT_SWING_WORD[stat] ?? stat, q10: b?.q10 ?? null, q25: b?.q25 ?? null, q50: b?.q50 ?? null, q75: b?.q75 ?? null, q90: b?.q90 ?? null, mean: gp.forecast_mean, sd: gp.forecast_sd ?? null };
  const over = r.over;
  const chance = over === null ? null : side === "over" ? over : 1 - over;
  const dots = dotsAt(gameId, playerId, line, chance, side, stat);
  return { r, what, b, detail, chance, dots };
}

/**
 * A prop read at a line other than the book's. The chance is the export's checked chance at that line (rung_cal) or nothing: a line
 * without one says so and shows only the labelled bands, never a model-only number. No script bars here: the script model is checked
 * at the book's line only, and a conditional ladder is not invented for other lines. The dots follow the chance on screen (U9).
 */
export function AltBlock(props: { gameId?: string; playerId?: number; stat: Stat; gp: PropView; line: number; side: Side; analyst: boolean; picker: ComponentChildren }) {
  const { stat, gp, line, side, analyst } = props;
  const { r, what, detail, chance, dots } = altView(gp, stat, line, side, props.gameId, props.playerId);
  return (
    <section class="panel pc-prop pc-alt" aria-label={what}>
      <div class="pc-prop-head">
        <h2 class="pc-prop-title">{what}</h2>
        {chance === null ? null : (
          <span class="pc-now">
            <ChanceTap
              text={chanceText(chance)}
              ring={chance}
              what={`Chance of the ${side} for ${what}`}
              range={usually(gp, stat)}
              sure="Calibrated using the book's main line: adjusted from how past chances like this came in, not checked at this line itself."
              source={dots}
              analyst={analyst}
              modelLine={gp.model_label || null}
              madeAt={madeAtOf(gp.forecast_stamp)}
              detail={detail}
            />
            <InfoTap what={what} fields={infoFor(gp, null, "calibrated using the book's main line (T494)", "calibrated")} />
          </span>
        )}
      </div>
      {chance === null ? null : <MadeLine stamp={gp.forecast_stamp} />}
      {props.picker}
      {chance === null ? (
        <>
          <p class="pc-sub small" role="status">
            <b>{NO_CHECKED}.</b> {r.why === null ? "" : ALT_WHY[r.why]}
          </p>
          <ul class="plain pc-bands">
            {bandLines(detail).map((l) => (
              <li key={l.label}>
                <span class="pop-k">{l.label}</span> {l.value}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p class="pc-sub small muted">
            {IF_HE_PLAYS} {NO_SCRIPT_AT_ALT}
          </p>
          {isBoundPct(chanceText(chance)) ? (
            <p class="small leg-bound" role="note">
              {boundReason()}
            </p>
          ) : props.gameId !== undefined && props.playerId !== undefined ? (
            <PropRun gameId={props.gameId} playerId={props.playerId} stat={stat} states={[{ key: "alt", label: "At this line", line, chance, side }]} />
          ) : null}
        </>
      )}
    </section>
  );
}

/** One prop with its own line picker; the line it reads is local to the prop and starts at the book's line (the page's behaviour before). */
function PropSlot(props: { gameId: string; playerId: number; name: string; gp: PropView | undefined; side: Side; analyst: boolean; open: boolean; base: (picker: ComponentChildren) => ComponentChildren }) {
  const { gp, side, analyst, open, name } = props;
  const [picked, setPicked] = useState<number | null>(null);
  const line = picked ?? gp?.line ?? 0;
  const picker =
    gp !== undefined && open && gp.line_source === "posted" ? <AltPicker focusKey={gp.stat} p={gp} line={line} onLine={setPicked} analyst={analyst} side={side} /> : undefined;
  if (gp !== undefined && picker !== undefined && picked !== null && Math.abs(picked - gp.line) > 1e-9) {
    return (
      <>
        <AltBlock gameId={props.gameId} playerId={props.playerId} stat={gp.stat} gp={gp} line={picked} side={side} analyst={analyst} picker={picker} />
        <PlusSlip gameId={props.gameId} playerId={props.playerId} p={gp} line={picked} name={name} />
        <RungAsksSlot gameId={props.gameId} playerId={props.playerId} stat={gp.stat} p={gp} />
        {open && !IS_ARTIFACT ? <ForecastInputs gameId={props.gameId} playerId={props.playerId} stat={gp.stat} level={3} collapsible /> : null}
      </>
    );
  }
  return (
    <>
      {props.base(picker)}
      {gp !== undefined && open ? <PlusSlip gameId={props.gameId} playerId={props.playerId} p={gp} name={name} side={side} /> : null}
      {gp !== undefined && picker !== undefined ? <RungAsksSlot gameId={props.gameId} playerId={props.playerId} stat={gp.stat} p={gp} /> : null}
      {gp !== undefined && open && !IS_ARTIFACT ? <ForecastInputs gameId={props.gameId} playerId={props.playerId} stat={gp.stat} level={3} collapsible /> : null}
    </>
  );
}

function SeasonPanel(props: { gameId: string; playerId: number; name: string }) {
  const [log, reload] = useLoad(() => api.seasonLog(props.gameId, props.playerId), [props.gameId, props.playerId]);
  return (
    <View state={log} reload={reload} what="his season" errorLevel={2}>
      {(l) => <SeasonTab name={props.name} games={l.games} />}
    </View>
  );
}

export function PlayerCardBody(props: { gd: GameDetail; combo: { game: ComboGame; shared: ComboShared; clock: string } | null; playerId: number; stat: string | null; side: Side; script: string | null }) {
  const { gd, combo, playerId } = props;
  const analyst = useMode() === "analyst";
  const [side, setSide] = useState<Side>(props.side);
  const [tab, setTab] = useState<"tonight" | "season">("tonight");
  const pv: PlayerView | undefined = gd.players.find((p) => p.player_id === playerId);
  const lens = useLens();
  // the one book line, labelled the same way on every screen that shows it: the book and the time of its quote (the export's book_main_line pairing)
  const bookNote = useMemo(() => {
    const ps = STATS.flatMap((s) => { const x = pv?.props[s]; return x !== undefined && x.line_source === "posted" && typeof x.price_book === "string" ? [x] : []; });
    const first = ps[0];
    if (first === undefined) return null;
    const books = [...new Set(ps.map((x) => x.price_book))];
    const latest = ps.map((x) => x.line_snapshot_utc).filter((x): x is string => typeof x === "string").sort().at(-1) ?? null;
    return books.length === 1 ? `Lines on this card: ${bookLineLabel(first.price_book, latest) ?? ""}.` : `Lines on this card: ${books.map((b) => bookLineLabel(b, null)).join(", ")}.`;
  }, [pv]);
  const team = pv ? (pv.side === "home" ? gd.home : gd.away) : null;
  // One line everywhere: each stat is read at the BOOK's posted line (the line the Props row shows), never the combo's own main line.
  const book = useMemo(() => {
    const out: BookLines = {};
    for (const st of STATS) {
      const gp = pv?.props[st];
      if (gp !== undefined && hasChecked(gp)) out[st] = { line: gp.line, shownP: gp.model_p_over };
    }
    return out;
  }, [pv]);
  const card = useMemo(() => (combo ? playerCard(combo.game, combo.shared, playerId, book) : null), [combo, playerId, book]);
  const name = pv?.name ?? card?.player.name ?? "Player";
  // the clock keeps moving (re-read every 30 s) so a card left open past tip closes; with no combo file the game page's own clock decides
  const clockNow = useServerClock(combo?.clock ?? gd.clock_utc);
  const clockMs = clockNow === null ? Number.NaN : instantMs(clockNow);
  const tipped = combo ? hasTipped(combo.game, clockNow ?? combo.clock) : !(clockMs < instantMs(gd.tip_utc));
  const covered = new Set<string>((card?.props ?? []).map((p) => p.stat));
  const pPlay = pv?.props.pts?.p_play ?? Object.values(pv?.props ?? {})[0]?.p_play ?? card?.player.p_play ?? null;
  const first = STATS.find((s) => s === props.stat);
  const rows = [...STATS].sort((a, b) => (a === first ? -1 : b === first ? 1 : 0));
  const st = pv?.role?.steadiness;
  const minutesText = st && st.avg_minutes !== null ? `${Math.round(st.avg_minutes).toString()} min lately (last ${st.n.toString()} games)` : null;
  const shared = combo?.shared;
  const sample = shared ? scriptSampleRange(shared, "blowout") : null;
  const restsText = sample ? `each shift fitted on ${sample[0].toLocaleString("en-US")}–${sample[1].toLocaleString("en-US")} player-games` : null;
  const showScripts = card !== null && card.props.length > 0 && !tipped;
  const anyFallback = pv ? STATS.some((s) => !covered.has(s) && pv.props[s] !== undefined) : false;
  return (
    <div class="stack pc">
      {tab === "tonight" && !tipped && (card?.props.length ?? 0) + (anyFallback ? 1 : 0) > 0 ? <h2 class="pc-q">{Q("card")}</h2> : null}
      {analyst ? (
        <p class="pc-desc">Every prop {name} has tonight, and how each chance changes if the game goes a certain way. Tap a chance for its range.</p>
      ) : (
        <details class="explain page-about pc-desc">
          <summary>About this screen</summary>
          <p>Every prop {name} has tonight, and how each chance changes if the game goes a certain way. Tap a chance for its range.</p>
        </details>
      )}
      <header class="pc-head panel">
        <Avatar name={name} team={team?.abbr ?? null} playerId={playerId} size="lg" remote />
        <div class="pc-who">
          <h1 class="pc-name">{name}</h1>
          <p class="pc-meta">
            {team ? <TeamTag abbr={team.abbr} /> : null}
            <span class="muted"> {team?.abbr === gd.home.abbr ? `vs ${gd.away.abbr}` : `at ${gd.home.abbr}`} · {tipTime(gd.tip_utc)} · {longDate(gd.date).replace(/, \d{4}$/, "")}</span>
          </p>
          {tab === "season" ? null : (
            <p class="pc-play">
              {pPlay !== null ? (
                <>
                  <b class="num">{pct(pPlay)}</b> chance to play
                </>
              ) : (
                <>Chance to play: not recorded</>
              )}
              {card?.player.starter ? <span class="muted"> · expected starter</span> : null}
              <span class="muted small"> · minutes are not forecast yet</span>
            </p>
          )}
        </div>
      </header>
      <div class="seg pc-tabs" role="group" aria-label="Tonight or his season">
        {(["tonight", "season"] as const).map((t) => (
          <button key={t} type="button" class="seg-btn" aria-pressed={tab === t} onClick={() => { setTab(t); }}>
            {t === "tonight" ? "Tonight" : "His season"}
          </button>
        ))}
      </div>
      {tab === "season" ? <SeasonPanel gameId={gd.game_id} playerId={playerId} name={name} /> : null}
      {tab === "tonight" && card !== null && card.props.length + (anyFallback ? 1 : 0) > 0 ? (
        <div class="seg pc-side" role="group" aria-label="Over or under">
          {(["over", "under"] as const).map((s) => (
            <button key={s} type="button" class="seg-btn" aria-pressed={side === s} onClick={() => { setSide(s); }}>
              {s === "over" ? "Over" : "Under"}
            </button>
          ))}
        </div>
      ) : null}
      {tab === "tonight" && !tipped && pv && STATS.some((s) => rungMap(pv.props[s] ?? NONE).size > 0) ? <p class="small muted pc-altnote">{ALT_LABEL}</p> : null}
      {tab === "tonight" && lens === "market" && !tipped && bookNote !== null ? <p class="small muted pc-booknote">{bookNote}</p> : null}
      {tab === "tonight" && tipped ? <p class="panel small" role="status">{closedSentence(`${gd.away.abbr} at ${gd.home.abbr}`)}</p> : null}
      {tab === "tonight" && combo === null ? <p class="panel small" role="status">There is no combo file for this night, so there is no script view. Each line shows its chance from the game page.</p> : null}
      {tab === "tonight" && showScripts ? (
        <EarlyNote
          analyst={analyst}
          rests={restsText}
          what="the four script chances"
          info={{ model: "combo script model", madeAt: combo?.game.made_at ?? null, rests: restsText, status: "exploratory" }}
        />
      ) : null}
      {(tab === "tonight" ? rows : []).map((stat) => {
        const cp = card?.props.find((p) => p.stat === stat);
        const gp = pv?.props[stat];
        const open = !tipped;
        if (cp && combo && !tipped) {
          const g = combo.game;
          return <PropSlot key={stat} gameId={gd.game_id} playerId={playerId} name={name} gp={gp} side={side} analyst={analyst} open={open} base={(picker) => <PropBlock stat={stat} prop={cp} side={side} game={g} shared={combo.shared} gp={gp} analyst={analyst} highlight={props.script} playerId={playerId} minutes={minutesText} pPlay={pPlay} picker={picker} />} />;
        }
        if (!cp && gp && !tipped) {
          const why = combo === null ? "no_combo" : (card?.skipped.find((k) => k.stat === stat)?.why ?? "no_grid");
          return <PropSlot key={stat} gameId={gd.game_id} playerId={playerId} name={name} gp={gp} side={side} analyst={analyst} open={open} base={(picker) => <FallbackBlock gameId={gd.game_id} playerId={playerId} stat={stat} gp={gp} side={side} why={why} picker={picker} />} />;
        }
        return null;
      })}
      {tab === "tonight" && pv && !card?.props.length && !STATS.some((s) => pv.props[s]) ? (
        <p class="panel small muted">No line for {name} tonight.</p>
      ) : null}
      <p class="small row wrap pc-links">
        <a href={gameHref(gd.game_id)}>The game page</a>
        {STATS.find((s) => pv?.props[s]) ? (
          <a href={legHref(gd.game_id, playerId, (STATS.find((s) => pv?.props[s]) ?? "pts"))}>Line detail</a>
        ) : null}
      </p>
    </div>
  );
}

export function PlayerCard(props: { gameId: string; playerId: number; stat: string | null; side: Side; script: string | null; onStale: (s: boolean) => void }) {
  const [state, reload] = useLoad(async () => {
    const gd = await api.game(props.gameId);
    const co = await api.combo(gd.data.date).catch(() => null);
    return { data: { gd: gd.data, co: co?.data ?? null }, fromCache: gd.fromCache };
  }, [props.gameId]);
  return (
    <View state={state} reload={reload} onStale={props.onStale} what="this player">
      {({ gd, co }) => {
        if (!gd.players.some((p) => p.player_id === props.playerId) && !(co?.kind === "ok" && co.data.combo.games.some((g) => g.players.some((p) => p.player_id === props.playerId)))) {
          return (
            <StateBlock kind="empty" title="That player is not in this game">
              Nothing is shown in their place.
            </StateBlock>
          );
        }
        const env = co?.kind === "ok" ? co.data : null;
        const cg = env?.combo.games.find((g) => g.game_id === gd.game_id) ?? null;
        const combo = env && cg ? { game: cg, shared: env.combo.shared, clock: env.clock_utc } : null;
        return <PlayerCardBody gd={gd} combo={combo} playerId={props.playerId} stat={props.stat} side={props.side} script={props.script} />;
      }}
    </View>
  );
}
