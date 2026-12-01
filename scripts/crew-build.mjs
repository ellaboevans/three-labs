#!/usr/bin/env node
/**
 * Builds the photographer v2 spike's served file (ADR-005 "Photographer v2", PHASES "Phase 12").
 * Usage: node scripts/crew-build.mjs
 *
 * In (git-ignored, recorded in ASSETS.md with their SHA-256, which this script checks):
 *   crew-incoming/photographer-v2.glb     the character, as exported from Blender with MPFB2 (CC0)
 *   crew-incoming/ual/UAL1_Standard.glb   Quaternius, Universal Animation Library (CC0), the in-place file
 * Out:
 *   public/studio/crew/photographer-v2.glb   the character with smaller textures, opaque materials and
 *                                            two clips (idle, walk) retargeted onto his skeleton
 *   src/studio/crew/v2/meta.json             sizes, checksums and the walk clip's step timing
 *
 * What it changes, and nothing else:
 * - Textures are scaled down (TEXTURE_PX below) so the character fits the proposed GPU budget
 *   without a KTX2 encoder (ADR-005 §8). Meshes, skin weights and face shapes are untouched.
 * - Materials: Blender exported every one as alpha-blended and double-sided. Skin, clothes, shoes
 *   and eyes become opaque; hair, brows and lashes become alpha-tested cut-outs. No sorting, and
 *   the shirt no longer shows what is behind it.
 * - Clips are retargeted here, at build time, never in the browser (ADR-005 §4). Both skeletons
 *   use the same bone names. For each bone and each frame, the source bone's rotation away from
 *   its rest pose (in model space) is applied to the target bone's rest pose, after turning the
 *   target's rest direction onto the source's, so different rest poses (A-pose against A-pose
 *   with other angles) and different bone rolls do not matter. Rotations only: the pelvis's
 *   position and the legs are the footstep planner's at run time.
 *
 * Needs `cwebp` (libwebp) to scale the WebP textures. three.js is used for its maths only.
 * The output depends on cwebp's version: update meta.json and ASSETS.md when the bytes change.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Matrix4, Quaternion, Vector3 } from "three";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IN = {
  character: { file: "crew-incoming/photographer-v2.glb", sha256: "8f23ad6a0c5ace0430f33dfbd4a3fe37251f562a719cc98a5df71c371b2749a8" },
  clips: { file: "crew-incoming/ual/UAL1_Standard.glb", sha256: "69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997" },
};
const OUT_GLB = "public/studio/crew/photographer-v2.glb";
const OUT_META = "src/studio/crew/v2/meta.json";

/** Longest side of each texture as served, by the image's name in the export. Anything not listed keeps its size. */
const TEXTURE_PX = {
  skin_male_african_middleage: 1024,
  skin_male_african_middleage_NRM: 1024,
  Polo_Base_Color: 1024,
  Pants_wool: 512,
  BootsAnkleM: 512,
  "BootsAnkle-norm": 512,
  male02_diffuse_black: 512,
  brown_eye: 256,
  eyebrow001: 256,
  eyelashes01: 256,
};
/** Materials that keep a cut-out edge (alpha test). Every other material becomes opaque. */
const CUTOUT = /hair|eyebrow|eyelash/i;
/** Source clip name → the name it is served under. */
const CLIPS = { Idle_Loop: "idle", Walk_Loop: "walk" };
const FPS = 30;

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const pad4 = (n) => (n + 3) & ~3;

/* ---------- GLB in and out ---------- */

function readGlb(rel, expect) {
  const buf = readFileSync(path.join(ROOT, rel));
  const got = sha256(buf);
  if (got !== expect) throw new Error(`${rel}: SHA-256 is ${got}, not the recorded ${expect}`);
  if (buf.toString("ascii", 0, 4) !== "glTF" || buf.readUInt32LE(4) !== 2) throw new Error(`${rel}: not a glTF 2 binary`);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLen));
  if (json.buffers.length !== 1 || json.buffers[0].uri) throw new Error(`${rel}: expected one embedded buffer`);
  return { json, bin, bytes: buf.length };
}

