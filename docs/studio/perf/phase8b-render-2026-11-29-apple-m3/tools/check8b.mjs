// Phase 8b step 4 check driver. usage: node check8b.mjs <outDir> <mood> <cases> [order]
// cases: "product:shot,product:shot,..." ; order: "webgpu,webgl" (default) or "webgl"
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
const OUT = process.argv[2], MOOD = process.argv[3] || "noir";
const CASES = (process.argv[4] || "bottle:hero").split(",").map((c) => c.split(":"));
const ORDER = process.argv[5] ? process.argv[5].split(",") : null;
const GLMEM = readFileSync("/Users/user/three-lab/scripts/perf-glmem.js", "utf8");
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(path.join(os.tmpdir(), "chk-"));
const proc = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  `--user-data-dir=${profile}`, "--no-first-run", "--disable-extensions", "--remote-debugging-pipe",
  "--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu",
  "--enable-precise-memory-info", "--window-size=1280,890", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 0; const waiting = new Map(); const log = { errors: [], warnings: [] }; let session; let buf = "";
const reqs = [];
proc.stdio[4].on("data", (c) => { buf += c.toString("utf8"); let e; while ((e = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, e)); buf = buf.slice(e + 1);
  if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
  else if (m.method === "Runtime.consoleAPICalled") { const { type, args } = m.params; const t = args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300); if (type === "error" || type === "assert") log.errors.push(t); else if (type === "warning") log.warnings.push(t); }
  else if (m.method === "Runtime.exceptionThrown") log.errors.push("Uncaught: " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
  else if (m.method === "Network.requestWillBeSent") reqs.push({ url: m.params.request.url, body: !!m.params.request.postData, t: Date.now() }); } });
const send = (method, params = {}, s = session) => { const i = ++id; const msg = { id: i, method, params }; if (s) msg.sessionId = s; proc.stdio[3].write(JSON.stringify(msg) + "\0"); return new Promise((resolve, reject) => waiting.set(i, { resolve, reject })); };
const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const load = () => +os.loadavg()[0].toFixed(2);
const results = { date: new Date().toISOString(), mood: MOOD, loadStart: load(), runs: [] };
try {
  const { targetInfos } = await send("Target.getTargets", {}, null);
  const page = targetInfos.find((t) => t.type === "page");
  session = (await send("Target.attachToTarget", { targetId: page.targetId, flatten: true }, null)).sessionId;
  await send("Runtime.enable"); await send("Page.enable"); await send("Network.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: GLMEM });
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
  await send("Page.navigate", { url: `http://localhost:3000/studio?mood=${MOOD}` });
  for (let i = 0; ; i++) { if (await ev("!!window.__perf")) break; if (i > 240) throw new Error("hook never appeared"); await sleep(500); }
  await sleep(2500);
  results.info = await ev("JSON.stringify(window.__perf.info())").then(JSON.parse);
  const scripts = () => ev("performance.getEntriesByType('resource').filter(r=>r.initiatorType==='script'||/\\.js/.test(r.name)).map(r=>({n:r.name.split('/_next/')[1]||r.name,kb:Math.round((r.encodedBodySize||0)/1024)}))");
  const before = await scripts();
  results.scriptsBeforeRender = before.length;
  let firstOpen = true;
  for (const [product, shot] of CASES) {
    const r = { product, shot, loadBefore: load() };
    try {
      await ev(`window.__perf.still("shoot", { product: ${JSON.stringify(product)}, shot: ${JSON.stringify(shot)}, tier: "medium" })`);
      await sleep(1500);
      r.memBefore = await ev("window.__glmem()");
      r.heapBeforeMB = await ev("Math.round(performance.memory.usedJSHeapSize/1048576)");
      if (ORDER || process.env.OPTS) await ev(`window.__renderOptions = Object.assign({}, ${JSON.stringify(ORDER ? { order: ORDER } : {})}, ${process.env.OPTS || "{}"})`);
      for (let i = 0; ; i++) { const ok = await ev("(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Render'));return !!b&&!b.disabled})()"); if (ok) break; if (i > 40) { r.buttonDisabledReason = await ev("[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Render'))?.title ?? 'no button'"); throw new Error("Render button not enabled: " + r.buttonDisabledReason); } await sleep(500); }
      const t0 = Date.now();
      await ev("[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Render')).click()");
      if (process.env.STOPAFTER) { await sleep(+process.env.STOPAFTER); r.stopClickedAt = await ev("JSON.stringify(window.__render.progress())"); await ev("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Stop').click()"); }
      for (let i = 0; ; i++) { const s = await ev("(()=>({res:!!window.__render?.result(),err:window.__render?.error()}))()"); if (s.err) { r.error = s.err; break; } if (s.res) break; if (Date.now() - t0 > 180000) { r.error = "timeout 180 s"; break; } await sleep(500); }
      r.wallMs = Date.now() - t0;
      r.result = await ev("JSON.stringify(window.__render.result())").then((x) => (x ? JSON.parse(x) : null));
      r.plan = await ev("(()=>{const p=window.__render.plan();return p?JSON.stringify({keys:Object.keys(p)}):null})()").then((x) => x && JSON.parse(x));
      const url = await ev("window.__render.png()");
      if (url) writeFileSync(path.join(OUT, `${MOOD}-${product}-${shot}.png`), Buffer.from(url.split(",")[1], "base64"));
      r.loadDuring = load();
      if (firstOpen) { r.scriptsAfterRender = (await scripts()).filter((s) => !before.some((b) => b.n === s.n)); firstOpen = false; }
      r.heapDuringMB = await ev("Math.round(performance.memory.usedJSHeapSize/1048576)");
      await ev("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Close').click()");
      await sleep(2500);
      r.memAfter = await ev("window.__glmem()");
      r.heapAfterMB = await ev("Math.round(performance.memory.usedJSHeapSize/1048576)");
      r.dialogGone = await ev("!window.__render");
    } catch (e) { r.fatal = String(e.message ?? e).slice(0, 500); }
    r.loadAfter = load();
    results.runs.push(r);
    console.log(MOOD, product, shot, r.fatal ?? r.error ?? JSON.stringify({ ended: r.result?.ended, tracer: r.result?.info?.tracer, samples: r.result?.info?.samples, firstMs: Math.round(r.result?.firstPictureMs), traceMs: Math.round(r.result?.traceMs), wall: r.wallMs, memDeltaMB: +(r.memAfter.totalMB - r.memBefore.totalMB).toFixed(2) }));
  }
  results.requestsWithBody = reqs.filter((q) => q.body).map((q) => q.url.slice(0, 100));
  results.externalRequests = [...new Set(reqs.map((q) => new URL(q.url).origin))].filter((o) => !o.startsWith("http://localhost") && !o.startsWith("data:") && !o.startsWith("blob:"));
} catch (e) { results.fatal = String(e.message ?? e); console.log("FATAL", results.fatal); }
results.console = log; results.loadEnd = load();
writeFileSync(path.join(OUT, `check-${MOOD}${ORDER ? "-" + ORDER.join("+") : ""}.json`), JSON.stringify(results, null, 2));
try { await Promise.race([send("Browser.close", {}, null), sleep(3000)]); } catch {}
if (proc.exitCode === null) proc.kill();
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {}
console.log("done; errors:", log.errors.length, "warnings:", log.warnings.length, "load", results.loadStart, "→", results.loadEnd);
process.exit(0);
