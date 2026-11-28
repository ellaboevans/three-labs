#!/usr/bin/env node
/**
 * Bakes the room's light for both moods (ADR-002 "Phase 4 notes").  Usage: npm run bake -- [options]
 *
 * Opens the studio in Chrome on this machine's GPU (a development build: `next dev` must be
 * running), runs the in-browser baker (`window.__bake`, src/studio/bake/BakeProbe.tsx) and writes:
 *
 *   public/studio/bake/noir.<ext>, daylight.<ext>   one lightmap per mood
 *   src/studio/bake/bakeMeta.ts                     their scale, size and version
 *   <report>                                        timings, coverage and mean light per surface
 *
 * The four light components are baked once; each mood is a mix of them (src/studio/mood.ts), so
 * changing a mood's balance only needs `--samples` worth of time again if the room's shape changed.
 *
 * Options
 *   --url <url>       studio URL (default http://localhost:3000/studio)
 *   --res <n>         lightmap size (default 2048)
 *   --samples <n>     samples per light component (default 1024)
 *   --format <f>      webp (default) | png
 *   --quality <q>     for webp: 1 is lossless in Chrome (default 1)
 *   --compare         also encode each mood as PNG, lossless WebP and WebP at 0.9, and report sizes and error
 *   --report <file>   where the report goes (default perf-results/bake-report.json)
 *
 * Software GL is refused (RULES 18). No dependencies: Chrome over the DevTools pipe, as scripts/perf.mjs.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
const RES = Number(opt("res", 2048));
const SAMPLES = Number(opt("samples", 1024));
const FORMAT = opt("format", "webp");
const QUALITY = Number(opt("quality", 1));
const COMPARE = argv.includes("--compare");
const REPORT = path.resolve(ROOT, opt("report", "perf-results/bake-report.json"));
const MOODS = ["noir", "daylight"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => existsSync(p));
if (!CHROME) throw new Error("Chrome not found");
if (!["webp", "png"].includes(FORMAT)) throw new Error("--format must be webp or png");

class Chrome {
  constructor() {
    this.profile = mkdtempSync(path.join(os.tmpdir(), "studio-bake-"));
    this.proc = spawn(CHROME, [`--user-data-dir=${this.profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions",
      "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling",
      "--window-size=1280,890", "--remote-debugging-pipe", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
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
    await this.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await this.send("Page.bringToFront");
    await this.send("Page.navigate", { url });
    for (let i = 0; i < 240; i++) {
      if (await this.eval("!!window.__perf && !!window.__bake").catch(() => false)) return;
      await sleep(500);
    }
    throw new Error("window.__bake never appeared (it exists only under next dev)");
  }
  async close() {
    try { await Promise.race([this.send("Browser.close", {}, null), sleep(3000)]); } catch {}
    if (this.proc.exitCode === null) this.proc.kill();
    await sleep(400);
    try { rmSync(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
  }
}

const bytesOf = (dataUrl) => Buffer.from(dataUrl.split(",")[1], "base64");
const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const roundAll = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === "number" ? round(v) : v)));

const c = new Chrome();
try {
  const sep = URL_.includes("?") ? "&" : "?";
  await c.open(`${URL_}${sep}mood=noir&bake=1`);
  await sleep(2500);
  const gpu = await c.eval("window.__perf.info().renderer");
  if (/swiftshader|llvmpipe|software/i.test(gpu)) throw new Error(`Software GL (${gpu}): refusing (RULES 18)`);
  console.log(`GPU: ${gpu}`);
  console.log(`Baking four components at ${RES}², ${SAMPLES} samples each…`);
  const comp = await c.eval(`window.__bake.components(${JSON.stringify({ res: RES, samples: SAMPLES })})`);
  console.log(`  ${(comp.totalMs / 1000).toFixed(1)} s in all: ` + Object.entries(comp.ms).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)} s`).join(", "));
  console.log(`  ${comp.casters} shadow casters; ${comp.triangles.solid + comp.triangles.wall} baked triangles; ${(comp.coverage * 100).toFixed(1)}% of the texture used`);

  const outDir = path.join(ROOT, "public/studio/bake");
  mkdirSync(outDir, { recursive: true });
  const type = FORMAT === "webp" ? "image/webp" : "image/png";
  const report = { date: new Date().toISOString(), gpu, res: RES, samples: SAMPLES, format: FORMAT, quality: FORMAT === "webp" ? QUALITY : null, components: roundAll(comp), moods: {} };
  const meta = {};
  for (const mood of MOODS) {
    const r = await c.eval(`window.__bake.compose(${JSON.stringify({ mood, type, quality: QUALITY })})`);
    const buf = bytesOf(r.dataUrl);
    const file = `${mood}.${FORMAT}`;
    writeFileSync(path.join(outDir, file), buf);
    const version = createHash("sha256").update(buf).digest("hex").slice(0, 10);
    meta[mood] = { file, version, res: RES, samples: SAMPLES, max: r.max, bytes: buf.length };
    report.moods[mood] = { file, bytes: buf.length, max: round(r.max, 6), error: r.error ?? null, highlightsCompressed: round(r.squeezed, 5), charts: roundAll(r.charts) };
    console.log(`${mood}: ${file} ${(buf.length / 1024).toFixed(0)} KB, scale ${r.max.toFixed(4)}, highlights compressed on ${(r.squeezed * 100).toFixed(2)}% of texels${r.error ? `, error max ${r.error.max} mean ${r.error.mean.toFixed(3)} levels` : ""}`);
    if (COMPARE) {
      const cmp = {};
      for (const [name, t, q] of [["png", "image/png", undefined], ["webp-lossless", "image/webp", 1], ["webp-0.99", "image/webp", 0.99], ["webp-0.95", "image/webp", 0.95], ["webp-0.9", "image/webp", 0.9]]) {
        const x = await c.eval(`window.__bake.compose(${JSON.stringify({ mood, type: t, quality: q })}).then((r) => ({ bytes: r.bytes, error: r.error ?? null }))`);
        cmp[name] = x;
        console.log(`    ${name.padEnd(14)} ${(x.bytes / 1024).toFixed(0).padStart(6)} KB${x.error ? `  error max ${x.error.max}, mean ${x.error.mean.toFixed(3)} levels` : ""}`);
      }
      report.moods[mood].formats = cmp;
    }
  }
  const line = (m) => `  ${m}: { file: ${JSON.stringify(meta[m].file)}, version: ${JSON.stringify(meta[m].version)}, res: ${meta[m].res}, samples: ${meta[m].samples}, max: ${meta[m].max}, bytes: ${meta[m].bytes} },`;
  writeFileSync(
    path.join(ROOT, "src/studio/bake/bakeMeta.ts"),
    `// Written by scripts/bake-room.mjs. Do not edit by hand: run \`npm run bake\`.\n// Baked ${report.date.slice(0, 10)} on ${gpu}.\nexport const BAKE_META = {\n${MOODS.map(line).join("\n")}\n} as const;\n`,
  );
  mkdirSync(path.dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, JSON.stringify(report, null, 2) + "\n");
  console.log(`Wrote public/studio/bake/, src/studio/bake/bakeMeta.ts and ${path.relative(ROOT, REPORT)}. Console errors: ${c.errors.length}`);
  for (const e of c.errors) console.log("  ", e);
  if (c.errors.length) process.exitCode = 1;
} finally {
  await c.close();
}
