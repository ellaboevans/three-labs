#!/usr/bin/env node
/**
 * Captures the Phase 3 picture test set (ADR-006 §10): studio renders on transparent backgrounds,
 * each with the rung a person would choose for it. Development tool; needs `next dev` running.
 *
 *   node scripts/picture-testset.mjs [--url http://localhost:3000/studio] [--size 512] [--only set,holdout,fresh]
 *
 * Writes src/studio/products/picture/testset/{set,holdout}/*.png and manifest.json. `npm test`
 * classifies every image and reports the accuracy. The hold-out images are never used to set a
 * threshold. Software GL is refused (RULES 18). No dependencies: Chrome over the DevTools pipe.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const opt = (n, f) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : f;
};
const URL_ = opt("url", "http://localhost:3000/studio");
const SIZE = Number(opt("size", 512));
const ONLY = opt("only", "set,holdout,fresh").split(",");
const OUT = path.join(ROOT, "src/studio/products/picture/testset");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => existsSync(p));

class Chrome {
  constructor() {
    this.profile = mkdtempSync(path.join(os.tmpdir(), "studio-testset-"));
    this.proc = spawn(CHROME, [`--user-data-dir=${this.profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions",
      "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--window-size=1280,890", "--remote-debugging-pipe", "about:blank"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
    this.id = 0;
    this.waiting = new Map();
    this.errors = [];
    let buf = "";
    this.proc.stdio[4].on("data", (c) => {
      buf += c.toString("utf8");
      let e;
      while ((e = buf.indexOf("\0")) >= 0) {
        const m = JSON.parse(buf.slice(0, e));
        buf = buf.slice(e + 1);
        if (m.id && this.waiting.has(m.id)) {
          const { resolve, reject } = this.waiting.get(m.id);
          this.waiting.delete(m.id);
          if (m.error) reject(new Error(m.error.message));
          else resolve(m.result);
        } else if (m.method === "Runtime.exceptionThrown") this.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
        else if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error" || m.params.type === "assert")) this.errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
      }
    });
  }
  send(method, params = {}, sessionId = this.session) {
    const id = ++this.id;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    this.proc.stdio[3].write(JSON.stringify(msg) + "\0");
    return new Promise((resolve, reject) => this.waiting.set(id, { resolve, reject }));
  }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async open(url) {
    const { targetInfos } = await this.send("Target.getTargets", {}, null);
    const { sessionId } = await this.send("Target.attachToTarget", { targetId: targetInfos.find((t) => t.type === "page").targetId, flatten: true }, null);
    this.session = sessionId;
    await this.send("Runtime.enable");
    await this.send("Page.enable");
    await this.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
    await this.send("Page.bringToFront");
    await this.send("Page.navigate", { url });
    for (let i = 0; i < 240; i++) {
      if (await this.eval("!!window.__perf && !!window.__capture").catch(() => false)) return;
      await sleep(500);
    }
    throw new Error("window.__capture never appeared (it exists only under next dev)");
  }
  async close() {
    try { await Promise.race([this.send("Browser.close", {}, null), sleep(3000)]); } catch {}
    if (this.proc.exitCode === null) this.proc.kill();
    await sleep(400);
    try { rmSync(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
  }
}

const c = new Chrome();
try {
  // the test set is rendered in the Noir room; the development build takes the mood from the address
  await c.open(/[?&]mood=/.test(URL_) ? URL_ : `${URL_}${URL_.includes("?") ? "&" : "?"}mood=noir`);
  await sleep(2000);
  const gpu = await c.eval("window.__perf.info().renderer");
  if (/swiftshader|llvmpipe|software/i.test(gpu)) throw new Error(`Software GL (${gpu}): refusing (RULES 18)`);
  // the plans live with the objects in the app's dev-only module (src/studio/perf/captureObjects.ts)
  const plans = await c.eval("window.__capture.plans");
  const old = existsSync(path.join(OUT, "manifest.json")) ? JSON.parse(readFileSync(path.join(OUT, "manifest.json"), "utf8")) : {};
  const manifest = { ...old, generated: new Date().toISOString(), gpu, size: SIZE };
  for (const name of ONLY) {
    const plan = plans[name];
    manifest[name] = [];
    mkdirSync(path.join(OUT, name), { recursive: true });
    for (const p of plan) {
      // put the scene in the state the capture needs: the product on the turntable and the lighting preset
      await c.eval(`window.__perf.still("set", ${JSON.stringify({ tier: "high", product: p.product ?? "bottle", preset: p.preset ?? "rembrandt" })})`);
      await sleep(500);
      const url = await c.eval(`window.__capture.shot(${JSON.stringify({ object: p.object, az: p.az, elev: p.elev, tiltDeg: p.tiltDeg ?? 0, size: SIZE })})`);
      const file = `${p.file}.png`;
      writeFileSync(path.join(OUT, name, file), Buffer.from(url.split(",")[1], "base64"));
      manifest[name].push({ file, expected: p.expected, object: p.object, preset: p.preset ?? "rembrandt", az: p.az, elev: p.elev, tiltDeg: p.tiltDeg ?? 0, note: p.note });
      console.log(`${name.padEnd(8)} ${file.padEnd(32)} expected ${p.expected}`);
    }
  }
  await c.eval("window.__perf.reset()");
  writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`GPU: ${gpu}\n${ONLY.map((n) => `${n} ${manifest[n].length}`).join(", ")} images. Console errors: ${c.errors.length}`);
  for (const e of c.errors) console.log("  ", e);
} finally {
  await c.close();
}
