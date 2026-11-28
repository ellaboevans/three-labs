/** Import validation tests (ADR-006 §8, RULES 28): hand-made good and bad files. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { imageSize, IMPORT_LIMITS, inspectGlb, type GlbReport } from "./glbValidate";

type Json = Record<string, unknown>;

/** A scene with one triangle whose data sits in the binary part. */
function triangleJson(extra: Json = {}): Json {
  return {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    buffers: [{ byteLength: 36 }],
    ...extra,
  };
}
const triangleBin = () => new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);

/** Packs JSON and binary into a .glb. The options break it in specific ways. */
function glb(json: unknown, bin: Uint8Array | null = triangleBin(), o: { magic?: number; version?: number; declared?: number; jsonType?: number; rawJson?: string } = {}): ArrayBuffer {
  const text = o.rawJson ?? JSON.stringify(json);
  const j = new TextEncoder().encode(text + " ".repeat((4 - (new TextEncoder().encode(text).length % 4)) % 4));
  const b = bin ? new Uint8Array(Math.ceil(bin.length / 4) * 4) : null;
  if (b && bin) b.set(bin);
  const total = 12 + 8 + j.length + (b ? 8 + b.length : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, o.magic ?? 0x46546c67, true);
  dv.setUint32(4, o.version ?? 2, true);
  dv.setUint32(8, o.declared ?? total, true);
  dv.setUint32(12, j.length, true);
  dv.setUint32(16, o.jsonType ?? 0x4e4f534a, true);
  out.set(j, 20);
  if (b) {
    dv.setUint32(20 + j.length, b.length, true);
    dv.setUint32(24 + j.length, 0x004e4942, true);
    out.set(b, 28 + j.length);
  }
  return out.buffer;
}
const text = (json: unknown) => new TextEncoder().encode(JSON.stringify(json)).buffer as ArrayBuffer;
const rejects = (r: GlbReport, match: RegExp) => {
  assert.equal(r.ok, false, "should be refused");
  assert.match(!r.ok ? r.error : "", match);
};
const png = (w: number, h: number) => {
  const b = new Uint8Array(33);
  const dv = new DataView(b.buffer);
  dv.setUint32(0, 0x89504e47);
  dv.setUint32(4, 0x0d0a1a0a);
  dv.setUint32(8, 13);
  dv.setUint32(12, 0x49484452);
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  return b;
};
/** A triangle plus one embedded PNG header of the given size. */
function withImage(w: number, h: number) {
  const img = png(w, h);
  const bin = new Uint8Array(36 + img.length);
  bin.set(triangleBin());
  bin.set(img, 36);
  const json = triangleJson({
    images: [{ bufferView: 1, mimeType: "image/png" }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: img.length }],
    buffers: [{ byteLength: bin.length }],
  });
  return glb(json, bin);
}

