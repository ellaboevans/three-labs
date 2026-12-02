#!/usr/bin/env node
/**
 * Builds the photographer's served file (ADR-005 "Photographer v2 adopted", PRD-004 R13).
 * Usage: node scripts/crew-build.mjs
 *
 * In (git-ignored, recorded in ASSETS.md with its SHA-256, which this script checks):
 *   crew-incoming/photographer-v2-animated.glb   the character with its two clips, exported by the
 *                                                 owner from Blender (MPFB2 assets, CC0; the walk is
 *                                                 Quaternius UAL "Walk_Loop", CC0, retargeted and
 *                                                 tuned there; the idle is authored there)
 * Out:
 *   public/studio/crew/photographer-v2.glb   one skinned mesh, one material, three small textures
 *   src/studio/crew/v2/meta.json             sizes, checksums and the walk clip's step timing
 *
 * What it does, and why:
 * - **One mesh, one material** (R13: ≤ 5 draw calls). The ten meshes (body, eyes, brows, lashes,
 *   hair, beard, glasses, shirt, trousers, boots) share one skeleton, so they are merged into one
 *   primitive; their ten textures are packed into one colour atlas, with the UVs moved to match.
 *   Parts exported as opaque get a solid alpha in the atlas; hair, beard, brows, lashes and the
 *   glasses keep theirs and are cut out by one alpha test (the glasses' lenses, at 20 %, drop out).
 *   Normal maps (beard, boots) go into a half-size normal atlas, flat elsewhere; each part's
 *   roughness and metalness into a tiny metallic-roughness atlas.
 * - **Twelve face shapes, not fifty-two** (ADR-005 §6): blinks, brows, smile, lip press, squint and
 *   jaw, merged across every part that has them (a part without one gets no movement for it).
 *   Shape normals are dropped. Stored sparse, so only the vertices that move are in the file.
 * - **The two clips as exported**, rotations only, legs and root dropped: the footstep planner
 *   owns the legs and the pelvis's place at run time (`rigV2.ts`). The walk's step timing is read
 *   from the clip's own feet before the legs are dropped.
 *
 * Needs `dwebp` and `cwebp` (libwebp) and ImageMagick 7 (`magick`). three.js is used for its maths
 * only. The output depends on those tools' versions: update meta.json and ASSETS.md when it changes.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Matrix4, Quaternion, Vector3 } from "three";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IN = { file: "crew-incoming/photographer-v2-animated.glb", sha256: "abbb42d7ee2cb78fc71fda19b8bf1a0d645d9cfd528ffcc71f4ba18904844da8" };
const OUT_GLB = "public/studio/crew/photographer-v2.glb";
const OUT_META = "src/studio/crew/v2/meta.json";

/** Face shapes kept (ADR-005 §6). */
export const KEEP_SHAPES = [
  "eyeBlinkLeft", "eyeBlinkRight", "browInnerUp", "browDownLeft", "browDownRight", "eyeSquintLeft", "eyeSquintRight",
  "mouthSmileLeft", "mouthSmileRight", "mouthPressLeft", "mouthPressRight", "jawOpen",
];
/** Bones the clips may not drive: the planner owns them (as `PLANNER_BONES` in rigV2.ts, plus the root). */
const PLANNER_BONES = new Set(["root", "thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "ball_r"]);

/** The colour atlas, and where each part goes in it (pixels, top-left origin). Matched by material name. */
const ATLAS = { w: 2048, h: 1536, gutter: 8 };
const SLOTS = [
  { part: "body", match: /^Human\.body$/, x: 0, y: 0, w: 1024, h: 1024, rough: 0.55, metal: 0 },
  { part: "shirt", match: /polo/i, x: 1024, y: 0, w: 512, h: 512, rough: 0.85, metal: 0 },
  { part: "eyes", match: /^makeskinmaterial$/, x: 1536, y: 0, w: 512, h: 512, rough: 0.15, metal: 0 },
  { part: "beard", match: /beard/i, x: 1024, y: 512, w: 512, h: 512, rough: 0.95, metal: 0 },
  { part: "trousers", match: /pants/i, x: 1536, y: 512, w: 512, h: 512, rough: 0.8, metal: 0 },
  { part: "boots", match: /boots/i, x: 0, y: 1024, w: 512, h: 512, rough: 0.7, metal: 0 },
  { part: "brows", match: /eyebrow/i, x: 512, y: 1024, w: 256, h: 256, rough: 0.6, metal: 0 },
  { part: "lashes", match: /eyelash/i, x: 768, y: 1024, w: 256, h: 256, rough: 0.6, metal: 0 },
  { part: "glasses", match: /glasses/i, x: 512, y: 1280, w: 64, h: 64, rough: 0.35, metal: 0.8 },
  { part: "hair", match: /short01|hair/i, x: 1024, y: 1024, w: 1024, h: 512, rough: 0.7, metal: 0 },
];
const ALPHA_CUTOFF = 0.35;

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const pad4 = (n) => (n + 3) & ~3;
const tmp = mkdtempSync(path.join(os.tmpdir(), "crew-"));
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "ignore", "inherit"] });

