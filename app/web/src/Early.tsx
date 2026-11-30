// The automatic "this isn't solid" note: once per card or section when a number is exploratory or rests on few games.
// Simple: one plain line. Analyst: the status label and the counts instead (the fitted sample, never a season k-of-n).
import { InfoTap } from "./Chance";
import type { InfoFields } from "./info";

export const EARLY_SIMPLE = "Early guess: not yet tested against real games.";
export const EARLY_ANALYST = "exploratory, not checked against results";

export function EarlyNote(props: { analyst: boolean; rests?: string | null; info?: InfoFields; what?: string }) {
  return (
    <p class="early small" role="note" data-early="1">
      {props.analyst ? (
        <>
          <span class="early-tag">{EARLY_ANALYST}</span>
          {props.rests ? <span class="muted"> · {props.rests}</span> : null}
        </>
      ) : (
        <>
          {EARLY_SIMPLE} <span class="early-tag">exploratory</span>
        </>
      )}
      {props.info ? <InfoTap fields={props.info} what={props.what ?? "script chances"} align="start" /> : null}
    </p>
  );
}
