// A newcomer's tour of the main screens on a real export, motion ON, for the wave-1 look review: Tonight, the props list, a game page, a player
// card (with a picked game shape), the one-line page with "Run 1,000 nights", the slip with "Run 1,000". For each screen it captures the first
// frames (about 60 ms and 150 ms after the screen is entered: is it readable yet, does it enter) and the rest, at 375 px (3x) and 1280 px, both
// looks, both themes. It also prints which motion primitives each screen carries (screen enter, scan line, typed label, stagger, press), so a
// screen that "feels dead" shows up as a row of zeros. A developer tool; reads only:
//   DRIVE_EXPORT_DIR=<export> VISUAL_API_PORT=8171 VISUAL_WEB_PORT=5311 app/scripts/drive.sh app/web/scripts/wave1-tour.mjs <outdir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const [base, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const get = async (p) => (await fetch(new URL(p, base))).json();
const b = await launch();

// a prop with a checked chance and a stored distribution, from the latest slate with one
let f = null;
for (const d of (await get("/api/slates")).map((s) => s.date).sort().reverse()) {
  for (const g of (await get(`/api/slates/${d}`)).games ?? []) {
    const gd = await get(`/api/games/${g.game_id}`);
    for (const pv of gd.players ?? []) {
      const p = pv.props?.pts;
      if (!p || p.line_source !== "posted" || !["line_cal", "rung_cal"].includes(p.model_p_source)) continue;
      const dist = await fetch(new URL(`/api/distribution/${g.game_id}/${pv.player_id}/pts`, base));
      if (!dist.ok || (await dist.json()).locked) continue;
      f = { date: d, gid: g.game_id, pid: pv.player_id, name: pv.name };
      break;
    }
    if (f) break;
  }
  if (f) break;
}
if (!f) throw new Error("no prop to tour");
console.log("touring", JSON.stringify(f));

const screens = [
  { key: "tonight", hash: `#/?date=${f.date}` },
  { key: "props", hash: "#/props" },
  { key: "game", hash: `#/game/${f.gid}` },
  { key: "card", hash: `#/player/${f.gid}/${String(f.pid)}?stat=pts` },
  { key: "leg", hash: `#/leg/${f.gid}/${String(f.pid)}/pts`, run: ".leg-head + .run" },
  { key: "slip", hash: "#/slip", slip: true },
];
const combos = (process.env.TOUR_COMBOS ?? "375-dark-simple,375-light-analyst,1280-light-simple,1280-dark-analyst").split(",").map((c) => {
  const [w, theme, mode] = c.split("-");
  return { w: Number(w), theme, mode, dpr: Number(w) < 600 ? 3 : 1 };
});
const only = process.env.TOUR_SCREENS ? process.env.TOUR_SCREENS.split(",") : null;
const shot = async (file) => {
  const sh = await b.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, file), Buffer.from(sh.result.data, "base64"));
};
const primitives = `(() => {
  // every element whose own or ::after animation is a motion primitive (so a class added to motion.css later is seen too)
  const all = [...document.querySelectorAll('main *, .app-main *, body *')];
  const own = (name) => all.filter((e) => getComputedStyle(e).animationName.split(', ').includes(name)).length;
  const after = (name) => all.filter((e) => getComputedStyle(e, '::after').animationName.split(', ').includes(name)).length;
  return { motion: document.documentElement.dataset.motion, typing: own('m-type'), scan: after('m-scan'), stagger: own('m-rise-soft') + own('m-rise'), fall: own('m-fall'), sideways: document.documentElement.scrollWidth - innerWidth };
})()`;

for (const c of combos) {
  await b.send("Emulation.setDeviceMetricsOverride", { width: c.w, height: c.w < 600 ? 812 : 860, deviceScaleFactor: c.dpr, mobile: c.w < 600 });
  await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: c.theme }, { name: "prefers-reduced-motion", value: "no-preference" }] });
  await b.send("Page.navigate", { url: base });
  await sleep(700);
  await b.ev(`localStorage.clear(); localStorage.setItem('ph.welcomed','1'); localStorage.setItem('ph.tour','1'); localStorage.setItem('ph.name','T'); localStorage.setItem('ph.theme','${c.theme}'); localStorage.setItem('ph.mode','${c.mode}'); localStorage.setItem('ph.lens','base'); localStorage.setItem('ph.motion','full'); 0`);
  await b.send("Page.reload");
  await sleep(1500);
  for (const s of screens) {
    if (only && !only.includes(s.key)) continue;
    const tag = `${s.key}-${String(c.w)}-${c.mode}-${c.theme}`;
    // enter the screen the way a reader does (a hash change inside the app), then catch its first frames
    await b.ev(`location.hash = ${JSON.stringify(s.hash)}; 0`);
    await sleep(60);
    await shot(`${tag}-t060.png`);
    await sleep(90);
    await shot(`${tag}-t150.png`);
    await sleep(1600);
    const prim = await b.ev(primitives);
    await shot(`${tag}-rest.png`);
    console.log(tag, JSON.stringify(prim));
    if (s.run) {
      if (await b.waitFor(`document.querySelector('${s.run} .run-open')`, 20000)) {
        await b.ev(`document.querySelector('${s.run}').scrollIntoView({ block: 'start' }); document.querySelector('${s.run} .run-open').click(); 0`);
        await sleep(200);
        await b.ev(`document.querySelector('${s.run}').scrollIntoView({ block: 'start' }); 0`);
        await sleep(500);
        await shot(`${tag}-run-mid.png`);
        await sleep(1100);
        await shot(`${tag}-run-late.png`);
        await sleep(1500);
        await shot(`${tag}-run-end.png`);
      } else console.log("  no run button");
    }
    if (s.slip) {
      await b.ev(`[...document.querySelectorAll('[role=tab]')].find(x=>/Build/.test(x.textContent))?.click(); 0`);
      if (await b.waitFor(`document.querySelector('.cb-linechip')`, 30000)) {
        for (const i of [0, 2, 4]) {
          await b.ev(`document.querySelectorAll('.cb-linechip')[${String(i)}]?.click(); 0`);
          await sleep(300);
        }
        if (await b.waitFor(`document.querySelector('.runslip-open')`, 15000)) {
          await b.ev(`document.querySelector('.runslip').scrollIntoView({ block: 'start' }); document.querySelector('.runslip-open').click(); 0`);
          await sleep(200);
          await b.ev(`document.querySelector('.runslip').scrollIntoView({ block: 'start' }); 0`);
          await sleep(500);
          await shot(`${tag}-run-mid.png`);
          await sleep(2600);
          await shot(`${tag}-run-end.png`);
        } else console.log("  no slip run button");
      } else console.log("  no line chips");
    }
  }
}
for (const x of b.problems) console.log("PAGE PROBLEM", x);
b.close();
