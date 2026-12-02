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
    expect(Q("card")).toBe("What could he do tonight?"); // m-3: not "likely"
    expect(Q("slip")).toBe("Do these legs hold together?"); // m-4
  });
  it("route-level entries name routes that exist, and the five tabs' screens each have one", () => {
    for (const q of QUESTIONS) if (!q.where.includes(":") && q.where !== "finder") expect(ROUTE_NAMES as string[], q.id).toContain(q.where);
    for (const r of ["today", "teams", "props", "slip", "combo"]) expect(questionForRoute(r), r).not.toBeNull();
  });
  it("the team screen names our model, not the market's word, and says so in the open (B-1)", () => {
    expect(Q("teams")).toBe("Who does our model favor tonight?");
    expect(QUESTIONS.find((q) => q.id === "teams")?.answer).toContain("not checked against results");
    expect(read("./pages/Teams.tsx")).not.toMatch(/favoured/); // m-6: one spelling
    expect(read("./pages/Teams.tsx")).toContain("who our model favors");
  });
  it("the win-bar legend under the Teams screen says it, rendered, in the plain look and with the lens on (B-1)", async () => {
    const { h } = await import("preact");
    const { render } = await import("preact-render-to-string");
    const { WinLegend } = await import("./components");
    for (const showBook of [false, true]) {
      const html = render(h(WinLegend, { showBook }));
      const visible = html.replace(/<details[\s\S]*?<\/details>/g, ""); // the sentence is in the open, not inside the folded explanation
      expect(visible.replace(/&#39;/g, "'"), `showBook ${String(showBook)}`).toContain("Our game model's number is not checked against results.");
      expect(html).toContain("Our model"); // the rest of the legend is kept
    }
    expect(read("./pages/Teams.tsx")).toContain("<WinLegend showBook={market} caveat={false} />"); // the screen says it itself, once, above the list (n-2)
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
    expect(read("./Shell.tsx")).toContain("const label = questionForRoute(props.route.name) ?? crumb");
    expect(read("./Shell.tsx")).not.toMatch(/props\.route\.name === "slip"/); // m-9: no hand list of routes beside the list
  });
  it("Tonight keeps exactly one h1, now the question, with the briefing under it as the answer", () => {
    const t = read("./pages/Today.tsx");
    expect(t).toContain('<h1 class="page-heading-title today-q">{Q("tonight")}</h1>');
    expect(read("./Briefing.tsx")).not.toContain("<h1");
    expect(read("./Briefing.tsx")).toContain('<p class="answer keep briefing">');
  });
  it("the card heading is not drawn when every prop on the card is closed (m-3), and Leg's aria-labels follow the heading (m-7)", () => {
    expect(read("./pages/PlayerCard.tsx")).toMatch(/tab === "tonight" && !tipped && \(card\?\.props\.length \?\? 0\) \+ \(anyFallback \? 1 : 0\) > 0 \? <h2 class="pc-q">/);
    expect(read("./pages/Leg.tsx")).not.toContain('aria-label="What if"');
    expect(read("./pages/Leg.tsx")).toContain('aria-label={Q("whatif")}');
  });
  it("the tabs keep their short labels", () => {
    const j = read("./jobs.ts");
    for (const tab of ["Tonight", "Teams", "Props", "Slip", "Explore"]) expect(j).toContain(`tab: "${tab}"`);
  });
});
