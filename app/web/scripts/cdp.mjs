// A tiny headless-Chrome CDP driver shared by the developer scripts (nothing here ships).
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch(port = 9700 + Math.floor(Math.random() * 200)) {
  const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "ph-cdp-"))}`, "about:blank"], { stdio: "ignore" });
  let tabs;
  for (let i = 0; i < 60; i++) {
    try {
      tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      if (tabs.find((t) => t.type === "page")) break;
    } catch {
      /* chrome not up yet */
    }
    await sleep(200);
  }
  const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pend = {};
  const problems = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Runtime.exceptionThrown") problems.push("exception: " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") problems.push("console.error: " + m.params.args.map((a) => a.value ?? a.description).join(" "));
    if (m.id && pend[m.id]) {
      pend[m.id](m);
      delete pend[m.id];
    }
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (js) => {
    const r = (await send("Runtime.evaluate", { expression: js, awaitPromise: true, returnByValue: true })).result;
    if (r?.exceptionDetails) throw new Error("page script failed: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
    return r?.result?.value;
  };
  await send("Page.enable");
  await send("Runtime.enable");
  const open = async (base, hash, { width = 375, height = 812, theme = "dark", mode = "simple", lens = "learn" } = {}) => {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] });
    await send("Page.navigate", { url: base });
    await sleep(700);
    await ev(`localStorage.clear(); localStorage.setItem('ph.welcomed','1'); localStorage.setItem('ph.tour','1'); localStorage.setItem('ph.name','T'); localStorage.setItem('ph.theme','${theme}'); localStorage.setItem('ph.mode','${mode}'); localStorage.setItem('ph.lens','${lens}'); 0`);
    await send("Page.navigate", { url: base + hash });
    await sleep(250);
    await send("Page.reload");
    await sleep(900);
  };
  const waitFor = async (js, ms = 8000) => {
    for (let t = 0; t < ms; t += 150) {
      if (await ev(`!!(${js})`)) return true;
      await sleep(150);
    }
    return false;
  };
  return { send, ev, open, waitFor, problems, close: () => { try { ws.close(); } catch { /* closed */ } chrome.kill(); } };
}
