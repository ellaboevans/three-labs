import { spawn, execSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs"; import os from "node:os"; import path from "node:path";
const [model, ep, out] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(path.join(os.tmpdir(), "relief-"));
const proc = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [`--user-data-dir=${profile}`, "--no-first-run", "--disable-extensions", "--remote-debugging-pipe", "--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--enable-precise-memory-info", "--window-size=800,800", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 0; const waiting = new Map(); let session; let buf = ""; const errs = [];
proc.stdio[4].on("data", (c) => { buf += c.toString("utf8"); let e; while ((e = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, e)); buf = buf.slice(e + 1);
  if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
  else if (m.method === "Runtime.exceptionThrown") errs.push((m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 200)); } });
const send = (method, params = {}, s = session) => { const i = ++id; const msg = { id: i, method, params }; if (s) msg.sessionId = s; proc.stdio[3].write(JSON.stringify(msg) + "\0"); return new Promise((resolve, reject) => waiting.set(i, { resolve, reject })); };
const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const rssMB = () => { const rows = execSync("ps -axo pid=,ppid=,rss=").toString().trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number)); const kids = new Map(); for (const [p, pp, r] of rows) { if (!kids.has(pp)) kids.set(pp, []); kids.get(pp).push([p, r]); } let sum = 0; const walk = (p) => { for (const [c, r] of kids.get(p) ?? []) { sum += r; walk(c); } }; const self = rows.find((r) => r[0] === proc.pid); if (self) sum += self[2]; walk(proc.pid); return sum / 1024; };
const result = { date: new Date().toISOString(), model, ep, loadStart: os.loadavg()[0].toFixed(2) };
try {
  const { targetInfos } = await send("Target.getTargets", {}, null);
  const page = targetInfos.find((t) => t.type === "page");
  session = (await send("Target.attachToTarget", { targetId: page.targetId, flatten: true }, null)).sessionId;
  await send("Runtime.enable"); await send("Page.enable");
  await send("Page.navigate", { url: "http://127.0.0.1:3299/web/index.html" });
  for (let i = 0; i < 60; i++) { if (await ev("!!window.ready").catch(() => false)) break; await sleep(250); }
  await sleep(1500);
  result.gpu = await ev("(async()=>{const a=navigator.gpu&&await navigator.gpu.requestAdapter();return a?JSON.stringify({vendor:a.info?.vendor,arch:a.info?.architecture,desc:a.info?.description}):'none'})()");
  result.rssBaselineMB = Math.round(rssMB()); let peak = result.rssBaselineMB; let run = true;
  const sampler = (async () => { while (run) { peak = Math.max(peak, rssMB()); await sleep(100); } })();
  const t0 = Date.now();
  result.run = await ev(`window.run(${JSON.stringify(model)}, ${JSON.stringify(ep)})`);
  result.wallS = +((Date.now() - t0) / 1000).toFixed(1);
  run = false; await sampler; result.rssPeakMB = Math.round(peak); result.rssPeakMinusBaselineMB = Math.round(peak - result.rssBaselineMB);
} catch (e) { result.error = String(e.message ?? e).slice(0, 500); }
result.pageErrors = errs; result.loadEnd = os.loadavg()[0].toFixed(2);
writeFileSync(out, JSON.stringify(result, null, 1));
console.log(model, ep, result.error ?? "ok", "wall", result.wallS, "peakRSS+", result.rssPeakMinusBaselineMB);
try { proc.kill(); } catch {} await sleep(300); rmSync(profile, { recursive: true, force: true }); process.exit(0);
