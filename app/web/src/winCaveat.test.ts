// n-1: every screen that draws our game model's win chance (a bar, or a percent) says, in the open and once, that it is not checked against results.
// Rendered pins: teamsScreen.test.ts and todayScreen.test.ts. This one is the list: a source file that draws the bar or prints the number must be in
// the table below with the way its screen says it, and a new one that is not in the table fails.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = __dirname;
// file that draws the win chance -> [the file whose screen carries the sentence, what must be in that file]
const SCREENS: Record<string, [string, RegExp]> = {
  "pages/Teams.tsx": ["pages/Teams.tsx", /<WinCaveat \/>/], // draws through GameRow (pages/Today.tsx)
  "pages/Today.tsx": ["pages/Today.tsx", /<WinCaveat \/>/], // GameRow and CompactGame: Tonight (and Teams, which has its own)
  "pages/DiscoverParts.tsx": ["pages/Today.tsx", /<WinCaveat \/>/], // the hero court is on Tonight only
  "pages/Game.tsx": ["pages/Game.tsx", /<WinLegend showBook=\{lens === "market"\}/], // WinLegend says it in the open unless caveat={false}
  "pages/Record.tsx": ["pages/Record.tsx", /<WinCaveat \/>/], // "Before tip our model favoured ... at N%", the replay list
};
const DRAWS = /<WinBars?\b|Before tip our model favoured|our model gave them/;

function files(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)) out.push(p);
  }
  return out;
}

describe("the win-chance screens", () => {
  const drawing = files(SRC)
    .filter((f) => DRAWS.test(readFileSync(f, "utf8")))
    .map((f) => f.slice(SRC.length + 1))
    .filter((f) => f !== "components.tsx");
  it("every file that draws our win chance is in the table (a new screen must be added, with its sentence)", () => {
    for (const f of drawing) expect(Object.keys(SCREENS), `${f} draws our win chance and is not in the table`).toContain(f);
    expect(drawing.length).toBeGreaterThanOrEqual(4);
  });
  it("each screen carries the sentence in the open", () => {
    for (const [file, [carrier, re]] of Object.entries(SCREENS)) expect(readFileSync(join(SRC, carrier), "utf8"), `${file} via ${carrier}`).toMatch(re);
  });
  it("the one caveat is the shared sentence, and the legend only repeats it where the screen has not said it", () => {
    const c = readFileSync(join(SRC, "components.tsx"), "utf8");
    expect(c).toContain("Our game model's number is not checked against results.");
    expect(c).toMatch(/caveat\?: boolean/);
    expect(readFileSync(join(SRC, "pages/Teams.tsx"), "utf8")).toContain("caveat={false}");
    expect(readFileSync(join(SRC, "pages/Game.tsx"), "utf8")).not.toContain("caveat={false}");
  });
});
