/** Picture products (Phase 3, PRD-005, ADR-006): pixel tools, silhouette analysis, meshes, file checks, export zip, the document. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { defaultDoc, parseDoc, reduce, validateDoc, type Command } from "../../doc";
import { SHOTS } from "../../shots";
import { frameOf, POSE_LIMITS, productOf, shotPose, type PictureRef } from "../catalog";
import { checkPicture, crc32, makeZip, pictureName, PICTURE_LIMITS, sniff, workSize } from "./files";
import { cardOutline, PROFILE_MAX_POINTS, revolveMesh, revolveProfile } from "./meshes";
import { applyMask, bleed, brushStroke, components, DEFAULT_TOLERANCE, floodRemove, fullMask, hasCutout, iou, maskFromAlpha, removeBackground, type Raster } from "./raster";
import { analyse, RULE } from "./silhouette";
import { decodePng } from "./testset/decodePng";

const DIR = path.join(process.cwd(), "src/studio/products/picture/testset");
const manifest = JSON.parse(readFileSync(path.join(DIR, "manifest.json"), "utf8")) as Record<string, { file: string; expected: "card" | "revolve"; note: string }[]>;
const load = (set: string, file: string) => decodePng(path.join(DIR, set, file));

/** A synthetic picture: `inside(x, y)` is kept, with a colour; the rest transparent. */
function synth(w: number, h: number, inside: (x: number, y: number) => boolean, colour: (x: number, y: number) => [number, number, number] = () => [180, 120, 60]): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x + 0.5, y + 0.5)) continue;
      const [r, g, b] = colour(x, y);
      data.set([r, g, b, 255], (y * w + x) * 4);
    }
  }
  return { width: w, height: h, data };
}
/** The same picture on an opaque background. */
function onBackground(img: Raster, bg: (x: number, y: number) => [number, number, number]): Raster {
  const data = new Uint8ClampedArray(img.data.length);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * 4, a = img.data[i + 3] / 255, [r, g, b] = bg(x, y);
      data.set([img.data[i] * a + r * (1 - a), img.data[i + 1] * a + g * (1 - a), img.data[i + 2] * a + b * (1 - a), 255], i);
    }
  }
  return { width: img.width, height: img.height, data };
}
const count = (m: Uint8Array) => m.reduce((n, v) => n + v, 0);

