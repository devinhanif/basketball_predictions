// The line control of the sliders (Swipe, Explore): steps through the OFFERED lines only, those with a checked chance (Devin, 2026-12-01).
// "20+" is written the way Kalshi writes the same threshold; Analyst adds "over 19.5". 44 px buttons; the range input is an index into the lines.
import { lineText } from "./format";
import { nPlus } from "./altLines";

export function LineSteps(props: {
  id: string;
  lines: readonly number[];
  line: number;
  onLine: (l: number) => void;
  analyst: boolean;
  marks?: { at: number; name: string }[];
  jumpClass?: string;
  /** What the line is for (e.g. "Points"): the range input's accessible name is "<label> line". */
  label?: string;
}) {
  const { lines, line } = props;
  const found = lines.findIndex((l) => Math.abs(l - line) < 1e-9);
  // a line that is not offered (a direct link) steps to the offered line just below or above it
  const below = lines.filter((l) => l < line).length - 1;
  const i = found >= 0 ? found : Math.max(0, below);
  const lo = found >= 0 ? i - 1 : below;
  const hi = found >= 0 ? i + 1 : below + 1;
  const to = (k: number): void => {
    const l = lines[k];
    if (l !== undefined) props.onLine(l);
  };
  const say = (l: number): string => `${nPlus(l).toString()}+`;
  const jumps = (props.marks ?? []).filter((m) => lines.some((l) => Math.abs(l - m.at) < 1e-9));
  return (
    <>
      <div class="ls-controls">
        <button type="button" class="btn" aria-label={lo >= 0 ? `Lower the line to ${say(lines[lo] ?? line)}` : "Lowest line"} disabled={lo < 0} onClick={() => { to(lo); }}>
          {"−"}
        </button>
        <output class="line-out num" htmlFor={props.id} aria-live="polite">
          {say(line)}
          {props.analyst ? <span class="muted small"> over {lineText(line)}</span> : null}
        </output>
        <button type="button" class="btn" aria-label={hi < lines.length ? `Raise the line to ${say(lines[hi] ?? line)}` : "Highest line"} disabled={hi >= lines.length} onClick={() => { to(hi); }}>
          +
        </button>
      </div>
      {lines.length > 1 ? (
        <div class="ls-track">
          <input
            id={props.id}
            class="slider"
            type="range"
            min={0}
            max={lines.length - 1}
            step={1}
            value={i}
            aria-label={props.label !== undefined ? `${props.label} line` : undefined}
            aria-valuetext={`line ${say(line)}`}
            onInput={(e) => { to(Number(e.currentTarget.value)); }}
          />
        </div>
      ) : null}
      {jumps.length > 0 ? (
        <div class="ls-jump small">
          {jumps.map((m) => (
            <button key={m.name} type="button" class={`linklike ${props.jumpClass ?? ""}`} onClick={() => { props.onLine(m.at); }}>
              {m.name} <span class="num">{say(m.at)}</span>
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
