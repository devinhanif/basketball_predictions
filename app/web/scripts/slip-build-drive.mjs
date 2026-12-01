// Drives the slip builder in headless Chrome against the fixtures API: search (partial name, team code, no result), tap chips, same-game and
// cross-game legs, over/under, remove, 44 px targets, no page-level scroll, at 375 px and 1280 px, both lenses and themes. Run with:
//   app/scripts/drive.sh app/web/scripts/slip-build-drive.mjs
// Exits 1 when a check fails, including any page exception or console.error (m6).
import { launch, sleep } from "./cdp.mjs";
const base = process.argv[2];
const b = await launch();
const txt = (sel) => b.ev(`document.querySelector(${JSON.stringify(sel)})?.innerText.replace(/\\s+/g,' ').slice(0,9000)`);
let bad = 0;
const must = (ok, msg) => { if (!ok) { bad++; console.log("FAIL", msg); } };
for (const t of [{ w: 375, lens: "learn", theme: "dark", mode: "simple" }, { w: 375, lens: "market", theme: "light", mode: "analyst" }, { w: 1280, lens: "learn", theme: "light", mode: "simple" }]) {
  await b.open(base, "#/slip", { width: t.w, lens: t.lens, theme: t.theme, mode: t.mode });
  await b.ev(`[...document.querySelectorAll('[role=tab]')].find(x=>/Build/.test(x.textContent))?.click(); 0`);
  must(await b.waitFor(`document.querySelector('.cb-linechip')`), "chips appear " + JSON.stringify(t));
  must(!(await b.ev(`!!document.querySelector('.cb-build select')`)), "no select in build");
  const type = async (v) => { await b.ev(`(()=>{const i=document.querySelector('.cb-search input'); i.value=${JSON.stringify(v)}; i.dispatchEvent(new Event('input',{bubbles:true}))})()`); await sleep(300); };
  const rows = () => b.ev(`document.querySelectorAll('.cb-sres').length`);
  await type("star 1"); const n1 = await rows(); must(n1 === 2, "star 1 -> 2 players, got " + n1);
  await type("zzz"); must((await rows()) === 0 && /Nobody with a checked line matches/.test(await txt('.cb-build')), "no result text");
  await type("bos"); must((await rows()) > 0, "team code finds players");
  await type("fixture home star");
  const tap = async (i) => { await b.ev(`document.querySelectorAll('.cb-linechip')[${i}].click(); 0`); await sleep(250); };
  await tap(0); await tap(2);           // two legs same player/game
  let legs = await b.ev(`document.querySelectorAll('.cb-leg').length`); must(legs === 2, "two legs " + legs);
  await type("fixture home star 2");     // a player in another game
  await tap(0);
  legs = await b.ev(`document.querySelectorAll('.cb-leg').length`); must(legs === 3, "three legs " + legs);
  must(/combined chance/i.test(await txt('.cb-page')), "combined chance shown");
  must(/independent/.test(await txt('.cb-page')), "cross-game note");
  // flip first leg to under
  await b.ev(`document.querySelector('.cb-leg .seg-btn:nth-child(2)').click(); 0`); await sleep(250);
  must(/under/.test(await txt('.cb-leg')), "under toggled");
  // 44px targets at 375
  const small = await b.ev(`[...document.querySelectorAll('.cb-build button, .cb-build input')].filter(e=>{const r=e.getBoundingClientRect(); return r.width>0 && (r.height<43.5 || r.width<43.5)}).map(e=>e.textContent.trim().slice(0,20)+' '+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height))`);
  must(small.length === 0, "small targets: " + JSON.stringify(small));
  must((await b.ev(`document.documentElement.scrollWidth - innerWidth`)) <= 0, "no horizontal scroll");
  await b.ev(`document.querySelector('.cb-leg .btn').click(); 0`); await sleep(250);
  legs = await b.ev(`document.querySelectorAll('.cb-leg').length`); must(legs === 2, "removed -> 2, got " + legs);
  // keyboard (m6): focus the search, Tab lands on a control inside the builder, Enter on it changes the slip state
  const key = async (k, code, vk, text) => {
    await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
    await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
    await sleep(250);
  };
  const pressed = () => b.ev(`document.querySelectorAll('.cb-build [aria-pressed=true]').length`);
  await b.ev(`document.querySelector('.cb-search input').focus(); 0`);
  must(await b.ev(`document.activeElement === document.querySelector('.cb-search input')`), "keyboard: focus is on the search box");
  await key("Tab", "Tab", 9);
  must(await b.ev(`(()=>{const a=document.activeElement; return !!a && a.tagName==='BUTTON' && !!a.closest('.cb-build')})()`), "keyboard: Tab lands on a button in the builder");
  const before = await pressed();
  await key("Enter", "Enter", 13, "\r");
  must((await pressed()) !== before, "keyboard: Enter on the focused control changes the slip state (pressed " + before + " -> " + (await pressed()) + ")");
  console.log(JSON.stringify(t), "done");
}
console.log("problems:", b.problems);
must(b.problems.length === 0, "page errors or console errors: " + JSON.stringify(b.problems));
console.log(bad === 0 ? "ALL OK" : bad + " failures");
b.close();
process.exit(bad === 0 ? 0 : 1);