describe("pixel tools", () => {
  it("uses a picture's own transparency only when it is a real cut-out", () => {
    const jar = load("set", "04-jar.png");
    assert.equal(hasCutout(jar), true);
    assert.equal(hasCutout(onBackground(jar, () => [40, 140, 140])), false, "fully opaque");
    const almost = synth(100, 100, () => true);
    almost.data[3] = 0;
    assert.equal(hasCutout(almost), false, "a single transparent pixel is not a cut-out");
  });
  it("click to remove: takes the connected area of the clicked colour, within the tolerance", () => {
    const img = synth(60, 40, (x) => x < 30, () => [200, 50, 50]);
    for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] === 0) img.data.set([20, 200, 20, 255], i);
    const m = fullMask(img);
    assert.equal(floodRemove(img, m, 50, 20, 10), 30 * 40, "the green half only");
    assert.equal(count(m), 30 * 40);
    assert.equal(floodRemove(img, m, 50, 20, 10), 0, "nothing left to remove there");
    assert.equal(floodRemove(img, m, -5, 3, 10), 0, "outside the picture: nothing");
    // a colour 40 levels away needs a tolerance of 25 or more (40 / 1.6)
    const near = synth(20, 1, () => true, (x) => (x < 10 ? [100, 100, 100] : [140, 100, 100]));
    assert.equal(floodRemove(near, fullMask(near), 0, 0, 20), 10);
    assert.equal(floodRemove(near, fullMask(near), 0, 0, 30), 20);
  });
  const removed = (file: string, bg: [number, number, number], tol = DEFAULT_TOLERANCE) => {
    const cut = load("set", file);
    const flat = onBackground(cut, () => bg);
    const m = fullMask(flat);
    removeBackground(flat, m, tol);
    return iou(m, maskFromAlpha(cut));
  };
  const nine = ["01-bottle.png", "04-jar.png", "05-can.png", "06-candle.png", "08-goblet.png", "12-cup.png", "14-ticket.png", "17-badge.png", "21-watch.png"];
  it("remove background on a coloured or grey background: IoU with the true cut-out ≥ 0.97 for every picture", () => {
    for (const bg of [[40, 140, 140], [128, 128, 128]] as [number, number, number][]) {
      for (const f of nine) assert.ok(removed(f, bg) >= 0.97, `${f} on ${bg}: ${removed(f, bg).toFixed(3)}`);
    }
  });
  it("remove background on near-white: ≥ 0.97 except a white cup on white, which needs the brush (a known limit)", () => {
    const white: [number, number, number] = [235, 235, 232];
    for (const f of nine.filter((f) => f !== "12-cup.png")) assert.ok(removed(f, white) >= 0.97, `${f}: ${removed(f, white).toFixed(3)}`);
    assert.ok(removed("12-cup.png", white) < 0.9, "if this passes, the limit is gone: update ADR-006");
    // and why the default tolerance is low: at 20 a cream label and a white candle are eaten
    assert.ok(removed("06-candle.png", white, 20) < 0.7);
  });
  it("remove background leaves alone a product that touches the edge and is not the background colour", () => {
    const img = synth(50, 50, (x) => x < 25, () => [10, 10, 200]);
    for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] === 0) img.data.set([250, 250, 250, 255], i);
    const m = fullMask(img);
    removeBackground(img, m, 20);
    assert.equal(count(m), 25 * 50);
  });
  it("brush erases and restores a disc, clipped to the picture", () => {
    const m = new Uint8Array(20 * 20).fill(1);
    brushStroke(m, 20, 20, 10, 10, 10, 10, 3, 0);
    assert.ok(count(m) < 400 && count(m) > 400 - 40);
    brushStroke(m, 20, 20, 10, 10, 10, 10, 3, 1);
    assert.equal(count(m), 400);
    brushStroke(m, 20, 20, -5, -5, 25, 25, 1, 0);
    assert.equal(m[0], 0);
    assert.equal(m[399], 0, "a stroke across the whole picture reaches both corners");
  });
  it("the cut-out keeps colour and soft edges, and only removes what the mask removes", () => {
    const img = synth(10, 10, () => true);
    img.data[3] = 120; // a soft edge pixel
    const m = fullMask(img);
    m[5] = 0;
    const out = applyMask(img, m);
    assert.equal(out.data[3], 120);
    assert.equal(out.data[5 * 4 + 3], 0);
    assert.equal(out.data[5 * 4], img.data[5 * 4], "colour kept, only alpha changes");
  });
  it("separate parts are counted, largest first", () => {
    const m = new Uint8Array(10 * 3);
    m.set([1, 1, 0, 1, 1, 1, 1, 0, 0, 1]);
    const { sizes } = components(m, 10, 3);
    assert.deepEqual(sizes, [0, 4, 2, 1]);
  });
  it("bleeds kept colours into removed pixels so the edges have no fringe", () => {
    const img = synth(6, 1, (x) => x < 3, () => [200, 100, 50]);
    const out = bleed(img, maskFromAlpha(img), 2);
    assert.deepEqual([...out.data.subarray(12, 15)], [200, 100, 50]);
    assert.equal(out.data[15], 0, "alpha unchanged");
    assert.deepEqual([...out.data.subarray(20, 23)], [0, 0, 0], "only as far as asked");
  });
});