/* ---------- reading the GLB ---------- */

const buf = readFileSync(path.join(ROOT, IN.file));
if (sha256(buf) !== IN.sha256) throw new Error(`${IN.file}: SHA-256 is ${sha256(buf)}, not the recorded ${IN.sha256}`);
if (buf.toString("ascii", 0, 4) !== "glTF" || buf.readUInt32LE(4) !== 2) throw new Error("not a glTF 2 binary");
const jsonLen = buf.readUInt32LE(12);
const src = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
const bin = buf.subarray(20 + jsonLen + 8, 20 + jsonLen + 8 + buf.readUInt32LE(20 + jsonLen));

const N_COMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const READ = {
  5120: [1, (o) => bin.readInt8(o), 127],
  5121: [1, (o) => bin.readUInt8(o), 255],
  5122: [2, (o) => bin.readInt16LE(o), 32767],
  5123: [2, (o) => bin.readUInt16LE(o), 65535],
  5125: [4, (o) => bin.readUInt32LE(o), 0],
  5126: [4, (o) => bin.readFloatLE(o), 0],
};
/** An accessor's values as one flat Float64Array, sparse and normalized accessors included. */
function read(index) {
  const a = src.accessors[index];
  const n = N_COMP[a.type], [size, get, max] = READ[a.componentType];
  const out = new Float64Array(a.count * n);
  const scale = a.normalized ? 1 / max : 1;
  if (a.bufferView !== undefined) {
    const v = src.bufferViews[a.bufferView];
    const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? n * size;
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = get(start + i * stride + k * size) * scale;
  }
  if (a.sparse) {
    const s = a.sparse, iv = src.bufferViews[s.indices.bufferView], vv = src.bufferViews[s.values.bufferView];
    const [isz, iget] = READ[s.indices.componentType];
    const io = (iv.byteOffset ?? 0) + (s.indices.byteOffset ?? 0), vo = (vv.byteOffset ?? 0) + (s.values.byteOffset ?? 0);
    for (let i = 0; i < s.count; i++) {
      const at = iget(io + i * isz);
      for (let k = 0; k < n; k++) out[at * n + k] = get(vo + (i * n + k) * size) * scale;
    }
  }
  return out;
}
function imageBytes(i) {
  const v = src.bufferViews[src.images[i].bufferView];
  return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
}
const texImage = (t) => (t === undefined ? null : src.textures[t].extensions?.EXT_texture_webp?.source ?? src.textures[t].source);

/* ---------- the skeleton, for reading the clips' feet ---------- */

const nodes = src.nodes;
const parent = new Array(nodes.length).fill(-1);
nodes.forEach((n, i) => (n.children ?? []).forEach((c) => (parent[c] = i)));
const order = [];
const visit = (i) => {
  order.push(i);
  (nodes[i].children ?? []).forEach(visit);
};
src.scenes[src.scene ?? 0].nodes.forEach(visit);
const rest = nodes.map((n) => ({ t: new Vector3(...(n.translation ?? [0, 0, 0])), r: new Quaternion(...(n.rotation ?? [0, 0, 0, 1])), s: new Vector3(...(n.scale ?? [1, 1, 1])) }));
const byName = new Map(nodes.map((n, i) => [String(n.name ?? "").toLowerCase(), i]));
function worldPositions(rot) {
  const world = nodes.map(() => new Matrix4()), m = new Matrix4();
  for (const i of order) {
    m.compose(rest[i].t, rot[i] ?? rest[i].r, rest[i].s);
    if (parent[i] >= 0) world[i].multiplyMatrices(world[parent[i]], m);
    else world[i].copy(m);
  }
  return world.map((w) => new Vector3().setFromMatrixPosition(w));
}

