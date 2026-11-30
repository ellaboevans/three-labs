import { spawn } from "node:child_process"; import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs"; import os from "node:os"; import path from "node:path";
const [OUT, MOOD, SPEC, PORT = "3000", PRODUCT = "bottle", SHOT = "hero"] = process.argv.slice(2); mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const profile = mkdtempSync(path.join(os.tmpdir(), "vw-"));
const proc = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [`--user-data-dir=${profile}`, "--no-first-run", "--remote-debugging-pipe", "--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1280,890", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 0; const waiting = new Map(); let session, buf = ""; const log = { errors: [], warnings: [] };
proc.stdio[4].on("data", (c) => { buf += c.toString(); let e; while ((e = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, e)); buf = buf.slice(e + 1); if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); } else if (m.method === "Runtime.consoleAPICalled") { const { type, args } = m.params; const t = args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 240); if (type === "error") log.errors.push(t); else if (type === "warning") log.warnings.push(t); } else if (m.method === "Runtime.exceptionThrown") log.errors.push("Uncaught: " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 240)); } });
const send = (method, params = {}, s = session) => { const i = ++id; const msg = { id: i, method, params }; if (s) msg.sessionId = s; proc.stdio[3].write(JSON.stringify(msg) + "\0"); return new Promise((res, rej) => waiting.set(i, { resolve: res, reject: rej })); };
const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const { targetInfos } = await send("Target.getTargets", {}, null); const page = targetInfos.find((t) => t.type === "page");
session = (await send("Target.attachToTarget", { targetId: page.targetId, flatten: true }, null)).sessionId;
await send("Runtime.enable"); await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://localhost:3000/studio" });
for (let i = 0; !(await ev("!![...document.querySelectorAll('button')].find(b=>b.textContent.includes('Privacy and credits'))")); i++) { if (i > 120) throw new Error("no entry"); await sleep(500); }
for (const [w, h] of [[1280, 800], [1280, 560], [1000, 420], [700, 360], [420, 700]]) {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  await ev("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Privacy and credits')).click()");
  await sleep(400);
  const m = await ev(`(()=>{const d=document.querySelector('[role=dialog]');const r=d.getBoundingClientRect();const body=d.querySelector('[aria-label^="Privacy and credits, scrollable"]');const close=[...d.querySelectorAll('button')].find(b=>b.textContent.trim()==='Close').getBoundingClientRect();return JSON.stringify({vh:innerHeight,dialogTop:Math.round(r.top),dialogH:Math.round(r.height),dialogBottom:Math.round(r.bottom),bodyClient:body.clientHeight,bodyScroll:body.scrollHeight,scrolls:body.scrollHeight>body.clientHeight+1,closeVisible:close.top>=0&&close.bottom<=innerHeight,fits:r.top>=0&&r.bottom<=innerHeight,w:Math.round(r.width)})})()`);
  console.log(w + "x" + h, m);
  const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(path.join(OUT, `dialog-${w}x${h}.png`), Buffer.from(r.data, "base64"));
  // scroll the body to the end and check the last line is reachable
  const last = await ev(`(()=>{const body=document.querySelector('[aria-label^="Privacy and credits, scrollable"]');body.scrollTop=body.scrollHeight;return body.scrollTop+body.clientHeight>=body.scrollHeight-1})()`);
  console.log("  can scroll to the end:", last);
  await ev("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))"); await sleep(250);
  console.log("  closed by Escape:", !(await ev("!!document.querySelector('[role=dialog]')")));
}
console.log("errors", log.errors.length, JSON.stringify(log.errors.slice(0, 4)), "warnings", log.warnings.length, JSON.stringify([...new Set(log.warnings.map((w) => w.slice(0, 90)))].slice(0, 5)));
try { await Promise.race([send("Browser.close", {}, null), sleep(3000)]); } catch {} if (proc.exitCode === null) proc.kill(); try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} process.exit(0);
