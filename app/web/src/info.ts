// What a tap on a chance or on its "i" says. Only fields the export already carries; a missing field is written "not recorded",
// never filled in. Pure functions, no UI.
import { CT_ZONE, stamp } from "./time";
import type { PSource } from "./types";

export const NOT_RECORDED = "not recorded";

export interface InfoFields {
  /** which model made the number (the export's own label or id) */
  model: string | null;
  /** when it was made, an ISO instant from the export */
  madeAt: string | null;
  /** how many games (or player-games) it rests on, already worded, where the export has it */
  rests: string | null;
  status: "calibrated" | "exploratory" | null;
}

/** The made-at instant inside a forecast stamp ("... made 2026-11-30T18:20:07Z"), or null when the stamp has none. */
export function madeAtOf(stampText: string | null | undefined): string | null {
  if (typeof stampText !== "string") return null;
  const m = /made (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)/.exec(stampText);
  return m?.[1] ?? null;
}

export function statusWords(s: InfoFields["status"]): string {
  if (s === "calibrated") return "calibrated (checked against results)";
  if (s === "exploratory") return "exploratory (not checked against results)";
  return NOT_RECORDED;
}

/** The status of a prop chance by where its number came from. */
export function statusOfSource(s: PSource | null | undefined): InfoFields["status"] {
  if (s === "line_cal" || s === "rung_cal") return "calibrated";
  if (s === "model") return "exploratory";
  return null;
}

/** The four lines of the "i": model, made, rests on, status. */
export function infoLines(f: InfoFields): { label: string; value: string }[] {
  return [
    { label: "Model", value: f.model === null ? NOT_RECORDED : f.model.replace(/^Model:\s*/, "") },
    { label: "Made", value: f.madeAt === null ? NOT_RECORDED : stamp(f.madeAt, CT_ZONE) },
    { label: "Rests on", value: f.rests ?? NOT_RECORDED },
    { label: "Status", value: statusWords(f.status) },
  ];
}

const whole = (x: number): string => Math.round(x).toString();
const span = (a: number, b: number): string => (Math.round(a) === Math.round(b) ? whole(a) : `${whole(a)}\u2013${whole(b)}`);

/**
 * A labelled range from stored quartiles: "half his nights 18\u201327 pts". Never an unlabelled "18-27", which reads as the lowest and
 * highest (UX playbook U2). Null when either quartile is missing.
 */
export function usuallyText(q25: number | null | undefined, q75: number | null | undefined, unit: string): string | null {
  if (typeof q25 !== "number" || typeof q75 !== "number" || !Number.isFinite(q25) || !Number.isFinite(q75)) return null;
  return `half his nights ${span(q25, q75)}${unit === "" ? "" : ` ${unit}`}`;
}

/** What the range panel shows, from the grid or the stored quantiles: every field may be absent ("not recorded"). */
export interface RangeDetail {
  unit: string;
  /** "scoring", "rebounding" ... for the why line */
  statWord: string;
  q10: number | null;
  q25: number | null;
  q50: number | null;
  q75: number | null;
  q90: number | null;
  mean: number | null;
  sd: number | null;
}

const fin = (x: number | null): x is number => typeof x === "number" && Number.isFinite(x);

/** The two bands, always labelled (never a bare range; the bands are real night-to-night swing, not a statistical interval). */
export function bandLines(d: RangeDetail): { label: string; value: string }[] {
  const u = d.unit === "" ? "" : ` ${d.unit}`;
  return [
    { label: "Half his nights", value: fin(d.q25) && fin(d.q75) ? `${span(d.q25, d.q75)}${u}` : NOT_RECORDED },
    { label: "8 in 10 nights", value: fin(d.q10) && fin(d.q90) ? `${span(d.q10, d.q90)}${u}` : NOT_RECORDED },
  ];
}

/** One plain line on why the bands are wide, from the player's own spread (whole numbers from 3 up, one decimal below). */
export function whyLine(d: RangeDetail): string | null {
  if (!fin(d.sd)) return null;
  const sd = d.sd >= 3 ? whole(d.sd) : (Math.round(d.sd * 10) / 10).toString();
  const avg = fin(d.mean) ? ` Our guess of his average (${d.mean >= 10 ? whole(d.mean) : (Math.round(d.mean * 10) / 10).toString()}) is a single number; any one night can land anywhere in the bands above.` : "";
  return `That's normal. NBA ${d.statWord} swings about ${sd} ${d.unit} from night to night, even for stars.${avg}`;
}

/** How sure we are, in plain words, from the number's source and whether it was clipped at the edge of the checked range. */
export function sureWords(source: PSource | null | undefined, extrapolated: boolean): string {
  if (extrapolated) return "Past the range we have checked, so treat it as a rough guess.";
  if (source === "line_cal" || source === "rung_cal") return "Calibrated: this kind of chance has been checked against results.";
  if (source === "model") return "The model's own number, not checked against results. A rougher guess.";
  return `How sure: ${NOT_RECORDED}.`;
}

/** "5,575 games" from a stamp that says "n_train 5575" (the export's own training count), or null. */
export function trainedOn(stampText: string | null | undefined): string | null {
  if (typeof stampText !== "string") return null;
  const m = /n_train (\d+)/.exec(stampText);
  return m?.[1] === undefined ? null : `${Number(m[1]).toLocaleString("en-US")} training games`;
}

export const STAT_SWING_WORD: Record<string, string> = { pts: "scoring", reb: "rebounding", ast: "assisting", fg3m: "three-point shooting" };
