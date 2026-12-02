// WAVE 1 FIX ROUND (adversary review 2026-12-02, WOUNDED). One screen, one answer: the words under the 20 dots are the chance sentence's words (B1);
// the run calls a chance checked only where it is checked (B2); the Analyst q25 · q50 · q75 are the stored quantiles (B3). Fixture props are the
// committed 2024-25 nights; RUN_PROPS_REAL names a dump of a real export (scripts/dump_run_props.py) for the same sweep on it.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { beforeEach, describe, expect, it } from "vitest";
import { hasChecked, isHalf, rungMap } from "./altLines";
import fixture from "./runProps.fixture.json";
import { resetPrefsCache, setPref } from "./prefs";
import { chanceSentence, inTenNights, NOT_A_RECORD, RunBlock, TwentyDots, type RunState } from "./RunNights";
import { markTypedDigits } from "./motion";
import { labState } from "./Explore";
import { keyPropOf, quartiles, PropLineRow, rowDetail, rowSource } from "./PropLine";
import type { PlayerView, PropView } from "./types";
import { boundReason, pointOf } from "./leg";
import { DISAGREE_MIN, disagreeLine, isBoundText, pictureWords, propPicture, RangeBody, sourcedPicture, type Picture } from "./Chance";
import { pagePicture } from "./Distribution";
import { storedOf } from "./storedCache";
import { altView } from "./pages/PlayerCard";
import type { Distribution } from "./honesty";

/** The sentences this round wrote, pinned (fix round 2026-12-02). */
const BOUND_REASON_HIGH = "No run of made-up nights here: the chance is only known to be above 95%, and a run or a dot picture would have to show an exact number we do not have.";
const DISAGREE_SENTENCE = "Our checked chance and the model's own range disagree here by {N} nights in 20; the picture follows the checked chance.";

interface Row {
  name: string;
  game_id: string;
  player_id: number;
  stat: "pts" | "reb" | "ast" | "fg3m";
  view: PropView;
  table: { n: number; counts: number[] } | null;
}
const load = (rows: Row[]): Row[] => rows.map((r) => ({ ...r, view: { ...r.view, stat: r.stat } }));
const fx = load((fixture as unknown as { rows: Row[] }).rows);
const real: Row[] = (() => {
  const p = process.env["RUN_PROPS_REAL"];
  return p !== undefined && p !== "" && existsSync(p) ? load((JSON.parse(readFileSync(p, "utf8")) as { rows: Row[] }).rows) : [];
})();
/** Recounts on a real dump go to RECOUNT_OUT when set (the console is quiet in this suite). */
const note = (line: string): void => {
  const out = process.env["RECOUNT_OUT"];
  if (out !== undefined && out !== "") appendFileSync(out, `${line}\n`);
};
const strip = (html: string): string => html.replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** Every checked state a screen can draw for a prop: the posted line and every checked rung, both sides. */
export function checkedStates(r: Row): RunState[] {
  const out: RunState[] = [];
  if (!(hasChecked(r.view) && isHalf(r.view.line) && r.view.line_source === "posted")) return out;
  const lines = new Map<number, number>([[r.view.line, r.view.model_p_over], ...rungMap(r.view)]);
  for (const [line, over] of lines) for (const side of ["over", "under"] as const) out.push({ key: `${line.toString()}${side}`, label: "", line, chance: side === "over" ? over : 1 - over, side });
  return out;
}

beforeEach(() => {
  resetPrefsCache();
  setPref("mode", "simple");
});

/** The words under the dots against the chance sentence's words, for every drawn state; returns [drawn, differing]. */
function wordsSweep(rows: Row[]): [number, number] {
  let drawn = 0;
  let differ = 0;
  for (const r of rows) {
    for (const s of checkedStates(r)) {
      const html = render(h(TwentyDots, { stored: { table: r.table }, state: s, unit: r.stat }));
      const m = /<p class="small run-dots-say"[^>]*>([^<]*)<\/p>/.exec(html);
      if (m === null) continue;
      drawn++;
      const said = strip(m[1] ?? "");
      const words = inTenNights(s.chance as number);
      if (!chanceSentence(s).includes(`: ${words} (`) || !said.endsWith(`: ${words}.`)) differ++;
    }
  }
  return [drawn, differ];
}

