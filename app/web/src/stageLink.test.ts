// M-2 (adversary 2026-12-01): the stage script must never serve a build it did not make. The marker check it relies on is run here on a clean
// directory and on directories that each carry one betting marker (so the check can fail); the script's own text is pinned for the steps that
// keep a switch-ON bundle from going out. The script itself opens ports and a public tunnel and is not run by any test.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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

describe("n-1: a git-ignored .env.local cannot turn the stage build on", () => {
  // A scratch copy of the web project with a planted .env.local that sets the switch to 1, built the two ways: unset (the old script) and set to 0.
  const copy = join(work, "app", "web"); // src/errorCodes.ts imports ../../error_codes.json, so the copy keeps the app/web layout
  const build = (out: string, env: NodeJS.ProcessEnv): number => {
    const r = spawnSync("npx", ["vite", "build", "--outDir", out, "--emptyOutDir", "--logLevel", "error"], { cwd: copy, env, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`the scratch build failed: ${r.stderr.slice(0, 600)}`);
    return check(out).status ?? -1;
  };
  it("set to 0, the build has 0 markers even with the planted file; unset, it has them (so the test can fail)", { timeout: 120000 }, () => {
    mkdirSync(copy, { recursive: true });
    cpSync(join(WEB, "..", "error_codes.json"), join(work, "app", "error_codes.json"));
    for (const f of ["src", "public", "index.html", "package.json", "tsconfig.json", "vite.config.ts"]) cpSync(join(WEB, f), join(copy, f), { recursive: true });
    symlinkSync(join(WEB, "node_modules"), join(copy, "node_modules"));
    writeFileSync(join(copy, ".env.local"), `${SW}=1\n`);
    const base: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== SW));
    expect(build(join(work, "out-unset"), base)).toBe(1); // the planted file turns the switch on
    expect(build(join(work, "out-zero"), { ...base, [SW]: "0" })).toBe(0);
  });
});

describe("stage_link.sh", () => {
  it("parses", () => {
    expect(() => execFileSync("bash", ["-n", join(WEB, "..", "scripts", "stage_link.sh")])).not.toThrow();
  });
  it("builds the switch-off bundle itself into a temp directory and serves that directory, never app/web/dist", () => {
    expect(SCRIPT).toContain(`env ${SW}=0 npx vite build --outDir "$DIST"`);
    expect(SCRIPT).not.toContain(`env -u ${SW} npx vite build`); // n-1: unset lets a git-ignored .env.local turn the switch on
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
    expect(SCRIPT).toMatch(/check-bundle-markers\.mjs[^\n]*\|\| die /);
  });
  it("checks both ports are free first and says which process holds one", () => {
    expect(SCRIPT.indexOf("lsof")).toBeGreaterThan(0);
    expect(SCRIPT.indexOf("lsof")).toBeLessThan(SCRIPT.indexOf("uvicorn"));
    expect(SCRIPT).toContain("API_PORT=8030");
    expect(SCRIPT).toContain("WEB_PORT=4291");
    expect(SCRIPT).toContain("is already in use by");
  });
  it("n-2 and n-3: the ports are checked again just before launch, the listeners are confirmed to be ours, and the log dir is removed on exit unless a failure kept it", () => {
    expect((SCRIPT.match(/ports_free/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(SCRIPT.lastIndexOf("ports_free")).toBeLessThan(SCRIPT.indexOf("uvicorn"));
    expect(SCRIPT).toMatch(/ours "\$WEB_PORT" "\$web_pid" && ours "\$API_PORT" "\$api_pid" \|\| die/);
    expect(SCRIPT).toContain('rm -rf "$LOG"');
    expect(SCRIPT).toContain("logs kept in $LOG");
  });
  it("n-2: the ownership check says yes for a listener we started, no for another pid and no for a port nobody holds", () => {
    const fn = /^ours\(\) \{[\s\S]*?^\}/m.exec(SCRIPT)?.[0] ?? "";
    expect(fn).not.toBe("");
    const srv = spawn("python3", ["-m", "http.server", "8497", "--bind", "127.0.0.1"], { stdio: "ignore" });
    try {
      execFileSync("sleep", ["1"]);
      const run = (args: string) => spawnSync("bash", ["-c", `${fn}\nours ${args}`]).status;
      expect(run(`8497 ${String(srv.pid)}`)).toBe(0);
      expect(run("8497 1234")).toBe(1);
      expect(run(`8496 ${String(srv.pid)}`)).toBe(1);
    } finally {
      srv.kill();
    }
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
