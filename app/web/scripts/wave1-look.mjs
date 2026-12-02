// Looks at the wave-1 additions in a real browser: the one-prop run on the one-line page and the player card, at 375 px (3x screen) and 1280 px,
// both looks, both themes, motion ON (the rain is mid-fall in one capture and finished in the next). Prints the facts a reviewer needs: for each
// real prop its line, the chance stated, K, the stored distribution used, the filled dots, the canvas's pixel size against its CSS size.
// A developer tool; reads only. Run through drive.sh so the servers are the sanctioned ones:
//   DRIVE_EXPORT_DIR=<export dir> VISUAL_API_PORT=8171 VISUAL_WEB_PORT=5311 app/scripts/drive.sh app/web/scripts/wave1-look.mjs <outdir> [leg|card|slip]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
const [base, outDir, what = "leg"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const get = async (p) => (await fetch(new URL(p, base))).json();
const slates = what === "slip" ? [] : (await get("/api/slates")).map((s) => s.date).sort().reverse();
const b = await launch();
async function shotOf(sel, file) {
  const box = await b.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return {x:0,y:r.top+scrollY-8,width:innerWidth,height:r.height+16}})()`);
  if (!box) return console.log("no element", sel);
  const sh = await b.send("Page.captureScreenshot", { format: "png", clip: { ...box, scale: 1 } });
  writeFileSync(join(outDir, file), Buffer.from(sh.result.data, "base64"));
}

if (what === "slip") {
  // the slip: tap three line chips, open Run 1,000 nights, read the field, the tally and the joint chance beside it; both looks, both themes, 375 and 1280
  let bad = 0;
  for (const c of [
    { w: 375, dpr: 3, theme: "dark", mode: "simple" },
    { w: 375, dpr: 3, theme: "light", mode: "analyst" },
    { w: 1280, dpr: 1, theme: "light", mode: "simple" },
    { w: 1280, dpr: 1, theme: "dark", mode: "analyst" },
  ]) {
    const tag = `slip-${c.w}-${c.mode}-${c.theme}`;
    await b.send("Emulation.setDeviceMetricsOverride", { width: c.w, height: 900, deviceScaleFactor: c.dpr, mobile: c.w < 600 });
    await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: c.theme }, ...(process.env.WAVE1_REDUCED === "1" ? [{ name: "prefers-reduced-motion", value: "reduce" }] : [])] });
    await b.send("Page.navigate", { url: base });
    await sleep(600);
    await b.ev(`localStorage.clear(); localStorage.setItem('ph.welcomed','1'); localStorage.setItem('ph.tour','1'); localStorage.setItem('ph.name','T'); localStorage.setItem('ph.theme','${c.theme}'); localStorage.setItem('ph.mode','${c.mode}'); localStorage.setItem('ph.lens','base'); 0`);
    await b.send("Page.navigate", { url: base + "#/slip" });
    await sleep(250);
    await b.send("Page.reload");
    await sleep(900);
    await b.ev(`[...document.querySelectorAll('[role=tab]')].find(x=>/Build/.test(x.textContent))?.click(); 0`);
    if (!(await b.waitFor(`document.querySelector('.cb-linechip')`, 40000))) { console.log("FAIL no chips", tag); bad++; continue; }
    for (const i of [0, 2, 4]) { await b.ev(`document.querySelectorAll('.cb-linechip')[${i}]?.click(); 0`); await sleep(300); }
    if (!(await b.waitFor(`document.querySelector('.runslip-open')`, 20000))) { console.log("FAIL no run button", tag); bad++; continue; }
    const jointOnPage = await b.ev(`document.querySelector('.pn-exact b')?.innerText ?? null`);
    await shotOf(".runslip", `${tag}-folded.png`);
    await b.ev(`document.querySelector('.runslip-open').click(); 0`);
    await sleep(800);
    await shotOf(".runslip", `${tag}-mid.png`);
    await sleep(2200);
    await shotOf(".runslip", `${tag}-final.png`);
    const x = await b.ev(`(()=>{const t=s=>document.querySelector(s)?.innerText.replace(/\\s+/g,' ').trim()??null; const c=document.querySelector('.runslip-field'); return {chance:t('.runslip .run-chance'), tally:t('.runslip .run-tally'), final:document.querySelector('.runslip .run-tally span')?.dataset.final, wobble:!!document.querySelector('.runslip-wobble'), wobbleSay:t('.runslip-wobble-say'), canvas:c?{w:c.width,cssW:c.clientWidth,ratio:c.width/c.clientWidth,h:c.clientHeight}:null, over:document.documentElement.scrollWidth-innerWidth, motion:document.documentElement.dataset.motion}})()`);
    console.log(tag, JSON.stringify({ jointOnPage, ...x }));
    if (x.over > 0) { bad++; console.log("FAIL sideways scroll", tag); }
    const before = x.final;
    await b.ev(`document.querySelector('.runslip .run-again').click(); 0`);
    await sleep(2400);
    const after = await b.ev(`document.querySelector('.runslip .run-tally span')?.dataset.final`);
    console.log("  again: all-hit count before", before, "after", after, before === after ? "(same)" : "DIFFERENT");
    if (before !== after) bad++;
    // the step-through still works and is untouched
    const pn = await b.ev(`!!document.querySelector('.pn-open')`);
    if (!pn) { bad++; console.log("FAIL the Play 20 nights button is gone", tag); }
  }
  for (const x of b.problems) { bad++; console.log("PAGE PROBLEM", x); }
  b.close();
  console.log(bad ? `${bad} problem(s)` : "ALL OK");
  process.exit(bad ? 1 : 0);
}
const found = [];
const seen = new Set();
outer: for (const d of slates) {
  const day = await get(`/api/slates/${d}`);
  for (const g of day.games ?? []) {
    const gd = await get(`/api/games/${g.game_id}`);
    for (const pv of gd.players ?? []) {
      for (const stat of ["pts", "reb", "ast", "fg3m"]) {
        const p = pv.props?.[stat];
        if (!p || p.line_source !== "posted" || !["line_cal", "rung_cal"].includes(p.model_p_source) || seen.has(stat)) continue;
        seen.add(stat);
        found.push({ date: d, gid: g.game_id, pid: pv.player_id, name: pv.name, stat, line: p.line, chance: p.model_p_over });
      }
    }
    if (found.length >= 3) break outer;
  }
}
console.log("props", JSON.stringify(found));
const combos = [
  { w: 375, dpr: 3, theme: "dark", mode: "simple" },
  { w: 375, dpr: 3, theme: "light", mode: "analyst" },
  { w: 1280, dpr: 1, theme: "light", mode: "simple" },
  { w: 1280, dpr: 1, theme: "dark", mode: "analyst" },
];
let bad = 0;
async function setup(c, hash) {
  await b.send("Emulation.setDeviceMetricsOverride", { width: c.w, height: 900, deviceScaleFactor: c.dpr, mobile: c.w < 600 });
  const reduced = process.env.WAVE1_REDUCED === "1";
  await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: c.theme }, ...(reduced ? [{ name: "prefers-reduced-motion", value: "reduce" }] : [])] });
  await b.send("Page.navigate", { url: base });
  await sleep(600);
  await b.ev(`localStorage.clear(); localStorage.setItem('ph.welcomed','1'); localStorage.setItem('ph.tour','1'); localStorage.setItem('ph.name','T'); localStorage.setItem('ph.theme','${c.theme}'); localStorage.setItem('ph.mode','${c.mode}'); localStorage.setItem('ph.lens','base'); 0`);
  await b.send("Page.navigate", { url: base + hash });
  await sleep(250);
  await b.send("Page.reload");
  await sleep(900);
}
const facts = (host) => `(()=>{const q=s=>document.querySelector(${JSON.stringify(host)}+' '+s); const t=s=>q(s)?.innerText.replace(/\\s+/g,' ').trim()??null; const c=q('canvas'); return {chance:t('.run-chance'), tally:t('.run-tally'), final:q('.run-tally span')?.dataset.final??null, source:t('.run-source'), label:t('.run-label'), dotsOn:document.querySelectorAll(${JSON.stringify(host)}+' .dotplot .dot.on').length, dots:document.querySelectorAll(${JSON.stringify(host)}+' .dotplot .dot').length, dotSay:t('.run-dots-say'), canvas:c?{w:c.width,h:c.height,cssW:c.clientWidth,cssH:c.clientHeight,ratio:c.width/c.clientWidth}:null, over:document.documentElement.scrollWidth-innerWidth, motion:document.documentElement.dataset.motion}})()`;
const targets = what === "leg" || what === "lab" ? found.map((f) => ({ ...f, hash: `#/leg/${f.gid}/${f.pid}/${f.stat}`, host: what === "lab" ? ".xp-lab .run" : ".leg-head + .run" })) : found.slice(0, 1).map((f) => ({ ...f, hash: `#/player/${f.gid}/${f.pid}?stat=${f.stat}`, host: ".pc-prop .run" }));
for (const [ti, f] of targets.entries()) {
  for (const [ci, c] of combos.entries()) {
    if (ti > 0 && ci > 1) continue;
    const tag = `${what}-${f.stat}-${c.w}-${c.mode}-${c.theme}`;
    await setup(c, f.hash);
    if (!(await b.waitFor(`document.querySelector('${f.host} .run-open')`, 40000))) { console.log("FAIL no run button", tag); bad++; continue; }
    const folded = await b.ev(`document.querySelectorAll('${f.host} canvas').length`);
    if (what === "lab") {
      // the minutes what-if: three more minutes, then run. The chance is the model-only one the lab prints in that state, in its own words.
      for (let i = 0; i < 3; i++) await b.ev(`document.querySelector('[aria-label="One more minute"]')?.click(); 0`);
      await sleep(300);
    }
    await shotOf(f.host, `${tag}-folded.png`);
    await b.ev(`document.querySelector('${f.host} .run-open').click(); 0`);
    await sleep(900);
    await shotOf(f.host, `${tag}-mid.png`);
    await sleep(2400);
    await shotOf(f.host, `${tag}-final.png`);
    const x = await b.ev(facts(f.host));
    console.log(tag, JSON.stringify({ line: f.line, chanceOnPage: f.chance, foldedCanvases: folded, ...x }));
    if (x.over > 0) { bad++; console.log("FAIL sideways scroll", tag); }
    const want = process.env.WAVE1_REDUCED === "1" ? "off" : "full";
    if (x.motion !== want) { bad++; console.log(`FAIL motion is ${x.motion}, wanted ${want}`, tag); }
    // Run again: a fresh thousand, the same split
    const before = await b.ev(`document.querySelector(${JSON.stringify(f.host)}+' .run-tally span').dataset.final`);
    await b.ev(`document.querySelector('${f.host} .run-again').click(); 0`);
    await sleep(2800);
    const after = await b.ev(`document.querySelector(${JSON.stringify(f.host)}+' .run-tally span').dataset.final`);
    console.log("  again: split before", before, "after", after, before === after ? "(same)" : "DIFFERENT");
    if (before !== after) bad++;
  }
}
for (const x of b.problems) { bad++; console.log("PAGE PROBLEM", x); }
b.close();
console.log(bad ? `${bad} problem(s)` : "ALL OK");
process.exit(bad ? 1 : 0);
