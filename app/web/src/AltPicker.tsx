// The line picker on a player card's prop: a stepper in whole "N+" steps (44 px targets, arrow keys). Simple says "15+ points"; Analyst
// adds "over 14.5". It only moves the line; every number comes from altLines.ts (checked chances) and nothing is saved or scored.
import { altReading, nPlus, nPlusText, pickerLines, type AltSubject } from "./altLines";
import { lineText } from "./format";

export function AltPicker(props: { p: AltSubject; line: number; onLine: (l: number) => void; analyst: boolean; side: "over" | "under" }) {
  const { p, line, onLine, analyst, side } = props;
  const lines = pickerLines(p);
  if (lines.length <= 1) return null;
  const i = Math.max(0, lines.findIndex((l) => Math.abs(l - line) < 1e-9));
  const lower = lines[i - 1];
  const higher = lines[i + 1];
  const onMain = Math.abs(line - p.line) < 1e-9;
  const move = (to: number | undefined): void => {
    if (to !== undefined) onLine(to);
  };
  const say = (l: number): string => (side === "over" ? nPlusText(l, p.stat) : `${(nPlus(l) - 1).toString()} or fewer ${nPlusText(l, p.stat).replace(/^\d+\+ /, "")}`);
  const checked = altReading(p, line).over !== null;
  return (
    <div
      class="ap"
      role="group"
      aria-label={`Pick a line for ${nPlusText(p.line, p.stat).replace(/^\d+\+ /, "")}`}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
          e.preventDefault();
          move(lower);
        } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
          e.preventDefault();
          move(higher);
        }
      }}
    >
      <button type="button" class="ap-step" disabled={lower === undefined} aria-label={lower === undefined ? "Lowest line" : `Lower the line to ${say(lower)}`} onClick={() => { move(lower); }}>
        <span aria-hidden="true">{"−"}</span>
      </button>
      <output class="ap-val" aria-live="polite">
        <b class="num">{say(line)}</b>
        {analyst ? <span class="ap-sub num">{side} {lineText(line)}</span> : null}
        <span class="ap-sub">{onMain ? "book's line" : checked ? "alt line" : "no checked chance"}</span>
      </output>
      <button type="button" class="ap-step" disabled={higher === undefined} aria-label={higher === undefined ? "Highest line" : `Raise the line to ${say(higher)}`} onClick={() => { move(higher); }}>
        <span aria-hidden="true">+</span>
      </button>
      {onMain ? null : (
        <button type="button" class="linklike ap-back" onClick={() => { onLine(p.line); }}>
          Back to the book's line ({say(p.line)})
        </button>
      )}
    </div>
  );
}
