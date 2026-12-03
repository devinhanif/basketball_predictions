// A displayed chance you can tap (its usual range and how sure we are), and the thin "i" (which model, when, how many games,
// status). Both are real buttons; the words come from info.ts and only from fields the export carries.
import { useEffect, useState } from "preact/hooks";
import { DotPlot, STAT_AXIS } from "./combo/DotPlot";
import { bandsFromQ, dotCaption, type Dotplot } from "./combo/dots";
import { chanceDotplot, dotRanges, splitDisagrees, splitGap, type Stored } from "./propRun";
import { loadStored } from "./storedCache";
import { bandLines, infoLines, NOT_RECORDED, whyLine, type InfoFields, type RangeDetail } from "./info";
import { CT_ZONE, stamp } from "./time";
import { chanceText, isBoundText } from "./format";
import { Ring, ringArc } from "./Ring";
import { InfoGlyph, Pop } from "./ui/Pop";

export interface PanelChip {
  label: string;
  href?: string;
}

/**
 * Tap a chance: "how wide, and why". Two labelled bands (half his nights, 8 in 10 nights; the band is how much real nights swing, not a
 * statistical interval), the 20-dot quantile dotplot when the grid agrees with the chance, one plain line on why the nights swing, and
 * what moves it as chips. Analyst adds the spread, the percentiles, the model and when it was made. Without `detail` (a row with no
 * distribution) it falls back to the labelled range text.
 */
/** Where a tapped chance's 20 dots come from: the prop's stored whole-number table, fetched once on the first tap (the same one the run uses). */
export interface DotSource {
  gameId: string;
  playerId: number;
  stat: string;
  line: number;
  chance: number | null;
  side: "over" | "under";
}

/** A chance printed as a bound ("95%+", "<5%") is not a point, so no picture of it is drawn (fix round, M1). */
export { isBoundText };

export function ChanceTap(props: {
  text: string;
  what: string;
  range: string | null;
  sure: string;
  align?: "start" | "end";
  dots?: { plot: Dotplot; side: "over" | "under"; rerun?: string; domain?: readonly [number, number] | null; gap?: number } | null;
  /** the prop the dots are of; the popover fetches its stored table on the first tap and draws them (preferred over `dots`) */
  source?: DotSource | null;
  detail?: RangeDetail | null;
  chips?: PanelChip[];
  analyst?: boolean;
  modelLine?: string | null;
  madeAt?: string | null;
  /** the chance as a number: in Simple the button shows it as a ring (Ring.tsx), only when the ring's printed number is exactly `text` */
  ring?: number | null;
}) {
  const ring = props.ring !== undefined && props.ring !== null && props.analyst !== true && chanceText(props.ring) === props.text && ringArc(props.ring) !== null ? props.ring : null;
  return (
    <Pop kind="chance" trigger={ring === null ? props.text : <Ring p={ring} label={props.what} size={64} />} label={`${props.what}: ${props.text}. Tap for how wide the range is`} align={props.align ?? "end"}>
      {props.source && !isBoundText(props.text) ? <SourcedRange {...props} source={props.source} /> : <RangeBody {...props} dots={isBoundText(props.text) ? null : (props.dots ?? null)} />}
    </Pop>
  );
}

export type RangeBodyProps = Omit<Parameters<typeof ChanceTap>[0], "align" | "source"> & { pending?: boolean };

/** One picture of a prop at a line: the 20 dots from its stored whole-number table, the range words beside them, and how far the table's own split
 * is from the chance (in dots of 20). The list row, the player card and the one-line page all call this, so they draw the same dots and say the
 * same range words (fix round, M2). Null when there is no checked chance, no half line, or no complete stored table. */
