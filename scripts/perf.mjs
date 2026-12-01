#!/usr/bin/env node
/**
 * Big Studio perf harness (PRD-002 R2).  Usage: npm run perf -- [options]
 *
 * Opens the studio in a real, visible Chrome window on this machine's GPU, drives the
 * dev-only `window.__perf` hook through the Walk, Set and Shoot scenes along their fixed
 * camera paths, and writes one JSON file with frame-time percentiles, renderer counters
 * and the GPU renderer string.
 *
 * Two passes:
 *   vsync     Chrome as users run it. Frame time is quantised to the display refresh.
 *   uncapped  Frame-rate limit off, so frame time tracks cost instead of the display.
 *             Baseline, one run per removed cost (the ablations), a simulated light drag
 *             with and without reflection rebuilds, then the baseline again as a noise check.
 *
 * Software GL (SwiftShader, llvmpipe) is refused: those numbers say nothing about real
 * hardware (RULES 18). Leave the Chrome window visible and in front while it runs; a
 * hidden page is throttled and the run is marked invalid.
 *
 * No dependencies: Chrome is driven over the DevTools pipe with Node built-ins.
 *
 * Options
 *   --url <url>        studio URL (default http://localhost:3000/studio); a dev server is
 *                      started for the run if nothing answers there
 *   --duration <ms>    measured window per run (default 8000)
 *   --warmup <ms>      unrecorded pass over the path before each run (default 2000)
 *   --soak <ms>        unrecorded rendering before the uncapped pass (default 60000). Laptops slow
 *                      down after a minute or so of sustained GPU load; soaking first puts every
 *                      cost comparison in the same sustained state instead of straddling the change
 *   --scenes a,b       subset of walk,set,shoot,lap,gallery (lap: first-person, the scripted lap with physics on;
 *                      gallery: facing the framed photographs on the front wall, PRD-006)
 *   --pass <p>         vsync | uncapped | both (default both)
 *   --no-ablations     baselines only
 *   --out <dir>        output directory (default perf-results)
 *   --chrome <path>    Chrome binary (or CHROME_PATH)
 *   --allow-software   run anyway on software GL, labelled and excluded, to test the harness itself
 *   --tier <t>         quality tier for every run: low | medium | high | cinema | auto (studio
 *                      versions without tiers ignore it). Resolution is pinned to the tier's maximum
 *                      unless the tier is auto
 *   --drag             vsync pass also measures a simulated light drag (reflection rebuilds)
 *   --idle             after the scenes, measures how many frames render per second with nothing moving
 *   --auto <ms>        instead of the scenes: one Walk run of <ms> on the Auto tier from a fresh load,
 *                      with the auto-quality decision log
 *   --product <id>     the preset on the turntable for every run: bottle (default) | watch | ring.
 *                      The shooting camera is framed for it (studio versions without products ignore it)
 *   --mood <m>         the room for every run: noir (default) | daylight. The harness cannot click the
 *                      entry screen, so it asks the development build for a mood directly
 *   --with <keys>      switches applied to every run, comma separated (the harness's ablation keys). For
 *                      comparing two variants in the vsync pass, alternated in one session: for example
 *                      --with dofFull draws depth of field as it was before the 2026-11-29 performance pass
 *   --label <name>     added to the output file name and recorded in it
 *   --headless         run Chrome headless on the GPU (ANGLE Metal on macOS). Use when the machine is
 *                      in use: a visible window that is covered or on another Space stops getting frames.
 *                      Still refuses software GL. Frames are paced by Chrome, not by the display
 *
 * GPU memory: scripts/perf-glmem.js is injected before the app loads and counts every texture and
 * renderbuffer allocation the page asks WebGL for. That is a measurement of requested memory; driver
 * overhead and the canvas's own buffer (estimated from its size) are not in the ledger.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const MOOD = opt("mood", "noir");
if (!["noir", "daylight"].includes(MOOD)) throw new Error("--mood must be noir or daylight");
const BASE_URL = opt("url", "http://localhost:3000/studio");
// Development builds take the mood from the address; a URL that already names one is left alone.
const URL_ = /[?&]mood=/.test(BASE_URL) ? BASE_URL : `${BASE_URL}${BASE_URL.includes("?") ? "&" : "?"}mood=${MOOD}`;
const DURATION = Number(opt("duration", 8000));
const WARMUP = Number(opt("warmup", 2000));
const SOAK = Number(opt("soak", 60000));
const PASS = opt("pass", "both");
const OUT = path.resolve(ROOT, opt("out", "perf-results"));
const ONLY = opt("scenes", "")?.split(",").filter(Boolean);
const VIEWPORT = { width: 1280, height: 800, deviceScaleFactor: 2 };
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
const TIER = opt("tier", null);
const AUTO = Number(opt("auto", 0));
const LABEL = opt("label", "");
const PRODUCT = opt("product", null);
const HEADLESS = flag("headless");
const WITH = (opt("with", "") ?? "").split(",").filter(Boolean);
const GLMEM = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "perf-glmem.js"), "utf8");

const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (v) => Math.round(v * 100) / 100;

function findChrome() {
  const candidates = [
    opt("chrome", process.env.CHROME_PATH),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error("Chrome not found. Pass --chrome <path> or set CHROME_PATH.");
  return found;
}

async function answers(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Uses a running dev server if there is one; otherwise starts one for the run. */
async function ensureServer() {
  if (await answers(URL_)) return null;
  const { port, hostname } = new URL(URL_);
  if (hostname !== "localhost" && hostname !== "127.0.0.1") throw new Error(`Nothing answers at ${URL_}`);
  log(`No server at ${URL_}; starting next dev on port ${port || 80}…`);
  const child = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "dev", "-p", port || "80"], {
    cwd: ROOT,
    stdio: "ignore",
  });
  for (let i = 0; i < 90; i++) {
    if (child.exitCode !== null) throw new Error("next dev exited before it was ready");
    if (await answers(URL_)) return child;
    await sleep(1000);
  }
  child.kill();
  throw new Error("next dev did not become ready in 90 s");
}

