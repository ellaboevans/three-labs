import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { packDepth, readDepth, sampleDepth, scoreDepth, storeDepth, toModelInput, DEPTH_SIZE, type DepthMap } from "./depthMap";
import { buildRelief, RELIEF_MAX_TRIANGLES, type ReliefInput, type ReliefMesh } from "./reliefMesh";
import { DEPTH_FILES, DEPTH_TOTAL_BYTES } from "./files";

/* ---- fixed inputs ---- */
const W = 200, H = 300;
function mask(shape: "rect" | "disc" | "ring"): Uint8Array {
  const m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - 100, dy = y - 150, r = Math.hypot(dx, dy);
      const on = shape === "rect" ? x >= 40 && x < 160 && y >= 30 && y < 270 : shape === "disc" ? r < 90 : r < 95 && r > 45;
      m[y * W + x] = on ? 1 : 0;
    }
  }
  return m;
}
const box = (m: Uint8Array) => {
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
};
/** A depth map that rises left to right, with a bump in the middle: fixed numbers, no randomness. */
function ramp(): DepthMap {
  const w = 64, h = 64, data = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = Math.round(65535 * Math.min(1, (x / (w - 1)) * 0.6 + 0.4 * Math.exp(-((x - 32) ** 2 + (y - 32) ** 2) / 200)));
  return { width: w, height: h, data };
}
const input = (shape: "rect" | "disc" | "ring", over: Partial<ReliefInput> = {}): ReliefInput => {
  const m = mask(shape);
  return { mask: m, width: W, height: H, box: box(m), depth: ramp(), strength: 0.5, baseThickness: 0.01, ...over };
};

/* ---- mesh checks ---- */
function welded(m: ReliefMesh) {
  const key = new Map<string, number>();
  const map = new Int32Array(m.positions.length / 3);
  for (let i = 0; i < map.length; i++) {
    const k = [0, 1, 2].map((a) => Math.round(m.positions[i * 3 + a] * 1e5)).join(",");
    if (!key.has(k)) key.set(k, key.size);
    map[i] = key.get(k)!;
  }
  return map;
}
function edgeCounts(m: ReliefMesh) {
  const w = welded(m), count = new Map<string, number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = w[m.indices[t + e]], b = w[m.indices[t + ((e + 1) % 3)]];
      const k = a < b ? `${a}:${b}` : `${b}:${a}`;
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  }
  return count;
}
/** Signed volume by the divergence theorem: positive when the triangles face outward. */
function volume(m: ReliefMesh): number {
  let v = 0;
  const P = (i: number) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = P(m.indices[t]), b = P(m.indices[t + 1]), c = P(m.indices[t + 2]);
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
}

