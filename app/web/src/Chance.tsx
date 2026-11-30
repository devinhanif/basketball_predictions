// A displayed chance you can tap (its usual range and how sure we are), and the thin "i" (which model, when, how many games,
// status). Both are real buttons; the words come from info.ts and only from fields the export carries.
import { infoLines, NOT_RECORDED, type InfoFields } from "./info";
import { InfoGlyph, Pop } from "./ui/Pop";

export function ChanceTap(props: { text: string; what: string; range: string | null; sure: string; align?: "start" | "end" }) {
  return (
    <Pop kind="chance" trigger={props.text} label={`${props.what}: ${props.text}. Tap for the usual range`} align={props.align ?? "end"}>
      <b class="pop-title">{props.what}</b>
      <span class="pop-line">{props.range ?? `Usual range: ${NOT_RECORDED}.`}</span>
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