/* ---------- the clips ---------- */

const out = { accessors: [], bufferViews: [], parts: [] };
function addView(data) {
  const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  out.parts.push(b);
  out.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: b.length });
  return out.bufferViews.length - 1;
}
function addAccessor(data, type, componentType, extra = {}) {
  out.accessors.push({ bufferView: addView(data), componentType, count: data.length / N_COMP[type], type, ...extra });
  return out.accessors.length - 1;
}
const minMax = (f, n) => {
  const min = new Array(n).fill(Infinity), max = new Array(n).fill(-Infinity);
  for (let i = 0; i < f.length; i += n) for (let k = 0; k < n; k++) {
    min[k] = Math.min(min[k], f[i + k]);
    max[k] = Math.max(max[k], f[i + k]);
  }
  return { min, max };
};

const meta = { clips: {} };
const animations = [];
for (const name of ["idle", "walk"]) {
  const anim = src.animations.find((a) => a.name === name);
  if (!anim) throw new Error(`no clip called ${name}`);
  const tracks = new Map();
  for (const ch of anim.channels) {
    if (ch.target.path !== "rotation") continue;
    const s = anim.samplers[ch.sampler];
    tracks.set(ch.target.node, { times: read(s.input), values: read(s.output), interpolation: s.interpolation ?? "LINEAR" });
  }
  const duration = Math.max(...[...tracks.values()].map((t) => t.times[t.times.length - 1]));
  // the walk's step timing: where each foot is along the way he faces, relative to the pelvis
  const keys = [...tracks.values()].reduce((a, t) => (t.times.length > a.length ? t.times : a), new Float64Array(0));
  const footZ = [[], []];
  for (const t of keys) {
    const rot = [];
    for (const [node, tr] of tracks) {
      let k = 0;
      while (k < tr.times.length - 2 && tr.times[k + 1] <= t) k++;
      const t0 = tr.times[k], t1 = tr.times[Math.min(tr.times.length - 1, k + 1)];
      const u = tr.interpolation === "STEP" || t1 <= t0 ? 0 : Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
      const a = new Quaternion(...tr.values.subarray(k * 4, k * 4 + 4)), b = new Quaternion(...tr.values.subarray(Math.min(tr.times.length - 1, k + 1) * 4, Math.min(tr.times.length - 1, k + 1) * 4 + 4));
      rot[node] = a.slerp(b, u);
    }
    const wp = worldPositions(rot), pelvis = wp[byName.get("pelvis")];
    ["foot_l", "foot_r"].forEach((n, i) => footZ[i].push(wp[byName.get(n)].z - pelvis.z));
  }
  const back = (zs) => zs.slice(0, -1).reduce((best, z, i, a) => (z < a[best] ? i : best), 0) / (keys.length - 1);
  const channels = [], samplers = [];
  for (const [node, tr] of tracks) {
    if (PLANNER_BONES.has(String(nodes[node].name).toLowerCase())) continue;
    samplers.push({
      input: addAccessor(new Float32Array(tr.times), "SCALAR", 5126, { min: [tr.times[0]], max: [tr.times[tr.times.length - 1]] }),
      output: addAccessor(new Float32Array(tr.values), "VEC4", 5126),
      interpolation: tr.interpolation,
    });
    channels.push({ sampler: samplers.length - 1, target: { node, path: "rotation" } });
  }
  animations.push({ name, channels, samplers });
  meta.clips[name] = { duration: Math.round(duration * 1e4) / 1e4, keys: keys.length, bones: channels.length, leftSwingStart: Math.round(back(footZ[0]) * 1e4) / 1e4, rightSwingStart: Math.round(back(footZ[1]) * 1e4) / 1e4 };
}

/* ---------- the atlases ---------- */

const G = ATLAS.gutter;
const slotFor = (matName) => {
  const s = SLOTS.find((x) => x.match.test(matName));
  if (!s) throw new Error(`no atlas slot for material ${matName}`);
  return s;
};
/**
 * Decode, resize into the slot less its gutter, extend the edges into the gutter. Writes a PNG; returns its path.
 * `mode`: "keep" keeps the alpha (cut-outs); "opaque" makes it solid; "normal" lays the map over a flat normal,
 * so a transparent area never becomes an invalid black normal.
 */