export interface Picture {
  plot: Dotplot;
  side: "over" | "under";
  detail: RangeDetail;
  fromDots: boolean;
  gap: number;
}
export function propPicture(stored: Stored | null, q: readonly number[] | null, taus: readonly number[] | undefined, line: number, chance: number | null, side: "over" | "under", unit: string, statWord = ""): Picture | null {
  if (stored === null) return null;
  const plot = chanceDotplot(stored, line, chance, side); // table only: twentyDots never reads the grid
  if (plot === null) return null;
  const b = bandsFromQ(q, taus);
  const base: RangeDetail = { unit, statWord, q10: b?.q10 ?? null, q25: b?.q25 ?? null, q50: b?.q50 ?? null, q75: b?.q75 ?? null, q90: b?.q90 ?? null, mean: null, sd: null };
  const w = detailWithDots(base, plot);
  return { plot, side, detail: w.detail ?? base, fromDots: w.fromDots, gap: splitGap(plot) };
}
/** The range words of a picture, as every screen prints them. */
export const pictureWords = (p: Picture): string => bandLines(p.detail).map((l) => `${l.label} ${l.value}`).join("; ");

/** The one line a card says where the stored table's own split is 3 or more dots of 20 from the checked chance (fix round, the reviewer's condition). */
export const DISAGREE_MIN = 3;
export const disagreeLine = (gap: number): string =>
  `Our checked chance and the model's own range disagree here by ${gap.toString()} nights in 20; the picture follows the checked chance.`;

/** A failed fetch says so plainly instead of showing bands with no picture (re-read minor). */
export const STORED_FAILED = "The stored distribution could not be loaded. Tap again to retry.";

export type SourcedState = Stored | null | "loading" | "failed";

/** Loads the stored table for a tapped chance; a failed fetch is the state "failed", never an empty table (re-read minor, W2). */
export function loadSourced(s: DotSource): Promise<Stored | null | "failed"> {
  return loadStored(s.gameId, s.playerId, s.stat).then(
    (v) => v,
    () => "failed" as const,
  );
}

/** The popover body for one load state: pending bands, the plain failure line, or the one picture (or, with no table, the labelled bands). */
export function SourcedBody(props: Omit<Parameters<typeof ChanceTap>[0], "align"> & { source: DotSource; state: SourcedState }) {
  const s = props.source;
  const stored = props.state;
  if (stored === "loading") return <RangeBody {...props} dots={null} pending />;
  if (stored === "failed") return <p class="small muted pop-failed" role="status">{STORED_FAILED}</p>;
  const pic = sourcedPicture(stored, props.detail ?? null, s);
  const dots = pic === null || s.chance === null ? null : { plot: pic.plot, side: s.side, rerun: `${s.side}|${s.line.toString()}|${s.chance.toFixed(4)}`, domain: STAT_AXIS[s.stat] ?? null, gap: pic.gap };
  return <RangeBody {...props} dots={dots} />;
}

/** The popover body for a sourced chance: fetches the stored table once, then shows SourcedBody for its state. */
function SourcedRange(props: Omit<Parameters<typeof ChanceTap>[0], "align"> & { source: DotSource }) {
  const s = props.source;
  const [stored, setStored] = useState<SourcedState>("loading");
  useEffect(() => {
    let live = true;
    void loadSourced(s).then((v) => {
      if (live) setStored(v);
    });
    return () => {
      live = false;
    };
  }, [s.gameId, s.playerId, s.stat]);
  return <SourcedBody {...props} state={stored} />;
}

/** The picture a tapped chance draws (the list row, the player card), from the loaded table and the row's own stored quartiles. */
export function sourcedPicture(stored: Stored | null, d: RangeDetail | null, s: DotSource): Picture | null {
  const q = d === null ? null : [d.q10, d.q25, d.q50, d.q75, d.q90].map((v) => v ?? Number.NaN);
  return propPicture(stored, q, [0.1, 0.25, 0.5, 0.75, 0.9], s.line, s.chance, s.side, d?.unit ?? "", d?.statWord ?? "");
}

/** The panel's content on its own (so it can be rendered and tested without opening a popover). */
/** The split at the line is ours; the spread is the model's. Said once wherever the 20 dots are drawn. */
export const DOTS_SAY = "The split at the line is our checked chance; the spread on each side is the model's stored range.";
export const DOTS_RANGE_SAY = "On its own the stored range splits this line differently, so the ranges here are read off these 20 dots.";

/**
 * The range detail a card shows beside its dots: unchanged where the stored range's own split agrees with the checked chance within one dot; read
 * off the 20 dots where it differs by more (so the card never holds two answers, U9).
 */
