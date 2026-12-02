// The browser assertion for "Run 1,000 nights" (wave 1, item 5): open a real prop's one-line page with motion ON, tap Run, watch every frame of the
// run, and assert (1) the stated chance never changes while the nights fall (no count-up, no in-between number), (2) the run ends with the tally at
// exactly round(1,000 x the stated chance), and (3) the 20 dots (Simple) fill exactly round(20 x the chance). Both looks, a 375 px phone at 3x.
// Read-only. Run through drive.sh so the servers are the sanctioned ones:
//   DRIVE_EXPORT_DIR=<export dir> VISUAL_API_PORT=8171 VISUAL_WEB_PORT=5311 app/scripts/drive.sh app/web/scripts/run-drive.mjs
// With no DRIVE_EXPORT_DIR it runs on the committed fixtures (tonight's fixture slate).
import { launch, sleep } from "./cdp.mjs";

const [base] = process.argv.slice(2);
const get = async (p) => (await fetch(new URL(p, base))).json();
const b = await launch();
let bad = 0;
const fail = (m) => {
  bad++;
  console.log("FAIL", m);
};

// up to two posted props with a checked chance, from the latest slates (a finished game in the locked window serves no stored numbers: skipped)
const found = [];
for (const d of (await get("/api/slates")).map((s) => s.date).sort().reverse()) {
  const day = await get(`/api/slates/${d}`);
  for (const g of day.games ?? []) {
    const gd = await get(`/api/games/${g.game_id}`);
    for (const pv of gd.players ?? []) {
      for (const stat of ["pts", "fg3m", "reb", "ast"]) {
        const p = pv.props?.[stat];
        if (!p || p.line_source !== "posted" || !["line_cal", "rung_cal"].includes(p.model_p_source) || found.some((f) => f.stat === stat)) continue;
        const dist = await fetch(new URL(`/api/distribution/${g.game_id}/${pv.player_id}/${stat}`, base));
        if (!dist.ok || (await dist.json()).locked) continue;
        found.push({ gid: g.game_id, pid: pv.player_id, name: pv.name, stat, line: p.line });
      }
      if (found.length >= 2) break;
    }
    if (found.length >= 2) break;
  }
  if (found.length >= 2) break;
}
found.splice(2);
if (found.length === 0) fail("no prop with a checked chance and a stored distribution");

