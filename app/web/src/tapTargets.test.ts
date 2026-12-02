// Tap targets the real-data visual gate caught (fix batch 3): the Discover links and the History chart bars. They render only when a desk file is served,
// which a fixture-only gate never did; these tests render them from the committed desk fixture, and visual.sh now serves that same fixture by default.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { dayBars, parseDesk } from "./desk";
import { Discipline, Insight } from "./pages/DiscoverParts";
import { DayChart } from "./pages/History";

const FIX = join(__dirname, "..", "..", "fixtures", "desk_fixture_shared.json");
const desk = parseDesk(JSON.parse(readFileSync(FIX, "utf8")));
const css = (f: string): string => readFileSync(join(__dirname, f), "utf8");

describe("the desk fixture renders the elements the gate checks", () => {
  it("parses, has observations and several settled days", () => {
    expect(desk).not.toBeNull();
    expect(desk?.observations.length).toBeGreaterThan(0);
    expect(dayBars(desk as NonNullable<typeof desk>).length).toBeGreaterThanOrEqual(3);
  });
  it("'See all signals' and 'Open Model History' are 44 px tap areas (the .tap class: inline-flex, min-height 44), not bare inline links", () => {
    const a = render(h(Insight, { desk }));
    const b = render(h(Discipline, { desk, engine: null }));
    expect(a).toMatch(/<a class="linklike tap" href="#\/signals">/);
    expect(b).toMatch(/<a class="linklike tap" href="#\/history">/);
    expect(css("jarvis.css")).toMatch(/\.tap \{\s*display: inline-flex;\s*align-items: center;\s*min-height: 44px;/);
  });
  it("every History chart bar has a transparent hit area at least 44 px wide and the full chart height, without changing the drawn bars", () => {
    const bars = dayBars(desk as NonNullable<typeof desk>);
    const html = render(h(DayChart, { bars, selected: null, onSelect: () => undefined }));
    const hits = [...html.matchAll(/<rect class="hit" x="[^"]*" y="0" width="([\d.]+)" height="([\d.]+)" fill="transparent"/g)];
    expect(hits).toHaveLength(bars.length);
    for (const m of hits) {
      expect(Number(m[1])).toBeGreaterThanOrEqual(44);
      expect(Number(m[2])).toBeGreaterThanOrEqual(44);
    }
    // the visible bar is untouched: same 28 px rect, same labels
    expect(html.match(/<rect class="(up|down)"[^>]* width="28"/g)).toHaveLength(bars.length);
    // still the one interactive element per bar, with its name
    expect(html.match(/role="button"/g)).toHaveLength(bars.length);
  });
  it("the gate serves the committed desk fixture by default", () => {
    const sh = readFileSync(join(__dirname, "..", "..", "scripts", "visual.sh"), "utf8");
    expect(sh).toContain("APP_DESK_SHARED_FILE=${APP_DESK_SHARED_FILE:-$APP_DIR/fixtures/desk_fixture_shared.json}");
  });
});