describe("B1: the dots' words are the chance sentence's words", () => {
  it("on every checked state of the fixtures (posted line and every checked rung, both sides)", () => {
    const [drawn, differ] = wordsSweep(fx);
    expect(drawn).toBeGreaterThan(10);
    expect(differ).toBe(0);
  });
  it.skipIf(real.length === 0)("on every checked state of a real export dump", () => {
    const [drawn, differ] = wordsSweep(real);
    note(`B1 recount on the real export: ${differ.toString()} of ${drawn.toString()} drawn states differ`);
    expect(differ).toBe(0);
  });
  it("an odd dot count that rounds the other way still reads the chance's words (33.3% is 7 of 20 and about 3 in 10)", () => {
    const r = fx.find((x) => x.table !== null && checkedStates(x).length > 0) as Row;
    const s: RunState = { ...(checkedStates(r)[0] as RunState), chance: 0.333 };
    const html = strip(render(h(TwentyDots, { stored: { table: r.table }, state: s, unit: r.stat })));
    if (html !== "") expect(html).toContain("about 3 in 10 nights.");
  });
});

describe("B2: the run says checked only where the chance is checked", () => {
  const r = fx.find((x) => x.table !== null && checkedStates(x).length > 0) as Row;
  const run = (s: RunState): string => strip(render(h(RunBlock, { stat: r.stat, states: [s], stored: { table: r.table }, startOpen: true, seed: 3, animate: false })));
  it("a checked state says checked", () => {
    expect(run(checkedStates(r)[0] as RunState)).toMatch(/our checked chance/);
  });
  it("the minutes what-if (moved minutes) never says checked, says model only, and its 20-dot words repeat the label", () => {
    const base = checkedStates(r)[0] as RunState;
    const moved = labState(base.line, 0.42, false, 31);
    expect(moved.modelOnly).toBe(true);
    const out = run(moved);
    expect(out).not.toMatch(/checked/i);
    expect(out).toContain("The split at the line is the model-only chance, scaled to 31 minutes.");
    const dots = strip(render(h(TwentyDots, { stored: { table: r.table }, state: moved, unit: r.stat })));
    if (dots !== "") expect(dots).toContain("Model-only chance, scaled to 31 minutes");
  });
  it("the lab at its stored minutes is the checked chance", () => {
    const base = checkedStates(r)[0] as RunState;
    expect(run(labState(base.line, base.chance, true, 31))).toMatch(/our checked chance/);
  });
});

describe("B3: the Analyst q25 · q50 · q75 are the stored quantiles", () => {
  const sweep = (rows: Row[]): number => {
    setPref("mode", "analyst");
    let n = 0;
    for (const r of rows) {
      if (r.view.line_source === "reference") continue;
      const pv = { player_id: r.player_id, name: r.name, props: { [r.stat]: r.view } } as unknown as PlayerView;
      const p = keyPropOf(pv, "AAA");
      if (p === null || p.stat !== r.stat) continue;
      const at = (t: number): number => r.view.q[r.view.taus.findIndex((x) => Math.abs(x - t) < 1e-9)] as number;
      expect(quartiles(p)).toEqual([at(0.25), at(0.5), at(0.75)]);
      const html = strip(render(h(PropLineRow, { gameId: r.game_id, p, team: "AAA" })));
      if (html === "") continue;
      const f = (v: number): string => Math.round(v).toString();
      expect(html).toContain(`q25 ${f(at(0.25))} · q50 ${f(at(0.5))} · q75 ${f(at(0.75))}`);
      n++;
    }
    return n;
  };
  it("for every listed prop in the fixtures", () => {
    expect(sweep(fx)).toBeGreaterThan(0);
  });
  it.skipIf(real.length === 0)("for every listed prop of a real export dump", () => {
    expect(sweep(real)).toBeGreaterThan(1000);
  });
});

describe("M1: at a bound the run, its tally and the dots state no number", () => {
  it("a tile that prints 95%+ or <5% gives the run no chance; a point passes through", () => {
    expect(pointOf(0.97)).toBeNull();
    expect(pointOf(0.03)).toBeNull();
    expect(pointOf(0.95)).toBeNull();
    expect(pointOf(0.05)).toBeNull();
    expect(pointOf(0.5)).toBe(0.5);
    expect(pointOf(null)).toBeNull();
  });
  it("a run with no chance draws nothing, so the bound wording is the only number; the reason says why in plain words", () => {
    const r = fx.find((x) => x.table !== null && checkedStates(x).length > 0) as Row;
    const s = { ...(checkedStates(r)[0] as RunState), chance: pointOf(0.97) };
    expect(render(h(RunBlock, { stat: r.stat, states: [s], stored: { table: r.table }, startOpen: true, seed: 1, animate: false }))).toBe("");
    expect(boundReason("95%+")).toBe(BOUND_REASON_HIGH);
    expect(boundReason("<5%")).toContain("below 5%");
  });
  it("a chance tap that prints a bound draws no dots", () => {
    expect(isBoundText("95%+")).toBe(true);
    expect(isBoundText("<5%")).toBe(true);
    expect(isBoundText("47%")).toBe(false);
  });
});

