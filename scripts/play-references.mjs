#!/usr/bin/env node
/**
 * Captures the frame analyser's fixed reference images (PRD-003 R2, ADR-010). Development tool;
 * needs `next dev` running.
 *
 *   node scripts/play-references.mjs [--url http://localhost:3000/studio] [--out src/studio/play/reference] [--only name,name]
 *
 * Each reference is a real studio render, set up with the same commands the panel sends, captured
 * the way the review captures (the viewfinder's picture at about 512 px, and the product and label
 * masks from the ID pass). It writes, per reference:
 *   <name>.png       the analysis copy (RGB)
 *   <name>.mask.png  0 = background, 128 = product, 255 = the product's label (or a watch's dial)
 * and manifest.json: the setup, the scene document, and what a person judges the picture to show
 * (`expected`, written here by hand after looking at it). `npm test` runs the analyser on every
 * image and checks it agrees. Images in the "holdout" set were never used to set a threshold.
 *
 * Software GL is refused (RULES 18). No dependencies: Chrome over the DevTools pipe.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const opt = (n, f) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : f;
};
const URL_ = opt("url", "http://localhost:3000/studio");
const OUT = path.resolve(ROOT, opt("out", "src/studio/play/reference"));
const ONLY = opt("only", "").split(",").filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => existsSync(p));

/* ------------------------------------------------------------------ */
/* The references                                                       */
/* ------------------------------------------------------------------ */

/**
 * Every reference starts from this: Medium, Camera view, 4:5, 0 EV, props off, turntable still,
 * and each product at its default settings (one reference's change must not leak into the next).
 */
const BASE = [
  { type: "setQuality", quality: "medium" },
  { type: "setBottle", patch: { heightCm: 11.425, shoulder: 0.5, tint: "#cfe8e4", liquid: "#8a3b0c" } },
  { type: "setWatch", patch: { metal: "steel", dial: "#16324a", strap: "#3b2a20" } },
  { type: "setRing", patch: { metal: "gold", gem: "diamond" } },
  { type: "setMode", mode: "camera" },
  { type: "setAspect", aspect: "4:5" },
  { type: "setExposure", ev: 0 },
  { type: "setSet", patch: { props: false } },
  { type: "setSpin", spin: false },
];
const setup = (product, preset, shot, more = []) => [...BASE, { type: "setProduct", id: product }, { type: "applyPreset", key: preset }, { type: "goShot", shot }, ...more];
const temps = (k) => ["key", "fill", "rim"].map((id) => ({ type: "setLight", id, patch: { temp: k } }));

/**
 * `expected` is a person's judgement of the picture, one word per metric:
 *   exposure: good | burnt | dark          label: readable | soft | hidden | none
 *   edgeLight: both | one | none           separation: clear | blends
 *   composition: good | small | cut        warmth: warm | neutral | cool
 *   background: dark | light | mid         focus: sharp | soft
 * Only what is plain from the picture is written; a metric left out is not judged for that image.
 */
