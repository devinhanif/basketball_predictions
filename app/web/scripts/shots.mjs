// Screenshots of every screen at 390x844 and 1440x900, dark and light, plus the contrast/size audit over the rendered DOM.
// A developer tool (headless Chrome over CDP); nothing here ships.
//
//   node scripts/shots.mjs regular http://127.0.0.1:5273   <outdir>     # the regular build against a running dev server/preview
//   node scripts/shots.mjs artifact file://.../dist-artifact/preview.html <outdir>
//
// For the artifact it injects a fake window.claude (a friend's picks in an in-memory db) so the shared-picks screens can be seen.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";

const [kind, base, outDir] = process.argv.slice(2);
if (!kind || !base || !outDir) throw new Error("usage: shots.mjs <regular|artifact> <url> <outdir>");
const artifact = kind === "artifact";
mkdirSync(outDir, { recursive: true });
const root = new URL("..", import.meta.url).pathname;
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9400 + Math.floor(Math.random() * 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const auditSrc = readFileSync(join(root, "scripts", "audit-dom.js"), "utf8");

// ---- data for seeded picks: cards of a played night, from the baked file ----
const baked = artifact ? JSON.parse(readFileSync(join(root, "artifact-data", "baked.json"), "utf8")) : null;
// The regular build reads its nights from the API it is pointed at (the fixtures are not the baked export); the artifact
// reads the baked file. A night without a swipe deck simply seeds no picks.
let NIGHT, cards, results, slate;
if (artifact) {
  NIGHT = baked.swipe_nights.at(-1) ?? baked.dates.at(-1);
  const nightShard = JSON.parse(gunzipSync(Buffer.from(baked.shards[`d:${NIGHT}`], "base64")).toString("utf8"));
  cards = nightShard[`/api/slates/${NIGHT}/swipe`]?.b?.cards ?? [];
  results = nightShard[`/api/slates/${NIGHT}/results`]?.b?.rows ?? [];
  slate = baked.simple[`/api/slates/${NIGHT}`]?.b ?? nightShard[`/api/slates/${NIGHT}`]?.b;
} else {
  const get = async (p) => (await fetch(new URL(p, base))).json();
  // With the API down (to photograph the failure screen) there are no nights: placeholders keep the run going.
  const nights = await get("/api/slates").catch(() => []);
  if (!Array.isArray(nights) || nights.length === 0) nights.push({ date: "2024-11-20", down: true });
  const withGames = [];
  for (const n of [...nights].sort((a, b) => b.date.localeCompare(a.date))) {
    const sl = n.down ? { games: [{ game_id: "none", key_props: [{ player_id: 1, stat: "pts" }] }] } : await get(`/api/slates/${n.date}`);
    if (sl.games?.some((g) => g.key_props?.length)) withGames.push([n.date, sl]);
    if (withGames.length) break;
  }
  [NIGHT, slate] = withGames[0];
  cards = (await get(`/api/slates/${NIGHT}/swipe`).catch(() => ({ cards: [] }))).cards ?? [];
  results = (await get(`/api/slates/${NIGHT}/results`).catch(() => ({ rows: [] }))).rows ?? [];
}
const GAME = slate.games.find((g) => g.key_props?.length)?.game_id ?? slate.games[0].game_id;
// a played prop with a baked breakdown: first key prop of the first game
const kp = slate.games.find((g) => g.game_id === GAME).key_props[0];
const picked = results.filter((r) => cards.some((c) => c.prop_id === r.prop_id)).slice(0, 14);
const mk = (c, side, i) => ({
  prop_id: c.prop_id, slate_date: NIGHT, game_id: c.game_id, player: c.player, team: c.team, opponent: c.opponent, stat: c.stat,
  line: c.line, over_price: c.over_price, under_price: c.under_price, tip_utc: c.tip_utc, side,
  made_at: new Date(Date.UTC(2026, 10, 8, 18, 0, i)).toISOString(), saw_model: i % 3 === 0,
});
const myPicks = picked.slice(0, 9).map((r, i) => mk(cards.find((c) => c.prop_id === r.prop_id), i % 2 ? "under" : "over", i));
const samPicks = picked.slice(3, 12).map((r, i) => mk(cards.find((c) => c.prop_id === r.prop_id), i % 3 ? "over" : "under", i + 20));
const ledger = myPicks.map((p) => ({
  ...p, id: p.prop_id, slate_clock: p.made_at, response_ms: 1800, source: "swipe",
}));

const fakeClaude = readFileSync(join(root, "scripts", "fake-claude.js"), "utf8")
  .replace("__SAM__", JSON.stringify({ v: 1, picks: samPicks }));

const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${join(outDir, ".profile")}`, "--allow-file-access-from-files", "about:blank"], { stdio: "ignore" });
let tabs;
for (let i = 0; i < 60; i++) {
  try {
    tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (tabs.find((t) => t.type === "page")) break;
  } catch { /* chrome not up yet */ }
  await sleep(200);
}
const page = tabs.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pend = {};
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (js) => {
  const r = await send("Runtime.evaluate", { expression: js, awaitPromise: true, returnByValue: true });
  return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description;
};
await send("Page.enable");
// Headless Chrome announces itself as HeadlessChrome, which the NBA image host refuses (ERR_HTTP2_PROTOCOL_ERROR); a normal browser name gets 200.
await send("Network.enable");
await send("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36" });
if (artifact) await send("Page.addScriptToEvaluateOnNewDocument", { source: fakeClaude });

const KEY = `document.dispatchEvent(new KeyboardEvent('keydown', {key:'k', ctrlKey:true, bubbles:true}))`;
const FIRSTPICK = `await new Promise(r=>setTimeout(r,300)); document.querySelector('.pick-row')?.click()`;
const ALT_GAME = process.env.ALT_GAME ?? "0022600315", ALT_PLAYER = process.env.ALT_PLAYER ?? "201142", ALT_STEPS = process.env.ALT_STEPS ?? "6", ALT_LINE_RE = process.env.ALT_LINE_RE ?? "alt line";
const SLIP_TWO = `[...document.querySelectorAll('[role=tab]')].find(t=>/build/i.test(t.textContent))?.click(); const W=(ms)=>new Promise(r=>setTimeout(r,ms)); await W(600); const sel=()=>[...document.querySelectorAll('.cb-controls select')]; const fire=(e,v)=>{e.value=v; e.dispatchEvent(new Event('change',{bubbles:true}));}; fire(sel()[0],'${ALT_GAME}'); await W(900); fire(sel()[1],'${ALT_PLAYER}'); await W(500); const l1=sel()[4]; const o1=[...l1.options].find(o=>/alt line/.test(o.textContent)); if(o1) fire(l1,o1.value); await W(300); const add=()=>[...document.querySelectorAll('button')].find(b=>/^add leg/i.test(b.textContent))?.click(); add(); await W(300); for (const po of [...sel()[1].options]) { if (po.value==='${ALT_PLAYER}') continue; fire(sel()[1],po.value); await W(250); const l2=sel()[4]; const o2=[...l2.options].find(o=>/alt line|posted/.test(o.textContent)); if(o2){ fire(l2,o2.value); await W(200); add(); break; } } await W(400);`;
const SCREENS = artifact
  ? [
      ["today", "#discover", ""],
      ["game", "#discover", `document.querySelector('a.game').click()`],
      ["leg", "#discover", `document.querySelector('a.game').click(); await new Promise(r=>setTimeout(r,500)); document.querySelector('a.leg-open').click()`],
      ["parlay", "#discover", `const a=[...document.querySelectorAll('a')].find(x=>x.getAttribute('href')?.startsWith('#/parlay')); (a||document.querySelector('a')).click()`],
      ["swipe", "#swipe", ""],
      ["picks", "#picks", ""],
      ["settings", "#prefs", ""],
      ["signals", "#signals", ""],
      ["hedge", "#hedge", ""],
      ["hedgelab", "#hedge", FIRSTPICK],
      ["history", "#history", ""],
      ["alerts", "#alerts", ""],
      ["admin", "#admin", ""],
      ["search", "#discover", KEY],
      ["about", "#discover", `document.querySelector('.workspace').click()`],
      ["welcome", "#discover", ""],
      ["terms", "#terms", ""],
    ]
  : [
      ["today", "#/", ""],
      ["teams", "#/teams", ""],
      ["menu", "#/", `document.querySelector('.avatar-btn, .side-me').click()`],
      ["tour", "#/", `document.querySelector('.avatar-btn, .side-me').click(); await new Promise(r=>setTimeout(r,300)); [...document.querySelectorAll('.pop-link')].find(b=>/tour/i.test(b.textContent)).click()`],
      ["props", "#/props", ""],
      ["player", `#/player/${GAME}/${kp.player_id}`, ""],
      ["playertrae", `#/player/${GAME}/1629027`, ""],
      ["altcard", `#/player/${ALT_GAME}/${ALT_PLAYER}`, ""],
      ["altcard15", `#/player/${ALT_GAME}/${ALT_PLAYER}`, `for (let i = 0; i < ${ALT_STEPS}; i++) { document.querySelector('.ap-step')?.click(); await new Promise(r=>setTimeout(r,60)); }`],
      ["altcardno", `#/player/${ALT_GAME}/${ALT_PLAYER}`, `const b=[...document.querySelectorAll('.ap-step')][1]; b?.click(); await new Promise(r=>setTimeout(r,100)); b?.click()`],
      ["altprops", "#/props", ""],
      ["altslip", "#/slip", `[...document.querySelectorAll('[role=tab]')].find(t=>/build/i.test(t.textContent))?.click(); await new Promise(r=>setTimeout(r,600)); const set=(sel,val)=>{const e=document.querySelector(sel); e.value=val; e.dispatchEvent(new Event('change',{bubbles:true}));}; const gs=[...document.querySelectorAll('.cb-controls select')]; const gsel=gs[0]; gsel.value='${ALT_GAME}'; gsel.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,800)); const ps=[...document.querySelectorAll('.cb-controls select')]; ps[1].value='${ALT_PLAYER}'; ps[1].dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,500)); const ls=[...document.querySelectorAll('.cb-controls select')]; const opt=[...ls[4].options].find(o=>/${ALT_LINE_RE}/.test(o.textContent)); if(opt){ls[4].value=opt.value; ls[4].dispatchEvent(new Event('change',{bubbles:true}));} await new Promise(r=>setTimeout(r,300)); [...document.querySelectorAll('button')].find(b=>/add leg/i.test(b.textContent))?.click(); await new Promise(r=>setTimeout(r,300)); ls[3].value='over'; const p2=[...document.querySelectorAll('.cb-controls select')][1]; const o2=[...p2.options].find(o=>o.value!=='${ALT_PLAYER}'); if(o2){p2.value=o2.value; p2.dispatchEvent(new Event('change',{bubbles:true}));} await new Promise(r=>setTimeout(r,400)); const l2=[...document.querySelectorAll('.cb-controls select')][4]; const q=[...l2.options].find(o=>/alt line/.test(o.textContent)); if(q){l2.value=q.value; l2.dispatchEvent(new Event('change',{bubbles:true}));} await new Promise(r=>setTimeout(r,300)); [...document.querySelectorAll('button')].find(b=>/add leg/i.test(b.textContent))?.click()`],
      ["playnights", "#/slip", `${SLIP_TWO} [...document.querySelectorAll('button')].find(b=>/play 20 nights/i.test(b.textContent))?.click(); await W(1500)`],
      ["playnightsend", "#/slip", `${SLIP_TWO} [...document.querySelectorAll('button')].find(b=>/play 20 nights/i.test(b.textContent))?.click(); await W(9500)`],
      ["playerpop", `#/player/${GAME}/${kp.player_id}`, `document.querySelector('.pc-now .pop-btn-chance')?.click()`],
      ["playerseason", `#/player/${GAME}/${kp.player_id}`, `[...document.querySelectorAll('.pc-tabs .seg-btn')][1]?.click(); await new Promise(r=>setTimeout(r,800))`],
      ["rowpop", "#/props", `document.querySelector('.pl .pop-btn-chance')?.click()`],
      ["rowinfo", "#/props", `document.querySelector('.pl .pop-btn-info')?.click()`],
      ["combo", "#/combo", ""],
      ["bet", "#/bet", ""],
      ["betcompare", "#/bet/compare", ""],
      ["betslip", "#/bet/slip", ""],
      ["slip", "#/slip", ""],
      ["livegame", "#/live/401909952?date=2026-11-09", ""],
      ["game", `#/game/${GAME}`, ""],
      ["leg", `#/leg/${GAME}/${kp.player_id}/${kp.stat}`, ""],
      ["parlay", "#/parlay", ""],
      ["swipe", `#/swipe?date=${NIGHT}`, ""],
      ["picks", "#/picks", ""],
      ["settings", "#/prefs", ""],
      ["signals", "#/signals", ""],
      ["hedge", "#/hedge", ""],
      ["hedgelab", "#/hedge", FIRSTPICK],
      ["history", "#/history", ""],
      ["alerts", "#/alerts", ""],
      ["admin", "#/admin", ""],
      ["search", "#/", KEY],
      ["about", "#/", `document.querySelector('.workspace').click()`],
      ["welcome", "#/", ""],
      ["record", "#/record", ""],
      ["live", "#/live", ""],
      ["terms", "#/terms", ""],
      ["term-anchor", "#/terms?t=holdout", ""],
      ["notfound", "#/zzz", ""],
      ["badgame", "#/game/nope", ""],
      ["keys", "#/", `document.dispatchEvent(new KeyboardEvent('keydown',{key:'?',bubbles:true}))`],
    ];