/** A served distribution built from a dumped row (the same table and grid the API serves). */
const distOf = (r: Row): Distribution =>
  ({ locked: false, taus: r.view.taus, q_grid: r.view.q, p_ge_full: r.table === null ? null : { k_from: 1, n: r.table.n, counts: r.table.counts } }) as unknown as Distribution;

/** The list row's, the player card's and the one-line page's picture of a prop at its posted line, each through that screen's own path. */
function threePictures(r: Row): [Picture | null, Picture | null, Picture | null] | null {
  if (!(hasChecked(r.view) && isHalf(r.view.line) && r.view.line_source === "posted")) return null;
  const pv = { player_id: r.player_id, name: r.name, props: { [r.stat]: r.view } } as unknown as PlayerView;
  const kp = keyPropOf(pv, "AAA");
  if (kp === null) return null;
  const stored = storedOf(distOf(r));
  const src = rowSource(r.game_id, kp);
  const row = src === null ? null : sourcedPicture(stored, rowDetail(kp), src);
  const alt = altView(r.view, r.stat, r.view.line, "over", r.game_id, r.player_id);
  const card = alt.dots === null ? null : sourcedPicture(stored, alt.detail, alt.dots);
  const page = pagePicture(distOf(r), r.view.line, r.view.model_p_over, "over", r.stat);
  return [row, card, page];
}

function sameSweep(rows: Row[]): { props: number; drawn: number; differ: number; disagree: number } {
  let props = 0;
  let drawn = 0;
  let differ = 0;
  let disagree = 0;
  for (const r of rows) {
    const t = threePictures(r);
    if (t === null) continue;
    props++;
    const key = (p: Picture | null): string => (p === null ? "none" : `${JSON.stringify(p.plot.dots)}|${pictureWords(p)}|${p.gap.toString()}`);
    if (new Set(t.map(key)).size !== 1) differ++;
    if (t[0] !== null) {
      drawn++;
      if (t[0].gap >= DISAGREE_MIN) disagree++;
    }
  }
  return { props, drawn, differ, disagree };
}