describe("silhouette analysis", () => {
  const cyl = (w: number, h: number, elevSag = 0.18) =>
    synth(w, h, (x, y) => {
      const cx = w / 2, hw = w * 0.3, top = h * 0.1, base = h * 0.85;
      if (Math.abs(x - cx) > hw || y < top) return false;
      const u = (x - cx) / hw;
      return y < base + elevSag * hw * Math.sqrt(1 - u * u); // the near edge of a round base
    }, (x) => {
      const u = (x - w / 2) / (w * 0.3);
      const v = 60 + 160 * Math.sqrt(Math.max(0, 1 - u * u));
      return [v, v * 0.8, v * 0.6];
    });
  it("a shaded cylinder with a curved base: Revolve, with the axis in the middle and no lean", () => {
    const s = analyse(cyl(200, 300), maskFromAlpha(cyl(200, 300)));
    assert.equal(s.suggestion, "revolve", s.reasons.join(" "));
    assert.ok(Math.abs(s.axisX - 100) < 0.6);
    assert.ok(Math.abs(s.tiltDeg) < 0.2);
    assert.ok(s.symmetry > 0.99 && s.solidity > 0.99 && s.holes === 0 && s.parts === 1);
    assert.ok(s.baseCurve > RULE.baseFlat, `base curve ${s.baseCurve}`); // 0.18 at the centre minus 0.18 × 0.6 at 80% of the width
  });
  it("a flat rectangle facing the camera stands on a straight edge: Card", () => {
    const r = synth(200, 300, (x, y) => x > 50 && x < 150 && y > 30 && y < 270);
    const s = analyse(r, maskFromAlpha(r));
    assert.equal(s.suggestion, "card");
    assert.ok(s.baseCurve < RULE.baseFlat);
    assert.match(s.reasons[0], /straight edge/);
  });
  it("holes, several parts, a lean and an asymmetric outline each give Card, with the reason", () => {
    const ring = synth(200, 200, (x, y) => { const d = Math.hypot(x - 100, y - 100); return d < 80 && d > 50; });
    assert.match(analyse(ring, maskFromAlpha(ring)).reasons.join(" "), /holes/);
    const two = synth(300, 200, (x, y) => Math.hypot(x - 80, y - 100) < 50 || Math.hypot(x - 220, y - 100) < 50);
    assert.match(analyse(two, maskFromAlpha(two)).reasons.join(" "), /2 separate pieces/);
    const lean = synth(300, 300, (x, y) => Math.abs(x - 150 - (y - 150) * 0.25) < 40 && y > 30 && y < 270);
    const sl = analyse(lean, maskFromAlpha(lean));
    assert.ok(Math.abs(sl.tiltDeg) > 10);
    assert.match(sl.reasons.join(" "), /leans/);
    const blob = synth(200, 200, (x, y) => (x < 100 ? Math.hypot(x - 100, y - 100) < 80 : Math.abs(x - 100) < 30 && Math.abs(y - 100) < 70));
    assert.match(analyse(blob, maskFromAlpha(blob)).reasons.join(" "), /left and the right/);
  });
  it("too little left: Card, and says so", () => {
    const dot = synth(100, 100, (x, y) => Math.hypot(x - 50, y - 50) < 5);
    const s = analyse(dot, maskFromAlpha(dot));
    assert.equal(s.ok, false);
    assert.match(s.reasons[0], /Too little/);
  });
  it("is deterministic", () => {
    const img = load("set", "07-vase.png");
    const a = analyse(img, maskFromAlpha(img)), b = analyse(img, maskFromAlpha(img));
    assert.deepEqual({ ...a, profile: [...a.profile] }, { ...b, profile: [...b.profile] });
  });
});

