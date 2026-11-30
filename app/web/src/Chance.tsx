// A displayed chance you can tap (its usual range and how sure we are), and the thin "i" (which model, when, how many games,
// status). Both are real buttons; the words come from info.ts and only from fields the export carries.
import { DotPlot } from "./combo/DotPlot";
import { dotCaption, type Dotplot } from "./combo/dots";
import { infoLines, NOT_RECORDED, type InfoFields } from "./info";
import { InfoGlyph, Pop } from "./ui/Pop";

/**
 * `dots`: when given (the player card, where the combo file carries the distribution and it agrees with the chance), the popover shows a
 * 20-dot quantile dotplot with the posted line marked on it and the chance beside it; else the labelled range text only.
 */
export function ChanceTap(props: { text: string; what: string; range: string | null; sure: string; align?: "start" | "end"; dots?: { plot: Dotplot; side: "over" | "under" } | null }) {
  return (
    <Pop kind="chance" trigger={props.text} label={`${props.what}: ${props.text}. Tap for the usual range`} align={props.align ?? "end"}>
      <b class="pop-title">{props.what}</b>
      {props.dots ? (
        <span class="pop-dots">
          <DotPlot plot={props.dots.plot} side={props.dots.side} />
          <b class="pop-big num">{props.text}</b>
        </span>
      ) : null}
      {props.dots ? <span class="pop-line">{dotCaption(props.dots.plot, props.dots.side)}.</span> : null}
      <span class="pop-line">{props.range ? `${props.range[0]?.toUpperCase() ?? ""}${props.range.slice(1)}.` : `Range: ${NOT_RECORDED}.`}</span>
      <span class="pop-line">{props.sure}</span>
    </Pop>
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
