// PLAY 20 NIGHTS on the slip's combined-chance panel (DECISIONS 2026-11-30 14:40; UX playbook U6, U9, U10, U11). Each frame is one made-up
// night from the same copula and marginals as the number above (combo/nights.ts). Hard switches, 400 ms a frame, Pause / Step / Restart,
// stops at 20; no sound, no celebration: a hit night is a check mark and nothing louder. With prefers-reduced-motion it is a static grid
// of the 20 nights. The exact joint chance stays on the screen the whole time.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { pct, chanceText } from "../format";
import { useMode } from "../prefs";
import { evaluateCombo } from "./engine";
import { NIGHTS, playReducer, seedOf, slipSim, twentyNights, type Night, type PlayAction, type PlayState } from "./nights";
import { legKey, legWords } from "./Bits";
import type { ComboGame, ComboShared, PlayerLeg } from "./types";

export const FRAME_MS = 400;
const MARK = { hit: "✓", miss: "✗" } as const;

/** True when the device asks for less motion (re-read when the setting changes). */
export function useReducedMotion(): boolean {
  const query = (): MediaQueryList | null => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null);
  const [r, setR] = useState<boolean>(() => query()?.matches ?? false);
  useEffect(() => {
    const q = query();
    if (q === null) return;
    const on = (): void => {
      setR(q.matches);
    };
    q.addEventListener("change", on);
    return () => {
      q.removeEventListener("change", on);
    };
  }, []);
  return r;
}

/** Why Play is off, or null when the slip has a joint chance to play. */
export function playBlocked(legs: readonly PlayerLeg[], script: string, pJoint: number | null): string | null {
  if (legs.length === 0) return "Add a leg to play nights.";
  if (script !== "") return "Play 20 nights uses the chances as they stand: clear the game-script choice first.";
  if (pJoint === null || !(pJoint > 0)) return "This slip has no computable joint chance, so there is nothing to play.";
  return null;
}

function hitCount(nights: readonly Night[], upTo: number): number {
  return nights.slice(0, upTo).filter((n) => n.all).length;
}

function LegRow(props: { label: string; hit: boolean }) {
  return (
    <li class="pn-leg">
      <span class="pn-mark" aria-hidden="true">
        {props.hit ? MARK.hit : MARK.miss}
      </span>
      <span class="pn-label">{props.label}</span>
      <span class="sr-only">{props.hit ? " hit" : " missed"}</span>
    </li>
  );
}

