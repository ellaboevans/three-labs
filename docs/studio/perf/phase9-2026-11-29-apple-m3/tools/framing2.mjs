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
const cases = (process.env.CASES || "4:5,50;16:9,85;3:2,135;1:1,35").split(";").map((c) => c.split(","));
for (const [ASPECT, FOCAL] of cases) {
  const tag = `${ASPECT.replace(":", "x")}-${FOCAL}`;
  await ev(`window.__perf.still("shoot",{product:"${PRODUCT}",shot:"${SHOT}",tier:"medium"})`); await sleep(2000);
  await ev(`window.__play.act([{type:"setAspect",aspect:"${ASPECT}"},{type:"setPose",patch:{focal:${FOCAL}}}])`); await sleep(3500);
  const vf = await ev(`(()=>{const cv=document.querySelector('canvas');const r=cv.getBoundingClientRect();const ratio={"1:1":1,"4:5":0.8,"3:2":1.5,"16:9":16/9}["${ASPECT}"];let fh=r.height*0.78,fw=fh*ratio;if(fw>r.width*0.86){fw=r.width*0.86;fh=fw/ratio}const sx=cv.width/r.width,sy=cv.height/r.height;const cw=Math.round(fw*sx),ch=Math.round(fh*sy),cx=Math.round((r.width-fw)/2*sx),cy=Math.round((r.height-fh)/2*sy);const o=document.createElement('canvas');o.width=cw;o.height=ch;o.getContext('2d').drawImage(cv,cx,cy,cw,ch,0,0,cw,ch);return o.toDataURL('image/png')})()`);
  writeFileSync(path.join(OUT, `vf-${tag}.png`), Buffer.from(vf.split(",")[1], "base64"));
  await ev(`window.__perf.still("set",{tier:"medium",product:"${PRODUCT}",look:{pos:[5.75,1.05,4.08],target:[7.0,1.05,4.08]}})`); await sleep(2000);
  await ev(`window.__play.act([{type:"setAspect",aspect:"${ASPECT}"},{type:"setPose",patch:{focal:${FOCAL}}}])`); await sleep(2500);
  await ev(`window.__preview.draw()`); await sleep(300);
  const pv = await ev(`window.__preview.png()`);
  writeFileSync(path.join(OUT, `pv-${tag}.png`), Buffer.from(pv.split(",")[1], "base64"));
}
console.log("errors", log.errors.length, JSON.stringify(log.errors.slice(0, 4)), "warnings", log.warnings.length, JSON.stringify([...new Set(log.warnings.map((w) => w.slice(0, 90)))].slice(0, 5)));
try { await Promise.race([send("Browser.close", {}, null), sleep(3000)]); } catch {} if (proc.exitCode === null) proc.kill(); try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} process.exit(0);
