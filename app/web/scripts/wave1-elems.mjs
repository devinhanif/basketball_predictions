// Element captures for the wave-1 look review (a developer tool; reads only): the player card's first prop (the game-shape bars), its tap-for-range
// panel (the 20 dots, the plain line, the bands), the over/under switch re-running the dots, and the one-line page's "Twenty nights like tonight".
//   DRIVE_EXPORT_DIR=<export> VISUAL_API_PORT=8173 VISUAL_WEB_PORT=5313 app/scripts/drive.sh app/web/scripts/wave1-elems.mjs <outdir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const [base, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const get = async (p) => (await fetch(new URL(p, base))).json();
const b = await launch();
let f = null;
for (const d of (await get("/api/slates")).map((s) => s.date).sort().reverse()) {
  for (const g of (await get(`/api/slates/${d}`)).games ?? []) {
    const gd = await get(`/api/games/${g.game_id}`);
    const pv = (gd.players ?? []).find((x) => x.props?.pts?.line_source === "posted" && ["line_cal", "rung_cal"].includes(x.props.pts.model_p_source));
    if (pv) {
      f = { gid: g.game_id, pid: pv.player_id };
      break;
    }
  }
  if (f) break;
}
const shotOf = async (sel, file) => {
  const box = await b.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return {x:Math.max(0,r.left-8),y:r.top+scrollY-8,width:Math.min(innerWidth,r.width+16),height:r.height+16}})()`);
  if (!box) return console.log("no element", sel);
  await sleep(120);
  const sh = await b.send("Page.captureScreenshot", { format: "png", clip: { ...box, scale: 1 }, captureBeyondViewport: true });
  writeFileSync(join(outDir, file), Buffer.from(sh.result.data, "base64"));
};
for (const c of [
  { w: 375, theme: "dark", mode: "simple" },
  { w: 375, theme: "light", mode: "analyst" },
  { w: 1280, theme: "light", mode: "simple" },
]) {
  const tag = `${String(c.w)}-${c.mode}-${c.theme}`;
  await b.send("Emulation.setDeviceMetricsOverride", { width: c.w, height: 900, deviceScaleFactor: c.w < 600 ? 3 : 1, mobile: c.w < 600 });
  await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: c.theme }, { name: "prefers-reduced-motion", value: "no-preference" }] });
  await b.send("Page.navigate", { url: base });
  await sleep(700);
  await b.ev(`localStorage.clear(); localStorage.setItem('ph.welcomed','1'); localStorage.setItem('ph.tour','1'); localStorage.setItem('ph.name','T'); localStorage.setItem('ph.theme','${c.theme}'); localStorage.setItem('ph.mode','${c.mode}'); localStorage.setItem('ph.lens','base'); localStorage.setItem('ph.motion','full'); 0`);
  await b.send("Page.navigate", { url: `${base}#/player/${f.gid}/${String(f.pid)}?stat=pts` });
  await sleep(250);
  await b.send("Page.reload");
  await sleep(1500);
  await b.waitFor(`document.querySelector('.pc-prop .mb-list')`, 20000);
  await shotOf(".pc-prop", `card-prop-${tag}.png`);
  await b.ev(`document.querySelector('.pc-prop .pop-btn-chance, .pc-prop .pc-now button')?.click(); 0`);
  await sleep(700);
  await shotOf(".pop-panel, [role=dialog], .pop", `card-range-${tag}.png`);
  const dots = await b.ev(`({ on: document.querySelectorAll('.pop .dotplot .dot.on, [role=dialog] .dotplot .dot.on').length, all: document.querySelectorAll('.pop .dotplot .dot, [role=dialog] .dotplot .dot').length, say: document.querySelector('.pop-dots-say')?.innerText ?? null, big: document.querySelector('.pop-big')?.innerText ?? null })`);
  console.log(tag, "range panel", JSON.stringify(dots));
  await b.send("Page.navigate", { url: `${base}#/leg/${f.gid}/${String(f.pid)}/pts` });
  await sleep(1800);
  await shotOf(".dist-dots, .fan", `leg-dist-${tag}.png`);
}
for (const x of b.problems) console.log("PAGE PROBLEM", x);
b.close();