function slotImage(webp, w, h, gutter, mode, name) {
  const a = path.join(tmp, `${name}.webp`), p = path.join(tmp, `${name}.png`), o = path.join(tmp, `${name}-slot.png`);
  writeFileSync(a, webp);
  run("dwebp", ["-quiet", a, "-o", p]);
  const args = [p];
  if (mode === "keep") args.push("-alpha", "set");
  else if (mode === "normal") args.push("-background", "rgb(128,128,255)", "-alpha", "remove", "-alpha", "set");
  else args.push("-alpha", "off", "-alpha", "set");
  args.push("-resize", `${w - 2 * gutter}x${h - 2 * gutter}!`, "-virtual-pixel", "edge", "-set", "option:distort:viewport", `${w}x${h}-${gutter}-${gutter}`, "-distort", "SRT", "0", "+repage", o);
  run("magick", args);
  return o;
}
const prims = src.meshes.map((m, mi) => {
  if (m.primitives.length !== 1) throw new Error(`mesh ${m.name}: expected one primitive`);
  const p = m.primitives[0], mat = src.materials[p.material];
  return { mesh: m, p, mat, slot: slotFor(mat.name), names: m.extras?.targetNames ?? [], index: mi };
});
const used = new Set(prims.map((x) => x.slot.part));
if (used.size !== prims.length) throw new Error("two meshes would share one atlas slot");

const colour = [], normal = [], mr = [];
const flatNormal = path.join(tmp, "flat.png");
run("magick", ["-size", `${ATLAS.w / 2}x${ATLAS.h / 2}`, "xc:rgb(128,128,255)", flatNormal]);
for (const x of prims) {
  const s = x.slot, pbr = x.mat.pbrMetallicRoughness ?? {};
  const base = texImage(pbr.baseColorTexture?.index);
  if (base === null) throw new Error(`${x.mat.name}: no colour texture`);
  const opaque = (x.mat.alphaMode ?? "OPAQUE") === "OPAQUE";
  colour.push([slotImage(imageBytes(base), s.w, s.h, G, opaque ? "opaque" : "keep", `c-${s.part}`), s.x, s.y]);
  const nrm = texImage(x.mat.normalTexture?.index);
  if (nrm !== null) normal.push([slotImage(imageBytes(nrm), s.w / 2, s.h / 2, G / 2, "normal", `n-${s.part}`), s.x / 2, s.y / 2]);
  mr.push([`rgb(255,${Math.round(s.rough * 255)},${Math.round(s.metal * 255)})`, s]);
}
const atlasColour = path.join(tmp, "atlas-colour.png"), atlasNormal = path.join(tmp, "atlas-normal.png"), atlasMr = path.join(tmp, "atlas-mr.png");
run("magick", ["-size", `${ATLAS.w}x${ATLAS.h}`, "xc:none", ...colour.flatMap(([f, x, y]) => [f, "-geometry", `+${x}+${y}`, "-composite"]), atlasColour]);
run("magick", [flatNormal, ...normal.flatMap(([f, x, y]) => [f, "-geometry", `+${x}+${y}`, "-composite"]), atlasNormal]);
const MR_SCALE = 8;
run("magick", ["-size", `${ATLAS.w / MR_SCALE}x${ATLAS.h / MR_SCALE}`, "xc:rgb(255,178,0)", ...mr.flatMap(([c, s]) => ["-fill", c, "-draw", `rectangle ${s.x / MR_SCALE},${s.y / MR_SCALE} ${(s.x + s.w) / MR_SCALE - 1},${(s.y + s.h) / MR_SCALE - 1}`]), atlasMr]);
const webp = (png, q, extra = []) => {
  const o = png.replace(/\.png$/, ".webp");
  run("cwebp", ["-quiet", "-q", String(q), "-m", "6", "-sharp_yuv", ...extra, png, "-o", o]);
  return readFileSync(o);
};
const images = [
  { name: "photographer-colour", data: webp(atlasColour, 86, ["-alpha_q", "100", "-exact"]) },
  { name: "photographer-normal", data: webp(atlasNormal, 92) },
  { name: "photographer-roughness", data: webp(atlasMr, 95, ["-lossless"]) },
];

/* ---------- one mesh ---------- */

