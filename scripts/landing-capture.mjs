#!/usr/bin/env node
/**
 * Captures the landing page's pictures from the studio itself (docs/studio/PRD-009, LANDING L3): the studio is
 * opened in Chrome on this computer's real GPU, driven with real mouse clicks, and each picture is the file the
 * studio's own "Capture PNG" button saves, taken at the Cinema quality tier. Nothing is retouched, cropped or
 * generated elsewhere.
 *
 * Usage (the dev server must be running on :3000; do not run `npm run build` meanwhile):
 *   node scripts/landing-capture.mjs [originalsDir] [outDir]
 *   defaults: landing-originals/  and  public/landing/
 *
 * Originals (PNG) stay in `landing-originals/` (not served; gitignored, like `gallery-originals/`). The served
 * files are WebP made with `cwebp` (libwebp). A manifest, `public/landing/captures.json`, lists each file with
 * its pixel size, bytes, SHA-256, what it shows, and the machine and settings it was made with, so the page
 * only ever claims what is recorded here. macOS and Chrome at /Applications only; no npm dependencies.
 */
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, renameSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORIG = path.resolve(process.argv[2] ?? path.join(ROOT, "landing-originals"));
const OUT = path.resolve(process.argv[3] ?? path.join(ROOT, "public/landing"));
const BASE = "http://localhost:3000";
const WIDTH = 2560, HEIGHT = 1440; // the window, so the viewfinder frame has pixels to spare
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(ORIG, { recursive: true });
mkdirSync(OUT, { recursive: true });

/** What to capture: [file, mood, product, shot, aspect, what it shows]. Ordered so the fewest changes happen between. */
const SHOTS = [
  ["hero-bottle-noir", "noir", "Bottle", "Hero 3/4", "16:9", "The bottle on the turntable, Noir, the Hero 3/4 shot"],
  ["preset-bottle-noir", "noir", "Bottle", "Hero 3/4", "4:5", "The Bottle preset, Noir, Hero 3/4"],
  ["preset-watch-noir", "noir", "Watch", "Hero 3/4", "4:5", "The Watch preset, Noir, Hero 3/4"],
  ["preset-jewellery-noir", "noir", "Jewellery", "Hero 3/4", "4:5", "The Jewellery preset, Noir, Hero 3/4"],
  ["shot-hero", "noir", "Bottle", "Hero 3/4", "3:2", "Camera shot: Hero 3/4"],
  ["shot-front", "noir", "Bottle", "Front", "3:2", "Camera shot: Front"],
  ["shot-low", "noir", "Bottle", "Low hero", "3:2", "Camera shot: Low hero"],
  ["shot-high", "noir", "Bottle", "High 45°", "3:2", "Camera shot: High 45°"],
  ["shot-macro", "noir", "Bottle", "Label macro", "3:2", "Camera shot: Label macro"],
  ["shot-overhead", "noir", "Bottle", "Overhead", "3:2", "Camera shot: Overhead"],
];

/** Studio view, the whole window, with the studio's own dock and hint (the real interface): [file, mood, what it shows].
 *  Taken before the product shots: they show the two moods, which a close product frame barely does (its backdrop is the same cyc). */
const ROOMS = [
  ["room-noir", "noir", "Studio view in the Noir mood, the dock as it is"],
  ["room-daylight", "daylight", "Studio view in the Daylight mood, the dock as it is"],
];

