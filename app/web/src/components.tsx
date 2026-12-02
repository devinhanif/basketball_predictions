import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { LoadState } from "./useLoad";
import { num, pct } from "./format";
import { clearLedger, lastWeek, recordOf, streak, type Settled } from "./ledger";
import { MIN_LEGS } from "./stats";
import { colorsClash, teamColor } from "./teams";
import type { PSource, PropView, Team, WinProbability } from "./types";
import { STAT_LABEL } from "./types";
import { stampShort } from "./time";
import { failureFromMessage, reasonOf, technicalOf, type ApiFailure } from "./errors";
import { ProblemPanel } from "./Problem";
import { Skeleton } from "./ui/Skeleton";
import { Icon } from "./icons";
import { effectiveDark, setPref, usePrefs } from "./prefs";
import { FOOTER_DISCLOSURE } from "./config";
import { lineMarkLabel, sourceWord, winSentence } from "./words";
import { plainModel, plainModelSentence } from "./plain";

/**
 * The honesty label beside a prop chance, only for the exception: "model only" where no calibrated number exists. A calibrated
 * chance is the normal case and wears nothing (the "i" and the tap-for-range say so on request).
 */
export function CalTag({ source }: { source: PSource }) {
  if (source !== "model") return null;
  return (
    <span class="cal-tag model" data-p-source={source}>
      {sourceWord(source)}
    </span>
  );
}

/* ------------------------------------------------------------------ shell pieces shared by pages */
export function ThemeToggle() {
  const { theme } = usePrefs();
  const dark = effectiveDark(theme);
  return (
    <button
      type="button"
      class="icon-btn theme-btn"
      aria-label={dark ? "Switch to the light theme" : "Switch to the dark theme"}
      onClick={() => {
        setPref("theme", dark ? "light" : "dark");
      }}
    >
      <Icon name={dark ? "sun" : "moon"} />
      <span class="icon-btn-text">{dark ? "Light" : "Dark"}</span>
    </button>
  );
}

/** Simple (plain cards) or Analyst (the Leg-page depth inline). A per-device preference. */
export function ModeToggle() {
  const { mode } = usePrefs();
  return (
    <div class="seg" role="group" aria-label="Detail level">
      {(["simple", "analyst"] as const).map((m) => (
        <button
          key={m}
          type="button"
          class="seg-btn"
          aria-pressed={mode === m}
          onClick={() => {
            setPref("mode", m);
          }}
        >
          {m === "simple" ? "Simple" : "Analyst"}
        </button>
      ))}
    </div>
  );
}