const REFS = [
  // calibration: thresholds were set on these
  { name: "bottle-rembrandt", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "hero"), note: "The default setup: Rembrandt, hero shot. The cap's top runs off the frame.", expected: { exposure: "good", label: "readable", separation: "clear", composition: "cut", warmth: "neutral", background: "dark", focus: "sharp" } },
  { name: "bottle-burnt", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "hero", [{ type: "setExposure", ev: 2 }]), note: "Rembrandt at +2 EV.", expected: { exposure: "burnt" } },
  { name: "bottle-dark", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "hero", [{ type: "setExposure", ev: -2 }]), note: "Rembrandt at -2 EV: the dark glass at the top merges into the dark backdrop.", expected: { exposure: "dark", separation: "blends" } },
  { name: "bottle-glass-edge", set: "calibration", mood: "noir", cmds: setup("bottle", "stripedge", "front"), note: "The Glass edge setup, front shot. The cap's top runs off the frame.", expected: { edgeLight: "both", label: "readable", background: "dark", focus: "sharp", composition: "cut" } },
  { name: "bottle-one-edge", set: "calibration", mood: "noir", cmds: setup("bottle", "stripedge", "front", [{ type: "setLight", id: "key", patch: { on: false } }]), note: "Glass edge with the left strip switched off.", expected: { edgeLight: "one" } },
  { name: "bottle-no-edge", set: "calibration", mood: "noir", cmds: setup("bottle", "butterfly", "front", [{ type: "setBackdrop", color: "#17171b" }]), note: "Butterfly (no light behind) on the Ink backdrop.", expected: { edgeLight: "none" } },
  { name: "bottle-blends", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "hero", [{ type: "setLight", id: "rim", patch: { on: false } }, { type: "setBottle", patch: { liquid: "#2a1a12" } }]), note: "Rembrandt without its rim light, a near-black liquid, on Slate: the bottle's sides and top sink into the backdrop.", expected: { separation: "blends" } },
  { name: "bottle-small", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "hero", [{ type: "setPose", patch: { dist: 9, focal: 35 } }]), note: "Hero shot from 9 m at 35 mm.", expected: { composition: "small" } },
  { name: "bottle-cut", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "hero", [{ type: "setPose", patch: { dist: 2.2 } }]), note: "Hero shot from 2.2 m: the bottle runs off the frame.", expected: { composition: "cut" } },
  { name: "bottle-warm", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "hero", temps(2500)), note: "Rembrandt with every light at 2500 K.", expected: { warmth: "warm" } },
  { name: "bottle-cool", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "hero", temps(9000)), note: "Rembrandt with every light at 9000 K.", expected: { warmth: "cool" } },
  { name: "bottle-label-soft", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "overhead", [{ type: "setPose", patch: { aperture: 1.4, focal: 50, dist: 2.0, h: 3.6 } }]), note: "Steeply from above at f/1.4: the shoulder is sharp, the label soft (this studio always focuses on the product's front, so a steep angle is the way to put the label out of focus).", expected: { label: "soft" } },
  { name: "bottle-label-hidden", set: "calibration", mood: "noir", cmds: setup("bottle", "rembrandt", "front", [{ type: "setPose", patch: { az: 95 } }]), note: "Front shot from the side (95°): the label faces away.", expected: { label: "hidden" } },
  { name: "watch-catalogue", set: "calibration", mood: "noir", cmds: setup("watch", "highkey", "front", [{ type: "setBackdrop", color: "#f1efea" }, { type: "setAspect", aspect: "1:1" }]), note: "High-key on Snow, front shot, square.", expected: { background: "light", warmth: "neutral", composition: "good" } },
  { name: "ring-warm-dark", set: "calibration", mood: "noir", cmds: setup("ring", "rembrandt", "hero", [{ type: "setBackdrop", color: "#17171b" }, ...temps(3000)]), note: "The ring on Ink, Rembrandt at 3000 K. Its outer edge goes black against the black ground in places.", expected: { warmth: "warm", background: "dark", label: "none", focus: "sharp" } },
  { name: "ring-macro-cut", set: "calibration", mood: "noir", cmds: setup("ring", "rembrandt", "macro"), note: "The ring in the Label macro shot: it fills and overruns the frame.", expected: { composition: "cut", label: "none" } },

  // hold-out: captured after the thresholds were set, never used to change one
  { name: "holdout-bottle-clamshell-daylight", set: "holdout", mood: "daylight", cmds: setup("bottle", "clamshell", "front"), note: "Daylight room, Clamshell, front shot. The cap's top runs off the frame.", expected: { label: "readable", composition: "cut", warmth: "neutral", background: "light" } },
  { name: "holdout-bottle-glass-edge-daylight", set: "holdout", mood: "daylight", cmds: setup("bottle", "stripedge", "front"), note: "Daylight room, Glass edge, front shot.", expected: { edgeLight: "both", background: "dark" } },
  { name: "holdout-watch-burnt", set: "holdout", mood: "noir", cmds: setup("watch", "highkey", "hero", [{ type: "setExposure", ev: 1.6 }]), note: "The watch, High-key at +1.6 EV.", expected: { exposure: "burnt" } },
  { name: "holdout-watch-small", set: "holdout", mood: "noir", cmds: setup("watch", "clamshell", "front", [{ type: "setPose", patch: { dist: 9, focal: 35 } }]), note: "The watch from 9 m at 35 mm.", expected: { composition: "small" } },
  { name: "holdout-ring-cool", set: "holdout", mood: "noir", cmds: setup("ring", "butterfly", "hero", temps(9000)), note: "The ring, Butterfly at 9000 K.", expected: { warmth: "cool", label: "none" } },
  { name: "holdout-bottle-rimlit", set: "holdout", mood: "noir", cmds: setup("bottle", "rimlit", "hero"), note: "Rim-lit, hero shot.", expected: { edgeLight: "both", background: "dark" } },
  { name: "holdout-bottle-low-dark", set: "holdout", mood: "daylight", cmds: setup("bottle", "butterfly", "low", [{ type: "setExposure", ev: -2 }]), note: "Daylight, Butterfly, low hero at -2 EV: the bright room keeps it looking normally exposed.", expected: { exposure: "good" } },
];