describe("meshes", () => {
  const img = load("set", "04-jar.png");
  const s = analyse(img, maskFromAlpha(img));
  it("the revolve profile runs from the base centre to the top centre in at most 80 points", () => {
    const p = revolveProfile(s);
    assert.ok(p.length >= 4 && p.length <= PROFILE_MAX_POINTS, `${p.length} points`);
    assert.deepEqual(p[0], [0, 0]);
    assert.deepEqual(p[p.length - 1], [0, 1]);
    for (let i = 1; i < p.length; i++) assert.ok(p[i][1] >= p[i - 1][1] - 1e-9, "rises");
    const widest = Math.max(...p.map(([r]) => r));
    assert.ok(Math.abs(widest * 2 - s.aspect) < 0.03, `width ${widest * 2} vs outline ${s.aspect}`);
  });
  it("the revolve mesh is valid, front first, and maps back into the picture", () => {
    const m = revolveMesh(revolveProfile(s), s, 48);
    assert.ok(m.positions.every(Number.isFinite));
    assert.ok(Math.max(...m.indices) < m.positions.length / 3);
    assert.equal(m.frontCount + m.backCount, m.indices.length);
    assert.equal(m.frontCount, m.backCount);
    for (let i = 0; i < m.uvs.length; i++) assert.ok(m.uvs[i] >= -0.01 && m.uvs[i] <= 1.01);
    // the front's centre column maps to the middle of the object in the picture
    const n = revolveProfile(s).length;
    const mid = 24 * n; // segment 24 of 48 is the front (phi = 2 pi)
    assert.ok(Math.abs(m.positions[mid * 3 + 2] - 0) < 1e-6 || m.positions[mid * 3 + 2] >= 0);
    assert.ok(Math.abs(m.uvs[(mid + Math.floor(n / 2)) * 2] - s.axisX / s.width) < 0.01);
  });
  it("the card outline traces the shape and its holes, and its area matches the mask's", () => {
    const sq = synth(100, 100, (x, y) => x > 10 && x < 90 && y > 10 && y < 90 && !(x > 40 && x < 60 && y > 40 && y < 60));
    const ss = analyse(sq, maskFromAlpha(sq));
    const o = cardOutline(maskFromAlpha(sq), ss);
    assert.equal(o.shapes.length, 1);
    assert.equal(o.shapes[0].holes.length, 1);
    const area = (p: [number, number][]) => Math.abs(p.reduce((a, [x1, y1], i) => { const [x2, y2] = p[(i + 1) % p.length]; return a + x1 * y2 - x2 * y1; }, 0) / 2);
    const H = ss.bbox.y1 - ss.bbox.y0 + 1;
    const traced = (area(o.shapes[0].outer) - area(o.shapes[0].holes[0])) * H * H;
    assert.ok(Math.abs(traced - ss.area) / ss.area < 0.03, `${traced} vs ${ss.area}`);
    assert.ok(Math.abs(o.width - 1) < 0.02);
  });
  it("traces every test picture into something to extrude, within the point budget", () => {
    for (const e of manifest.set) {
      const im = load("set", e.file);
      const m = maskFromAlpha(im);
      const o = cardOutline(m, analyse(im, m));
      assert.ok(o.shapes.length >= 1, e.file);
      const pts = o.shapes.reduce((n, sh) => n + sh.outer.length + sh.holes.reduce((k, h) => k + h.length, 0), 0);
      assert.ok(pts <= 1200, `${e.file}: ${pts} points`);
      for (const sh of o.shapes) for (const [x, y] of sh.outer) assert.ok(Number.isFinite(x) && y >= -0.01 && y <= 1.01, e.file);
    }
    const ban = load("set", "24-banana.png");
    const bs = analyse(ban, maskFromAlpha(ban));
    assert.ok(bs.cardBox.y0 < bs.bbox.y0, "the banana's separate tip is inside the card's box");
    assert.equal(cardOutline(maskFromAlpha(ban), bs).shapes.length, 2, "and the card keeps it");
    const ring = load("set", "22-ring.png");
    assert.ok(cardOutline(maskFromAlpha(ring), analyse(ring, maskFromAlpha(ring))).shapes[0].holes.length >= 1, "the ring keeps its hole");
  });
});

describe("picture files", () => {
  const png = (w: number, h: number) => {
    const b = new Uint8Array(33);
    const d = new DataView(b.buffer);
    d.setUint32(0, 0x89504e47);
    d.setUint32(4, 0x0d0a1a0a);
    d.setUint32(8, 13);
    d.setUint32(12, 0x49484452);
    d.setUint32(16, w);
    d.setUint32(20, h);
    return b;
  };
  const enc = (s: string) => new TextEncoder().encode(s);
  it("accepts PNG, JPEG and WebP within the limits", () => {
    assert.deepEqual(checkPicture(png(800, 600), 1000), { ok: true, format: "png", width: 800, height: 600 });
    assert.equal(sniff(readFileSync(path.join(DIR, "set", "01-bottle.png"))), "png");
  });
  it("refuses empty, oversized, huge, tiny, damaged and other kinds of file with a plain message", () => {
    const no = (r: ReturnType<typeof checkPicture>, re: RegExp) => {
      assert.equal(r.ok, false);
      assert.match(!r.ok ? r.error : "", re);
    };
    no(checkPicture(png(800, 600), 0), /empty/);
    no(checkPicture(png(800, 600), PICTURE_LIMITS.maxBytes + 1), /limit is 25\.0 MB/);
    no(checkPicture(png(20000, 100), 1000), /too large to open/);
    no(checkPicture(png(8000, 8000), 1000), /too large to open/);
    no(checkPicture(png(10, 10), 1000), /too small/);
    no(checkPicture(png(800, 600).subarray(0, 12), 1000), /damaged/);
    no(checkPicture(enc("GIF89a......"), 1000), /GIF pictures are not supported/);
    no(checkPicture(enc("<?xml version='1.0'?><svg xmlns='x'/>"), 1000), /SVG pictures are not supported/);
    no(checkPicture(enc("hello, world"), 1000), /not a PNG, JPEG or WebP/);
    no(checkPicture(enc("glTF...."), 1000), /not a PNG/);
  });
  it("works at most 1536 pixels on the longer side", () => {
    assert.deepEqual(workSize(4000, 3000), { width: 1536, height: 1152 });
    assert.deepEqual(workSize(600, 800), { width: 600, height: 800 });
  });
  it("names a product from its file name", () => {
    assert.equal(pictureName("my-jar.final.PNG"), "my-jar.final");
    assert.equal(pictureName(".png"), "My product");
    assert.equal(pictureName("x".repeat(200) + ".png").length, 80);
  });
  it("exports a valid zip: every entry's CRC and offsets check out", () => {
    const files = [{ name: "product.json", data: enc('{"a":1}') }, { name: "cutout.png", data: new Uint8Array([1, 2, 3, 4, 5]) }];
    const z = makeZip(files, new Date(2026, 10, 28, 12, 30, 10));
    const d = new DataView(z.buffer);
    const end = z.length - 22;
    assert.equal(d.getUint32(end, true), 0x06054b50);
    assert.equal(d.getUint16(end + 10, true), 2);
    let cd = d.getUint32(end + 16, true);
    for (const f of files) {
      assert.equal(d.getUint32(cd, true), 0x02014b50);
      const off = d.getUint32(cd + 42, true), size = d.getUint32(cd + 20, true), nameLen = d.getUint16(cd + 28, true);
      assert.equal(new TextDecoder().decode(z.subarray(cd + 46, cd + 46 + nameLen)), f.name);
      assert.equal(d.getUint32(off, true), 0x04034b50);
      const data = z.subarray(off + 30 + nameLen, off + 30 + nameLen + size);
      assert.deepEqual([...data], [...f.data]);
      assert.equal(d.getUint32(cd + 16, true), crc32(f.data));
      cd += 46 + nameLen;
    }
    assert.equal(crc32(enc("123456789")), 0xcbf43926, "the standard CRC-32 check value");
  });
});