const total = prims.reduce((n, x) => n + src.accessors[x.p.attributes.POSITION].count, 0);
if (total > 65535) throw new Error("too many vertices for 16-bit indices");
const P = new Float32Array(total * 3), Nn = new Float32Array(total * 3), UV = new Float32Array(total * 2);
const J = new Uint8Array(total * 4), W = new Float32Array(total * 4);
const shapes = KEEP_SHAPES.map(() => new Float32Array(total * 3));
const idx = [];
let base = 0;
for (const x of prims) {
  const a = x.p.attributes, n = src.accessors[a.POSITION].count, s = x.slot;
  P.set(read(a.POSITION), base * 3);
  Nn.set(read(a.NORMAL), base * 3);
  const uv = read(a.TEXCOORD_0);
  for (let i = 0; i < n; i++) {
    UV[(base + i) * 2] = (s.x + G + uv[i * 2] * (s.w - 2 * G)) / ATLAS.w;
    UV[(base + i) * 2 + 1] = (s.y + G + uv[i * 2 + 1] * (s.h - 2 * G)) / ATLAS.h;
  }
  const j = read(a.JOINTS_0), w = read(a.WEIGHTS_0);
  for (let i = 0; i < n * 4; i++) {
    if (j[i] > 255) throw new Error("joint index over 255");
    J[base * 4 + i] = j[i];
    W[base * 4 + i] = w[i];
  }
  for (const v of read(x.p.indices)) idx.push(v + base);
  (x.p.targets ?? []).forEach((t, ti) => {
    const k = KEEP_SHAPES.indexOf(x.names[ti]);
    if (k >= 0) shapes[k].set(read(t.POSITION), base * 3);
  });
  base += n;
}
const attributes = {
  POSITION: addAccessor(P, "VEC3", 5126, minMax(P, 3)),
  NORMAL: addAccessor(Nn, "VEC3", 5126),
  TEXCOORD_0: addAccessor(UV, "VEC2", 5126),
  JOINTS_0: addAccessor(J, "VEC4", 5121),
  WEIGHTS_0: addAccessor(W, "VEC4", 5126),
};
const targets = shapes.map((d) => {
  // sparse: only the vertices this shape moves
  const at = [];
  for (let i = 0; i < total; i++) if (Math.abs(d[i * 3]) + Math.abs(d[i * 3 + 1]) + Math.abs(d[i * 3 + 2]) > 1e-7) at.push(i);
  const vals = new Float32Array(at.length * 3);
  at.forEach((i, k) => vals.set(d.subarray(i * 3, i * 3 + 3), k * 3));
  const { min, max } = at.length ? minMax(d, 3) : { min: [0, 0, 0], max: [0, 0, 0] };
  out.accessors.push({
    componentType: 5126, count: total, type: "VEC3", min, max,
    ...(at.length ? { sparse: { count: at.length, indices: { bufferView: addView(new Uint16Array(at)), componentType: 5123 }, values: { bufferView: addView(vals) } } } : {}),
  });
  return { POSITION: out.accessors.length - 1, moved: at.length };
});
const indices = addAccessor(new Uint16Array(idx), "SCALAR", 5123);

/* ---------- the new document ---------- */

// keep every node but the ten mesh nodes, then add one
const meshNodes = new Set(nodes.map((n, i) => ("mesh" in n ? i : -1)).filter((i) => i >= 0));
const keep = nodes.map((_, i) => i).filter((i) => !meshNodes.has(i));
const remap = new Map(keep.map((old, i) => [old, i]));
const newNodes = keep.map((i) => {
  const n = { ...nodes[i] };
  if (n.children) n.children = n.children.filter((c) => remap.has(c)).map((c) => remap.get(c));
  if (n.children && !n.children.length) delete n.children;
  return n;
});
const skin = src.skins[0];
const ibm = read(skin.inverseBindMatrices);
const meshNode = newNodes.length;
newNodes.push({ name: "photographer", mesh: 0, skin: 0 });
const sceneRoots = src.scenes[src.scene ?? 0].nodes.filter((i) => remap.has(i)).map((i) => remap.get(i));
const doc = {
  asset: { version: "2.0", generator: "three-lab scripts/crew-build.mjs", extras: { note: "From an MPFB2 character (CC0) and clips made from Quaternius UAL (CC0) and by hand; see ASSETS.md." } },
  extensionsUsed: ["EXT_texture_webp"],
  extensionsRequired: ["EXT_texture_webp"],
  scene: 0,
  scenes: [{ nodes: [...sceneRoots, meshNode] }],
  nodes: newNodes,
  skins: [{ name: "photographer", joints: skin.joints.map((j) => remap.get(j)), inverseBindMatrices: addAccessor(new Float32Array(ibm), "MAT4", 5126), skeleton: remap.get(skin.skeleton ?? skin.joints[0]) }],
  meshes: [{ name: "photographer", primitives: [{ attributes, indices, material: 0, targets: targets.map((t) => ({ POSITION: t.POSITION })) }], weights: KEEP_SHAPES.map(() => 0), extras: { targetNames: KEEP_SHAPES } }],
  materials: [{
    name: "photographer",
    pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 1, roughnessFactor: 1 },
    normalTexture: { index: 1 },
    alphaMode: "MASK",
    alphaCutoff: ALPHA_CUTOFF,
    doubleSided: true,
  }],
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
  textures: images.map((_, i) => ({ sampler: 0, extensions: { EXT_texture_webp: { source: i } } })),
  images: images.map((im) => ({ name: im.name, mimeType: "image/webp", bufferView: addView(new Uint8Array(im.data)) })),
  animations: animations.map((a) => ({ ...a, channels: a.channels.map((c) => ({ ...c, target: { ...c.target, node: remap.get(c.target.node) } })) })),
  accessors: out.accessors,
  bufferViews: out.bufferViews,
  buffers: [{ byteLength: 0 }],
};
if (doc.skins[0].joints.some((j) => j === undefined)) throw new Error("a joint was a mesh node");

