#!/usr/bin/env node
/**
 * Fetch the files Relief (PHASES "Phase 8a") needs and put them where the studio serves them:
 * `public/studio/depth/` (kept out of git). Run once: `npm run fetch:depth`.
 *
 *  - the depth model: Depth Anything V2 Small, fp16 ONNX, from a pinned revision of
 *    onnx-community/depth-anything-v2-small (Apache-2.0), checked against a pinned SHA-256;
 *  - the runtime's three files, copied from the installed `onnxruntime-web` 1.31.1 and checked
 *    against pinned SHA-256s.
 *
 * The browser checks the same SHA-256s again before using any of them (src/studio/relief/assets.ts).
 * Nothing is fetched by the browser from anywhere but the studio's own origin.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import path from "node:path";
const list = JSON.parse(readFileSync(new URL("../src/studio/relief/files.json", import.meta.url), "utf8"));
const DEPTH_FILES = list.files;
const MODEL_SOURCE = list.source;

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = path.join(root, "public/studio/depth");
mkdirSync(out, { recursive: true });
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
let failed = false;

for (const f of DEPTH_FILES) {
  const dest = path.join(out, f.name);
  if (existsSync(dest) && sha(readFileSync(dest)) === f.sha256) {
    console.log(`ok       ${f.name} (already here, checksum matches)`);
    continue;
  }
  let buf;
  if (f.from === "huggingface") {
    process.stdout.write(`fetching ${f.name} (${(f.bytes / 1e6).toFixed(1)} MB) from ${MODEL_SOURCE} ... `);
    const res = await fetch(`${MODEL_SOURCE}/resolve/${f.revision}/${f.path}`);
    if (!res.ok) {
      console.log(`FAILED (HTTP ${res.status})`);
      failed = true;
      continue;
    }
    buf = Buffer.from(await res.arrayBuffer());
  } else {
    const src = path.join(root, "node_modules/onnxruntime-web/dist", f.path);
    if (!existsSync(src)) {
      console.log(`FAILED  ${f.name}: ${src} is missing (run npm install)`);
      failed = true;
      continue;
    }
    buf = readFileSync(src);
  }
  const got = sha(buf);
  if (got !== f.sha256 || buf.length !== f.bytes) {
    console.log(`FAILED  ${f.name}: checksum or size does not match the pinned one (got ${got}, ${buf.length} bytes). Not written.`);
    failed = true;
    continue;
  }
  writeFileSync(dest, buf);
  console.log(`written  ${f.name}`);
}
if (failed) process.exit(1);
const total = DEPTH_FILES.reduce((n, f) => n + statSync(path.join(out, f.name)).size, 0);
console.log(`done: ${DEPTH_FILES.length} files, ${total} bytes (${(total / 1e6).toFixed(2)} MB) in public/studio/depth/`);
