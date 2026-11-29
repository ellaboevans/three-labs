import { spawn } from "node:child_process"; import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs"; import os from "node:os"; import path from "node:path";
const [PORT, OUT] = process.argv.slice(2); mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const profile = mkdtempSync(path.join(os.tmpdir(), "lp-"));
const proc = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [`--user-data-dir=${profile}`, "--no-first-run", "--remote-debugging-pipe", "--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1280,890", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 0; const waiting = new Map(); let session, buf = "";
proc.stdio[4].on("data", (c) => { buf += c.toString(); let e; while ((e = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, e)); buf = buf.slice(e + 1); if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); } } });
const send = (method, params = {}, s = session) => { const i = ++id; const msg = { id: i, method, params }; if (s) msg.sessionId = s; proc.stdio[3].write(JSON.stringify(msg) + "\0"); return new Promise((res, rej) => waiting.set(i, { resolve: res, reject: rej })); };
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result.value;
const { targetInfos } = await send("Target.getTargets", {}, null); const page = targetInfos.find((t) => t.type === "page");
session = (await send("Target.attachToTarget", { targetId: page.targetId, flatten: true }, null)).sessionId;
await send("Runtime.enable"); await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: `http://localhost:${PORT}/studio?mood=noir` });
for (let i = 0; !(await ev("!!window.__perf")); i++) { if (i > 240) throw new Error("no hook"); await sleep(500); }
await sleep(2500);
for (const p of ["bottle", "watch", "ring"]) for (const s of ["hero", "macro"]) {
  await ev(`window.__perf.still("shoot",{product:"${p}",shot:"${s}",tier:"medium"})`); await sleep(4000);
  const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(path.join(OUT, `${p}-${s}.png`), Buffer.from(r.data, "base64"));
}
try { await Promise.race([send("Browser.close", {}, null), sleep(3000)]); } catch {} if (proc.exitCode === null) proc.kill(); rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); process.exit(0);
