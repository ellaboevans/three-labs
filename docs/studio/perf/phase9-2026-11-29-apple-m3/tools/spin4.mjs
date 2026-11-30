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
await send("Page.navigate", { url: `http://localhost:${PORT}/studio?mood=${MOOD}` });
for (let i = 0; !(await ev("!!window.__perf")); i++) { if (i > 300) throw new Error("no hook"); await sleep(500); }
await sleep(3000);
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(path.join(OUT, name + ".png"), Buffer.from(r.data, "base64")); };
const fps = (ms) => ev(`new Promise((res)=>{let n=0,max=0,last=performance.now();const t0=last;const f=()=>{const now=performance.now();max=Math.max(max,now-last);last=now;n++;if(now-t0<${ms})requestAnimationFrame(f);else res(JSON.stringify({fps:+(n/((now-t0)/1000)).toFixed(1),maxGapMs:+max.toFixed(1)}))};requestAnimationFrame(f)})`);
const [name, p, t] = SPEC.split(";")[0].split(":"); const pos = p.split(",").map(Number), target = t.split(",").map(Number);
await ev(`window.__perf.still("set",{tier:"medium",product:"${PRODUCT}",look:{pos:${JSON.stringify(pos)},target:${JSON.stringify(target)}}})`); await sleep(3500);
await ev("window.__preview.hidePhotographer(true)"); await sleep(1200);
await shot(name + "-rest");
console.log("rest fps", await fps(2000));
await ev(`window.__play.act([{type:"setSpin",spin:true}])`); await sleep(500);
const t0 = Date.now();
for (let i = 0; i < 4; i++) { await shot(name + "-spin" + i); await sleep(500); }
console.log("spin fps", await fps(3000));
await ev(`window.__play.act([{type:"setSpin",spin:false}])`); await sleep(1500);
console.log("after stop fps", await fps(1500));
console.log("errors", log.errors.length, JSON.stringify(log.errors.slice(0, 4)), "warnings", log.warnings.length, JSON.stringify([...new Set(log.warnings.map((w) => w.slice(0, 90)))].slice(0, 5)));
try { await Promise.race([send("Browser.close", {}, null), sleep(3000)]); } catch {} if (proc.exitCode === null) proc.kill(); try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} process.exit(0);