// lay the binary out, every view on a 4-byte boundary
let offset = 0;
const parts = [];
out.parts.forEach((b, i) => {
  doc.bufferViews[i].byteOffset = offset;
  parts.push(b);
  const fill = pad4(b.length) - b.length;
  if (fill) parts.push(Buffer.alloc(fill));
  offset += b.length + fill;
});
doc.buffers[0].byteLength = offset;
const binOut = Buffer.concat(parts);
let text = Buffer.from(JSON.stringify(doc), "utf8");
text = Buffer.concat([text, Buffer.alloc(pad4(text.length) - text.length, 0x20)]);
const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
head.write("glTF", 0, "ascii");
head.writeUInt32LE(2, 4);
head.writeUInt32LE(12 + 8 + text.length + 8 + binOut.length, 8);
jh.writeUInt32LE(text.length, 0);
jh.write("JSON", 4, "ascii");
bh.writeUInt32LE(binOut.length, 0);
bh.write("BIN\0", 4, "ascii");
const glb = Buffer.concat([head, jh, text, bh, binOut]);
mkdirSync(path.dirname(path.join(ROOT, OUT_GLB)), { recursive: true });
writeFileSync(path.join(ROOT, OUT_GLB), glb);
rmSync(tmp, { recursive: true, force: true });

Object.assign(meta, {
  file: path.basename(OUT_GLB),
  bytes: glb.length,
  sha256: sha256(glb),
  from: { character: IN.sha256 },
  triangles: idx.length / 3,
  vertices: total,
  bones: skin.joints.length,
  meshes: 1,
  materials: 1,
  alphaCutoff: ALPHA_CUTOFF,
  parts: prims.map((x) => ({ part: x.slot.part, material: x.mat.name, triangles: src.accessors[x.p.indices].count / 3, alpha: x.mat.alphaMode ?? "OPAQUE" })),
  atlas: { colour: [ATLAS.w, ATLAS.h], normal: [ATLAS.w / 2, ATLAS.h / 2], roughness: [ATLAS.w / MR_SCALE, ATLAS.h / MR_SCALE], bytes: images.map((im) => im.data.length) },
  shapes: KEEP_SHAPES.map((s, i) => ({ name: s, vertices: targets[i].moved })),
});
writeFileSync(path.join(ROOT, OUT_META), JSON.stringify(meta, null, 1) + "\n");
console.log(`${OUT_GLB}: ${(glb.length / 1e6).toFixed(2)} MB, ${meta.triangles} triangles, ${total} vertices, ${meta.bones} bones, 1 mesh, 1 material, sha256 ${meta.sha256}`);
for (const [k, c] of Object.entries(meta.clips)) console.log(`  clip ${k}: ${c.duration} s, ${c.keys} keys, ${c.bones} bones; left swing at ${c.leftSwingStart}, right at ${c.rightSwingStart}`);
console.log(`  shapes: ${meta.shapes.map((s) => `${s.name} ${s.vertices}`).join(", ")}`);
console.log(`  atlas bytes: ${meta.atlas.bytes.join(", ")}`);