describe("Relief mesh", () => {
  for (const shape of ["rect", "disc", "ring"] as const) {
    it(`${shape}: a closed surface (every edge shared by exactly two triangles) facing outward`, () => {
      const m = buildRelief(input(shape));
      assert.ok(m.triangles > 0);
      for (const [k, n] of edgeCounts(m)) assert.equal(n, 2, `edge ${k} is used ${n} times`);
      assert.ok(volume(m) > 0, "triangles face inward");
    });
  }

  it("stays within the triangle cap, and the cap makes the grid coarser, not the mesh bigger", () => {
    const fine = buildRelief(input("disc"));
    assert.ok(fine.triangles <= RELIEF_MAX_TRIANGLES);
    const coarse = buildRelief(input("disc", { maxTriangles: 2000 }));
    assert.ok(coarse.triangles <= 2000, `${coarse.triangles}`);
    assert.ok(coarse.step > fine.step);
  });

  it("a huge object is still capped at 80,000 triangles", () => {
    const w = 1536, h = 1536, m = new Uint8Array(w * h).fill(1);
    const r = buildRelief({ mask: m, width: w, height: h, box: { x0: 0, y0: 0, x1: w - 1, y1: h - 1 }, depth: ramp(), strength: 1, baseThickness: 0.02 });
    assert.ok(r.triangles <= RELIEF_MAX_TRIANGLES && r.triangles > 40_000, `${r.triangles}`);
    for (const [, n] of edgeCounts(r)) assert.equal(n, 2);
  });

  it("is in object units: height 1, base at 0, centred, front toward +z", () => {
    const m = buildRelief(input("rect"));
    let ymin = Infinity, ymax = -Infinity, xmin = Infinity, xmax = -Infinity, zmin = Infinity, zmax = -Infinity;
    for (let i = 0; i < m.positions.length; i += 3) {
      xmin = Math.min(xmin, m.positions[i]); xmax = Math.max(xmax, m.positions[i]);
      ymin = Math.min(ymin, m.positions[i + 1]); ymax = Math.max(ymax, m.positions[i + 1]);
      zmin = Math.min(zmin, m.positions[i + 2]); zmax = Math.max(zmax, m.positions[i + 2]);
    }
    assert.ok(Math.abs(ymin) < 1e-6 && Math.abs(ymax - 1) < 0.02, `${ymin}..${ymax}`);
    assert.ok(Math.abs(xmin + xmax) < 0.02, "centred on x");
    assert.ok(Math.abs(zmin + zmax) < 1e-5, "centred on z");
    assert.ok(Math.abs(zmax - zmin - m.thickness) < 1e-5);
    // the front's average normal points at +z
    let nz = 0;
    for (let t = 0; t < m.frontCount; t += 3) {
      const P = (i: number) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
      const a = P(m.indices[t]), b = P(m.indices[t + 1]), c = P(m.indices[t + 2]);
      nz += (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    }
    assert.ok(nz > 0);
  });

  it("the back is flat and the sides run front to back", () => {
    const m = buildRelief(input("disc"));
    const backStart = m.frontCount + m.sideCount;
    const zb = m.positions[m.indices[backStart] * 3 + 2];
    for (let t = backStart; t < m.indices.length; t++) assert.equal(m.positions[m.indices[t] * 3 + 2], zb);
    for (let t = m.frontCount; t < m.frontCount + m.sideCount; t++) {
      assert.ok(m.positions[m.indices[t] * 3 + 2] >= zb - 1e-6);
    }
  });

  it("strength 0 is a flat slab; more strength is deeper", () => {
    const flat = buildRelief(input("rect", { strength: 0 }));
    assert.ok(Math.abs(flat.thickness - 0.01) < 1e-9);
    const zs = new Set<number>();
    for (let t = 0; t < flat.frontCount; t++) zs.add(Math.round(flat.positions[flat.indices[t] * 3 + 2] * 1e6));
    assert.equal(zs.size, 1);
    assert.ok(buildRelief(input("rect", { strength: 1 })).thickness > buildRelief(input("rect", { strength: 0.3 })).thickness);
  });

  it("no triangle lies outside the cut-out (a rectangle on the grid is exact; a disc is within one cell)", () => {
    const m = buildRelief(input("rect", { maxTriangles: 4000 }));
    const rect = box(mask("rect"));
    const cx = (rect.x0 + rect.x1 + 1) / 2, Hh = rect.y1 - rect.y0 + 1;
    for (let i = 0; i < m.positions.length; i += 3) {
      const px = m.positions[i] * Hh + cx, py = rect.y1 + 1 - m.positions[i + 1] * Hh;
      assert.ok(px >= rect.x0 - 1e-3 && px <= rect.x1 + 1 + 1e-3 && py >= rect.y0 - 1e-3 && py <= rect.y1 + 1 + 1e-3);
    }
    const d = buildRelief(input("disc", { maxTriangles: 6000 }));
    const dm = mask("disc"), db = box(dm), dcx = (db.x0 + db.x1 + 1) / 2, dH = db.y1 - db.y0 + 1;
    for (let t = 0; t < d.frontCount; t += 3) {
      let sx = 0, sy = 0;
      for (let e = 0; e < 3; e++) {
        const i = d.indices[t + e];
        sx += d.positions[i * 3]; sy += d.positions[i * 3 + 1];
      }
      const px = (sx / 3) * dH + dcx, py = db.y1 + 1 - (sy / 3) * dH;
      // the centre of every front triangle is within one cell of a kept pixel
      let near = false;
      for (let dy = -d.step; dy <= d.step && !near; dy++) for (let dx = -d.step; dx <= d.step && !near; dx++) {
        const x = Math.round(px + dx), y = Math.round(py + dy);
        if (x >= 0 && y >= 0 && x < W && y < H && dm[y * W + x]) near = true;
      }
      assert.ok(near, `triangle at ${px.toFixed(1)}, ${py.toFixed(1)} is outside`);
    }
  });

  it("a ring keeps its hole, and an empty cut-out makes nothing", () => {
    const ring = buildRelief(input("ring"));
    const area = ring.cells * ring.step * ring.step, want = Math.PI * (95 ** 2 - 45 ** 2);
    assert.ok(Math.abs(area - want) / want < 0.1, `${area} vs ${want}`);
    const empty = buildRelief({ ...input("rect"), mask: new Uint8Array(W * H) });
    assert.equal(empty.triangles, 0);
  });

  it("the same input gives the same mesh", () => {
    const a = buildRelief(input("disc")), b = buildRelief(input("disc"));
    assert.deepEqual(a.indices, b.indices);
    assert.deepEqual(a.positions, b.positions);
  });
});

describe("Depth map", () => {
  it("packs to 16 bits over the whole picture, and a flat picture stays flat", () => {
    const d = packDepth(Float32Array.from([2, 4, 6, 10]), 2, 2);
    assert.deepEqual(Array.from(d.data), [0, 16384, 32768, 65535]);
    assert.deepEqual(Array.from(packDepth(new Float32Array(4).fill(3), 2, 2).data), [0, 0, 0, 0]);
    assert.deepEqual(Array.from(packDepth(Float32Array.from([1, NaN, 3, 5]), 2, 2).data), [0, 0, 32768, 65535]);
  });
  it("is read back only when it is exactly the size it says", () => {
    const d = ramp();
    const back = readDepth(storeDepth(d));
    assert.ok(back);
    assert.deepEqual(back!.data, d.data);
    const s = storeDepth(d);
    assert.equal(readDepth({ ...s, width: 63 }), null);
    assert.equal(readDepth({ ...s, data: s.data.slice(2) }), null);
    assert.equal(readDepth({ ...s, width: 5000 }), null);
    assert.equal(readDepth({ width: 64, height: 64, data: new Uint16Array(4096) }), null, "a view is not the stored bytes");
    assert.equal(readDepth(null), null);
    assert.equal(readDepth("depth"), null);
  });
  it("samples bilinearly and clamps at the edges", () => {
    const d: DepthMap = { width: 2, height: 1, data: Uint16Array.from([0, 65535]) };
    assert.equal(sampleDepth(d, 0, 0.5), 0);
    assert.equal(sampleDepth(d, 1, 0.5), 1);
    assert.ok(Math.abs(sampleDepth(d, 0.5, 0.5) - 0.5) < 1e-9);
    assert.equal(sampleDepth(d, -3, 9), 0);
  });
  it("makes the model's input: 3 planes, normalised", () => {
    const px = new Uint8ClampedArray(DEPTH_SIZE * DEPTH_SIZE * 4).fill(255);
    const inp = toModelInput(px);
    assert.equal(inp.length, 3 * DEPTH_SIZE * DEPTH_SIZE);
    assert.ok(Math.abs(inp[0] - (1 - 0.485) / 0.229) < 1e-5);
    assert.ok(Math.abs(inp[DEPTH_SIZE * DEPTH_SIZE] - (1 - 0.456) / 0.224) < 1e-5);
  });
});

describe("Depth error measure", () => {
  it("is zero for a perfect estimate up to scale and offset", () => {
    const truth = new Float32Array(100);
    for (let i = 0; i < 100; i++) truth[i] = i < 20 ? 0 : 60 + i * 0.1;
    const est = Float32Array.from(truth, (t) => (t > 0 ? 5 / t + 0.3 : 0));
    const s = scoreDepth(est, truth);
    assert.equal(s.pixels, 80);
    assert.ok(s.errorPctOfDepthRange < 1e-3 && s.meanAbsErrorCm < 1e-3, JSON.stringify(s));
    assert.ok(Math.abs(s.pearsonR - 1) < 1e-9);
  });
  it("is large for an estimate that is unrelated to the truth", () => {
    const truth = new Float32Array(400), est = new Float32Array(400);
    for (let i = 0; i < 400; i++) { truth[i] = 60 + (i % 20); est[i] = Math.sin(i * 12.9898) * 3; }
    const s = scoreDepth(est, truth);
    assert.ok(s.errorPctOfDepthRange > 15 && Math.abs(s.pearsonR) < 0.5, JSON.stringify(s));
  });
});

describe("Relief downloads", () => {
  it("are the four pinned files, 64 hex digits each, under the 80 MB cap, all from the studio's own folder", () => {
    assert.equal(DEPTH_FILES.length, 4);
    for (const f of DEPTH_FILES) assert.match(f.sha256, /^[0-9a-f]{64}$/, f.name);
    assert.deepEqual(DEPTH_FILES.map((f) => f.role).sort(), ["loader", "model", "ort", "wasm"]);
    assert.equal(DEPTH_TOTAL_BYTES, 79_582_397);
    assert.ok(DEPTH_TOTAL_BYTES <= 80_000_000);
  });
});