describe("M2: one picture per prop: the list row, the card and the one-line page draw the same dots and say the same range words", () => {
  it("on every checked prop of the fixtures", () => {
    const s = sameSweep(fx);
    expect(s.props).toBeGreaterThan(0);
    expect(s.differ).toBe(0);
  });
  it.skipIf(real.length === 0)("on every checked prop of a real export dump", () => {
    const s = sameSweep(real);
    note(`M2 recount on the real export: ${s.differ.toString()} of ${s.props.toString()} checked props differ across row, card and page; ${s.drawn.toString()} drawn; ${s.disagree.toString()} carry the disagree line`);
    expect(s.differ).toBe(0);
  });
  it("no screen builds a picture from the 19-point grid", () => {
    const here = import.meta.dirname;
    for (const f of ["PropLine.tsx", "Chance.tsx", "Distribution.tsx", "pages/PlayerCard.tsx", "RunNights.tsx"]) {
      const code = readFileSync(join(here, f), "utf8");
      expect(code, f).not.toMatch(/chanceDotplot\(\{\s*q\b/);
    }
  });
});

describe("the disagree line: 3 or more dots of 20 between the stored table's own split and the checked chance", () => {
  const syn = { n: 100000, counts: [99000, 95000, 88000, 78000, 66000, 54000, 42000, 31000, 22000, 15000, 9000, 5000, 2500, 1000, 400, 100, 0] };
  it("is pinned in plain words", () => {
    expect(disagreeLine(4)).toBe(DISAGREE_SENTENCE.replace("{N}", "4"));
  });
  it("the card says it once where the gap is 3 or more, and not where it is less", () => {
    const far = propPicture({ table: syn }, null, undefined, 5.5, 0.2, "over", "pts");
    const near = propPicture({ table: syn }, null, undefined, 5.5, 0.55, "over", "pts");
    if (far === null || near === null) throw new Error("expected pictures");
    expect(far.gap).toBeGreaterThanOrEqual(3);
    expect(near.gap).toBeLessThan(3);
    const body = (p: Picture): string => render(h(RangeBody, { text: "x", what: "x", range: null, sure: "s", dots: { plot: p.plot, side: "over" }, detail: null }));
    expect(body(far).split(disagreeLine(far.gap)).length - 1).toBe(1);
    expect(body(near)).not.toContain("disagree here");
  });
});

describe("a prop with no stored table has no picture anywhere, and its run ends on labelled text", () => {
  it("no dots on the row, the card, the page or at the end of the run", () => {
    const r = fx.find((x) => x.table === null && hasChecked(x.view) && isHalf(x.view.line)) ?? { ...(fx.find((x) => hasChecked(x.view) && isHalf(x.view.line)) as Row), table: null };
    const t = threePictures(r);
    expect(t).toEqual([null, null, null]);
    const s = { ...(checkedStates({ ...r, view: { ...r.view, line_source: "posted" } })[0] as RunState) };
    const out = render(h(RunBlock, { stat: r.stat, states: [s], stored: { table: null, q: r.view.q }, startOpen: true, seed: 1, animate: false }));
    expect(out).toContain("made-up nights");
    expect(out).not.toContain('class="dot');
  });
});

describe("minors", () => {
  const css = readFileSync(join(import.meta.dirname, "motion.css"), "utf8");
  it("a typed label that carries a digit is never typed: it appears whole", () => {
    const flat = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const typed = flat.slice(0, flat.indexOf("animation: m-type"));
    const rule = typed.slice(typed.lastIndexOf("}") + 1);
    const sels = rule.replace("{", "").split(",").map((x) => x.trim()).filter((x) => x !== "");
    expect(sels.length).toBe(4);
    for (const sel of sels) expect(sel, sel).toMatch(/:not\(\[data-digits\]\)/);
    const el = (text: string): { textContent: string; dataset: Record<string, string> } => ({ textContent: text, dataset: {} });
    const a = el("Dec 2 · tip-off 7:00 pm");
    const b = el("Tonight's props");
    markTypedDigits({ querySelectorAll: () => [a, b] } as unknown as ParentNode);
    expect(a.dataset["digits"]).toBe("");
    expect(b.dataset["digits"]).toBeUndefined();
  });
  it("at the cut to the 20 dots every dot is there from the first frame (no dot lands on its own)", () => {
    expect(css).toMatch(/:root\[data-motion="full"\] \.run-cut \.dot \{\s*animation: none;/);
    expect(css.indexOf(".run-cut .dot")).toBeGreaterThan(css.indexOf(".dp-rerun .dot"));
  });
  const r = fx.find((x) => x.table !== null && checkedStates(x).length > 0) as Row;
  const run = (animate: boolean): string => render(h(RunBlock, { stat: r.stat, states: [checkedStates(r)[0] as RunState], stored: { table: r.table }, startOpen: true, seed: 2, animate }));
  it("Simple never shows the per-count table, motion on or off; Analyst does", () => {
    expect(run(false)).not.toContain("The counts behind the picture");
    setPref("mode", "analyst");
    expect(run(false)).toContain("The counts behind the picture");
  });
  it("the made-up tally says it is not his record, and on the one-line page the run sits away from the Headline's real hit count", () => {
    expect(strip(run(false))).toContain(NOT_A_RECORD);
    const leg = readFileSync(join(import.meta.dirname, "pages", "Leg.tsx"), "utf8");
    const headline = leg.indexOf("<Headline data=");
    const runAt = leg.indexOf("<PropRun");
    expect(runAt).toBeGreaterThan(leg.indexOf("<ModelPanel data="));
    expect(leg.slice(headline, runAt)).toContain("<Games data=");
  });
});

describe("no animation is left held after it ends", () => {
  it("the scan line rests hidden and fills backwards only, so a finished scan leaves nothing in document.getAnimations()", () => {
    const css = readFileSync(join(import.meta.dirname, "motion.css"), "utf8");
    expect(css).toMatch(/opacity: 0;\s*animation: m-scan var\(--m-slow\) var\(--m-settle\) 1 backwards;/);
    expect(css).not.toMatch(/m-scan[^;]*\bboth\b/);
  });
});
