import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// "pts" is the points prop everywhere on this app. A gap between two chances is never written "pts" (Devin, 2026-11-30):
// it is "+6.3%" (Analyst) or "6 in 100 more often" (Simple).
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
const src = files(import.meta.dirname).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts") && !f.includes("golden"));

describe("no percentage point is ever written pts", () => {
  it("no source line puts 'pts' after a signed or fixed change of a chance", () => {
    const bad: string[] = [];
    for (const f of src) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/pts36/.test(line)) return; // points per 36 minutes: a real points stat
          if (/\.toFixed\(\d\)\}?\s*pts\b/.test(line) || /\$\{[^}]*(delta|change|d)\b[^}]*\}\s*pts\b/.test(line) || /(\+|−)\d+(\.\d+)?%?\s*pts\b/.test(line)) bad.push(`${f}:${(i + 1).toString()}: ${line.trim()}`);
        });
    }
    expect(bad).toEqual([]);
  });
  it("the shared wording helpers never produce it (and the aria label says percentage points)", () => {
    const bar = readFileSync(join(import.meta.dirname, "combo", "Bar.tsx"), "utf8");
    expect(bar).toContain("percentage points");
    expect(bar).not.toMatch(/points`\s*:/);
  });
});
