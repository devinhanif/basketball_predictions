// Drives the parlay finder and the slip in headless Chrome against whatever API the servers point at (DRIVE_EXPORT_DIR for a real export):
//   DRIVE_EXPORT_DIR=<export dir> app/scripts/drive.sh app/web/scripts/finder-drive.mjs <outdir>
// Checks: no percent beside a belief chip, the what-if sentence, results with a belief, no price word with the switch off, "Put on the slip"
// asks before it replaces, the slip page never scrolls sideways at 375 px. Saves screenshots. Exits 1 on a failed check or a page error.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
const [base, outDir] = process.argv.slice(2).filter((a) => a !== "--betting");
mkdirSync(outDir, { recursive: true });
const b = await launch();
let bad = 0;
const must = (ok, msg) => { if (!ok) { bad++; console.log("FAIL", msg); } else console.log("ok  ", msg); };
const shot = async (file) => writeFileSync(join(outDir, file), Buffer.from((await b.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true })).result.data, "base64"));
const txt = (sel) => b.ev(`document.querySelector(${JSON.stringify(sel)})?.innerText.replace(/\\s+/g,' ').slice(0,6000) ?? ''`);
for (const t of [{ w: 375, lens: "base", theme: "light", mode: "simple" }, { w: 1280, lens: "market", theme: "dark", mode: "analyst" }]) {
  const tag = `${t.w}-${t.lens}-${t.mode}-${t.theme}`;
  await b.open(base, "#/slip", { width: t.w, lens: t.lens, theme: t.theme, mode: t.mode });
  await b.waitFor(`[...document.querySelectorAll('[role=tab]')].some(x=>/Finder/.test(x.textContent))`, 90000);
  await sleep(3000); // the real export is slow to mount: a tap before the tabs are live is lost
  await b.ev(`[...document.querySelectorAll('[role=tab]')].find(x=>/Finder/.test(x.textContent))?.click(); 0`);
  must(await b.waitFor(`document.querySelector('.cb-finder')`, 15000), `${tag}: the finder opens`);
  await b.waitFor(`document.querySelector('.cb-finder .cb-chips .cb-linechip')`, 20000);
  const chips = await b.ev(`[...document.querySelectorAll('#cf-belief-l ~ .cb-chips .cb-linechip, .cb-finder .field:first-of-type .cb-linechip')].map(x=>x.textContent.trim())`);
  console.log(tag, "belief chips:", JSON.stringify(chips.slice(0, 4)), "of", chips.length);
  must(chips.length > 0 && chips.every((c) => !/%|\d/.test(c)), `${tag}: belief chips carry the team code and no number`);
  must(/not checked against results the way player lines are/.test(await txt(".cb-finder")), `${tag}: the what-if sentence is on the finder`);
  must(await b.waitFor(`[...document.querySelectorAll('.cb-finder .btn')].some(x=>/Find parlays/.test(x.textContent) && !x.disabled)`, 60000), `${tag}: the lines have loaded`);
  // pick the first team, ask
  await b.ev(`document.querySelector('.cb-finder .cb-linechip')?.click(); 0`);
  await sleep(300);
  await b.ev(`[...document.querySelectorAll('.cb-finder .btn')].find(x=>/Find parlays/.test(x.textContent))?.click(); 0`);
  must(await b.waitFor(`document.querySelector('.cb-finder .cb-big, .cf-none')`, 30000), `${tag}: an answer (parlays or a plain reason)`);
  const body = await txt(".cb-finder");
  must(!/payout|stake|\$/i.test(body.replace(/Cents per \$1 of payout/g, "")), `${tag}: no price word on the finder with the switch off`);
  must(/hit less often than shown/.test(body) || /No parlay fits/.test(body), `${tag}: the best-of-many sentence (or a reason) is shown`);
  must(!/checked win/i.test(body), `${tag}: no 'checked win chance' wording`);
  const n = await b.ev(`document.querySelectorAll('.cb-finder .cf-legs').length`);
  console.log(tag, "parlays shown:", n, "|", (await txt(".cb-finder .cf-legs")).slice(0, 220));
  await shot(`finder-${tag}.png`);
  must((await b.ev(`document.documentElement.scrollWidth - innerWidth`)) <= 0, `${tag}: no sideways scroll`);
  if (n > 0) {
    await b.ev(`[...document.querySelectorAll('.cb-finder .btn.small')].find(x=>/Put on the slip/.test(x.textContent))?.click(); 0`);
    await sleep(300);
    must(/On the slip/.test(await txt(".cb-finder")), `${tag}: an empty slip takes the parlay without a question`);
    // a second, different parlay asks first
    const second = await b.ev(`(()=>{const bs=[...document.querySelectorAll('.cb-finder .btn.small')].filter(x=>/Put on the slip/.test(x.textContent)); if(bs.length<2) return false; bs[1].click(); return true})()`);
    await sleep(300);
    if (second) must(/Replace the \d+ legs? on your slip/.test(await txt(".cb-finder")) && /Keep my slip/.test(await txt(".cb-finder")), `${tag}: a second parlay asks before replacing the slip`);
    await shot(`finder-asking-${tag}.png`);
  }
  // the slip: Build tab, then the page for stray sideways scroll; the what-if panel
  await b.ev(`[...document.querySelectorAll('[role=tab]')].find(x=>/Build/.test(x.textContent))?.click(); 0`);
  await sleep(600);
  must(!/to win/.test(await txt(".cb-build")), `${tag}: the slip has no 'to win' leg or chip`);
  must(/not checked against results the way player lines are/.test(await txt(".cb-build")) || !(await b.ev(`!!document.querySelector('#cb-given-h')`)), `${tag}: the what-if panel says where its split point comes from`);
  await shot(`slip-${tag}.png`);
  must((await b.ev(`document.documentElement.scrollWidth - innerWidth`)) <= 0, `${tag}: slip page, no sideways scroll`);
}
for (const p of b.problems) { bad++; console.log("PAGE PROBLEM", p); }
b.close();
console.log(bad ? `${bad} problem(s)` : "ALL OK");
process.exit(bad ? 1 : 0);