/** Lay the buffer views out again (each a Buffer in `views`, in bufferView order) and write the file. */
function writeGlb(rel, json, views) {
  let offset = 0;
  const parts = [];
  views.forEach((data, i) => {
    json.bufferViews[i].byteOffset = offset;
    json.bufferViews[i].byteLength = data.length;
    parts.push(data);
    const fill = pad4(data.length) - data.length;
    if (fill) parts.push(Buffer.alloc(fill));
    offset += data.length + fill;
  });
  json.buffers[0].byteLength = offset;
  const bin = Buffer.concat(parts);
  let text = Buffer.from(JSON.stringify(json), "utf8");
  text = Buffer.concat([text, Buffer.alloc(pad4(text.length) - text.length, 0x20)]);
  const head = Buffer.alloc(12);
  head.write("glTF", 0, "ascii");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  jh.writeUInt32LE(text.length, 0);
  jh.write("JSON", 4, "ascii");
  bh.writeUInt32LE(bin.length, 0);
  bh.write("BIN\0", 4, "ascii");
  const out = Buffer.concat([head, jh, text, bh, bin]);
  mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true });
  writeFileSync(path.join(ROOT, rel), out);
  return out;
}

const COMPONENTS = { SCALAR: 1, VEC3: 3, VEC4: 4 };
/** A float accessor's values, as one flat array. */
function floats({ json, bin }, index) {
  const a = json.accessors[index];
  if (a.componentType !== 5126 || a.sparse) throw new Error("only plain float accessors are read");
  const v = json.bufferViews[a.bufferView];
  const n = COMPONENTS[a.type], stride = v.byteStride ?? n * 4, start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out = new Float32Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = bin.readFloatLE(start + i * stride + k * 4);
  return out;
}

/* ---------- skeletons ---------- */

/** The node tree as plain arrays: names, parents, rest translation, rotation and scale. */
function skeleton(glb) {
  const N = glb.json.nodes;
  const parent = new Array(N.length).fill(-1);
  N.forEach((n, i) => (n.children ?? []).forEach((c) => (parent[c] = i)));
  const order = [];
  const visit = (i) => {
    order.push(i);
    (N[i].children ?? []).forEach(visit);
  };
  glb.json.scenes[glb.json.scene ?? 0].nodes.forEach(visit);
  const rest = N.map((n) => {
    if (n.matrix) throw new Error("a node with a matrix: expected translation, rotation and scale");
    return { t: new Vector3(...(n.translation ?? [0, 0, 0])), r: new Quaternion(...(n.rotation ?? [0, 0, 0, 1])), s: new Vector3(...(n.scale ?? [1, 1, 1])) };
  });
  const byName = new Map(N.map((n, i) => [String(n.name ?? "").toLowerCase(), i]));
  return { N, parent, order, rest, byName };
}

/** Model-space rotation and position of every node, for local rotations `rot` (rest where absent). */
function pose(sk, rot) {
  const world = sk.N.map(() => new Matrix4());
  const wq = sk.N.map(() => new Quaternion());
  const wp = sk.N.map(() => new Vector3());
  const m = new Matrix4(), s = new Vector3();
  for (const i of sk.order) {
    const r = sk.rest[i];
    m.compose(r.t, rot?.[i] ?? r.r, r.s);
    if (sk.parent[i] >= 0) world[i].multiplyMatrices(world[sk.parent[i]], m);
    else world[i].copy(m);
    world[i].decompose(wp[i], wq[i], s);
  }
  return { wq, wp };
}

/** The bone each bone points along, for lining rest directions up. Bones not listed copy the rotation as it is. */
function aimChild(name) {
  const m = name.match(/^(.*?)(_[lr])?$/);
  const base = m[1], side = m[2] ?? "";
  const next = {
    thigh: "calf", calf: "foot", foot: "ball", clavicle: "upperarm", upperarm: "lowerarm", lowerarm: "hand", hand: "middle_01",
    spine_01: "spine_02", spine_02: "spine_03", spine_03: "neck_01", neck_01: "head",
  }[base];
  if (next) return next + side;
  const finger = base.match(/^(index|middle|ring|pinky|thumb)_0([12])$/);
  return finger ? `${finger[1]}_0${Number(finger[2]) + 1}${side}` : null;
}

/** Slerp-sampled local rotations of a clip at time t: node index → Quaternion (only animated nodes). */
function sampler(glb, anim) {
  const tracks = [];
  for (const ch of anim.channels) {
    if (ch.target.path !== "rotation") continue;
    const s = anim.samplers[ch.sampler];
    if ((s.interpolation ?? "LINEAR") === "CUBICSPLINE") throw new Error("cubic spline clips are not handled");
    tracks.push({ node: ch.target.node, times: floats(glb, s.input), values: floats(glb, s.output), step: s.interpolation === "STEP" });
  }
  const a = new Quaternion(), b = new Quaternion();
  return (t, out) => {
    for (const tr of tracks) {
      const n = tr.times.length;
      let k = 0;
      while (k < n - 2 && tr.times[k + 1] <= t) k++;
      const t0 = tr.times[k], t1 = tr.times[Math.min(n - 1, k + 1)];
      const u = tr.step || t1 <= t0 ? 0 : Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
      a.fromArray(tr.values, k * 4);
      b.fromArray(tr.values, Math.min(n - 1, k + 1) * 4);
      (out[tr.node] ??= new Quaternion()).copy(a).slerp(b, u);
    }
    return out;
  };
}

