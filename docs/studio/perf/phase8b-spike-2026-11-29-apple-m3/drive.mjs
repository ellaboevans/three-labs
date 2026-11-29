import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
const OUT = process.argv[2];
const TRACER = process.argv[3] || "webgl";
const PRODUCTS = (process.argv[4] || "bottle,watch,ring").split(",");
const HEIGHT = Number(process.argv[5] || 600);
const UNTIL = Number(process.argv[6] || 64);
const MAXMS = Number(process.argv[7] || 120000);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(path.join(os.tmpdir(), "spike-"));
const proc = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  `--user-data-dir=${profile}`, "--no-first-run", "--disable-extensions", "--remote-debugging-pipe",
  "--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu",
  "--enable-precise-memory-info", "--window-size=1280,890", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 0; const waiting = new Map(); const consoleLog = { errors: [], warnings: [] }; let session;
let buf = "";
proc.stdio[4].on("data", (c) => { buf += c.toString("utf8"); let e; while ((e = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, e)); buf = buf.slice(e + 1);
  if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
  else if (m.method === "Runtime.consoleAPICalled") { const { type, args } = m.params; const t = args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300); if (type === "error" || type === "assert") consoleLog.errors.push(t); else if (type === "warning") consoleLog.warnings.push(t); }
  else if (m.method === "Runtime.exceptionThrown") consoleLog.errors.push("Uncaught: " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300)); } });
const send = (method, params = {}, s = session) => { const i = ++id; const msg = { id: i, method, params }; if (s) msg.sessionId = s; proc.stdio[3].write(JSON.stringify(msg) + "\0"); return new Promise((resolve, reject) => waiting.set(i, { resolve, reject })); };
const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const load = () => os.loadavg()[0].toFixed(2);
const results = { date: new Date().toISOString(), tracer: TRACER, height: HEIGHT, until: UNTIL, maxMs: MAXMS, loadStart: load(), products: {} };
try {
  const { targetInfos } = await send("Target.getTargets", {}, null);
  const page = targetInfos.find((t) => t.type === "page");
  session = (await send("Target.attachToTarget", { targetId: page.targetId, flatten: true }, null)).sessionId;
  await send("Runtime.enable"); await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
  await send("Page.navigate", { url: "http://localhost:3000/studio?mood=noir" });
  for (let i = 0; ; i++) { if (await ev("!!window.__perf && !!window.__render")) break; if (i > 240) throw new Error("hooks never appeared"); await sleep(500); }
  await sleep(2000);
  results.info = await ev("JSON.stringify(window.__perf.info())").then(JSON.parse);
  for (const p of PRODUCTS) {
    const r = { loadBefore: load() };
    try {
      await ev(`window.__perf.still("shoot", { product: ${JSON.stringify(p)}, shot: "hero", tier: "medium" })`);
      r.heapBeforeMB = await ev("Math.round(performance.memory.usedJSHeapSize/1048576)");
      const t0 = Date.now();
      r.prepare = await ev(`window.__render.prepare({ tracer: ${JSON.stringify(TRACER)}, height: ${HEIGHT} })`);
      r.prepareWallMs = Date.now() - t0;
      const stops = [8, UNTIL].filter((n, i, a) => n <= UNTIL && a.indexOf(n) === i);
      r.runs = [];
      for (const n of stops) {
        const run = await ev(`window.__render.run(${n}, ${MAXMS})`);
        run.loadAfter = load();
        r.runs.push(run);
        const url = await ev("window.__render.png()");
        writeFileSync(path.join(OUT, `${TRACER}-${p}-${run.samples.toFixed(0)}spp.png`), Buffer.from(url.split(",")[1], "base64"));
      }
      r.heapAfterMB = await ev("Math.round(performance.memory.usedJSHeapSize/1048576)");
      await ev("window.__render.dispose()");
      r.heapAfterDisposeMB = await ev("Math.round(performance.memory.usedJSHeapSize/1048576)");
    } catch (e) { r.error = String(e.message ?? e).slice(0, 600); try { await ev("window.__render.dispose()"); } catch {} }
    r.loadAfter = load();
    results.products[p] = r;
    console.log(p, r.error ? "ERROR " + r.error : JSON.stringify({ prepare: r.prepare && { ms: r.prepare.ms, gpu: r.prepare.gpu, scene: r.prepare.scene }, runs: r.runs?.map((x) => ({ s: x.samples, ms: Math.round(x.ms), sps: +x.samplesPerSecond.toFixed(2) })) }));
  }
} catch (e) { results.fatal = String(e.message ?? e); console.log("FATAL", results.fatal); }
results.console = consoleLog; results.loadEnd = load();
writeFileSync(path.join(OUT, `spike-${TRACER}.json`), JSON.stringify(results, null, 2));
try { await Promise.race([send("Browser.close", {}, null), sleep(3000)]); } catch {}
if (proc.exitCode === null) proc.kill();
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {}
console.log("done; console errors:", consoleLog.errors.length, "warnings:", consoleLog.warnings.length, "load", results.loadStart, "→", results.loadEnd);
process.exit(0);
