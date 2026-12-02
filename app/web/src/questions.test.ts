// Unit 2 (round 2b): screens are titled by the question they answer, from the one list in questions.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROUTE_NAMES } from "./jobs";
import { Q, QUESTIONS, questionForRoute, type QuestionId } from "./questions";

const read = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");
// The file that draws each heading. Every one must take its text from the list (Q("id")), never a literal.
const DRAWN_IN: Record<QuestionId, string[]> = {
  tonight: ["./pages/Today.tsx"],
  teams: ["./pages/Teams.tsx"],
  props: ["./pages/Props.tsx"],
  slip: ["./pages/Combo.tsx"],
  explore: ["./pages/Combo.tsx"],
  "game-result": ["./pages/Game.tsx"],
  "game-lines": ["./pages/Game.tsx"],
  "game-teams": ["./pages/GameTeams.tsx"],
  "game-markets": ["./pages/GameMarkets.tsx"],
  card: ["./pages/PlayerCard.tsx"],
  finder: ["./combo/ComboFinder.tsx"],
  whatif: ["./pages/Leg.tsx", "./Explore.tsx"],
  shapes: ["./pages/Shapes.tsx"],
};

describe("the list", () => {
  it("has unique ids, a question mark on every question and a one-line answer", () => {
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) {
      expect(q.question.endsWith("?"), q.id).toBe(true);
      expect(q.answer.length, q.id).toBeGreaterThan(20);
      expect(q.answer.includes("\n"), q.id).toBe(false);
    }
  });
  it("never asks a question whose honest answer the screens do not give", () => {
    // A tip, a pick, a winner: the screens give chances and facts, never "who to bet".
    const banned = /should i|\bbet\b|\bpick\b|\bbest\b|\bsafe|\bwins?\b|\bwill (win|hit)\b|guarantee|lock\b/i;
    for (const q of QUESTIONS) expect(banned.test(q.question), q.question).toBe(false);
    expect(banned.test("Who should I bet?")).toBe(true);
    expect(banned.test("Who wins tonight?")).toBe(true);
  });
  it("route-level entries name routes that exist, and the five tabs' screens each have one", () => {
    for (const q of QUESTIONS) if (!q.where.includes(":") && q.where !== "finder") expect(ROUTE_NAMES as string[], q.id).toContain(q.where);
    for (const r of ["today", "teams", "props", "slip", "combo"]) expect(questionForRoute(r), r).not.toBeNull();
  });
  it("the team screen says favored, and its answer names the game model as not checked against results", () => {
    expect(Q("teams")).toBe("Who is favored tonight?");
    expect(QUESTIONS.find((q) => q.id === "teams")?.answer).toContain("not checked against results");
  });
});

describe("the screens use the list", () => {
  it("each heading is drawn from Q(id), in the file that draws it", () => {
    for (const [id, files] of Object.entries(DRAWN_IN)) for (const f of files) expect(read(f), `${f} ${id}`).toContain(`Q("${id}")`);
  });
  it("the old headings are gone from the screens", () => {
    const gone: [string, RegExp][] = [
      ["./pages/Teams.tsx", /title="Team picks"/],
      ["./pages/Props.tsx", /title="Player props"/],
      ["./pages/Combo.tsx", /title="Combo mode"|title="Do these legs hold together\?"/],
      ["./pages/Game.tsx", /<h2>How it ended<\/h2>|<h2>Player lines<\/h2>/],
      ["./pages/GameTeams.tsx", /<h2 id="hf-title">How these teams play</],
      ["./pages/GameMarkets.tsx", /<h2 id="mk-title">What the sportsbooks say</],
      ["./combo/ComboFinder.tsx", /<h2 id="cf-h">Find a parlay</],
      ["./pages/Leg.tsx", /<h2>What if\?<\/h2>/],
    ];
    for (const [f, re] of gone) expect(re.test(read(f)), f).toBe(false);
  });
  it("the document title follows the heading for the screens that have a question", () => {
    expect(read("./Shell.tsx")).toContain("questionForRoute(props.route.name)");
    for (const r of ["today", "teams", "props", "slip", "combo", "shapes"]) expect(read("./Shell.tsx"), r).toContain(`"${r}"`);
  });
  it("Tonight keeps exactly one h1, now the question, with the briefing under it as the answer", () => {
    const t = read("./pages/Today.tsx");
    expect(t).toContain('<h1 class="page-heading-title today-q">{Q("tonight")}</h1>');
    expect(read("./Briefing.tsx")).not.toContain("<h1");
    expect(read("./Briefing.tsx")).toContain('<p class="answer keep briefing">');
  });
  it("the tabs keep their short labels", () => {
    const j = read("./jobs.ts");
    for (const tab of ["Tonight", "Teams", "Props", "Slip", "Explore"]) expect(j).toContain(`tab: "${tab}"`);
  });
});
