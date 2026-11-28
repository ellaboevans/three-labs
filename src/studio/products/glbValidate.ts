/**
 * Checks an imported .glb or .gltf before anything is handed to the 3D loader (ADR-006 §8,
 * RULES 28). Imported files are untrusted. Pure: bytes in, a verdict in plain words out, so it
 * is unit-tested with hand-made good and bad files.
 *
 * What it enforces:
 * - size caps (file, JSON part) and a well-formed container;
 * - nothing outside the file is referenced: every buffer and image must be embedded;
 * - triangle, part (draw call), node and texture-count budgets;
 * - texture dimensions, read from the image headers without decoding;
 * - only features this studio can open (Draco and KTX2 need decoders it does not ship).
 */

export const IMPORT_LIMITS = {
  /** Whole file. */
  maxBytes: 25 * 1024 * 1024,
  /** The JSON part, which is parsed in one go. */
  maxJsonBytes: 4 * 1024 * 1024,
  /** A text .gltf with its data embedded is all JSON, so it gets a lower cap than a binary file. */
  maxGltfTextBytes: 12 * 1024 * 1024,
  /** Half of the Medium tier's whole-scene triangle budget (PRD-002). */
  maxTriangles: 200_000,
  /** Each part is a draw call. */
  maxParts: 48,
  maxNodes: 2000,
  maxImages: 24,
  /** Larger than this on either side is refused. */
  maxTextureSize: 8192,
  /** Larger than this is reduced to it when loaded. */
  textureSize: 2048,
} as const;

export interface GlbStats {
  bytes: number;
  triangles: number;
  parts: number;
  nodes: number;
  images: number;
  /** Largest image side found, 0 if there are none or none could be measured. */
  maxTexture: number;
  animations: number;
}
export type GlbReport = { ok: true; stats: GlbStats; notes: string[]; container: "glb" | "gltf" } | { ok: false; error: string };

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/** Features a file may require that the loader handles. Anything else that is *required* is refused. */
const SUPPORTED = new Set([
  "KHR_materials_clearcoat", "KHR_materials_dispersion", "KHR_materials_emissive_strength", "KHR_materials_ior",
  "KHR_materials_iridescence", "KHR_materials_sheen", "KHR_materials_specular", "KHR_materials_transmission",
  "KHR_materials_unlit", "KHR_materials_volume", "KHR_materials_anisotropy", "KHR_materials_bump",
  "KHR_texture_transform", "KHR_mesh_quantization", "KHR_lights_punctual", "EXT_meshopt_compression",
  "EXT_mesh_gpu_instancing", "EXT_texture_webp",
]);
const REFUSED: Record<string, string> = {
  KHR_draco_mesh_compression: "It is compressed with Draco, which this studio cannot open yet. Export it again with compression switched off.",
  KHR_texture_basisu: "Its textures are in KTX2 format, which this studio cannot open yet. Export it again with PNG or JPEG textures.",
};

class Bad extends Error {}
const bad = (msg: string): never => {
  throw new Bad(msg);
};
type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown, what: string): Json[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || !v.every(isObj)) bad(`The file is damaged (its list of ${what} is not readable).`);
  return v as Json[];
};
const index = (v: unknown, max: number, what: string): number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v < max ? v : bad(`The file is damaged (it refers to a ${what} that is not there).`);

/** Width and height from a PNG, JPEG or WebP header; null if it is none of those or too short. */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length >= 24 && dv.getUint32(0) === 0x89504e47 && dv.getUint32(4) === 0x0d0a1a0a) {
    return { w: dv.getUint32(16), h: dv.getUint32(20) };
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) return null;
      const marker = b[o + 1];
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        o += 2;
        continue;
      }
      const len = dv.getUint16(o + 2);
      // start-of-frame markers carry the size (all SOFn except the DHT, JPG and DAC markers)
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { h: dv.getUint16(o + 5), w: dv.getUint16(o + 7) };
      }
      if (len < 2) return null;
      o += 2 + len;
    }
    return null;
  }
  if (b.length >= 30 && dv.getUint32(0) === 0x52494646 && dv.getUint32(8) === 0x57454250) {
    const kind = dv.getUint32(12);
    if (kind === 0x56503858) return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }; // VP8X
    if (kind === 0x56503820) return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff }; // VP8
    if (kind === 0x5650384c) {
      const v = dv.getUint32(21, true); // VP8L
      return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) };
    }
  }
  return null;
}