/* ------------------------------------------------------------------ */
/* Chrome                                                              */
/* ------------------------------------------------------------------ */

class Chrome {
  constructor() {
    this.profile = mkdtempSync(path.join(os.tmpdir(), "studio-refs-"));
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
    if (!this.session) {
      const { targetInfos } = await this.send("Target.getTargets", {}, null);
      const { sessionId } = await this.send("Target.attachToTarget", { targetId: targetInfos.find((t) => t.type === "page").targetId, flatten: true }, null);
      this.session = sessionId;
      await this.send("Runtime.enable");
      await this.send("Page.enable");
      await this.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
      await this.send("Page.bringToFront");
    }
    await this.send("Page.navigate", { url });
    for (let i = 0; i < 240; i++) {
      if (await this.eval("!!window.__perf && !!window.__play").catch(() => false)) return;
      await sleep(500);
    }
    throw new Error("window.__play never appeared (it exists only under next dev)");
  }
  async close() {
    try { await Promise.race([this.send("Browser.close", {}, null), sleep(3000)]); } catch {}
    if (this.proc.exitCode === null) this.proc.kill();
    await sleep(400);
    try { rmSync(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
  }
}

/* ------------------------------------------------------------------ */
/* PNG, without dependencies                                           */
/* ------------------------------------------------------------------ */

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, c]);
};
/** 8-bit PNG, greyscale (1 channel) or RGB (3). */
function png(w, h, px, channels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 3 ? 2 : 0;
  const stride = w * channels;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) px.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/* ------------------------------------------------------------------ */
/* Run                                                                 */
/* ------------------------------------------------------------------ */

const refs = REFS.filter((r) => !ONLY.length || ONLY.includes(r.name));
mkdirSync(OUT, { recursive: true });
const manifest = { generated: new Date().toISOString(), gpu: null, note: "Real studio renders, captured as the review captures. `expected` is a person's judgement of each picture. Thresholds were set on the calibration set only.", refs: [] };
const c = new Chrome();
try {
  let mood = null;
  for (const r of refs) {
    if (r.mood !== mood) {
      mood = r.mood;
      await c.open(`${URL_}${URL_.includes("?") ? "&" : "?"}mood=${mood}`);
      await sleep(2500);
      manifest.gpu ??= await c.eval("window.__perf.info().renderer");
      if (/swiftshader|llvmpipe|software/i.test(manifest.gpu)) throw new Error(`Software GL (${manifest.gpu}): refusing (RULES 18)`);
      await c.eval("window.__play.fixResolution(true)");
    }
    await c.eval(`window.__play.act(${JSON.stringify(r.cmds)})`);
    await sleep(1600); // the camera glides to a new shot over about a second
    const s = await c.eval("window.__play.snapshot()");
    if (!s) throw new Error(`${r.name}: no snapshot (is Camera view showing?)`);
    const rgba = Buffer.from(s.rgba, "base64");
    const sub = Buffer.from(s.subject, "base64");
    const lab = s.label ? Buffer.from(s.label, "base64") : null;
    const rgb = Buffer.alloc(s.w * s.h * 3);
    const mask = Buffer.alloc(s.w * s.h);
    for (let i = 0; i < s.w * s.h; i++) {
      rgb[i * 3] = rgba[i * 4];
      rgb[i * 3 + 1] = rgba[i * 4 + 1];
      rgb[i * 3 + 2] = rgba[i * 4 + 2];
      mask[i] = lab && lab[i] ? 255 : sub[i] ? 128 : 0;
    }
    writeFileSync(path.join(OUT, `${r.name}.png`), png(s.w, s.h, rgb, 3));
    writeFileSync(path.join(OUT, `${r.name}.mask.png`), png(s.w, s.h, mask, 1));
    manifest.refs.push({ name: r.name, set: r.set, mood: r.mood, note: r.note, hasLabel: !!lab, w: s.w, h: s.h, facts: s.facts, doc: s.doc, expected: r.expected });
    console.log(`${r.set.padEnd(11)} ${r.name.padEnd(36)} ${s.w}x${s.h}  label ${lab ? "yes" : "no"}`);
  }
  await c.eval("window.__play.fixResolution(false)");
  writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  console.log(`GPU: ${manifest.gpu}. ${manifest.refs.length} references. Console errors: ${c.errors.length}${c.errors.length ? `\n  ${c.errors.slice(0, 3).join("\n  ")}` : ""}`);
} finally {
  await c.close();
}
