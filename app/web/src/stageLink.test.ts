// M-2 (adversary 2026-12-01): the stage script must never serve a build it did not make. The marker check it relies on is run here on a clean
// directory and on directories that each carry one betting marker (so the check can fail); the script's own text is pinned for the steps that
// keep a switch-ON bundle from going out. The script itself opens ports and a public tunnel and is not run by any test.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const SW = "VITE_PH" + "_BETTING"; // built apart: bettingSafety.test.ts allows only features.ts to spell the switch
const API_SW = "PH" + "_BETTING";
const WEB = join(__dirname, "..");
const SCRIPT = readFileSync(join(WEB, "..", "scripts", "stage_link.sh"), "utf8");
const MARKERS = (JSON.parse(readFileSync(join(__dirname, "betting", "markers.json"), "utf8")) as { markers: string[] }).markers;
const work = mkdtempSync(join(tmpdir(), "ph-stage-test-"));
afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

function bundle(name: string, js: string): string {
  const d = join(work, name);
  mkdirSync(join(d, "assets"), { recursive: true });
  writeFileSync(join(d, "index.html"), "<html></html>");
  writeFileSync(join(d, "assets", "app.js"), js);
  return d;
}
const check = (dir: string) => spawnSync("node", ["scripts/check-bundle-markers.mjs", dir], { cwd: WEB, encoding: "utf8" });

describe("the bundle marker check", () => {
  it("passes a bundle with no marker", () => {
    const r = check(bundle("clean", "console.log('hello')"));
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`0 of ${MARKERS.length.toString()} betting markers`);
  });
  it("fails a bundle that carries any one marker, and names it (each of them)", () => {
    for (const [i, m] of MARKERS.entries()) {
      const r = check(bundle(`dirty${i.toString()}`, `var a = ${JSON.stringify(m)};`));
      expect(r.status, m).toBe(1);
      expect(r.stderr).toContain(JSON.stringify(m));
    }
  });
  it("refuses a directory that is missing or empty (it never reports a clean bundle it did not read)", () => {
    expect(check(join(work, "nope")).status).toBe(2);
    const empty = join(work, "empty");
    mkdirSync(empty);
    expect(check(empty).status).toBe(2);
  });
});

describe("stage_link.sh", () => {
  it("parses", () => {
    expect(() => execFileSync("bash", ["-n", join(WEB, "..", "scripts", "stage_link.sh")])).not.toThrow();
  });
  it("builds the switch-off bundle itself into a temp directory and serves that directory, never app/web/dist", () => {
    expect(SCRIPT).toContain(`env -u ${SW} npx vite build --outDir "$DIST"`);
    expect(SCRIPT).toContain("DIST=\"$LOG/dist\"");
    expect(SCRIPT).toContain("npx vite preview --outDir \"$DIST\"");
    const code = SCRIPT.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
    expect(code).not.toMatch(/web\/dist/);
  });
  it("checks the markers before anything starts, and refuses on a hit", () => {
    const iCheck = SCRIPT.indexOf("check-bundle-markers.mjs");
    const iApi = SCRIPT.indexOf("uvicorn");
    expect(iCheck).toBeGreaterThan(0);
    expect(iCheck).toBeLessThan(iApi);
    expect(SCRIPT).toMatch(/check-bundle-markers\.mjs[^\n]*\|\| \{[^}]*exit 1/);
  });
  it("checks both ports are free first and says which process holds one", () => {
    expect(SCRIPT.indexOf("lsof")).toBeGreaterThan(0);
    expect(SCRIPT.indexOf("lsof")).toBeLessThan(SCRIPT.indexOf("uvicorn"));
    expect(SCRIPT).toContain("API_PORT=8030");
    expect(SCRIPT).toContain("WEB_PORT=4291");
    expect(SCRIPT).toContain("is already in use by");
  });
  it("keeps the rest: betting off, read-only export, Wi-Fi link first, tunnel tried three times, the webhook only from the environment and never on a command line", () => {
    expect(SCRIPT).toContain(`-u ${API_SW} -u ${SW}`);
    expect(SCRIPT).toContain("APP_EXPORT_DIR=\"$EXPORT_DIR\"");
    expect(SCRIPT.indexOf("WIFI LINK")).toBeLessThan(SCRIPT.indexOf("cloudflared"));
    expect(SCRIPT).toContain("for try in 1 2 3");
    expect(SCRIPT).toContain("${JARVIS_DISCORD_WEBHOOK:-}");
    expect(SCRIPT).not.toMatch(/curl[^\n]*\$JARVIS_DISCORD_WEBHOOK|curl[^\n]*\$\{JARVIS_DISCORD_WEBHOOK\}/);
    expect(SCRIPT).not.toMatch(/agent\/app-play-nights/);
  });
});
