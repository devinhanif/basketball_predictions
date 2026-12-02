// Kalshi's ask at each line on a player card (unit 3), real export. With the betting switch ON the ladder is there; with it OFF nothing of it is.
//   DRIVE_EXPORT_DIR=<export dir> app/scripts/drive.sh app/web/scripts/rung-asks-drive.mjs [--betting] <outdir> <game_id> <player_id>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
const on = process.argv.includes("--betting");
const [base, outDir, gid, pid] = process.argv.slice(2).filter((a) => a !== "--betting");
mkdirSync(outDir, { recursive: true });
const b = await launch();
let bad = 0;
const must = (ok, msg) => { if (!ok) { bad++; console.log("FAIL", msg); } else console.log("ok  ", msg); };
for (const t of [{ w: 375, theme: "light", mode: "simple" }, { w: 375, theme: "dark", mode: "analyst" }, { w: 1280, theme: "light", mode: "simple" }]) {
  const tag = `${on ? "on" : "off"}-${t.w}-${t.mode}-${t.theme}`;
  await b.open(base, `#/player/${gid}/${pid}`, { width: t.w, lens: "market", theme: t.theme, mode: t.mode });
  await b.waitFor(`document.querySelector('.pc-sub, .ap')`, 60000);
  await sleep(2500);
  const html = await b.ev(`document.body.innerText`);
  console.log(tag, 'ap:', await b.ev(`!!document.querySelector('.ap')`), 'text:', html.replace(/\s+/g,' ').slice(0, 500));
  if (on) {
    must(await b.waitFor(`document.querySelector('.ra .ra-row')`, 20000), `${tag}: the ladder is there`);
    const rows = await b.ev(`[...document.querySelectorAll('.ra .ra-row')].map(r=>r.innerText.replace(/\\s+/g,' '))`);
    console.log(tag, JSON.stringify(rows));
    must(rows.length >= 3, `${tag}: a row per Kalshi line (${rows.length})`);
    must(rows.some((r) => /our checked chance \d+%/.test(r)) && rows.some((r) => /no checked chance of ours/.test(r)), `${tag}: our chance on some rungs, none on others`);
    must(rows.every((r) => /Kalshi ask \d+/.test(r)), `${tag}: every row has an ask`);
    const el = await b.ev(`(()=>{const e=document.querySelector('.ra'); const r=e.getBoundingClientRect(); return {x:0,y:r.top+scrollY,width:innerWidth,height:r.height}})()`);
    const shot = await b.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...el, scale: 1 } });
    writeFileSync(join(outDir, `rungs-${tag}.png`), Buffer.from(shot.result.data, "base64"));
  } else {
    must(!/Kalshi/.test(html) && !(await b.ev(`!!document.querySelector('.ra')`)), `${tag}: no Kalshi word and no ladder with the switch off`);
  }
  must((await b.ev(`document.documentElement.scrollWidth - innerWidth`)) <= 0, `${tag}: no sideways scroll`);
}
for (const p of b.problems) { bad++; console.log("PAGE PROBLEM", p); }
b.close();
console.log(bad ? `${bad} problem(s)` : "ALL OK");
process.exit(bad ? 1 : 0);