describe("document: picture products", () => {
  const ref: PictureRef = { key: "00112233aabbccdd", name: "my jar", rung: "revolve", suggested: "revolve", heightCm: 9, aspect: 0.77, cardAspect: 0.77, material: "plastic", thicknessMm: 2, wrap: true, reliefDepth: 0.35 };
  const run = (cmds: Command[]) => cmds.reduce(reduce, defaultDoc());
  const valid = (d: ReturnType<typeof defaultDoc>) => {
    const r = parseDoc(JSON.stringify(d));
    assert.ok(r.ok, !r.ok ? r.error : "");
    assert.deepEqual(r.ok && r.doc, d);
  };
  it("a picture product goes on the turntable, framed, and survives a save and load", () => {
    const d = run([{ type: "setPicture", ref }]);
    assert.equal(d.subject.id, "picture");
    assert.deepEqual(d.subject.picture, ref);
    assert.equal(d.camera.shot, "hero");
    const p = productOf(d.subject);
    assert.equal(p.rung, "revolve");
    assert.equal(p.geometry, "picture");
    assert.deepEqual(p.materials, ["plastic"]);
    valid(d);
  });
  it("settings change through commands, clamped, and a card is framed as flat", () => {
    let d = run([{ type: "setPicture", ref }, { type: "setPictureOptions", patch: { rung: "card", material: "paper", thicknessMm: 999, heightCm: 999, wrap: false } }]);
    assert.equal(d.subject.picture!.rung, "card");
    assert.equal(d.subject.picture!.thicknessMm, 40);
    assert.ok(d.subject.picture!.heightCm * 0.77 <= 13 + 1e-9, "fits the turntable");
    assert.equal(productOf(d.subject).category, "flat");
    valid(d);
    d = reduce(d, { type: "setPictureOptions", patch: { material: "plutonium" as never } });
    assert.equal(d.subject.picture!.material, "paper", "an unknown material is ignored");
  });
  it("cannot be selected before there is one, and a bad reference is refused", () => {
    assert.equal(run([{ type: "setProduct", id: "picture" }]).subject.id, "bottle");
    assert.equal(run([{ type: "setPicture", ref: { ...ref, key: "../x" } }]).subject.id, "bottle");
    assert.equal(run([{ type: "setPicture", ref: { ...ref, rung: "sculpture" as never } }]).subject.id, "bottle");
    assert.equal(run([{ type: "setPicture", ref: { ...ref, suggested: "relief" as never } }]).subject.id, "bottle", "Relief is never a suggestion");
  });
  it("Relief is a choice: it is accepted, its depth strength is clamped, and an older document gets the default", () => {
    let d = run([{ type: "setPicture", ref: { ...ref, rung: "relief", reliefDepth: 0.6 } }]);
    assert.equal(d.subject.picture!.rung, "relief");
    assert.equal(d.subject.picture!.reliefDepth, 0.6);
    valid(d);
    d = reduce(d, { type: "setPictureOptions", patch: { reliefDepth: 7 } });
    assert.equal(d.subject.picture!.reliefDepth, 1);
    d = reduce(d, { type: "setPictureOptions", patch: { reliefDepth: -2 } });
    assert.equal(d.subject.picture!.reliefDepth, 0);
    d = reduce(d, { type: "setPictureOptions", patch: { reliefDepth: NaN } });
    assert.equal(d.subject.picture!.reliefDepth, 0, "a bad number is ignored");
    const old = JSON.parse(JSON.stringify(run([{ type: "setPicture", ref: { ...ref, rung: "relief" } }])));
    delete old.subject.picture.reliefDepth;
    const r = validateDoc(old);
    assert.ok(r.ok, !r.ok ? r.error : "");
    assert.equal(r.ok && r.doc.subject.picture!.reliefDepth, 0.35);
    old.subject.picture.reliefDepth = "deep";
    assert.equal(validateDoc(old).ok, false);
  });
  it("a relief is framed like a card: flat, as wide as it is, with the camera on its face", () => {
    const d = run([{ type: "setPicture", ref: { ...ref, rung: "relief", aspect: 0.5, cardAspect: 1.2 } }]);
    const p = productOf(d.subject);
    assert.equal(p.rung, "relief");
    assert.equal(p.category, "flat");
    assert.ok(Math.abs(p.collision.radiusCm - (ref.heightCm * 1.2) / 2) < 1e-9);
  });
  it("every shot stays within the camera's limits for every rung", () => {
    for (const rung of ["card", "revolve", "relief"] as const) {
      for (const aspect of [0.2, 0.77, 2]) {
        const d = run([{ type: "setPicture", ref: { ...ref, rung, aspect, cardAspect: aspect } }]);
        for (const s of SHOTS) {
          const p = shotPose(s, frameOf(productOf(d.subject)));
          for (const k of Object.keys(POSE_LIMITS) as (keyof typeof POSE_LIMITS)[]) assert.ok(p[k] >= POSE_LIMITS[k][0] && p[k] <= POSE_LIMITS[k][1], `${rung}/${aspect}/${s.key}/${k}`);
        }
      }
    }
  });
  it("validation names a bad picture field; a version 2 setup is upgraded", () => {
    const d = JSON.parse(JSON.stringify(run([{ type: "setPicture", ref }])));
    d.subject.picture.material = "wood";
    const r = validateDoc(d);
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : "", /subject\.picture\.material/);
    const v2 = JSON.parse(JSON.stringify(defaultDoc()));
    v2.v = 2;
    delete v2.subject.picture;
    const up = validateDoc(v2);
    assert.ok(up.ok, !up.ok ? up.error : "");
    assert.deepEqual(up.ok && up.doc, defaultDoc());
  });
});

