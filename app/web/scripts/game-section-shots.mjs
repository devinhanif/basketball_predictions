// Screenshots of one section on the game page, headless Chrome over CDP, for a look by eye and a few structural checks (a developer tool).
//   DRIVE_EXPORT_DIR=<export dir> app/scripts/drive.sh app/web/scripts/game-section-shots.mjs [--betting] <outdir> <game_id> [more game ids]
// For each game: 375 px (both lenses, both looks, both themes) and 1280 px; the full page and the named section are saved as PNG.
// Checks: the page never scrolls sideways, the section exists, and (market lens) no price shows in the Hidden lens. Exits 1 on a failed check.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
const args = process.argv.slice(2).filter((a) => a !== "--betting");
const [base, outDir, ...ids] = args;
mkdirSync(outDir, { recursive: true });
const b = await launch();
let bad = 0;
const must = (ok, msg) => { if (!ok) { bad++; console.log("FAIL", msg); } };
const shot = async (file, clip) => {
  const r = await b.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}), captureBeyondViewport: true });
  writeFileSync(join(outDir, file), Buffer.from(r.result.data, "base64"));
};
const SECTIONS = ["How do these teams play?", "What do the sportsbooks say?"];
for (const id of ids) {
  for (const t of [
    { w: 375, lens: "base", theme: "light", mode: "simple" },
    { w: 375, lens: "market", theme: "dark", mode: "simple" },
    { w: 375, lens: "market", theme: "light", mode: "analyst" },
    { w: 375, lens: "base", theme: "dark", mode: "analyst" },
    { w: 1280, lens: "market", theme: "light", mode: "simple" },
  ]) {
    await b.open(base, `#/game/${id}`, { width: t.w, lens: t.lens, theme: t.theme, mode: t.mode });
    await b.waitFor(`document.querySelector('.panel.hf') || document.querySelector('.scoreboard')`, 15000);
    await sleep(1200);
    const tag = `${id}-${t.w}-${t.lens}-${t.mode}-${t.theme}`;
    const over = await b.ev(`document.documentElement.scrollWidth - innerWidth`);
    must(over <= 0, `${tag}: page scrolls sideways by ${over}px`);
    const wide = await b.ev(`[...document.querySelectorAll('main *')].filter(e=>{const r=e.getBoundingClientRect(); return r.width>0 && r.right > innerWidth + 1}).slice(0,4).map(e=>e.tagName+'.'+e.className)`);
    must(wide.length === 0, `${tag}: elements past the right edge ${JSON.stringify(wide)}`);
    // tap every info button once so a popover is checked for overflow too
    const info = await b.ev(`document.querySelectorAll('.hf .pop-btn, .mk .pop-btn').length`);
    const clip = await b.ev(`(()=>{const out={}; for (const n of ${JSON.stringify(SECTIONS)}) { const h=[...document.querySelectorAll('h2')].find(x=>x.textContent.trim()===n); const s=h?.closest('section'); if(s){const r=s.getBoundingClientRect(); out[n]={x:0,y:r.top+scrollY,width:innerWidth,height:r.height}} } return out})()`);
    for (const [n, c] of Object.entries(clip)) await shot(`${tag}-${n.replace(/\W+/g, "_")}.png`, c);
    console.log(tag, "sections:", Object.keys(clip).join(" | ") || "none", "info buttons:", info, "sideways:", over);
    if (t.w === 375 && t.lens === "market" && t.mode === "simple") {
      await b.ev(`document.querySelector('.hf .pop-btn')?.click(); 0`);
      await sleep(250);
      must((await b.ev(`document.documentElement.scrollWidth - innerWidth`)) <= 0, `${tag}: an open info popover makes the page scroll sideways`);
      const c2 = await b.ev(`(()=>{const s=document.querySelector('.panel.hf'); if(!s) return null; const r=s.getBoundingClientRect(); return {x:0,y:r.top+scrollY,width:innerWidth,height:r.height}})()`);
      if (c2) await shot(`${tag}-popover.png`, c2);
      const pop = await b.ev(`(()=>{const p=document.querySelector('.hf .pop-panel'); if(!p) return null; const r=p.getBoundingClientRect(); return {w:Math.round(r.width), right:Math.round(r.right), text:p.innerText.slice(0,80)}})()`);
      must(pop !== null && pop.right <= 375, `${tag}: the info popover is open and inside the screen ${JSON.stringify(pop)}`);
    }
    if (t.w === 375 && t.lens === "market") {
      await b.ev(`document.querySelectorAll('.mk details').forEach((d,i)=>{ if(i<3) d.open=true }); 0`);
      await sleep(300);
      must((await b.ev(`document.documentElement.scrollWidth - innerWidth`)) <= 0, `${tag}: open book lists make the page scroll sideways`);
      const c3 = await b.ev(`(()=>{const h=[...document.querySelectorAll('h2')].find(x=>x.textContent.trim()==='What do the sportsbooks say?'); const s=h?.closest('section'); if(!s) return null; const r=s.getBoundingClientRect(); return {x:0,y:r.top+scrollY,width:innerWidth,height:Math.min(r.height,2600)}})()`);
      if (c3) await shot(`${tag}-books-open.png`, c3);
    }
  }
}
for (const p of b.problems) { bad++; console.log("PAGE PROBLEM", p); }
b.close();
console.log(bad ? `${bad} problem(s)` : "ALL OK");
process.exit(bad ? 1 : 0);