describe("import validation: what is accepted", () => {
  it("a minimal valid .glb, with its numbers reported", () => {
    const r = inspectGlb(glb(triangleJson()));
    assert.ok(r.ok, !r.ok ? r.error : "");
    assert.deepEqual(r.ok && r.stats, { bytes: r.ok ? r.stats.bytes : 0, triangles: 1, parts: 1, nodes: 1, images: 0, maxTexture: 0, animations: 0 });
    assert.equal(r.ok && r.container, "glb");
    assert.deepEqual(r.ok && r.notes, []);
  });
  it("a .gltf whose data is embedded", () => {
    const b64 = Buffer.from(triangleBin()).toString("base64");
    const r = inspectGlb(text(triangleJson({ buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${b64}` }] })), "model.gltf");
    assert.ok(r.ok, !r.ok ? r.error : "");
    assert.equal(r.ok && r.container, "gltf");
  });
  it("counts triangles per use of a mesh, for indexed geometry, strips and fans", () => {
    const json = triangleJson({
      nodes: [{ mesh: 0 }, { mesh: 0 }, { mesh: 1 }, {}],
      meshes: [
        { primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] },
        { primitives: [{ attributes: { POSITION: 0 }, mode: 5 }, { attributes: { POSITION: 0 }, mode: 1 }] },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
        { bufferView: 0, componentType: 5123, count: 12, type: "SCALAR" },
      ],
    });
    const r = inspectGlb(glb(json));
    assert.ok(r.ok, !r.ok ? r.error : "");
    // two uses of a 4-triangle mesh, plus a 3-vertex strip (1 triangle); lines draw no triangles
    assert.equal(r.ok && r.stats.triangles, 9);
    assert.equal(r.ok && r.stats.parts, 4);
  });
  it("a texture within the limit; a large one is accepted with a note that it is reduced", () => {
    const ok = inspectGlb(withImage(1024, 512));
    assert.ok(ok.ok, !ok.ok ? ok.error : "");
    assert.equal(ok.ok && ok.stats.maxTexture, 1024);
    assert.deepEqual(ok.ok && ok.notes, []);
    const big = inspectGlb(withImage(4096, 4096));
    assert.ok(big.ok);
    assert.match(big.ok ? big.notes.join(" ") : "", /reduced to 2048/);
  });
  it("notes animations, cameras and lights rather than refusing them", () => {
    const r = inspectGlb(glb(triangleJson({ animations: [{}], cameras: [{}] })));
    assert.ok(r.ok);
    assert.match(r.ok ? r.notes.join(" ") : "", /Animations in the file are not played/);
    assert.match(r.ok ? r.notes.join(" ") : "", /Cameras and lights in the file are ignored/);
  });
  it("optional features it does not know are fine; meshopt compression is supported", () => {
    assert.ok(inspectGlb(glb(triangleJson({ extensionsUsed: ["VENDOR_whatever"] }))).ok);
    assert.ok(inspectGlb(glb(triangleJson({ extensionsRequired: ["EXT_meshopt_compression"] }))).ok);
  });
});

describe("import validation: what is refused, in plain words", () => {
  it("oversized files", () => {
    rejects(inspectGlb(new ArrayBuffer(IMPORT_LIMITS.maxBytes + 1)), /limit is 25 MB/);
  });
  it("empty and truncated files", () => {
    rejects(inspectGlb(new ArrayBuffer(0)), /empty or cut short/);
    rejects(inspectGlb(new ArrayBuffer(8)), /empty or cut short/);
    const whole = glb(triangleJson());
    rejects(inspectGlb(whole.slice(0, whole.byteLength - 20)), /cut short/);
    rejects(inspectGlb(whole.slice(0, 40)), /cut short/);
    rejects(inspectGlb(whole.slice(0, 14)), /cut short/);
  });
  it("things that are not glTF at all", () => {
    rejects(inspectGlb(new TextEncoder().encode("PK\u0003\u0004 this is a zip, honest").buffer as ArrayBuffer, "holiday.zip"), /not a \.glb or \.gltf/);
    rejects(inspectGlb(new TextEncoder().encode("<html><body>hello</body></html>").buffer as ArrayBuffer, "model.glb"), /damaged/);
    rejects(inspectGlb(new Uint8Array(4096).fill(0xab).buffer, "noise.glb"), /damaged/);
  });
  it("wrong versions", () => {
    rejects(inspectGlb(glb(triangleJson(), triangleBin(), { version: 1 })), /version 1/);
    rejects(inspectGlb(glb(triangleJson({ asset: { version: "1.0" } }))), /version 2/);
    rejects(inspectGlb(glb({ ...triangleJson(), asset: undefined })), /damaged/);
  });
  it("malformed containers and scene descriptions", () => {
    rejects(inspectGlb(glb(null, triangleBin(), { rawJson: "{ this is not json" })), /damaged/);
    rejects(inspectGlb(glb(null, triangleBin(), { rawJson: "[1,2,3]" })), /damaged/);
    rejects(inspectGlb(glb(triangleJson(), triangleBin(), { jsonType: 0x12345678 })), /damaged/);
    rejects(inspectGlb(glb(triangleJson({ meshes: "lots" }))), /damaged/);
    rejects(inspectGlb(glb(triangleJson({ nodes: [{ mesh: 7 }] }))), /damaged/);
    rejects(inspectGlb(glb(triangleJson({ meshes: [{ primitives: [{ attributes: { POSITION: 99 } }] }] }))), /damaged/);
    rejects(inspectGlb(glb(triangleJson({ accessors: [{ count: -5 }] }))), /damaged/);
    rejects(inspectGlb(glb(triangleJson({ accessors: [{ count: 3, min: [0, "NaN", 0] }] }))), /damaged/);
    rejects(inspectGlb(glb(triangleJson({ bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 99999 }] }))), /cut short/);
    rejects(inspectGlb(glb(triangleJson(), null)), /damaged/);
  });
  it("a scene description over its size cap", () => {
    const big = new Uint8Array(20 + IMPORT_LIMITS.maxJsonBytes + 8);
    const dv = new DataView(big.buffer);
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, big.length, true);
    dv.setUint32(12, IMPORT_LIMITS.maxJsonBytes + 4, true);
    dv.setUint32(16, 0x4e4f534a, true);
    rejects(inspectGlb(big.buffer), /scene description is .* limit is 4\.0 MB/);
  });
  it("files with nothing to show", () => {
    rejects(inspectGlb(glb(triangleJson({ nodes: [{}] }))), /no 3D surfaces/);
    rejects(inspectGlb(glb(triangleJson({ meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 0 }] }] }))), /no 3D surfaces/);
  });
  it("too many triangles, parts, objects or textures", () => {
    const heavy = triangleJson({ accessors: [{ bufferView: 0, componentType: 5126, count: (IMPORT_LIMITS.maxTriangles + 1) * 3, type: "VEC3" }] });
    rejects(inspectGlb(glb(heavy)), /200,001 triangles\. The limit is 200,000\. .*Decimate/);
    const many = triangleJson({ nodes: Array.from({ length: IMPORT_LIMITS.maxParts + 1 }, () => ({ mesh: 0 })) });
    rejects(inspectGlb(glb(many)), /49 separate parts\. The limit is 48/);
    rejects(inspectGlb(glb(triangleJson({ nodes: Array.from({ length: IMPORT_LIMITS.maxNodes + 1 }, () => ({})) }))), /objects in it/);
    rejects(inspectGlb(glb(triangleJson({ images: Array.from({ length: IMPORT_LIMITS.maxImages + 1 }, () => ({ bufferView: 0 })) }))), /25 textures\. The limit is 24/);
  });
  it("oversized textures, measured from the image header without decoding it", () => {
    rejects(inspectGlb(withImage(16384, 16384)), /16384 × 16384 pixels\. The limit is 8192/);
    rejects(inspectGlb(withImage(64, 9000)), /64 × 9000/);
  });
  it("anything that points outside the file: never loaded (RULES 28)", () => {
    rejects(inspectGlb(glb(triangleJson({ images: [{ uri: "https://example.com/track.png" }] }))), /separate files or on the internet/);
    rejects(inspectGlb(glb(triangleJson({ images: [{ uri: "texture.png" }] }))), /separate files or on the internet/);
    rejects(inspectGlb(glb(triangleJson({ images: [{ uri: "//evil.example/x.png" }] }))), /separate files or on the internet/);
    rejects(inspectGlb(glb(triangleJson({ buffers: [{ byteLength: 36 }, { byteLength: 4, uri: "http://example.com/a.bin" }] }))), /separate files/);
    rejects(inspectGlb(text(triangleJson({ buffers: [{ byteLength: 36, uri: "model.bin" }] })), "model.gltf"), /separate files/);
    rejects(inspectGlb(text(triangleJson({ buffers: [{ byteLength: 36, uri: "file:///etc/passwd" }] })), "model.gltf"), /separate files/);
  });
  it("features it cannot open, by name", () => {
    rejects(inspectGlb(glb(triangleJson({ extensionsRequired: ["KHR_draco_mesh_compression"] }))), /Draco/);
    rejects(inspectGlb(glb(triangleJson({ extensionsRequired: ["KHR_texture_basisu"] }))), /KTX2/);
    rejects(inspectGlb(glb(triangleJson({ extensionsRequired: ["VENDOR_secret_sauce"] }))), /does not support \(VENDOR_secret_sauce\)/);
  });
  it("never throws, whatever the bytes", () => {
    let seed = 12345;
    const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
    for (let n = 0; n < 300; n++) {
      const good = new Uint8Array(glb(triangleJson()));
      const cut = n % 3 === 0 ? Math.floor(rnd() * good.length) : good.length;
      const bytes = good.slice(0, cut);
      for (let k = 0; k < 1 + (n % 5); k++) if (bytes.length) bytes[Math.floor(rnd() * bytes.length)] = Math.floor(rnd() * 256);
      const r = inspectGlb(bytes.buffer);
      assert.equal(typeof r.ok, "boolean");
      if (!r.ok) assert.ok(r.error.length > 10 && !/undefined|\[object|TypeError/.test(r.error), r.error);
    }
  });
});

describe("image headers", () => {
  it("reads PNG, JPEG and WebP sizes", () => {
    assert.deepEqual(imageSize(png(640, 480)), { w: 640, h: 480 });
    // JPEG: SOI, an APP0 segment, then a baseline start-of-frame
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x01, 0x2c, 0x02, 0x58, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(imageSize(jpg), { w: 600, h: 300 });
    const webp = new Uint8Array(30);
    const dv = new DataView(webp.buffer);
    dv.setUint32(0, 0x52494646);
    dv.setUint32(8, 0x57454250);
    dv.setUint32(12, 0x56503858);
    webp[24] = 0xff;
    webp[25] = 0x03; // width - 1 = 1023
    webp[27] = 0xff;
    webp[28] = 0x01; // height - 1 = 511
    assert.deepEqual(imageSize(webp), { w: 1024, h: 512 });
  });
  it("returns null for anything else", () => {
    assert.equal(imageSize(new Uint8Array(0)), null);
    assert.equal(imageSize(new Uint8Array(64)), null);
    assert.equal(imageSize(new TextEncoder().encode("GIF89a not supported here........")), null);
  });
});
