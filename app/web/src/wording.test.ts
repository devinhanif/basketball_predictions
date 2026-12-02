// B-1 (adversary 2026-12-01): no game-level chance in this app is checked against results. No source file may say a winner's, a game's or a
// team's chance is checked, in any phrasing the review found or its near neighbours. Scans every non-test source under app/web/src and
// app/api/src. The only allowed "checked" near a winner is a negation, and those are pinned in teamMarkets.test.ts and finder.test.ts.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MARKET_BETTER_SENTENCE } from "./teamMarkets";

const FORBIDDEN =
  /checked (win|game)\b|checked (chance|probability|number) (for|of|that|on) (the )?(game|team|winner|win)|(game )?winner'?s? (chance |number |probability )?(is|are) checked|we have a checked chance for the game/i;

function files(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    if (f === "node_modules" || f === ".venv" || f === "dist" || f === "__pycache__" || f === "golden") continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx|py|json)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f)) out.push(p);
  }
  return out;
}

describe("B-1: nothing says a game-level chance is checked", () => {
  const roots = [__dirname, join(__dirname, "..", "..", "api", "src")];
  const all = roots.flatMap(files);
  it("scans real files", () => {
    expect(all.length).toBeGreaterThan(100);
    expect(all.some((f) => f.endsWith("team_data.py"))).toBe(true);
  });
  it("no source file matches a checked-winner phrasing", () => {
    for (const f of all) expect(readFileSync(f, "utf8"), f).not.toMatch(FORBIDDEN);
  });
  it("the pattern does bite: the first draft's sentences match it", () => {
    expect(FORBIDDEN.test("We have a checked chance for the game winner only")).toBe(true);
    expect(FORBIDDEN.test("a checked win chance")).toBe(true);
    expect(FORBIDDEN.test("the winner's chance is checked")).toBe(true);
    expect(FORBIDDEN.test(MARKET_BETTER_SENTENCE)).toBe(false);
  });
});

// n-4 (re-review): the strict rule, as the API applies it, for every web file that shows a game-level number (a win chance, the market's price for a
// game). In these files any "checked" must be one of the pinned negations (or the player-line identifier hasChecked). Player-line files are not in this
// list: they legitimately say "our checked chance".
const GAME_LEVEL_FILES = [
  "components.tsx", "pages/Game.tsx", "pages/GameMarkets.tsx", "teamMarkets.ts", "pages/Today.tsx", "pages/DiscoverParts.tsx", "pages/Teams.tsx",
  "words.ts", "combo/useCandidates.ts", "pages/Shapes.tsx", "shapes.ts",
];
const ALLOWED = [/hasChecked/g, /not checked against results/gi, /not a checked chance/gi];
export function strictViolations(text: string): string[] {
  let t = text;
  for (const a of ALLOWED) t = t.replace(a, "");
  return [...t.matchAll(/[^\n]{0,30}checked[^\n]{0,30}/gi)].map((m) => m[0]);
}

describe("n-4: in the game-level files any 'checked' is a pinned negation", () => {
  it("every game-level file passes the strict rule", () => {
    for (const f of GAME_LEVEL_FILES) expect(strictViolations(readFileSync(join(__dirname, f), "utf8")), f).toEqual([]);
  });
  it("the rule flags all eight false phrasings (five from the re-review, three more) and passes the pinned negations", () => {
    const bad = [
      "Our checked chance the home side wins: 82%",
      "Our win number has been checked",
      "checked chance to win",
      "our checked chance of a CLE win",
      "Our model is our checked chance the home side wins",
      "The winner's chance is checked",
      "a checked win probability",
      "our game number is checked",
    ];
    for (const b of bad) expect(strictViolations(b).length, b).toBeGreaterThan(0);
    expect(strictViolations("the game model's number, which is not checked against results")).toEqual([]);
    expect(strictViolations("not a checked chance")).toEqual([]);
  });
  it("the list names files that exist", () => {
    for (const f of GAME_LEVEL_FILES) expect(() => readFileSync(join(__dirname, f), "utf8"), f).not.toThrow();
  });
});
