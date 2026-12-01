#!/usr/bin/env node
/**
 * Makes the gallery's served pictures (PRD-006, ADR-013) from the originals in `gallery-originals/`.
 * Usage: node scripts/gallery-images.mjs
 *
 * Each original is checked against the SHA-256 recorded in ASSETS.md (listed below), scaled down
 * whole (no crop, no retouching) and written as WebP to `public/studio/gallery/`. The script then
 * prints the lines to keep in `src/studio/gallery/works.ts` (pixel size, bytes, SHA-256 of the
 * served file); `gallery.test.ts` fails if the files and that list disagree.
 *
 * One work is different: the studio's maker's own portrait (the last entry). It is a present-day
 * colour photograph supplied by the owner, who asked for it to be toned to sit with the old prints.
 * It is scaled whole like the others and then toned (`tone` below): to grey, the mid-tones lifted
 * a little so the face reads in the dimmer mood, a gentle contrast curve, mapped from a print's shadow brown to its paper cream, a soft vignette, and a little
 * seeded grain. The historical pictures are never toned (RULES 28h).
 *
 * Needs macOS `sips` (to decode and scale; the Muybridge original is a 35 MB TIFF), `cwebp`
 * (libwebp) and, for the toned portrait only, ImageMagick 7 (`magick`). No npm dependencies. The output depends on the versions of both tools, so a re-run
 * on another machine can give different bytes: update works.ts and ASSETS.md when it does.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "gallery-originals");
const OUT = path.join(ROOT, "public/studio/gallery");
const QUALITY = 84;

/** id, original file, its recorded SHA-256, and the served picture's longest side in pixels. */
const WORKS = [
  { id: "cameron-herschel", file: "01-cameron-herschel-met-1981.1229.18-DP295245.jpg", sha256: "b37f539450bbecfafc695f396e44e444b5ba992dbf421b2d30cbef61c531aa71", long: 1024 },
  // the card's printed caption is small: it gets more pixels so it can be read up close
  { id: "muybridge-horse", file: "02-muybridge-horse-in-motion-loc-ppmsca-06607u.tif", sha256: "1f84b62996956cd35b6807639747fe82677d680e2019470eff7e04d9f081cd2f", long: 1536 },
  { id: "lutterodt-five-men", file: "04-lutterodt-five-men-met-1999.184.1-recto-2015.jpg", sha256: "10b65d826fbd46ecfb4d25dd6f7b7bdcc8c2151357845b4fa9fd9399e9eb9efb", long: 1024 },
  { id: "hine-mechanic", file: "03-hine-mechanic-and-steam-pump-getty-84.XM.967.13.jpg", sha256: "42c126138696c04b9da221fbe0b8504781a461366244c770a44ede10be08425e", long: 1024 },
  // the maker's portrait: the only toned picture. Shadow and paper colours sampled from the prints beside it
  { id: "maker-portrait", file: "05-elabo-portrait-supplied-by-owner.jpg", sha256: "551443f21e79cc82f67d92d5b782884c17bce0347fcc523d54729e29c97a6aa2", long: 1024, tone: { shadow: "#33241a", paper: "#cdb891", contrast: "2x48%", lift: 1.3, vignette: 40, grain: 0.35, seed: 7 } },
];

/** Tone a PNG in place: grey, mid-tone lift, contrast, shadow-to-paper colours, vignette, seeded grain. The same input gives the same output. */
function tone(png, t) {
  const size = `${sipsNum(png, "pixelWidth")}x${sipsNum(png, "pixelHeight")}`;
  execFileSync("magick", [
    png, "-colorspace", "Gray", "-gamma", String(t.lift), "-sigmoidal-contrast", t.contrast,
    "(", "-size", "1x256", `gradient:${t.shadow}-${t.paper}`, ")", "-clut",
    "(", "-size", size, "radial-gradient:white-black", "-evaluate", "Pow", "1.6", "-fill", "white", "-colorize", `${t.vignette}%`, ")", "-compose", "Multiply", "-composite",
    "(", "-size", size, "xc:gray50", "-seed", String(t.seed), "-attenuate", String(t.grain), "+noise", "Gaussian", "-colorspace", "Gray", ")", "-compose", "SoftLight", "-composite",
    "-depth", "8", png,
  ]);
}

const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const sipsNum = (file, key) => Number(execFileSync("sips", ["-g", key, file], { encoding: "utf8" }).match(new RegExp(`${key}: (\\d+)`))[1]);

mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(path.join(os.tmpdir(), "gallery-"));
try {
  for (const w of WORKS) {
    const src = path.join(SRC, w.file);
    const got = sha(src);
    if (got !== w.sha256) throw new Error(`${w.file}: SHA-256 is ${got}, not the recorded ${w.sha256}`);
    const png = path.join(tmp, `${w.id}.png`);
    execFileSync("sips", ["-s", "format", "png", "-Z", String(w.long), src, "--out", png], { stdio: "ignore" });
    if (w.tone) tone(png, w.tone);
    const out = path.join(OUT, `${w.id}.webp`);
    execFileSync("cwebp", ["-quiet", "-q", String(QUALITY), "-m", "6", "-sharp_yuv", png, "-o", out]);
    console.log(`${w.id}: file: { name: "${w.id}.webp", w: ${sipsNum(png, "pixelWidth")}, h: ${sipsNum(png, "pixelHeight")}, bytes: ${statSync(out).size}, sha256: "${sha(out)}" },`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