/** Auto (follow the phone), Light or Dark. A per-device preference, stored as ph.theme. */
export function ThemePicker() {
  const { theme } = usePrefs();
  return (
    <div class="seg" role="group" aria-label="Theme">
      {(
        [
          ["system", "Auto"],
          ["light", "Light"],
          ["dark", "Dark"],
        ] as const
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          class="seg-btn"
          aria-pressed={theme === v}
          onClick={() => {
            setPref("theme", v);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Footer() {
  return (
    <footer class="footer">
      <div class="footer-in">
        <p>
          <strong>Analysis only, not advice.</strong> We do not take bets or sell picks. 21+ (US). If gambling is a
          problem, call <strong class="nowrap">1-800-GAMBLER</strong>.
        </p>
        <p>Our forecasts can be wrong. A forecast is a chance, not a promise. Past results do not predict what comes next.</p>
        <p>{FOOTER_DISCLOSURE}</p>
        <p class="small muted">Player photos: NBA</p>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ load states */
export function Loading(props: { what?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSlow(true);
    }, 3000);
    return () => {
      window.clearTimeout(t);
    };
  }, []);
  return (
    <div class="stack" aria-busy="true" aria-live="polite">
      <p class={`loading-note small${slow ? " slow" : " muted"}`} role="status">
        {slow
          ? "Still loading. The server was idle and is waking up; the first load after a pause can take up to 15 seconds. Nothing is wrong."
          : `Loading ${props.what ?? "the forecasts"} from the nightly export...`}
      </p>
      <Skeleton lines={2} />
    </div>
  );
}

/**
 * The failure screen for a load: the registry's words for the failure's code, a refusal's own reason, the code and
 * the server's reference id, Try again, and a way home. `failure` is the typed result; screens that only kept the old
 * message string get it read back from the message.
 */
export function ErrorPanel(props: { message: string; retry: () => void; failure?: ApiFailure; level?: 1 | 2 }) {
  const f = props.failure ?? failureFromMessage(props.message);
  return (
    <ProblemPanel
      code={f.code}
      reason={reasonOf(f)}
      requestId={f.requestId}
      detail={technicalOf(f)}
      retry={f.status === 404 ? null : props.retry}
      level={props.level}
      note={import.meta.env.DEV && f.status === null ? "Development build: start the API with uv run uvicorn parlayhitters_api.main:app --app-dir src in app/api." : null}
    />
  );
}

/** A small "what does this mean?" line. Closed by default; the main text never needs it. */
export function Explain(props: { children: ComponentChildren; label?: string }) {
  return (
    <details class="explain">
      <summary>{props.label ?? "What does this mean?"}</summary>
      <div class="explain-body">{props.children}</div>
    </details>
  );
}

/**
 * Where the forecasts on a page came from, said once in plain words, with the exact stored wording one tap away.
 * `items` is every (source, verbatim label) on the page; repeats are folded.
 */
export function ModelNote(props: { items: readonly { source: string; label: string }[] }) {
  const bySource = new Map<string, string>();
  for (const i of props.items) if (!bySource.has(i.source)) bySource.set(i.source, i.label);
  const sources = [...bySource.keys()];
  const [first, ...rest] = sources;
  if (first === undefined) return null;
  // Two stored sources can read the same in plain words (stale and missing fall back to one model): say each once.
  const firstWords = plainModel(first);
  const restWords = [...new Set(rest.map(plainModel))].filter((w) => w !== firstWords);
  const sentence =
    restWords.length === 0
      ? plainModelSentence(first)
      : `Forecasts come from ${firstWords}; for some players, from ${restWords.join(" and ")}.`;
  return (
    <div class="model-note">
      <p class="small muted">{sentence}</p>
      <Explain label="Show the exact details">
        <ul class="plain small">
          {[...bySource.values()].map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Explain>
    </div>
  );
}

/** Abbreviation with its team swatch. */
export function TeamTag(props: { abbr: string; big?: boolean }) {
  return (
    <span class={`team${props.big ? " big" : ""}`}>
      <i class="swatch" style={{ background: teamColor(props.abbr) }} aria-hidden="true" />
      {props.abbr}
    </span>
  );
}

export function View<T>(props: {
  state: LoadState<T>;
  reload: () => void;
  /** What is loading, for the skeleton note ("tonight's games"). */
  what?: string;
  onStale?: (stale: boolean) => void;
  /** Heading level of a failure panel: 2 when the page already has its own h1 above this view. */
  errorLevel?: 1 | 2;
  children: (data: T) => ComponentChildren;
}) {
  const { state, onStale } = props;
  const stale = state.status === "ready" && state.fromCache;
  useEffect(() => {
    onStale?.(stale);
  }, [stale, onStale]);
  if (state.status === "loading") return <Loading what={props.what} />;
  if (state.status === "error") return <ErrorPanel message={state.message} failure={state.failure} retry={props.reload} level={props.errorLevel} />;
  return <>{props.children(state.data)}</>;
}

/* ------------------------------------------------------------------ win probability */
/** The win bar in the two teams' colours. The labels are written on the page ground, never on a team colour, so their contrast does not depend on it. */
function WpBar(props: { homeP: number; home: Team; away: Team; label?: string }) {
  const { home, away, homeP } = props;
  const clash = colorsClash(home.abbr, away.abbr);
  return (
    <div class="wp-bar" role="img" aria-label={`${props.label ?? "Our model"}: ${away.abbr} ${pct(1 - homeP)}, ${home.abbr} ${pct(homeP)}`}>
      <i class="wp-away" style={{ flexGrow: 1 - homeP, backgroundColor: teamColor(away.abbr) }} />
      <i class={`wp-home${clash ? " hatch" : ""}`} style={{ flexGrow: homeP, backgroundColor: teamColor(home.abbr) }} />
    </div>
  );
}

/** A win bar with its two ends, for the compact game row. */
export function WinBar(props: { wp: WinProbability; home: Team; away: Team }) {
  const homeP = props.wp.model_home;
  if (homeP === null) return null;
  return (
    <span class="wb">
      <span class="wb-end num">
        {props.away.abbr} {pct(1 - homeP)}
      </span>
      <WpBar homeP={homeP} home={props.home} away={props.away} />
      <span class="wb-end num">
        {pct(homeP)} {props.home.abbr}
      </span>
    </span>
  );
}

function WpRow(props: { label: string; kind: "model" | "book"; homeP: number; home: Team; away: Team }) {
  const { home, away, homeP } = props;
  return (
    <div class={`wp-row ${props.kind}`}>
      <div class="wp-head">
        <span class="wp-lab">{props.label}</span>
        <span class="wp-say">{winSentence(homeP, home.name, away.name)}</span>
      </div>
      <WpBar homeP={homeP} home={home} away={away} label={props.label} />
      <div class="wp-ends num">
        <span>
          {away.abbr} {pct(1 - homeP)}
        </span>
        <span>
          {pct(homeP)} {home.abbr}
        </span>
      </div>
    </div>
  );
}

/** `showBook` false (the Learn and Explore lenses) leaves the sportsbook bar out: no market number on that screen. */
export function WinBars(props: { wp: WinProbability; home: Team; away: Team; showBook?: boolean }) {
  const { wp, home, away } = props;
  if (wp.model_home === null) return <p class="muted small">We have no forecast for this game.</p>;
  return (
    <div class="wp">
      <WpRow kind="model" label="Our model" homeP={wp.model_home} home={home} away={away} />
      {wp.market_home !== null && props.showBook !== false ? (
        <>
          <WpRow kind="book" label="Sportsbook odds" homeP={wp.market_home} home={home} away={away} />
          <p class="wp-src small muted num">
            {wp.market_name}
            {wp.market_snapshot_utc === null ? "" : `, as of ${stampShort(wp.market_snapshot_utc)}`}
          </p>
        </>
      ) : null}
    </div>
  );
}

/** Said in the open under every win bar, in both looks: the game model's number has not been tested against results. */
export const WIN_CAVEAT = "Our game model's number is not checked against results.";

/** The sentence, once per screen, in the open: put it above the list of win bars (the folded legend below keeps its explanation). */
export function WinCaveat() {
  return <p class="small muted win-caveat">{WIN_CAVEAT}</p>;
}

/** `caveat` false where the screen shows the sentence itself, once, above its bars (Teams, Tonight). */
export function WinLegend(props: { showBook?: boolean; marketName?: string; caveat?: boolean }) {
  if (props.showBook === false) {
    return (
      <>
        {props.caveat === false ? null : <WinCaveat />}
        <Explain>
          <p>
            The bar splits 100% between the two teams. <strong>Our model</strong> is our own forecast, made before the game using only what
            was known then.
          </p>
        </Explain>
      </>
    );
  }
  return (
    <>
      {props.caveat === false ? null : <WinCaveat />}
      <Explain>
        <p>
          Each bar splits 100% between the two teams. <strong>Our model</strong> is our own forecast, made before the game using only what was
          known then. <strong>Sportsbook odds</strong> are the moneyline price as stored before tip ({props.marketName ?? "the sportsbooks' moneyline"}), with
          the books' built-in margin taken out so the two sides add up to 100%.
        </p>
        <p>If the two bars match, the market and our model see the game the same way. If they differ, we disagree.</p>
      </Explain>
    </>
  );
}

/* ------------------------------------------------------------------ distribution bar */
export function DistBar(props: { player: string; prop: PropView; actual?: number | undefined }) {
  const { prop, actual } = props;
  const q = prop.q;
  const q05 = q[0] ?? 0;
  const q25 = q[4] ?? q05;
  const q50 = q[9] ?? q25;
  const q75 = q[14] ?? q50;
  const q95 = q[18] ?? q75;
  const vals = [q05, q95, prop.line, ...(actual === undefined ? [] : [actual])];
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const span = Math.max(hi - lo, 1);
  lo -= span * 0.06;
  hi += span * 0.06;
  const W = 320;
  const x = (v: number): number => 10 + ((v - lo) / (hi - lo)) * (W - 20);
  const label = `Likely range for ${props.player}, ${STAT_LABEL[prop.stat]}: about half of nights between ${num(q25)} and ${num(q75)}, nine nights in ten between ${num(q05)} and ${num(q95)}, typical night ${num(q50)}; ${lineMarkLabel(prop.line_source)} ${prop.line.toString()}${actual === undefined ? "" : `; final number ${actual.toString()}`}`;
  return (
    <svg class="dist" viewBox={`0 0 ${W.toString()} ${actual === undefined ? "58" : "70"}`} role="img" aria-label={label}>
      <line class="axis" x1="10" x2={W - 10} y1="40" y2="40" />
      <rect class="band" x={x(q05)} y="30" width={Math.max(x(q95) - x(q05), 1)} height="20" />
      <rect class="iqr" x={x(q25)} y="26" width={Math.max(x(q75) - x(q25), 1)} height="28" />
      <line class="med" x1={x(q50)} x2={x(q50)} y1="26" y2="54" />
      <line class="lineMark" x1={x(prop.line)} x2={x(prop.line)} y1="14" y2="58" />
      <text class="lineText" x={x(prop.line)} y="10" text-anchor={x(prop.line) < 80 ? "start" : x(prop.line) > W - 80 ? "end" : "middle"}>
        {lineMarkLabel(prop.line_source)} {prop.line}
      </text>
      {actual !== undefined ? (
        <g>
          <polygon class="actual" points={`${x(actual).toString()},20 ${(x(actual) + 6).toString()},27 ${x(actual).toString()},34 ${(x(actual) - 6).toString()},27`} />
          <text x={x(actual)} y="68" text-anchor="middle" class="actualText">
            finished {actual}
          </text>
        </g>
      ) : null}
    </svg>
  );
}

export function DistLegend(props: { reference?: boolean }) {
  return (
    <Explain label="How do I read these bars?">
      <p>
        Each bar is our forecast for one player's night. The dark bar is where about half of his nights land. The light
        band stretches to cover nine nights in ten. The short tick inside the dark bar is the typical night. The tall line
        that reaches above and below the bar marks{" "}
        {props.reference
          ? "the line: where no sportsbook line was usable it is a reference line at the middle of our own forecast, not a number any book set."
          : "the line, the number the sportsbook set."}
      </p>
      <p>
        A bar that sits mostly to the right of the line says "over". The wider the bar, the less sure we are. These
        forecasts assume the player suits up.
      </p>
    </Explain>
  );
}

/* ------------------------------------------------------------------ record board */
export function RecordBoard(props: { settled: Settled[]; loading: boolean; picks: number; now?: Date; compact?: boolean }) {
  const all = recordOf(props.settled);
  const week = recordOf(lastWeek(props.settled, props.now));
  const weekN = week.wins + week.losses;
  const allN = all.wins + all.losses;
  const shown = weekN > 0 ? week : all;
  const run = streak(props.settled);
  if (allN === 0) {
    return (
      <div class={`board${props.compact ? " compact" : ""}`}>
        <p class="board-line">{props.loading ? "Grading your picks..." : "No graded picks yet."}</p>
        <p class="muted small">
          {props.picks === 0
            ? "Make a few picks and your record shows up here."
            : "Your picks will be graded as soon as the results load."}
        </p>
      </div>
    );
  }
  return (
    <div class={`board${props.compact ? " compact" : ""}`}>
      <p class="board-line">
        You're{" "}
        <span class="rec num">
          {shown.wins}-{shown.losses}
        </span>{" "}
        {weekN > 0 ? "this week" : "so far"}
      </p>
      <div class="board-facts num">
        {run ? (
          <span class={`streak ${run.kind}`}>
            {run.count} {run.kind === "win" ? (run.count === 1 ? "hit" : "hits") : run.count === 1 ? "miss" : "misses"} in a row
          </span>
        ) : null}
        {weekN > 0 ? (
          <span>
            All time {all.wins}-{all.losses}
          </span>
        ) : null}
        <span>{pct(all.wins / allN)} right</span>
      </div>
      {allN < MIN_LEGS && !props.compact ? (
        <p class="muted small">Only {allN} graded so far, so luck is doing most of the work. It takes {MIN_LEGS} or more to say anything.</p>
      ) : null}
    </div>
  );
}

/** Clears every saved pick on this device. Asks once first. */
export function ResetPicks(props: { onReset: () => void }) {
  const [confirm, setConfirm] = useState(false);
  if (confirm) {
    return (
      <span class="row">
        <button
          type="button"
          class="btn primary"
          onClick={() => {
            clearLedger();
            setConfirm(false);
            props.onReset();
          }}
        >
          Yes, wipe my picks
        </button>
        <button
          type="button"
          class="btn"
          onClick={() => {
            setConfirm(false);
          }}
        >
          Keep them
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      class="btn"
      onClick={() => {
        setConfirm(true);
      }}
    >
      Reset my picks
    </button>
  );
}
