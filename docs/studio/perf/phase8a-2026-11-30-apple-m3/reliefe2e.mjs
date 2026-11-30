import { spawn, execSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs"; import os from "node:os"; import path from "node:path";
const OUT = process.argv[2], PIC = process.argv[3], ROOM = process.argv[4] || "noir", MODE = process.argv[5] || "normal";
import { readFileSync } from "node:fs";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(path.join(os.tmpdir(), "rel-"));
const proc = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [`--user-data-dir=${profile}`, "--no-first-run", "--disable-extensions", "--remote-debugging-pipe", "--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--enable-precise-memory-info", "--window-size=1280,900", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 0; const waiting = new Map(); let session; let buf = ""; const net = []; const errs = [];
proc.stdio[4].on("data", (c) => { buf += c.toString("utf8"); let e; while ((e = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, e)); buf = buf.slice(e + 1);
  if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
  else if (m.method === "Fetch.requestPaused") onPaused(m.params);
  else if (m.method === "Network.requestWillBeSent") net.push({ url: m.params.request.url, method: m.params.request.method, body: !!m.params.request.hasPostData, type: m.params.type });
  else if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error")) errs.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
  else if (m.method === "Runtime.exceptionThrown") errs.push("Uncaught: " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300)); } });
const send = (method, params = {}, s = session) => { const i = ++id; const msg = { id: i, method, params }; if (s) msg.sessionId = s; proc.stdio[3].write(JSON.stringify(msg) + "\0"); return new Promise((resolve, reject) => waiting.set(i, { resolve, reject })); };
const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const rssBy = () => { const rows = execSync("ps -axo pid=,ppid=,rss=,command=").toString().trim().split("\n").map((l) => { const m = l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/); return m && [Number(m[1]), Number(m[2]), Number(m[3]), m[4]]; }).filter(Boolean); const kids = new Map(); for (const r of rows) { if (!kids.has(r[1])) kids.set(r[1], []); kids.get(r[1]).push(r); } const out = {}; const add = (r) => { const t = /--type=([\w-]+)/.exec(r[3])?.[1] ?? "browser"; const key = t === "utility" ? (/network/.test(r[3]) ? "network" : "utility") : t; out[key] = (out[key] ?? 0) + Math.round(r[2] / 1024); }; const self = rows.find((r) => r[0] === proc.pid); if (self) add(self); const walk = (p) => { for (const r of kids.get(p) ?? []) { add(r); walk(r[0]); } }; walk(proc.pid); return out; };
const rssMB = () => { const rows = execSync("ps -axo pid=,ppid=,rss=").toString().trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number)); const kids = new Map(); for (const [p, pp, r] of rows) { if (!kids.has(pp)) kids.set(pp, []); kids.get(pp).push([p, r]); } let sum = 0; const walk = (p) => { for (const [c, r] of kids.get(p) ?? []) { sum += r; walk(c); } }; const self = rows.find((r) => r[0] === proc.pid); if (self) sum += self[2]; walk(proc.pid); return Math.round(sum / 1024); };
const clickText = (t, exact = false) => ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>!b.disabled&&(${exact}?b.textContent.trim()===${JSON.stringify(t)}:b.textContent.includes(${JSON.stringify(t)})));if(!b)return false;b.click();return true})()`);
const waitFor = async (expr, ms = 60000, what = expr) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return Date.now() - t; await sleep(150); } throw new Error("timeout waiting for " + what); };
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(path.join(OUT, name + ".png"), Buffer.from(r.data, "base64")); };
const onPaused = async (p) => {
  const u = p.request.url;
  if (MODE === "missing" && u.endsWith(".onnx")) return void send("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 404, body: Buffer.from("no").toString("base64") });
  if (MODE === "tamper" && u.endsWith("jsep.mjs")) { const b = readFileSync("/Users/user/three-lab/public/studio/depth/ort-wasm-simd-threaded.jsep.mjs"); b[1000] ^= 1; return void send("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "text/javascript" }], body: b.toString("base64") }); }
  send("Fetch.continueRequest", { requestId: p.requestId });
};
const res = { mode: MODE, date: new Date().toISOString(), picture: PIC, steps: {} };
try {
  const { targetInfos } = await send("Target.getTargets", {}, null);
  const page = targetInfos.find((t) => t.type === "page");
  session = (await send("Target.attachToTarget", { targetId: page.targetId, flatten: true }, null)).sessionId;
  await send("Runtime.enable"); await send("Page.enable"); await send("Network.enable"); await send("DOM.enable"); await send("HeapProfiler.enable");
  if (MODE === "missing" || MODE === "tamper") await send("Fetch.enable", { patterns: [{ urlPattern: "*/studio/depth/*", requestStage: "Request" }] });
  if (MODE === "wasm") await send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(navigator,\"gpu\",{get:()=>undefined})" });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__draws=0;for(const C of [WebGL2RenderingContext,WebGLRenderingContext]){for(const f of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const o=C.prototype[f];if(o)C.prototype[f]=function(...a){window.__draws++;return o.apply(this,a)}}}window.__long=[];window.__rec=false;try{new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(window.__rec)window.__long.push(Math.round(e.duration))})).observe({entryTypes:['longtask']})}catch{}` });
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://localhost:3000/studio?mood=${ROOM}` });
  await waitFor("!!document.querySelector('canvas')", 120000, "canvas"); await sleep(3000);
  // entry screen? try to enter the studio if there is a start button
  for (const t of ["Enter the studio", "Enter", "Start", "Continue"]) if (await clickText(t)) { await sleep(1500); break; }
  res.rssBefore = rssMB();
  res.perfBaseline = await ev("window.__perf?JSON.stringify(window.__perf.info()):null").then((v)=>v&&JSON.parse(v));
  // open the Product card in the dock, choose "From a picture…" by setting the hidden input's files
  await clickText("Product", false); await sleep(800);
  const { root } = await send("DOM.getDocument");
  const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: "input[type=file]" });
  if (!nodeId) throw new Error("no file input");
  await send("DOM.setFileInputFiles", { nodeId, files: [PIC] });
  await waitFor("!!document.querySelector('[role=dialog][aria-label=\"Your product\"]')", 30000, "editor");
  await sleep(1200); await shot("01-editor");
  res.steps.editorOpened = true;
  // choose Relief
  await clickText("Relief", false); await sleep(500);
  res.steps.reliefChosen = await ev("!!document.body.innerText.match(/Relief: estimated depth, front only/)");
  res.steps.askBeforeDownload = false;
  net.length = 0;
  await clickText("Estimate depth", false); await sleep(600);
  res.steps.askShowsSize = await ev("document.body.innerText.match(/Download ([0-9.]+) MB and estimate/)?.[0] ?? null");
  res.steps.netBeforeConsent = net.filter((n) => n.url.includes("/studio/depth/")).length;
  await shot("02-ask");
  await send("HeapProfiler.collectGarbage"); await sleep(1500); res.rssIdleBeforeEstimate = rssMB(); res.byTypeBefore = rssBy();
  await ev("window.__rec=true;window.__long.length=0");
  const t0 = Date.now(); const rss0 = rssMB(); let peak = rss0; let run = true; const sampler = (async () => { while (run) { peak = Math.max(peak, rssMB()); await sleep(120); } })();
  await clickText("and estimate", false);
  // cancel test is done in a separate run; here let it finish
  await sleep(800); await shot("03-working");
  if (MODE === "cancel") {
    await sleep(300); res.steps.cancelClicked = await clickText("Cancel", true); await sleep(1500);
    res.steps.afterCancelText = await ev("document.body.innerText.includes('Estimate depth…')");
    res.steps.afterCancelNoDepth = await ev("!/Done on/.test(document.body.innerText)");
    res.cachesAfterCancel = await ev("(async()=>{const c=await caches.open('studio-depth-v1');return (await c.keys()).map(r=>r.url.split('/').pop())})()");
    throw new Error("__done");
  }
  if (MODE === "missing" || MODE === "tamper") {
    await waitFor("!!document.querySelector('[role=alert]')", 60000, "an error message");
    res.steps.errorText = await ev("[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent).join(' | ')");
    res.cachesAfterError = await ev("(async()=>{const c=await caches.open('studio-depth-v1');return (await c.keys()).map(r=>r.url.split('/').pop())})()");
    await shot("03b-error");
    throw new Error("__done");
  }
  await waitFor("/Done on/.test(document.body.innerText)", 180000, "estimate done");
  res.steps.firstEstimateWallMs = Date.now() - t0;
  res.steps.doneText = await ev("document.body.innerText.match(/Done on[^\\n]*/)?.[0]");
  run = false; await sampler; res.rssPeakDuringFirst = peak; res.rssAfterFirst = rssMB();
  await send("HeapProfiler.collectGarbage"); await sleep(3000); res.rssIdleAfterEstimate = rssMB(); res.byTypeAfter = rssBy();
  res.steps.longTasksFirstMs = await ev("window.__long.slice()");
  res.network = net.filter((n) => !n.url.startsWith("data:") && !n.url.startsWith("blob:"));
  await sleep(1500); await shot("04-relief-preview");
  { const box = await ev("(()=>{const c=document.querySelector('section[aria-label=\"What it makes\"] canvas');const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()");
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx, y: cy }); await send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", clickCount: 1 });
    for (let i = 1; i <= 12; i++) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx + i * 9, y: cy - i * 1.5, button: "left" }); await sleep(30); }
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx + 108, y: cy, button: "left", clickCount: 1 }); await sleep(800);
    const r = await send("Page.captureScreenshot", { format: "png", clip: { x: box.x, y: box.y, width: box.w, height: box.h, scale: 2 } }); writeFileSync(path.join(OUT, "04b-preview-turned.png"), Buffer.from(r.data, "base64")); }
  // a second estimate: files are on the device, so no download
  net.length = 0; await ev("window.__long.length=0");
  const t1 = Date.now();
  await clickText("Estimate depth again", false);
  await waitFor("/Done on/.test(document.body.innerText)", 120000, "second estimate");
  res.steps.secondEstimateWallMs = Date.now() - t1;
  res.steps.secondDoneText = await ev("document.body.innerText.match(/Done on[^\\n]*/)?.[0]");
  res.steps.secondNetwork = net.filter((n) => n.url.includes("/studio/depth/")).map((n) => n.url.split("/").pop());
  res.steps.longTasksSecondMs = await ev("window.__long.slice()");
  await sleep(1500); res.rssAfterSecond = rssMB();
  // depth strength
  res.steps.triText = await ev("document.body.innerText.match(/[0-9,]+ triangles/)?.[0] ?? null");
  // place it
  await clickText("Put it on the turntable", false);
  await waitFor("!document.querySelector('[role=dialog][aria-label=\"Your product\"]')", 30000, "editor closed"); await sleep(2500);
  await shot("05-placed");
  if (MODE === "export") {
    const dl = path.join(OUT, "dl"); rmSync(dl, { recursive: true, force: true }); mkdirSync(dl, { recursive: true });
    await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl }, null);
    await clickText("Product", false); await sleep(900);
    res.steps.exportClicked = await clickText("Export (.zip)", false); await sleep(5000);
    res.steps.downloaded = execSync(`ls -l ${dl}`).toString();
    const zip = execSync(`ls ${dl}/*.zip`).toString().trim().split("\n")[0];
    res.steps.zipList = execSync(`unzip -l "${zip}"`).toString();
    execSync(`cd ${dl} && unzip -o -q "${zip}" -d x`);
    res.steps.productJson = JSON.parse(readFileSync(path.join(dl, "x/product.json"), "utf8"));
    // the studio's own 3D-model import must accept the .glb
    const { root: r2 } = await send("DOM.getDocument");
    const inputs = (await send("DOM.querySelectorAll", { nodeId: r2.nodeId, selector: "input[type=file]" })).nodeIds;
    const glbInput = inputs[inputs.length - 1];
    await send("DOM.setFileInputFiles", { nodeId: glbInput, files: [path.join(dl, "x/model.glb")] }); await sleep(4000);
    res.steps.afterGlbImport = await ev("document.body.innerText.match(/Not opened[^\\n]*|Imported[^\\n]*|model\\.glb[^\\n]*|Real height: [^\\n]*/g)");
    await shot("07-glb-imported");
    throw new Error("__done");
  }
  await send("HeapProfiler.collectGarbage"); await sleep(6000); await send("HeapProfiler.collectGarbage"); await sleep(1500); res.byTypeAfterPlace = rssBy(); res.rssAfterPlace = rssMB();
  { const ref = await ev("(()=>{const k='three-lab.studio.doc.v1';const raw=k&&localStorage.getItem(k);try{return JSON.parse(raw).subject.picture||JSON.parse(raw).doc?.subject.picture}catch{return null}})()");
    res.pictureRef = ref;
    const opt = (extra) => `window.__perf.run(Object.assign({scene:"shoot",tier:"medium",durationMs:3000,warmupMs:1000},${JSON.stringify(extra)})).then(r=>JSON.stringify({drawCalls:r.drawCalls,triangles:r.triangles,textures:r.textures,geometries:r.geometries,programs:r.programs,jsHeapMB:r.jsHeapMB,fps:r.fps,frameMsP50:r.frameMs.p50,cpuP50:r.cpuMs.p50,product:r.product}))`;
    if (ref) { res.perfRelief = JSON.parse(await ev(opt({ picture: ref }))); res.perfBottle = JSON.parse(await ev(opt({ product: "bottle" }))); await ev("window.__perf.reset()"); }
    if (ref) { const card = { ...ref, rung: "card" }; res.perfCard = JSON.parse(await ev(opt({ picture: card }))); await ev("window.__perf.reset()"); } }
  { await sleep(1500); const d0 = await ev("window.__draws"); await sleep(4000); const d1 = await ev("window.__draws"); res.idleDrawCallsIn4s = d1 - d0; }
  res.perfWithRelief = await ev("window.__perf?JSON.stringify(window.__perf.info()):null").then((v)=>v&&JSON.parse(v));
  res.steps.placedPanel = await ev("document.body.innerText.includes('Depth strength')");
  res.steps.placedRungShown = await ev("[...document.querySelectorAll('button[aria-pressed=true]')].map(b=>b.textContent.trim()).join('|')");
  res.steps.stored = await ev("(async()=>{const r=await new Promise(res=>{const q=indexedDB.open('three-lab.studio.products');q.onsuccess=()=>{const db=q.result;const tx=db.transaction('pictures');const g=tx.objectStore('pictures').getAll();g.onsuccess=()=>res(g.result.map(v=>({hasDepth:!!v.depth,w:v.depth&&v.depth.width,bytes:v.depth&&v.depth.data.byteLength})))};q.onerror=()=>res(null)});return r})()");
  res.cachesStored = await ev("(async()=>{const c=await caches.open('studio-depth-v1');return (await c.keys()).map(r=>r.url.split('/').pop())})()");
  // reload: does the relief come back from this device?
  await send("Page.reload"); await sleep(6000);
  res.steps.afterReloadNoDepthWarning = await ev("!document.body.innerText.includes('has no depth estimate')");
  await shot("06-after-reload");
} catch (e) { if (String(e.message) !== "__done") res.error = String(e.message ?? e); }
res.errors = errs.slice(0, 8);
res.thirdParty = (res.network ?? []).filter((n) => !n.url.startsWith("http://localhost:3000")).map((n) => n.url);
res.nonGet = (res.network ?? []).filter((n) => n.method !== "GET" || n.body).map((n) => n.method + " " + n.url);
res.load = os.loadavg()[0].toFixed(2);
writeFileSync(path.join(OUT, "result.json"), JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1).slice(0, 5000));
try { proc.kill(); } catch {} await sleep(300); rmSync(profile, { recursive: true, force: true }); process.exit(0);