/* ---------- the build ---------- */

const character = readGlb(IN.character.file, IN.character.sha256);
const library = readGlb(IN.clips.file, IN.clips.sha256);
const tgt = skeleton(character), src = skeleton(library);
const tgtRest = pose(tgt), srcRest = pose(src);

// both must stand the same way round: feet pointing the same way, left on the same side
const facing = (sk, p) => {
  const at = (n) => p.wp[sk.byName.get(n)];
  const fwd = new Vector3().subVectors(at("ball_l"), at("foot_l")).setY(0).normalize();
  const left = new Vector3().subVectors(at("thigh_l"), at("thigh_r")).setY(0).normalize();
  return { fwd, left };
};
const fs = facing(src, srcRest), ft = facing(tgt, tgtRest);
if (fs.fwd.dot(ft.fwd) < 0.9 || fs.left.dot(ft.left) < 0.9) throw new Error("the two skeletons do not face the same way");

// the bones that move: every joint of the character's skin that the library also has, but not the root
const joints = character.json.skins[0].joints;
const pairs = [];
for (const j of joints) {
  const name = String(tgt.N[j].name).toLowerCase();
  if (name === "root") continue;
  const s = src.byName.get(name);
  if (s === undefined) throw new Error(`the library has no bone called ${name}`);
  // turn the target's rest direction onto the source's, where the bone has one clear direction
  const child = aimChild(name);
  const align = new Quaternion();
  if (child && tgt.byName.has(child) && src.byName.has(child)) {
    const dt = new Vector3().subVectors(tgtRest.wp[tgt.byName.get(child)], tgtRest.wp[j]).normalize();
    const ds = new Vector3().subVectors(srcRest.wp[src.byName.get(child)], srcRest.wp[s]).normalize();
    align.setFromUnitVectors(dt, ds);
  }
  pairs.push({ name, t: j, s, base: align.multiply(tgtRest.wq[j]), srcRestInv: srcRest.wq[s].clone().invert() });
}
// parents before children, so a bone's parent is already posed when it is made local
pairs.sort((a, b) => tgt.order.indexOf(a.t) - tgt.order.indexOf(b.t));

const views = character.json.bufferViews.map((v) => Buffer.from(character.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)));
const addAccessor = (data, type, extra = {}) => {
  views.push(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  character.json.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: data.byteLength });
  character.json.accessors.push({ bufferView: character.json.bufferViews.length - 1, componentType: 5126, count: data.length / COMPONENTS[type], type, ...extra });
  return character.json.accessors.length - 1;
};

const meta = { clips: {} };
character.json.animations = [];
for (const [from, to] of Object.entries(CLIPS)) {
  const anim = library.json.animations.find((a) => a.name === from);
  if (!anim) throw new Error(`the library has no clip called ${from}`);
  const duration = Math.max(...anim.samplers.map((s) => library.json.accessors[s.input].max[0]));
  const frames = Math.round(duration * FPS) + 1;
  const times = new Float32Array(frames);
  const out = new Map(pairs.map((p) => [p.t, new Float32Array(frames * 4)]));
  const sample = sampler(library, anim);
  const local = {}, footZ = [new Float32Array(frames), new Float32Array(frames)];
  const tq = tgt.N.map(() => new Quaternion());
  const q = new Quaternion(), inv = new Quaternion(), prev = new Map();
  for (let f = 0; f < frames; f++) {
    const t = (f / (frames - 1)) * duration;
    times[f] = t;
    const sp = pose(src, sample(t, local));
    // un-animated ancestors (the armature, the root) keep their rest rotation
    for (const i of tgt.order) tq[i].copy(tgtRest.wq[i]);
    for (const p of pairs) {
      // model-space rotation: (source now · source rest⁻¹) · aligned target rest
      tq[p.t].copy(sp.wq[p.s]).multiply(p.srcRestInv).multiply(p.base);
      q.copy(inv.copy(tq[tgt.parent[p.t]]).invert()).multiply(tq[p.t]).normalize();
      // keep each track on one side of the sphere, so linear interpolation takes the short way
      const last = prev.get(p.t);
      if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      (last ?? prev.set(p.t, new Quaternion()).get(p.t)).copy(q);
      q.toArray(out.get(p.t), f * 4);
    }
    // where each foot is along the way he faces, relative to the pelvis: for the walk's step timing
    const pelvis = sp.wp[src.byName.get("pelvis")];
    ["foot_l", "foot_r"].forEach((n, k) => (footZ[k][f] = new Vector3().subVectors(sp.wp[src.byName.get(n)], pelvis).dot(fs.fwd)));
  }
  const input = addAccessor(times, "SCALAR", { min: [0], max: [duration] });
  const a = { name: to, samplers: [], channels: [] };
  for (const p of pairs) {
    a.samplers.push({ input, output: addAccessor(out.get(p.t), "VEC4"), interpolation: "LINEAR" });
    a.channels.push({ sampler: a.samplers.length - 1, target: { node: p.t, path: "rotation" } });
  }
  character.json.animations.push(a);
  // the moment the left foot is furthest back: its swing starts there
  let back = 0;
  for (let f = 1; f < frames - 1; f++) if (footZ[0][f] < footZ[0][back]) back = f;
  let backR = 0;
  for (let f = 1; f < frames - 1; f++) if (footZ[1][f] < footZ[1][backR]) backR = f;
  meta.clips[to] = { from, duration: Math.round(duration * 1e4) / 1e4, frames, bones: pairs.length, leftSwingStart: Math.round((back / (frames - 1)) * 1e4) / 1e4, rightSwingStart: Math.round((backR / (frames - 1)) * 1e4) / 1e4 };
}