/** The first bytes of a base64 data URI's payload, enough to read an image header. */
function dataUriHead(uri: string, bytes = 4096): Uint8Array | null {
  const comma = uri.indexOf(",");
  if (comma < 0 || !/;base64$/i.test(uri.slice(0, comma))) return null;
  const chunk = uri.slice(comma + 1, comma + 1 + Math.ceil(bytes / 3) * 4).replace(/[^A-Za-z0-9+/]/g, "");
  const usable = chunk.slice(0, chunk.length - (chunk.length % 4));
  try {
    const bin = atob(usable);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/**
 * Inspect a file's bytes. `fileName` only decides how a non-binary file is described.
 * Never throws.
 */
export function inspectGlb(buf: ArrayBuffer, fileName = "model.glb"): GlbReport {
  try {
    return inspect(buf, fileName);
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: e.message };
    return { ok: false, error: "The file could not be read as a 3D model." };
  }
}

function inspect(buf: ArrayBuffer, fileName: string): GlbReport {
  const L = IMPORT_LIMITS;
  const bytes = buf.byteLength;
  if (bytes > L.maxBytes) bad(`The file is ${mb(bytes)}. The limit is ${mb(L.maxBytes)}.`);
  if (bytes < 12) bad("The file is empty or cut short.");
  const dv = new DataView(buf);
  let json: unknown;
  let bin: Uint8Array | null = null;
  let container: "glb" | "gltf";

  if (dv.getUint32(0, true) === GLB_MAGIC) {
    container = "glb";
    const version = dv.getUint32(4, true);
    if (version !== 2) bad(`This is glTF version ${version}. Only version 2 files can be opened.`);
    const declared = dv.getUint32(8, true);
    if (declared > bytes) bad("The file is cut short: part of it is missing.");
    if (bytes < 20) bad("The file is cut short: part of it is missing.");
    const jsonLen = dv.getUint32(12, true);
    if (dv.getUint32(16, true) !== CHUNK_JSON) bad("The file is damaged (its first part is not a scene description).");
    if (jsonLen > L.maxJsonBytes) bad(`The file's scene description is ${mb(jsonLen)}. The limit is ${mb(L.maxJsonBytes)}.`);
    if (20 + jsonLen > declared) bad("The file is cut short: part of it is missing.");
    json = parseJson(new Uint8Array(buf, 20, jsonLen));
    let o = 20 + jsonLen;
    o += (4 - (o % 4)) % 4;
    if (o + 8 <= declared) {
      const binLen = dv.getUint32(o, true);
      if (dv.getUint32(o + 4, true) === CHUNK_BIN) {
        if (o + 8 + binLen > declared) bad("The file is cut short: part of it is missing.");
        bin = new Uint8Array(buf, o + 8, binLen);
      }
    }
  } else {
    container = "gltf";
    if (bytes > L.maxGltfTextBytes) bad(`The file is ${mb(bytes)}, too large for a text .gltf (the limit is ${mb(L.maxGltfTextBytes)}). Export it as a single .glb file.`);
    const first = new Uint8Array(buf, 0, Math.min(bytes, 64));
    const lead = String.fromCharCode(...first).replace(/^\uFEFF/, "").trimStart();
    if (!lead.startsWith("{")) {
      bad(/\.(glb|gltf)$/i.test(fileName) ? "The file is damaged: it does not start like a glTF model." : "This is not a .glb or .gltf file.");
    }
    json = parseJson(new Uint8Array(buf));
  }

  if (!isObj(json)) bad("The file is damaged (its scene description is not readable).");
  const g = json as Json;
  const asset = isObj(g.asset) ? g.asset : bad("The file is damaged (it does not say which glTF version it is).");
  if (typeof asset.version !== "string" || !asset.version.startsWith("2.")) bad("Only glTF version 2 files can be opened.");

  // features
  const required = Array.isArray(g.extensionsRequired) ? g.extensionsRequired.filter((x): x is string => typeof x === "string") : [];
  for (const ext of required) {
    if (REFUSED[ext]) bad(REFUSED[ext]);
    if (!SUPPORTED.has(ext)) bad(`The file needs a feature this studio does not support (${ext.slice(0, 60)}).`);
  }

  // nothing outside the file
  const buffers = list(g.buffers, "buffers");
  buffers.forEach((b, i) => {
    if (b.uri === undefined) {
      if (!(container === "glb" && i === 0 && bin)) bad("The file is damaged (some of its data is missing).");
    } else if (typeof b.uri !== "string" || !/^data:/i.test(b.uri)) {
      bad("The model keeps part of its data in separate files, which are not loaded. Export it as a single .glb file.");
    }
  });
  const images = list(g.images, "images");
  if (images.length > L.maxImages) bad(`The model has ${images.length} textures. The limit is ${L.maxImages}.`);
  const views = list(g.bufferViews, "buffer views");
  let maxTexture = 0;
  let unmeasured = 0;
  for (const im of images) {
    let head: Uint8Array | null = null;
    if (im.uri !== undefined) {
      if (typeof im.uri !== "string" || !/^data:/i.test(im.uri)) {
        bad("The model's textures are in separate files or on the internet, which are not loaded. Export it as a single .glb file with its textures inside.");
      }
      head = dataUriHead(im.uri as string);
    } else {
      const v = views[index(im.bufferView, views.length, "texture")];
      const off = typeof v.byteOffset === "number" ? v.byteOffset : 0;
      const len = typeof v.byteLength === "number" ? v.byteLength : -1;
      const inBin = (v.buffer ?? 0) === 0 && container === "glb" && bin;
      if (inBin && bin) {
        if (off < 0 || len < 0 || off + len > bin.length) bad("The file is damaged (a texture runs past the end of the file).");
        head = bin.subarray(off, off + Math.min(len, 65536));
      }
    }
    const size = head ? imageSize(head) : null;
    if (!size) {
      unmeasured++;
      continue;
    }
    const side = Math.max(size.w, size.h);
    if (side > L.maxTextureSize) bad(`A texture is ${size.w} × ${size.h} pixels. The limit is ${L.maxTextureSize} on a side. Make it smaller and export again.`);
    maxTexture = Math.max(maxTexture, side);
  }

  // buffer views must lie inside their buffer (for the binary part, which we can measure)
  for (const v of views) {
    const off = typeof v.byteOffset === "number" ? v.byteOffset : 0;
    const len = v.byteLength;
    if (typeof len !== "number" || len < 0 || off < 0) bad("The file is damaged (a block of data has no valid size).");
    if ((v.buffer ?? 0) === 0 && container === "glb" && bin && off + (len as number) > bin.length) {
      bad("The file is cut short: part of its data is missing.");
    }
  }

  // geometry budgets
  const accessors = list(g.accessors, "accessors");
  const meshes = list(g.meshes, "meshes");
  const nodes = list(g.nodes, "nodes");
  if (nodes.length > L.maxNodes) bad(`The model has ${nodes.length} objects in it. The limit is ${L.maxNodes}.`);
  const count = (i: unknown): number => {
    const a = accessors[index(i, accessors.length, "block of geometry")];
    const c = a.count;
    if (typeof c !== "number" || !Number.isInteger(c) || c < 0) bad("The file is damaged (a block of geometry has no valid size).");
    for (const k of ["min", "max"] as const) {
      const m = a[k];
      if (m !== undefined && (!Array.isArray(m) || !m.every((x) => typeof x === "number" && Number.isFinite(x)))) {
        bad("The file is damaged (its geometry has sizes that are not numbers).");
      }
    }
    return c as number;
  };
  const perMesh = meshes.map((m) => {
    let tris = 0;
    const prims = list(m.primitives, "mesh parts");
    for (const p of prims) {
      const attrs = isObj(p.attributes) ? p.attributes : bad("The file is damaged (a mesh has no geometry).");
      if (attrs.POSITION === undefined) continue; // draws nothing
      const n = p.indices !== undefined ? count(p.indices) : count(attrs.POSITION);
      count(attrs.POSITION);
      const mode = p.mode === undefined ? 4 : p.mode;
      if (mode === 4) tris += Math.floor(n / 3);
      else if (mode === 5 || mode === 6) tris += Math.max(0, n - 2);
    }
    return { tris, parts: prims.length };
  });
  let triangles = 0;
  let parts = 0;
  for (const n of nodes) {
    if (n.mesh === undefined) continue;
    const m = perMesh[index(n.mesh, meshes.length, "mesh")];
    triangles += m.tris;
    parts += m.parts;
  }
  if (parts === 0 || triangles === 0) bad("The file has no 3D surfaces in it to show.");
  if (triangles > L.maxTriangles) {
    bad(`The model has ${triangles.toLocaleString("en-GB")} triangles. The limit is ${L.maxTriangles.toLocaleString("en-GB")}. Reduce it in your 3D program (in Blender: the Decimate modifier) and export again.`);
  }
  if (parts > L.maxParts) bad(`The model is made of ${parts} separate parts. The limit is ${L.maxParts}. Join the parts that share a material and export again.`);

  const notes: string[] = [];
  if (maxTexture > L.textureSize) notes.push(`Textures larger than ${L.textureSize} pixels were reduced to ${L.textureSize}.`);
  if (unmeasured > 0) notes.push("Some textures could not be measured before loading; any that are too large are reduced.");
  const animations = list(g.animations, "animations").length;
  if (animations > 0 || list(g.skins, "skins").length > 0) notes.push("Animations in the file are not played.");
  if (list(g.cameras, "cameras").length > 0 || (isObj(g.extensions) && g.extensions.KHR_lights_punctual !== undefined)) {
    notes.push("Cameras and lights in the file are ignored; the studio's own are used.");
  }
  return { ok: true, container, notes, stats: { bytes, triangles, parts, nodes: nodes.length, images: images.length, maxTexture, animations } };
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return bad("The file is damaged (its scene description is not readable).");
  }
}