// ---- Chrome over a pipe, as in scripts/perf.mjs ----
const profile = mkdtempSync(path.join(os.tmpdir(), "landing-"));
const proc = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [`--user-data-dir=${profile}`, "--no-first-run", "--disable-extensions", "--remote-debugging-pipe", "--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", `--window-size=${WIDTH},${HEIGHT}`, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 0, buf = "", session; const waiting = new Map(); const events = [];
proc.stdio[4].on("data", (c) => { buf += c.toString("utf8"); let e; while ((e = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, e)); buf = buf.slice(e + 1); if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result); } else events.push(m); } });
const send = (method, params = {}, s = session) => new Promise((resolve, reject) => { const i = ++id; const msg = { id: i, method, params }; if (s) msg.sessionId = s; waiting.set(i, { resolve, reject }); proc.stdio[3].write(JSON.stringify(msg) + "\0"); });
const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const waitFor = async (expr, ms, what) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return; await sleep(150); } throw new Error("timeout waiting for " + what); };
/** A real mouse click at the centre of the matching button (a synthetic .click() does not move the Studio/Camera switch). */
const mouse = async (text, nth = 0) => {
  const pos = await ev(`(()=>{const els=[...document.querySelectorAll('button')].filter(b=>!b.disabled&&(b.textContent.trim()===${JSON.stringify(text)}||b.getAttribute('aria-label')===${JSON.stringify(text)}));const b=els[${nth} < 0 ? els.length + ${nth} : ${nth}];if(!b)return null;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  if (!pos) throw new Error(`no button "${text}"`);
  for (const [type, extra] of [["mouseMoved", {}], ["mousePressed", { button: "left", clickCount: 1 }], ["mouseReleased", { button: "left", clickCount: 1 }]]) await send("Input.dispatchMouseEvent", { type, x: pos.x, y: pos.y, ...extra });
};

/** Open the studio in a mood from clean storage: the studio saves its setup and view on this device, so without this a
 *  view left by one capture (the gallery wall, say) would be restored in the next and every later picture would be wrong. */
const openStudio = async (moodName) => {
  await send("Storage.clearDataForOrigin", { origin: BASE, storageTypes: "local_storage,indexeddb" });
  await send("Page.navigate", { url: `${BASE}/studio?mood=${moodName}` });
  await waitFor("!!document.querySelector('canvas')", 120000, "the studio");
};

/** Open a dock card and press one thing in it (a card closes when something in it is chosen, so it is reopened each time). */
const inCard = async (card, item) => { await mouse(card, 0); await sleep(800); await mouse(item); await sleep(900); };

const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");
const pngSize = (f) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const manifest = { made: new Date().toISOString(), script: "scripts/landing-capture.mjs", window: [WIDTH, HEIGHT], quality: "Cinema", files: [] };

try {
  const { targetInfos } = await send("Target.getTargets", {}, null);
  session = (await send("Target.attachToTarget", { targetId: targetInfos.find((t) => t.type === "page").targetId, flatten: true }, null)).sessionId;
  await send("Runtime.enable"); await send("Page.enable");
  // the Video dialog saves straight to a picked file where the browser offers a picker; a headless browser cannot answer one, so without it the studio downloads the file
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "delete window.showSaveFilePicker" });
  await send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  const dl = mkdtempSync(path.join(os.tmpdir(), "landing-dl-"));
  await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl, eventsEnabled: true }, null);

  /** The whole window as the studio shows it (its real interface), kept as PNG and WebP and listed in the manifest. */
  const windowShot = async (file, what, shotMood, kind) => {
    await ev("document.querySelectorAll('nextjs-portal').forEach((e) => { e.style.display = 'none'; })"); // Next's development badge is not part of the product
    const png = path.join(ORIG, file + ".png");
    writeFileSync(png, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    const webp = path.join(OUT, file + ".webp");
    execFileSync("cwebp", ["-quiet", "-q", "86", "-m", "6", "-sharp_yuv", png, "-o", webp]);
    const [w, h] = pngSize(png);
    manifest.files.push({ file: file + ".webp", what, mood: shotMood, kind, width: w, height: h, bytes: statSync(webp).size, sha256: sha(webp), originalPng: { bytes: statSync(png).size, sha256: sha(png) } });
    console.log(`${file}: ${w}x${h}, ${statSync(webp).size} bytes (webp)`);
  };

  for (const [file, roomMood, what] of ROOMS) {
    await openStudio(roomMood);
    await sleep(7000); // the room settles
    await windowShot(file, what, roomMood, "window screenshot");
    if (roomMood === "noir") { // the Sankofa wall: the Walk card's named view
      await inCard("Walk", "Sankofa"); await sleep(7000);
      await windowShot("gallery-sankofa-noir", "The Sankofa gallery wall in Studio view, Noir: five framed photographs with their plaques", roomMood, "window screenshot");
    }
  }

  let mood = null;
  for (const [file, wantMood, product, shot, aspect, what] of SHOTS) {
    if (mood !== wantMood) { // a mood is fixed for a session: a fresh page for each
      await openStudio(wantMood);
      await sleep(3500);
      await mouse("Camera", -1); await sleep(4000); // the Studio/Camera switch
      await inCard("Camera", "Cinema"); await sleep(1000);
      mood = wantMood;
      manifest.renderer = await ev(`(()=>{const g=document.createElement('canvas').getContext('webgl2');const e=g.getExtension('WEBGL_debug_renderer_info');return g.getParameter(e.UNMASKED_RENDERER_WEBGL)})()`);
      manifest.userAgent = await ev("navigator.userAgent");
    }
    // the product: open the Product card, choose, then the Camera card for the shape and the shot
    await inCard("Product", product); await sleep(1500);
    await inCard("Camera", aspect);
    await inCard("Camera", shot); await sleep(5000); // the camera glides, then the Cinema frame settles
    for (const f of readdirSync(dl)) rmSync(path.join(dl, f));
    await mouse("Capture PNG");
    let got; for (let i = 0; i < 120 && !got; i++) { await sleep(500); const fs = readdirSync(dl).filter((f) => f.endsWith(".png")); if (fs.length && events.some((e) => e.method === "Browser.downloadProgress" && e.params.state === "completed")) got = fs[0]; }
    if (!got) throw new Error("no capture downloaded for " + file);
    events.length = 0;
    const png = path.join(ORIG, file + ".png");
    renameSync(path.join(dl, got), png);
    const webp = path.join(OUT, file + ".webp");
    execFileSync("cwebp", ["-quiet", "-q", "86", "-m", "6", "-sharp_yuv", png, "-o", webp]);
    const [w, h] = pngSize(png);
    manifest.files.push({ file: file + ".webp", what, mood: wantMood, product, shot, aspect, width: w, height: h, bytes: statSync(webp).size, sha256: sha(webp), originalPng: { bytes: statSync(png).size, sha256: sha(png) } });
    console.log(`${file}: ${w}x${h}, ${statSync(webp).size} bytes (webp)`);
  }
  // ---- the turntable clip: the studio's own Video dialog, 6 s at 1080p and 30 fps, Hero 3/4 framed 16:9 ----
  await inCard("Camera", "16:9"); await inCard("Camera", "Hero 3/4"); await sleep(5000);
  for (const f of readdirSync(dl)) rmSync(path.join(dl, f));
  events.length = 0;
  await mouse("Video…"); await sleep(2000);
  await mouse("Turntable"); await mouse("6 s"); await mouse("30 fps"); await mouse("1080p"); await sleep(600);
  manifest.clipDialog = await ev("document.querySelector('[role=dialog]')?.innerText.match(/\\d+ × \\d+ · \\d+ fps · \\d+ s · \\d+ frames[^\\n]*/)?.[0] ?? null");
  const t0 = Date.now();
  await mouse("Record");
  await waitFor("[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Download MP4')", 360000, "the recording");
  const recordMs = Date.now() - t0;
  manifest.clipMade = await ev("document.querySelector('[role=dialog]')?.innerText.match(/Made [^\\n]*/)?.[0] ?? null");
  await mouse("Download MP4");
  let mp4; for (let i = 0; i < 720 && !mp4; i++) { await sleep(500); const fs = readdirSync(dl).filter((f) => f.endsWith(".mp4")); if (fs.length && events.some((e) => e.method === "Browser.downloadProgress" && e.params.state === "completed")) mp4 = fs[0]; }
  if (!mp4) throw new Error("no video downloaded");
  const clipOrig = path.join(ORIG, "turntable-bottle-noir.mp4");
  renameSync(path.join(dl, mp4), clipOrig);
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", clipOrig], { encoding: "utf8" }));
  const v = probe.streams.find((x) => x.codec_type === "video");
  const clip = path.join(OUT, "turntable-bottle-noir.mp4");
  writeFileSync(clip, readFileSync(clipOrig)); // served as the studio made it: not re-encoded
  const poster = path.join(ORIG, "turntable-bottle-noir-poster.png");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", clipOrig, "-frames:v", "1", poster]);
  const posterWebp = path.join(OUT, "turntable-bottle-noir-poster.webp");
  execFileSync("cwebp", ["-quiet", "-q", "86", "-m", "6", "-sharp_yuv", poster, "-o", posterWebp]);
  manifest.files.push({ file: "turntable-bottle-noir.mp4", what: "A 6 s looping turntable of the Bottle, Hero 3/4, 16:9, recorded by the studio's Video dialog", codec: v.codec_name, profile: v.profile, width: v.width, height: v.height, fps: v.avg_frame_rate, frames: Number(v.nb_frames ?? 0) || null, durationSeconds: Number(probe.format.duration), audioStreams: probe.streams.filter((x) => x.codec_type === "audio").length, bytes: statSync(clip).size, sha256: sha(clip), recordSeconds: +(recordMs / 1000).toFixed(1) });
  manifest.files.push({ file: "turntable-bottle-noir-poster.webp", what: "The clip's first frame, for its poster", width: v.width, height: v.height, bytes: statSync(posterWebp).size, sha256: sha(posterWebp) });
  console.log(`clip: ${v.width}x${v.height} ${v.codec_name} ${v.avg_frame_rate} fps, ${Number(probe.format.duration).toFixed(2)} s, ${statSync(clip).size} bytes, recorded in ${(recordMs / 1000).toFixed(1)} s`);
  // ---- the editor with that clip on its timeline: "Edit video…" in the Video dialog hands the recording over ----
  await mouse("Edit video…");
  await waitFor("location.pathname === '/studio/edit'", 60000, "the editor page");
  await sleep(6000); // the clip is read, its thumbnails drawn
  await windowShot("editor-turntable", "The video editor with the turntable clip on its timeline", "noir", "window screenshot");
  manifest.editorText = (await ev("document.body.innerText")).replace(/\n+/g, " | ").slice(0, 300);

  writeFileSync(path.join(OUT, "captures.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log("manifest:", path.relative(ROOT, path.join(OUT, "captures.json")));
} finally {
  proc.kill();
  await sleep(1000); // Chrome is still closing its profile; a leftover temp folder is harmless
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* left in the temp folder */ }
}