// materials: opaque, or a cut-out for hair, brows and lashes
for (const m of character.json.materials) {
  if (CUTOUT.test(m.name)) {
    m.alphaMode = "MASK";
    m.alphaCutoff = 0.5;
    m.doubleSided = true;
  } else {
    delete m.alphaMode;
    delete m.alphaCutoff;
    m.doubleSided = false;
  }
}

// textures: scale down with cwebp (it reads WebP), keeping alpha
const tmp = mkdtempSync(path.join(os.tmpdir(), "crew-"));
const textures = [];
try {
  for (const img of character.json.images) {
    const px = TEXTURE_PX[img.name];
    const before = views[img.bufferView];
    if (img.mimeType !== "image/webp") throw new Error(`${img.name}: expected WebP`);
    let data = before;
    if (px) {
      const a = path.join(tmp, "in.webp"), b = path.join(tmp, "out.webp");
      writeFileSync(a, before);
      const normal = /norm|nrm/i.test(img.name);
      execFileSync("cwebp", ["-quiet", "-q", normal ? "92" : "84", "-alpha_q", "95", "-m", "6", "-sharp_yuv", "-resize", String(px), String(px), a, "-o", b]);
      data = readFileSync(b);
      views[img.bufferView] = data;
    }
    textures.push({ name: img.name, px: px ?? null, bytesBefore: before.length, bytes: data.length });
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

character.json.asset.extras = { note: "Built by scripts/crew-build.mjs from an MPFB2 character (CC0) and Quaternius UAL clips (CC0). See ASSETS.md." };
const out = writeGlb(OUT_GLB, character.json, views);

const tris = character.json.meshes.reduce((n, m) => n + m.primitives.reduce((k, p) => k + character.json.accessors[p.indices].count / 3, 0), 0);
Object.assign(meta, {
  file: path.basename(OUT_GLB),
  bytes: out.length,
  sha256: sha256(out),
  from: { character: IN.character.sha256, clips: IN.clips.sha256 },
  triangles: tris,
  bones: joints.length,
  meshes: character.json.meshes.length,
  materials: character.json.materials.map((m) => ({ name: m.name, alpha: m.alphaMode ?? "OPAQUE" })),
  textures,
});
mkdirSync(path.dirname(path.join(ROOT, OUT_META)), { recursive: true });
writeFileSync(path.join(ROOT, OUT_META), JSON.stringify(meta, null, 1) + "\n");
console.log(`${OUT_GLB}: ${(out.length / 1e6).toFixed(2)} MB (was ${(character.bytes / 1e6).toFixed(2)} MB), ${tris} triangles, ${joints.length} bones, sha256 ${meta.sha256}`);
for (const [k, c] of Object.entries(meta.clips)) console.log(`  clip ${k}: ${c.duration} s, ${c.frames} frames, ${c.bones} bones; left swing starts at ${c.leftSwingStart}, right at ${c.rightSwingStart}`);
console.log(`  textures: ${textures.map((t) => `${t.name} ${t.px ?? "as is"}`).join(", ")}`);