export function detailWithDots(d: RangeDetail | null, plot: Dotplot | null): { detail: RangeDetail | null; fromDots: boolean } {
  if (plot === null || !splitDisagrees(plot)) return { detail: d, fromDots: false };
  const r = dotRanges(plot.dots);
  if (r === null || d === null) return { detail: d, fromDots: false };
  return { detail: { ...d, q10: r.eight[0], q25: r.half[0], q50: r.mid, q75: r.half[1], q90: r.eight[1] }, fromDots: true };
}

export function RangeBody(props: RangeBodyProps) {
  const stored = props.detail ?? null;
  const { detail: d, fromDots } = detailWithDots(stored, props.dots?.plot ?? null);
  const bands = d && d.q10 !== null && d.q25 !== null && d.q75 !== null && d.q90 !== null ? { half: [d.q25, d.q75] as [number, number], eight: [d.q10, d.q90] as [number, number] } : null;
  const why = d ? whyLine(d) : null;
  return (
    <>
      <b class="pop-title">{props.what}</b>
      {props.pending === true ? <span class="pop-line small muted" role="status">Loading the stored distribution.</span> : null}
      {props.dots ? (
        <span class="pop-dots">
          <DotPlot plot={props.dots.plot} side={props.dots.side} bands={bands} unit={d?.unit} {...(props.dots.rerun === undefined ? {} : { rerunKey: props.dots.rerun })} domain={props.dots.domain ?? null} />
          <b class="pop-big num">{props.text}</b>
        </span>
      ) : null}
      {props.dots ? <span class="pop-line">{dotCaption(props.dots.plot, props.dots.side)}.</span> : null}
      {props.dots ? <span class="pop-line small muted pop-dots-say">{DOTS_SAY}{fromDots ? ` ${DOTS_RANGE_SAY}` : ""}</span> : null}
      {props.dots && (props.dots.gap ?? splitGap(props.dots.plot)) >= DISAGREE_MIN ? <span class="pop-line small pop-disagree">{disagreeLine(props.dots.gap ?? splitGap(props.dots.plot))}</span> : null}
      {props.pending === true ? null : d ? (
        bandLines(d).map((l, i) => (
          <span class="pop-line pop-band" key={l.label}>
            <i class={`band-key ${i === 0 ? "dark" : "light"}`} aria-hidden="true" />
            <span class="pop-k">{l.label}</span> {l.value}
          </span>
        ))
      ) : (
        <span class="pop-line">{props.range ? `${props.range[0]?.toUpperCase() ?? ""}${props.range.slice(1)}.` : `Range: ${NOT_RECORDED}.`}</span>
      )}
      {why ? <span class="pop-line">{why}</span> : null}
      <span class="pop-line">{props.sure}</span>
      {props.chips && props.chips.length > 0 ? (
        <span class="pop-chips">
          <span class="pop-k">What moves it</span>
          {props.chips.map((c) =>
            c.href ? (
              <a class="pop-chip" key={c.label} href={c.href}>
                {c.label}
              </a>
            ) : (
              <span class="pop-chip" key={c.label}>
                {c.label}
              </span>
            ),
          )}
        </span>
      ) : null}
      {props.analyst && stored ? (
        <span class="pop-line pop-an num">
          sd {stored.sd === null ? NOT_RECORDED : stored.sd.toFixed(1)} · q10 {stored.q10 ?? "n/r"} · q50 {stored.q50 ?? "n/r"} · q90 {stored.q90 ?? "n/r"} · model {props.modelLine ?? NOT_RECORDED} · made {props.madeAt === null || props.madeAt === undefined ? NOT_RECORDED : stamp(props.madeAt, CT_ZONE)}
        </span>
      ) : null}
    </>
  );
}

export function InfoTap(props: { fields: InfoFields; what: string; align?: "start" | "end" }) {
  return (
    <Pop kind="info" trigger={<InfoGlyph />} label={`About this number: ${props.what}`} align={props.align ?? "end"}>
      <b class="pop-title">{props.what}</b>
      {infoLines(props.fields).map((l) => (
        <span class="pop-line" key={l.label}>
          <span class="pop-k">{l.label}</span> {l.value}
        </span>
      ))}
    </Pop>
  );
}