describe("classification of the test set (ADR-006 §10)", () => {
  const score = (set: string) => {
    const misses: string[] = [];
    for (const e of manifest[set]) {
      const im = load(set, e.file);
      const s = analyse(im, maskFromAlpha(im));
      if (s.suggestion !== e.expected) misses.push(`${e.file} (expected ${e.expected}, got ${s.suggestion})`);
    }
    return { n: manifest[set].length, right: manifest[set].length - misses.length, misses };
  };
  it("the test set: at least 90% to the expected rung; misses listed", () => {
    const r = score("set");
    console.log(`test set: ${r.right}/${r.n} (${((r.right / r.n) * 100).toFixed(1)}%). Misses: ${r.misses.join("; ") || "none"}`);
    assert.ok(r.n >= 20);
    assert.ok(r.right / r.n >= 0.9, r.misses.join("; "));
  });
  it("the hold-out sets: no worse than when the rule was frozen (15/16 and 16/18)", () => {
    const h = score("holdout"), f = score("fresh");
    console.log(`hold-out (seen while tuning): ${h.right}/${h.n}. Misses: ${h.misses.join("; ") || "none"}`);
    console.log(`fresh hold-out (captured after the rule was frozen): ${f.right}/${f.n}. Misses: ${f.misses.join("; ") || "none"}`);
    assert.ok(h.right >= 15, h.misses.join("; "));
    assert.ok(f.right >= 16, f.misses.join("; "));
  });
});
