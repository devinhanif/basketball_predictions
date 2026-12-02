// A displayed chance you can tap (its usual range and how sure we are), and the thin "i" (which model, when, how many games,
// status). Both are real buttons; the words come from info.ts and only from fields the export carries.
import { DotPlot } from "./combo/DotPlot";
import { dotCaption, type Dotplot } from "./combo/dots";
import { dotRanges, splitDisagrees } from "./propRun";
import { bandLines, infoLines, NOT_RECORDED, whyLine, type InfoFields, type RangeDetail } from "./info";
import { CT_ZONE, stamp } from "./time";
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
export function ChanceTap(props: {
  text: string;
  what: string;
  range: string | null;
  sure: string;
  align?: "start" | "end";
  dots?: { plot: Dotplot; side: "over" | "under"; rerun?: string; domain?: readonly [number, number] | null } | null;
  detail?: RangeDetail | null;
  chips?: PanelChip[];
  analyst?: boolean;
  modelLine?: string | null;
  madeAt?: string | null;
}) {
  return (
    <Pop kind="chance" trigger={props.text} label={`${props.what}: ${props.text}. Tap for how wide the range is`} align={props.align ?? "end"}>
      <RangeBody {...props} />
    </Pop>
  );
}

export type RangeBodyProps = Omit<Parameters<typeof ChanceTap>[0], "align">;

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
  const { detail: d, fromDots } = detailWithDots(props.detail ?? null, props.dots?.plot ?? null);
  const bands = d && d.q10 !== null && d.q25 !== null && d.q75 !== null && d.q90 !== null ? { half: [d.q25, d.q75] as [number, number], eight: [d.q10, d.q90] as [number, number] } : null;
  const why = d ? whyLine(d) : null;
  return (
    <>
      <b class="pop-title">{props.what}</b>
      {props.dots ? (
        <span class="pop-dots">
          <DotPlot plot={props.dots.plot} side={props.dots.side} bands={bands} unit={d?.unit} {...(props.dots.rerun === undefined ? {} : { rerunKey: props.dots.rerun })} domain={props.dots.domain ?? null} />
          <b class="pop-big num">{props.text}</b>
        </span>
      ) : null}
      {props.dots ? <span class="pop-line">{dotCaption(props.dots.plot, props.dots.side)}.</span> : null}
      {props.dots ? <span class="pop-line small muted pop-dots-say">{DOTS_SAY}{fromDots ? ` ${DOTS_RANGE_SAY}` : ""}</span> : null}
      {d ? (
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
      {props.analyst && d ? (
        <span class="pop-line pop-an num">
          sd {d.sd === null ? NOT_RECORDED : d.sd.toFixed(1)} · q10 {d.q10 ?? "n/r"} · q50 {d.q50 ?? "n/r"} · q90 {d.q90 ?? "n/r"} · model {props.modelLine ?? NOT_RECORDED} · made {props.madeAt === null || props.madeAt === undefined ? NOT_RECORDED : stamp(props.madeAt, CT_ZONE)}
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