function Grid(props: { nights: readonly Night[] }) {
  return (
    <ol class="pn-grid" aria-label="The 20 nights, one cell each">
      {props.nights.map((n, i) => (
        <li key={i} class="pn-cell">
          <span class="pn-cell-n num">{(i + 1).toString()}</span>
          <span class="pn-cell-legs" aria-hidden="true">
            {n.hits.map((h) => (h ? MARK.hit : MARK.miss)).join(" ")}
          </span>
          <span class="pn-cell-all">
            {n.all ? MARK.hit : MARK.miss}
            <span class="sr-only">{n.all ? " all legs hit" : " not every leg hit"}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function PlayNights(props: {
  legs: readonly PlayerLeg[];
  gamesById: Readonly<Record<string, ComboGame>>;
  shared: ComboShared;
  script: string;
  /** the joint chance on screen and the unrelated one beside it: both from the engine's result */
  pJoint: number | null;
  pIndependent: number | null;
  /** tests only: force the reduced-motion layout */
  reduced?: boolean;
  /** tests only: start with the panel open */
  startOpen?: boolean;
}) {
  const analyst = useMode() === "analyst";
  const sysReduced = useReducedMotion();
  const reduced = props.reduced ?? sysReduced;
  const blocked = playBlocked(props.legs, props.script, props.pJoint);
  const key = props.legs.map(legKey).join("~");
  const seed = useMemo(() => seedOf([...props.legs.map(legKey)].sort().join("~")), [key]);
  const nights = useMemo<Night[] | null>(() => {
    if (blocked !== null || props.pJoint === null) return null;
    try {
      return twentyNights(slipSim(props.legs, props.gamesById, props.shared), props.legs.length, props.pJoint, seed);
    } catch {
      return null;
    }
  }, [key, props.pJoint, blocked, seed]);
  const [st, setSt] = useState<PlayState>({ shown: 0, playing: false });
  const [open, setOpen] = useState(props.startOpen ?? false);
  const box = useRef<HTMLElement>(null);
  const wasOpen = useRef(props.startOpen ?? false);
  // opening the panel replaces the button that was pressed: focus goes into the panel (the Pause button, or the panel itself when it is a
  // static grid), never to the page body
  useEffect(() => {
    if (open && !wasOpen.current) {
      const b = box.current;
      (b?.querySelector<HTMLButtonElement>("[data-pn=toggle]") ?? b)?.focus();
    }
    wasOpen.current = open;
  }, [open]);
  // Escape pauses from anywhere while the nights are playing, not only when focus is inside the panel
  useEffect(() => {
    if (!st.playing) return;
    const on = (e: KeyboardEvent): void => {
      if (e.key === "Escape") dispatch("pause");
    };
    document.addEventListener("keydown", on);
    return () => {
      document.removeEventListener("keydown", on);
    };
  }, [st.playing]);
  const dispatch = (a: PlayAction): void => {
    setSt((s) => playReducer(s, a));
  };
  // a different slip starts over
  useEffect(() => {
    setSt({ shown: 0, playing: false });
    setOpen(props.startOpen ?? false);
  }, [key, props.pJoint]);
  useEffect(() => {
    if (!st.playing) return;
    const t = setInterval(() => {
      dispatch("tick");
    }, FRAME_MS);
    return () => {
      clearInterval(t);
    };
  }, [st.playing]);

  const words = props.legs.map((l) => {
    const g = props.gamesById[l.game_id];
    return g === undefined ? l.stat : legWords(l, g);
  });
  const shown = reduced ? NIGHTS : st.shown;
  const total = nights === null ? 0 : nights.length;
  const k = nights === null ? 0 : hitCount(nights, shown);
  const now = nights !== null && st.shown > 0 ? nights[st.shown - 1] : undefined;
  const reason = blocked ?? (nights === null ? "These legs could not be simulated." : null);

  if (!open) {
    return (
      <div class="pn pn-closed">
        <button
          type="button"
          class="btn pn-open"
          disabled={reason !== null}
          aria-describedby={reason === null ? undefined : "pn-why"}
          onClick={() => {
            setOpen(true);
            if (!reduced) dispatch("restart");
          }}
        >
          Play 20 nights
        </button>
        {reason === null ? null : (
          <span id="pn-why" class="small muted" role="note">
            {" "}
            {reason}
          </span>
        )}
      </div>
    );
  }
  if (nights === null) return null;
  return (
    <section
      class="pn"
      ref={box}
      tabIndex={-1}
      aria-label="Play 20 nights"
      onKeyDown={(e) => {
        if (reduced) return;
        const onButton = (e.target as HTMLElement).tagName === "BUTTON";
        if (e.key === "ArrowRight") {
          e.preventDefault();
          dispatch("step");
        } else if (e.key === " " && !onButton) {
          e.preventDefault();
          dispatch("toggle");
        }
      }}
    >
      <h4 class="pn-h">{reduced ? "20 made-up nights" : "Play 20 nights"}</h4>
      <p class="pn-exact small">
        Together: <b class="num">{props.pJoint === null ? "" : pct(props.pJoint)}</b>
        {props.legs.length > 1 && props.pIndependent !== null ? (
          <>
            {" "}
            vs <span class="num">{pct(props.pIndependent)}</span> if unrelated
          </>
        ) : null}
        . This is the number the nights below show.
      </p>
      {reduced ? (
        <Grid nights={nights} />
      ) : (
        <>
          <div class="pn-frame" aria-label={`Night ${st.shown.toString()} of ${total.toString()}`}>
            <p class="pn-night num">
              Night {st.shown.toString()} of {total.toString()}
            </p>
            <ul class="plain pn-legs">
              {props.legs.map((l, i) => (
                <LegRow key={legKey(l)} label={words[i] ?? ""} hit={now?.hits[i] ?? false} />
              ))}
            </ul>
            <p class="pn-slip">
              <span class="pn-mark" aria-hidden="true">
                {now?.all ? MARK.hit : MARK.miss}
              </span>{" "}
              {now?.all ? "Every leg hit" : "Not every leg hit"}
            </p>
          </div>
          <div class="pn-ctl" role="group" aria-label="Play controls">
            <button
              type="button"
              class="btn pn-btn"
              data-pn="toggle"
              aria-keyshortcuts="Space"
              onClick={() => {
                dispatch("toggle");
              }}
            >
              {st.playing ? "Pause" : st.shown >= NIGHTS ? "Play again" : "Play"}
            </button>
            <button
              type="button"
              class="btn pn-btn"
              aria-keyshortcuts="ArrowRight"
              disabled={st.shown >= NIGHTS}
              onClick={() => {
                dispatch("step");
              }}
            >
              Step
            </button>
            <button
              type="button"
              class="btn pn-btn"
              onClick={() => {
                dispatch("restart");
              }}
            >
              Restart
            </button>
          </div>
          <ol class="pn-strip" aria-hidden="true">
            {nights.map((n, i) => (
              <li key={i} class={`pn-dot${i < st.shown ? " seen" : ""}`}>
                {i < st.shown ? (n.all ? MARK.hit : MARK.miss) : "·"}
              </li>
            ))}
          </ol>
        </>
      )}
      <p class="pn-count num">
        All legs hit in {k.toString()} of {shown.toString()} nights
      </p>
      <p class="sr-only" role="status">
        {(reduced || (!st.playing && st.shown > 0)) ? `All legs hit in ${k.toString()} of ${shown.toString()} nights.` : ""}
      </p>
      <p class="small muted">
        {reduced ? "All 20 nights are shown at once because your device asks for less motion. In each cell the small marks follow your legs in the order listed, and the last mark is the whole slip. " : ""}
        These are made-up nights from the same model as the number above, for nights when every player named plays (a night where someone sits is
        not drawn). The 20 are picked so the count matches the chance: {total === 0 ? "" : `${hitCount(nights, total).toString()} of 20 for ${pct(props.pJoint ?? 0)}`}.
        They show what the number means; they are not extra evidence for it.
      </p>
      {analyst ? (
        <p class="small muted num">
          seed {seed.toString()} · pool {(20000).toLocaleString("en-US")} copula draws · each leg's chance:{" "}
          {props.legs.map((l, i) => `${words[i] ?? ""} ${chanceText(slipMarginal(l, props))}`).join("; ")}
        </p>
      ) : null}
    </section>
  );
}

/** One leg's own marginal, from the same engine call the result block uses. */
function slipMarginal(l: PlayerLeg, p: { gamesById: Readonly<Record<string, ComboGame>>; shared: ComboShared }): number {
  try {
    return evaluateCombo([l], p.gamesById, p.shared).p_joint;
  } catch {
    return Number.NaN;
  }
}