const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
if (ONLY) for (let i = SCREENS.length - 1; i >= 0; i--) if (!ONLY.has(SCREENS[i][0])) SCREENS.splice(i, 1);
const sizes = [["m", Number(process.env.PHONE_W ?? 390), 844], ["d", Number(process.env.DESK_W ?? 1440), 900]].filter((s) => !process.env.W || String(s[1]) === process.env.W);
const audit = [];
async function idle(max = 20000) {
  const t0 = Date.now();
  await sleep(500);
  while (Date.now() - t0 < max) {
    const busy = await ev(`!!document.querySelector('.skeleton, [aria-busy="true"]') || !document.querySelector('main h1, main h2')`);
    if (!busy) break;
    await sleep(250);
  }
  await sleep(400);
}
async function shoot(name, w, h, theme, mode, hash, action, full) {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }, { name: "prefers-reduced-motion", value: process.env.REDUCED ? "reduce" : "no-preference" }] });
  await send("Page.navigate", { url: base });
  await sleep(900);
  await ev(`localStorage.clear(); localStorage.setItem('ph.theme', '${theme}'); localStorage.setItem('ph.mode', '${mode}'); localStorage.setItem('ph.welcomed', '${name === "welcome" ? "" : "1"}'); localStorage.setItem('ph.name', 'Devin'); localStorage.setItem('ph.lens', '${process.env.LENS ?? "learn"}'); localStorage.setItem('ph.ledger.v1', ${JSON.stringify(JSON.stringify(ledger))}); 0`);
  await send("Page.navigate", { url: base + hash });
  await sleep(250);
  await send("Page.reload");
  await idle();
  if (name === "today") await sleep(2400); // the briefing types itself out
  if (action) { await ev(`(async()=>{ ${action} })()`); await idle(); }
  const a = await ev(`(${auditSrc})()`);
  audit.push({ name: `${name}-${w}-${theme}-${mode}`, ...a });
  const metrics = await send("Page.getLayoutMetrics");
  const ch = Math.min(Math.ceil(metrics.result.cssContentSize.height), 5200);
  const clip = full ? { x: 0, y: 0, width: w, height: ch, scale: 1 } : undefined;
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: !!full, ...(clip ? { clip } : {}) });
  writeFileSync(join(outDir, `${kind}_${name}_${w}_${theme}_${mode}.png`), Buffer.from(r.result.data, "base64"));
}

