// The soft orbit pass (2026-12-02): every screen of the list below at 375 px and 1280 px, both looks, both themes, plus one 375 px capture with
// motion off. Writes a full-page PNG for each and counts the visible words in <main> at 375 px (Simple, dark; text that is displayed, so a closed
// Explain or info panel does not count). Fails on sideways scroll at 375 px. Reads only; the servers are the caller's (app/scripts/drive.sh).
//   DRIVE_EXPORT_DIR=<export dir> app/scripts/drive.sh app/web/scripts/orbit-look.mjs <outdir> [--quick] [--betting]
// Screens are named <name>=<hash>; {G} {P} {S} are filled from the real export's tonight (first game with a checked prop).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const args = process.argv.slice(2);
const quick = args.includes("--quick");
const betting = args.includes("--betting");
const [base, outDir] = args.filter((a) => !a.startsWith("--"));
mkdirSync(outDir, { recursive: true });
const G = process.env.ORBIT_GAME ?? "0022600327";
const P = process.env.ORBIT_PLAYER ?? "1642450";
const S = process.env.ORBIT_STAT ?? "pts";
const SCREENS = [
  ["tonight", "#/"],
  ["teams", "#/teams"],
  ["game", `#/game/${G}`],
  ["game-market", `#/game/${G}`, "market"],
  ["props", "#/props"],
  ["player", `#/player/${G}/${P}?stat=${S}`],
  ["leg", `#/leg/${G}/${P}/${S}`],
  ["slip", "#/slip"],
  ["combo", "#/combo"],
  ["explore", "#/discover"],
  ["learn", "#/shapes"],
  ["record", "#/record"],
  ["scorecard", "#/scorecard"],
  ["terms", "#/terms"],
  ["settings", "#/prefs"],
  ["errors", "#/help/errors"],
  ["notfound", "#/no-such-screen"],
  ...(betting ? [["picks", "#/picks"], ["signals", "#/signals"], ["history", "#/history"], ["alerts", "#/alerts"]] : []),
];
const LOOKS = quick
  ? [{ w: 375, theme: "dark", mode: "simple" }, { w: 375, theme: "light", mode: "analyst" }]
  : [
      { w: 375, theme: "dark", mode: "simple" },
      { w: 375, theme: "light", mode: "simple" },
      { w: 375, theme: "dark", mode: "analyst" },
      { w: 375, theme: "light", mode: "analyst" },
      { w: 1280, theme: "dark", mode: "simple" },
      { w: 1280, theme: "light", mode: "analyst" },
    ];
const b = await launch();
let bad = 0;
const words = {};
for (const [name, hash, lens] of SCREENS) {
  for (const t of LOOKS) {
    const tag = `${name}-${t.w}-${t.mode}-${t.theme}`;
    await b.open(base, hash, { width: t.w, lens: lens ?? "learn", theme: t.theme, mode: t.mode });
    await b.waitFor(`document.querySelector('main h1, main h2, main [role=alert], main .state')`, 60000).catch(() => undefined);
    await sleep(Number(process.env.LOOK_WAIT ?? 2500));
    const info = await b.ev(
      `(()=>{const m=document.querySelector('main');const txt=m?m.innerText:'';return {words:(txt.match(/\\S+/g)||[]).length,over:document.documentElement.scrollWidth-innerWidth,mono:[...document.querySelectorAll('main *')].filter(e=>/mono/i.test(getComputedStyle(e).fontFamily)).length}})()`,
    );
    if (t.w === 375 && t.mode === "simple" && t.theme === "dark") words[name] = info.words;
    console.log(tag, JSON.stringify(info));
    if (t.w === 375 && info.over > 0) {
      bad++;
      console.log("FAIL sideways scroll", tag, info.over);
    }
    const shot = await b.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    writeFileSync(join(outDir, `${tag}.png`), Buffer.from(shot.result.data, "base64"));
  }
  // motion off (the Settings choice): the page must be complete with nothing moving
  await b.open(base, hash, { width: 375, lens: lens ?? "learn", theme: "dark", mode: "simple" });
  await b.ev(`localStorage.setItem('ph.motion','off'); 0`);
  await b.send("Page.reload");
  await sleep(Number(process.env.LOOK_WAIT ?? 2500));
  const still = await b.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  writeFileSync(join(outDir, `${name}-375-simple-dark-motionoff.png`), Buffer.from(still.result.data, "base64"));
}
writeFileSync(join(outDir, "words.json"), JSON.stringify(words, null, 1));
console.log("WORDS", JSON.stringify(words));
for (const x of b.problems) {
  bad++;
  console.log("PAGE PROBLEM", x);
}
b.close();
console.log(bad ? `${bad} problem(s)` : "ALL OK");
process.exit(bad ? 1 : 0);