/** Minimal Chrome DevTools Protocol client over --remote-debugging-pipe (fd 3 in, fd 4 out). */
class Chrome {
  constructor(extraFlags) {
    this.profile = mkdtempSync(path.join(os.tmpdir(), "studio-perf-"));
    this.flags = [
      // keep a visible page rendering at full rate even if another window covers it
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--disable-background-timer-throttling",
      "--enable-precise-memory-info",
      ...(HEADLESS ? ["--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] : []),
      ...extraFlags,
    ];
    this.proc = spawn(
      findChrome(),
      [
        `--user-data-dir=${this.profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--window-position=40,40",
        `--window-size=${VIEWPORT.width},${VIEWPORT.height + 90}`,
        "--remote-debugging-pipe",
        ...this.flags,
        "about:blank",
      ],
      { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
    );
    this.id = 0;
    this.waiting = new Map();
    this.console = { errors: [], warnings: [] };
    let buf = "";
    this.proc.stdio[4].on("data", (chunk) => {
      buf += chunk.toString("utf8");
      let end;
      while ((end = buf.indexOf("\0")) >= 0) {
        this.onMessage(JSON.parse(buf.slice(0, end)));
        buf = buf.slice(end + 1);
      }
    });
  }

  onMessage(msg) {
    if (msg.id && this.waiting.has(msg.id)) {
      const { resolve, reject } = this.waiting.get(msg.id);
      this.waiting.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }
    // Console problems are classified by message type, never by matching text (RULES 31).
    if (msg.method === "Runtime.consoleAPICalled") {
      const { type, args } = msg.params;
      const text = args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 500);
      if (type === "error" || type === "assert") this.console.errors.push(text);
      else if (type === "warning") this.console.warnings.push(text);
    } else if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      this.console.errors.push(`Uncaught: ${d.exception?.description ?? d.text}`.slice(0, 500));
    }
  }

  send(method, params = {}, sessionId = this.session) {
    const id = ++this.id;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    this.proc.stdio[3].write(JSON.stringify(msg) + "\0");
    return new Promise((resolve, reject) => this.waiting.set(id, { resolve, reject }));
  }

  async open(url) {
    const { targetInfos } = await this.send("Target.getTargets", {}, null);
    const page = targetInfos.find((t) => t.type === "page");
    const { sessionId } = await this.send("Target.attachToTarget", { targetId: page.targetId, flatten: true }, null);
    this.session = sessionId;
    await this.send("Runtime.enable");
    await this.send("Page.enable");
    await this.send("Emulation.setDeviceMetricsOverride", { ...VIEWPORT, mobile: false });
    await this.send("Page.bringToFront");
    await this.send("Page.addScriptToEvaluateOnNewDocument", { source: GLMEM });
    await this.send("Page.navigate", { url });
  }

  async eval(expression) {
    const res = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
    }
    return res.result.value;
  }

  async close() {
    try {
      await Promise.race([this.send("Browser.close", {}, null), sleep(3000)]);
    } catch {}
    if (this.proc.exitCode === null) {
      this.proc.kill();
      await Promise.race([new Promise((r) => this.proc.once("exit", r)), sleep(5000)]);
    }
    try {
      // Chrome's helpers can still be flushing the throwaway profile; retry, and never fail a run over it.
      rmSync(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch {}
  }
}

async function openStudio(extraFlags) {
  const chrome = new Chrome(extraFlags);
  await chrome.open(URL_);
  for (let i = 0; ; i++) {
    if (await chrome.eval("!!window.__perf")) break;
    if (i > 120) {
      await chrome.close();
      throw new Error("window.__perf never appeared. It exists only in development builds (next dev).");
    }
    await sleep(500);
  }
  await sleep(1500); // fonts, textures and the first reflection bake
  return chrome;
}

async function measure(chrome, label, o) {
  const opts = { ...(TIER ? { tier: TIER } : {}), ...(PRODUCT ? { product: PRODUCT } : {}), ...o, durationMs: o.durationMs ?? DURATION, warmupMs: o.warmupMs ?? WARMUP };
  if (WITH.length) opts.ablate = [...new Set([...(o.ablate ?? []), ...WITH])];
  const run = await chrome.eval(`window.__perf.run(${JSON.stringify(opts)})`);
  const mem = await chrome.eval("window.__glmem ? window.__glmem() : null");
  if (mem) {
    run.gpuMemory = {
      textureMB: r2(mem.textureMB),
      renderbufferMB: r2(mem.renderbufferMB),
      drawingBufferMB_estimated: r2(mem.drawingBufferMB_estimated),
      totalMB: r2(mem.totalMB),
      textures: mem.textures,
      unknownFormats: mem.unknownFormats,
    };
  }
  for (const k of ["p50", "p95", "p99", "mean", "min", "max"]) {
    run.frameMs[k] = r2(run.frameMs[k]);
    run.cpuMs[k] = r2(run.cpuMs[k]);
  }
  run.fps = r2(run.fps);
  if (run.jsHeapMB !== null) run.jsHeapMB = r2(run.jsHeapMB);
  // 1-minute system load when the run ended, for context only (the uncapped browser raises it by itself).
  run.loadAvg1m = r2(os.loadavg()[0]);
  const f = run.frameMs;
  log(
    `  ${label.padEnd(30)} p50 ${String(f.p50).padStart(6)}  p95 ${String(f.p95).padStart(6)}  p99 ${String(f.p99).padStart(6)} ms` +
      `  calls ${run.drawCalls.median}  tris ${run.triangles.median}` +
      (run.gpuMemory ? `  mem ${run.gpuMemory.totalMB} MB` : "") +
      (run.tier ? `  tier ${run.tier}@${r2(run.pixelRatio)}` : "") +
      (run.envRebuildsBySize ? `  rebuilds ${JSON.stringify(run.envRebuildsBySize)}` : run.lightDrag ? `  rebuilds ${run.envRebuilds}` : "") +
      `  load ${run.loadAvg1m}${run.pageWasHidden ? "  INVALID: page was hidden" : ""}`,
  );
  return run;
}

async function main() {
  if (!["vsync", "uncapped", "both"].includes(PASS)) throw new Error("--pass must be vsync, uncapped or both");
  const server = await ensureServer();
  const result = {
    schema: 1,
    label: LABEL || null,
    url: URL_,
    tier: TIER,
    mood: (URL_.match(/[?&]mood=(\w+)/) ?? [])[1] ?? MOOD,
    product: PRODUCT ?? "bottle",
    with: WITH,
    headless: HEADLESS,
    date: new Date().toISOString(),
    build: "development (next dev): the hook does not exist in production builds",
    commit: null,
    machine: { platform: process.platform, arch: process.arch, cpu: os.cpus()[0]?.model ?? "unknown", cores: os.cpus().length, memoryGB: Math.round(os.totalmem() / 2 ** 30) },
    gpu: null,
    softwareGL: false,
    valid: true,
    unstable: false,
    viewport: null,
    settings: { durationMs: DURATION, warmupMs: WARMUP, soakMs: SOAK },
    notes: [
      "frameMs is the interval between animation frames. In the vsync pass it is quantised to the display refresh.",
      "The uncapped pass disables Chrome's frame-rate limit; use it to compare costs, not as a user-facing frame rate.",
      "The vsync pass runs first, from whatever state the machine is in. The uncapped pass runs after a soak, in the machine's sustained (possibly heat-limited) state, so its absolute times can be slower than the vsync pass.",
      "cpuMs is main-thread time inside the frame and excludes GPU time. React runs in development mode.",
      "drawCalls and triangles are per frame, summed over every pass, and vary along the path.",
      "gpuMemory is the WebGL allocation ledger (scripts/perf-glmem.js): texture and renderbuffer bytes the page requested, sized from format and dimensions. Driver overhead and padding are not included; the canvas drawing buffer is estimated from its size.",
    ],
  };
  try {
    const hash = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT }).toString().trim();
    const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: ROOT }).toString().trim() !== "";
    result.commit = dirty ? `${hash}+uncommitted` : hash;
  } catch {}

  const consoleLog = { errors: [], warnings: [] };
  const passes = PASS === "both" ? ["vsync", "uncapped"] : [PASS];
  try {
    for (const pass of passes) {
      const flags = pass === "uncapped" ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : [];
      const chrome = await openStudio(flags);
      try {
        const info = await chrome.eval("window.__perf.info()");
        const hook = await chrome.eval("({ scenes: window.__perf.scenes, ablations: window.__perf.ablations })");
        if (!result.gpu) {
          result.gpu = { renderer: info.renderer, vendor: info.vendor, webgl: info.webgl };
          result.viewport = {
            css: info.cssSize,
            devicePixelRatio: info.devicePixelRatio,
            rendererPixelRatio: info.rendererPixelRatio,
            drawingBuffer: info.drawingBuffer,
          };
          result.three = info.three;
          result.userAgent = info.userAgent;
          result.softwareGL = SOFTWARE.test(info.renderer);
          log(`GPU: ${info.renderer}`);
          log(`Canvas: ${info.drawingBuffer.join(" × ")} px (pixel ratio ${info.rendererPixelRatio})`);
          if (result.softwareGL) {
            result.valid = false;
            result.notes.unshift("SOFTWARE GL. Excluded: these numbers must not be used for any performance claim.");
            if (!flag("allow-software")) {
              log("Software GL detected: refusing to measure. (--allow-software only tests the harness.)");
              break;
            }
          }
        }
        const scenes = hook.scenes.filter((s) => !ONLY.length || ONLY.includes(s.key));
        const out = { chromeFlags: chrome.flags, scenes: {} };
        result[pass] = out;
        log(`\n== ${pass} pass ==`);
        if (pass === "uncapped" && SOAK > 0 && !flag("no-ablations")) {
          log(`Soaking for ${SOAK / 1000} s (not recorded)…`);
          await chrome.eval(`window.__perf.run(${JSON.stringify({ scene: (scenes.find((x) => x.key === "shoot") ?? scenes[scenes.length - 1]).key, durationMs: SOAK, warmupMs: WARMUP })})`);
        }
        if (AUTO > 0) {
          log(`Auto tier: Walk scene for ${AUTO / 1000} s from a fresh load`);
          const run = await measure(chrome, "auto", { scene: "walk", tier: "auto", resolution: "adaptive", durationMs: AUTO, warmupMs: 0 });
          out.auto = { run, log: await chrome.eval("window.__perf.autoLog ? window.__perf.autoLog() : null") };
          for (const e of out.auto.log?.events ?? []) {
            log(`  ${(e.t / 1000).toFixed(2).padStart(6)} s  ${e.from} -> ${e.to}  (${e.reason})`);
          }
          await chrome.eval("window.__perf.reset()");
          continue;
        }
        for (const s of scenes) {
          log(`${s.label}`);
          const entry = (out.scenes[s.key] = { label: s.label });
          entry.baseline = await measure(chrome, "baseline", { scene: s.key });
          if (pass === "vsync" && flag("drag")) entry.lightDrag = await measure(chrome, "light drag", { scene: s.key, lightDrag: true });
          if (pass !== "uncapped" || flag("no-ablations")) continue;

          entry.ablations = {};
          for (const key of hook.ablations) {
            if (key === "envRebuild") continue; // needs a moving light; measured below
            if (s.inactive.includes(key)) {
              entry.ablations[key] = { skipped: "not active in this scene, so there is nothing to remove" };
              continue;
            }
            entry.ablations[key] = { run: await measure(chrome, `without ${key}`, { scene: s.key, ablate: [key] }) };
          }
          const dragOn = await measure(chrome, "light drag (rebuilds on)", { scene: s.key, lightDrag: true });
          const dragOff = await measure(chrome, "light drag, without envRebuild", { scene: s.key, lightDrag: true, ablate: ["envRebuild"] });
          entry.baselineRepeat = await measure(chrome, "baseline (repeat)", { scene: s.key });

          // Reference is the mean of the two baselines; their gap is the run-to-run noise.
          const ref = (entry.baseline.frameMs.p50 + entry.baselineRepeat.frameMs.p50) / 2;
          entry.referenceP50Ms = r2(ref);
          entry.noiseP50Ms = r2(Math.abs(entry.baseline.frameMs.p50 - entry.baselineRepeat.frameMs.p50));
          for (const a of Object.values(entry.ablations)) {
            if (!a.run) continue;
            a.savedP50Ms = r2(ref - a.run.frameMs.p50);
            a.savedPct = r2(((ref - a.run.frameMs.p50) / ref) * 100);
            a.savedDrawCalls = entry.baseline.drawCalls.median - a.run.drawCalls.median;
          }
          entry.ablations.envRebuild = {
            note: "Compared against the light-drag run, not the baseline: rebuilds only happen while a light changes.",
            reference: dragOn,
            run: dragOff,
            savedP50Ms: r2(dragOn.frameMs.p50 - dragOff.frameMs.p50),
            savedPct: r2(((dragOn.frameMs.p50 - dragOff.frameMs.p50) / dragOn.frameMs.p50) * 100),
            savedP99Ms: r2(dragOn.frameMs.p99 - dragOff.frameMs.p99),
            dragCostOverBaselineP50Ms: r2(dragOn.frameMs.p50 - ref),
          };
        }
        await chrome.eval("window.__perf.reset()");
        if (flag("idle") && pass === "vsync") {
          // Nothing moves and nothing is touched: how many frames still render?
          await sleep(3000);
          const a = await chrome.eval("window.__glmem()");
          await sleep(5000);
          const b = await chrome.eval("window.__glmem()");
          out.idle = {
            seconds: 5,
            framesWithDraws: b.framesWithDraws - a.framesWithDraws,
            animationFrames: b.framesSeen - a.framesSeen,
            rendersPerSecond: r2((b.framesWithDraws - a.framesWithDraws) / 5),
          };
          log(`Idle: ${out.idle.rendersPerSecond} frames rendered per second (${out.idle.animationFrames} animation frames in 5 s)`);
        }
        const hidden = Object.values(out.scenes).some((e) => JSON.stringify(e).includes('"pageWasHidden":true'));
        if (hidden) {
          result.valid = false;
          result.notes.unshift("At least one run happened while the page was hidden. Re-run with the Chrome window visible.");
        }
      } finally {
        consoleLog.errors.push(...chrome.console.errors);
        consoleLog.warnings.push(...chrome.console.warnings);
        await chrome.close();
      }
    }
  } finally {
    server?.kill();
  }

  // Frame times are only as good as the machine was quiet. The test is in the data: each scene's
  // baseline is measured twice, and if the two disagree by more than 10% something disturbed the run.
  // Counters (draw calls, triangles, textures, geometries) are exact regardless.
  const loads = [];
  JSON.stringify(result, (k, v) => (k === "loadAvg1m" ? (loads.push(v), v) : v));
  result.machine.peakLoadAvg1m = loads.length ? Math.max(...loads) : null;
  const shaky = Object.entries(result.uncapped?.scenes ?? {})
    .filter(([, e]) => e.referenceP50Ms && e.noiseP50Ms / e.referenceP50Ms > 0.1)
    .map(([key, e]) => `${key} (${e.baseline.frameMs.p50} vs ${e.baselineRepeat.frameMs.p50} ms)`);
  result.unstable = shaky.length > 0;
  if (result.unstable) {
    result.notes.unshift(
      `UNSTABLE: repeated baselines disagree by more than 10% in ${shaky.join(", ")}. Something else was using the machine. ` +
        "Do not use these frame times as a baseline; re-run on a quiet machine.",
    );
  }
  result.console = consoleLog;
  mkdirSync(OUT, { recursive: true });
  const slug = (result.gpu?.renderer ?? "unknown").replace(/ANGLE \(|\)$/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 48).toLowerCase();
  const stamp = result.date.replace(/[:.]/g, "-").slice(0, 19);
  const tag = [LABEL, result.mood, PRODUCT, TIER, AUTO ? "auto" : ""].filter(Boolean).join("-");
  const file = path.join(OUT, `perf-${stamp}-${tag ? tag + "-" : ""}${result.softwareGL ? "SOFTWARE-GL-excluded-" : ""}${slug}.json`);
  writeFileSync(file, JSON.stringify(result, null, 2) + "\n");

  if (result.uncapped) {
    log("\nCost removed → p50 frame time saved (uncapped pass)");
    for (const [key, e] of Object.entries(result.uncapped.scenes)) {
      if (!e.ablations) continue;
      log(`  ${key}: reference ${e.referenceP50Ms} ms, run-to-run noise ±${e.noiseP50Ms} ms`);
      const rows = Object.entries(e.ablations).filter(([, a]) => a.run).sort((x, y) => y[1].savedP50Ms - x[1].savedP50Ms);
      for (const [name, a] of rows) {
        log(`    ${name.padEnd(13)} ${String(a.savedP50Ms).padStart(7)} ms  ${String(a.savedPct).padStart(6)} %${name === "envRebuild" ? "  (vs light drag)" : ""}`);
      }
    }
  }
  log(`\nConsole: ${consoleLog.errors.length} errors, ${consoleLog.warnings.length} warnings`);
  if (result.unstable) log(`WARNING: ${result.notes[0]}`);
  log(`Wrote ${path.relative(ROOT, file)}${result.valid ? "" : "  (NOT VALID as a baseline: see notes)"}`);
  if (!result.valid) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