const host = ".leg > .run"; // fix round: the run sits among the model panels, away from the Headline tile
for (const f of found) {
  for (const mode of ["simple", "analyst"]) {
    const tag = `${f.name} ${f.stat} ${f.line} ${mode}`;
    await b.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 860, deviceScaleFactor: 3, mobile: true });
    await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }, { name: "prefers-reduced-motion", value: "no-preference" }] });
    await b.send("Page.navigate", { url: base });
    await sleep(600);
    await b.ev(`localStorage.clear(); localStorage.setItem('ph.welcomed','1'); localStorage.setItem('ph.tour','1'); localStorage.setItem('ph.name','T'); localStorage.setItem('ph.mode','${mode}'); localStorage.setItem('ph.lens','base'); localStorage.setItem('ph.motion','full'); 0`);
    await b.send("Page.navigate", { url: `${base}#/leg/${f.gid}/${f.pid}/${f.stat}` });
    await sleep(250);
    await b.send("Page.reload");
    await sleep(1200);
    if (!(await b.waitFor(`document.querySelector('${host} .run-open')`, 40000))) {
      fail(`${tag}: no Run button`);
      continue;
    }
    if ((await b.ev(`document.documentElement.dataset.motion`)) !== "full") fail(`${tag}: motion is not on, so the run would not animate`);
    // watch every frame: the chance sentence, its data, the headline's big number, and the tally, from before the tap to the end
    await b.ev(`(() => {
      const w = { chance: new Set(), data: new Set(), head: new Set(), tallies: [], frames: 0, done: false };
      window.__run = w;
      const tick = () => {
        const c = document.querySelector('${host} .run-chance');
        const t = document.querySelector('${host} .run-tally span');
        const hd = document.querySelector('.leg-head .big-num, .leg-head .num');
        if (c) { w.chance.add(c.innerText.trim()); w.data.add(c.dataset.chance); }
        if (hd) w.head.add(hd.innerText.trim());
        if (t) { const s = t.textContent; if (w.tallies[w.tallies.length - 1] !== s) w.tallies.push(s); }
        w.frames++;
        if (!w.done) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return 0;
    })()`);
    // a reader taps Run where they can see it (the canvas pauses off screen, by design)
    await b.ev(`document.querySelector('${host}').scrollIntoView({ block: 'start' }); 0`);
    await sleep(300);
    await b.ev(`document.querySelector('${host} .run-open').click(); 0`);
    await sleep(150);
    await b.ev(`document.querySelector('${host}').scrollIntoView({ block: 'start' }); 0`);
    // the run takes about 2 s; wait for the tally to lose "so far"
    const ended = await b.waitFor(`(() => { const t = document.querySelector('${host} .run-tally span'); return t && !/so far/.test(t.textContent); })()`, 10000);
    await sleep(500);
    const w = await b.ev(`(() => { const w = window.__run; w.done = true; return { chance: [...w.chance], data: [...w.data], head: [...w.head], tallies: w.tallies, frames: w.frames }; })()`);
    const fin = await b.ev(`(() => { const t = document.querySelector('${host} .run-tally span'); return { final: Number(t?.dataset.final), text: t?.textContent ?? '', on: document.querySelectorAll('${host} .dotplot .dot.on').length, dots: document.querySelectorAll('${host} .dotplot .dot').length, say: document.querySelector('${host} .run-dots-say')?.dataset.filled ?? null }; })()`);
    if (!ended) fail(`${tag}: the run never ended`);
    if (w.chance.length !== 1) fail(`${tag}: the stated chance changed during the run: ${JSON.stringify(w.chance)}`);
    if (w.data.length !== 1) fail(`${tag}: the chance data changed during the run: ${JSON.stringify(w.data)}`);
    if (w.head.length > 1) fail(`${tag}: the headline number changed during the run: ${JSON.stringify(w.head)}`);
    const c = Number(w.data[0]);
    const k = Math.round(1000 * c);
    // data-chance carries four decimals; the exact K is the API's own chance rounded, so allow only the half-unit that four decimals cannot settle
    if (!(Math.abs(fin.final - 1000 * c) <= 0.55)) fail(`${tag}: final tally ${String(fin.final)} is not round(1,000 x ${String(c)}) = ${String(k)}`);
    const shown = fin.text.match(/^([\d,]+) of 1,000/)?.[1]?.replace(/,/g, "");
    if (Number(shown) !== fin.final) fail(`${tag}: the tally on screen says ${String(shown)}, the run says ${String(fin.final)}`);
    if (w.tallies.length < 3) fail(`${tag}: the tally did not accumulate (saw ${String(w.tallies.length)} values): the run did not animate`);
    if (mode === "simple") {
      if (fin.dots !== 20) fail(`${tag}: Simple did not end on 20 dots (${String(fin.dots)})`);
      if (fin.on !== Math.round(20 * c)) fail(`${tag}: ${String(fin.on)} dots filled, the chance says ${String(Math.round(20 * c))}`);
    }
    console.log(`${tag}: chance ${w.chance[0]} (${String(c)}), final tally ${String(fin.final)} = round(1,000 x chance) ${String(k)}; ${String(w.tallies.length)} tally values over ${String(w.frames)} frames; dots ${String(fin.on)}/${String(fin.dots)}`);
  }
}
for (const x of b.problems) fail(`page problem: ${x}`);
b.close();
console.log(bad ? `${String(bad)} problem(s)` : "RUN DRIVE OK");
process.exit(bad ? 1 : 0);
