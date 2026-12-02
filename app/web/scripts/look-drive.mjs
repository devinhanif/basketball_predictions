// Real-export look at a list of routes: 375 px and 1280 px, both looks, both themes. Writes a full-page PNG for each, prints the h1, the document title
// and every h2/h3, and fails on sideways scroll. Reads only; the server is the caller's (app/scripts/drive.sh with DRIVE_EXPORT_DIR for a real export).
//   DRIVE_EXPORT_DIR=<export dir> app/scripts/drive.sh app/web/scripts/look-drive.mjs [--betting] <outdir> <name=hash> [<name=hash> ...]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
const args = process.argv.slice(2).filter((a) => a !== "--betting");
const [base, outDir, ...pages] = args;
mkdirSync(outDir, { recursive: true });
const b = await launch();
let bad = 0;
const lens = process.env.LOOK_LENS ?? "market";
for (const p of pages) {
  const [name, ...rest] = p.split("=");
  const hash = rest.join("=");
  for (const t of [{ w: 375, theme: "light", mode: "simple" }, { w: 375, theme: "dark", mode: "analyst" }, { w: 375, theme: "light", mode: "analyst" }, { w: 375, theme: "dark", mode: "simple" }, { w: 1280, theme: "light", mode: "simple" }]) {
    const tag = `${name}-${t.w}-${t.mode}-${t.theme}`;
    await b.open(base, hash, { width: t.w, lens, theme: t.theme, mode: t.mode });
    await b.waitFor(`document.querySelector('main h1, main h2')`, 60000);
    await sleep(Number(process.env.LOOK_WAIT ?? 3500));
    const info = await b.ev(`(()=>{const t=e=>e.innerText.replace(/\\s+/g,' ').trim();return {title:document.title,h1:[...document.querySelectorAll('main h1')].map(t),h:[...document.querySelectorAll('main h2,main h3')].map(e=>e.tagName+' '+t(e)).slice(0,60),over:document.documentElement.scrollWidth-innerWidth}})()`);
    console.log(tag, JSON.stringify(info));
    if (info.over > 0) { bad++; console.log("FAIL sideways scroll", tag, info.over); }
    const shot = await b.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    writeFileSync(join(outDir, `${tag}.png`), Buffer.from(shot.result.data, "base64"));
    const sel = process.env.LOOK_FOCUS;
    if (sel) {
      const box = await b.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView(); const r=e.getBoundingClientRect(); return {x:0,y:r.top+scrollY-12,width:innerWidth,height:Math.min(r.height+24,1400)}})()`);
      if (box) {
        const sh = await b.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...box, scale: 1 } });
        writeFileSync(join(outDir, `${tag}-focus.png`), Buffer.from(sh.result.data, "base64"));
      } else console.log("no element for focus", tag);
    }
  }
}
for (const x of b.problems) { bad++; console.log("PAGE PROBLEM", x); }
b.close();
console.log(bad ? `${bad} problem(s)` : "ALL OK");
process.exit(bad ? 1 : 0);