for (const [, w, h] of sizes) {
  for (const theme of ["dark", "light"]) {
    for (const [name, hash, action] of SCREENS) {
      await shoot(name, w, h, theme, "simple", hash, action, process.env.VIEWPORT !== "1");
    }
    // Analyst on the screens whose depth changes
    for (const [name, hash, action] of (process.env.NO_ANALYST ? [] : SCREENS.filter((s) => ["today", "teams", "props", "player", "playertrae", "playerpop", "playerseason", "slip", "combo", "game", "leg", "altcard", "altcard15", "altcardno", "altprops", "altslip", "playnights", "playnightsend"].includes(s[0])))) {
      await shoot(name, w, h, theme, "analyst", hash, action, true);
    }
  }
}
writeFileSync(join(outDir, `${kind}_audit.json`), JSON.stringify(audit, null, 1));
const bad = audit.filter((a) => a.small.length || a.lowContrast.length || a.overflowX || (a.broken || []).length || (a.clipped || []).length);
console.log(`${audit.length} screens audited; ${bad.length} with findings`);
for (const a of bad.slice(0, 30)) {
  console.log(`- ${a.name}: pokes=${(a.pokes||[]).join(";")} overflowX=${a.overflowX} small=${a.small.length} lowContrast=${a.lowContrast.length} broken=${(a.broken || []).length}`);
  for (const s of (a.clipped || []).slice(0, 5)) console.log(`    clipped by ${s.box} (${s.over}px) "${s.text}" (${s.sel})`);
  for (const s of (a.broken || []).slice(0, 5)) console.log(`    broken ${s.width}px x${s.lines} lines "${s.text}" (${s.sel})`);
  for (const s of a.small.slice(0, 4)) console.log(`    small ${s.px}px "${s.text}" (${s.sel})`);
  for (const s of a.lowContrast.slice(0, 5)) console.log(`    contrast ${s.ratio} "${s.text}" (${s.sel}) fg=${s.fg} bg=${s.bg}`);
}
ws.close();
chrome.kill();
