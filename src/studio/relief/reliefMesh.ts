/**
 * The Relief object as plain numbers (no three.js, so it is unit-tested): the picture pushed out
 * into a bas-relief by its depth map, with a flat back and closed sides.
 *
 * Units: the object's height is 1, its base at y = 0, centred on x = 0 and z = 0, the picture
 * faces +z (the same frame as Card and Revolve). The mesh is made on a grid of square cells laid
 * over the cut-out's box; a cell is kept when at least half of it is inside the cut-out, so no
 * triangle strays more than one cell from it. The cell size is the smallest that keeps the whole
 * object within `maxTriangles` (front + back + sides), so a small object gets a finer grid.
 *
 *  - Front: two triangles per kept cell, raised by the depth map. Group 0.
 *  - Sides: one flat quad (two triangles) along every edge where a kept cell meets an empty one,
 *    from the front surface down to the back. Group 1.
 *  - Back: the same cells, flat, facing away. Group 2.
 *
 * Every undirected edge is shared by exactly two triangles once vertices at the same place are
 * welded, so the surface is closed. The front, side and back keep their own vertices so each
 * shades on its own (a hard edge where the relief meets its side).
 */
import { sampleDepth, type DepthMap } from "./depthMap";

export const RELIEF_MAX_TRIANGLES = 80_000;
/** The deepest relief (strength 1), as a fraction of the object's width. */
export const RELIEF_DEPTH_OF_WIDTH = 0.5;
export const RELIEF_DEFAULT_STRENGTH = 0.35;

export interface ReliefInput {
  /** The cut-out: one byte per picture pixel, 1 keeps it. */
  mask: Uint8Array;
  width: number;
  height: number;
  /** The kept part's box in picture pixels (inclusive), as `silhouette.cardBox`. */
  box: { x0: number; y0: number; x1: number; y1: number };
  depth: DepthMap;
  /** 0 (a flat slab) to 1 (the deepest relief). */
  strength: number;
  /** The slab's thickness behind the relief, in object units (height = 1). */
  baseThickness: number;
  maxTriangles?: number;
}

export interface ReliefMesh {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  /** Index counts: front, then sides, then back. */
  frontCount: number;
  sideCount: number;
  backCount: number;
  triangles: number;
  /** Cell size in picture pixels, and the number of cells kept. */
  step: number;
  cells: number;
  /** The relief's own depth range in object units, front minus back. */
  thickness: number;
}

interface Grid {
  step: number;
  cols: number;
  rows: number;
  inside: Uint8Array;
  cells: number;
  edges: number;
}

/** Which cells are kept at cell size `s`, and how many triangles that makes. */
function gridAt(inp: ReliefInput, s: number): Grid {
  const { mask, width: W, box: b } = inp;
  const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
  const cols = Math.ceil(bw / s), rows = Math.ceil(bh / s);
  const inside = new Uint8Array(cols * rows);
  let cells = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      // a 3 × 3 spread of points over the cell (clipped to the box)
      let hit = 0;
      for (let v = 0; v < 3; v++) {
        for (let u = 0; u < 3; u++) {
          const px = Math.min(b.x1, b.x0 + Math.floor((i + (u + 0.5) / 3) * s));
          const py = Math.min(b.y1, b.y0 + Math.floor((j + (v + 0.5) / 3) * s));
          hit += mask[py * W + px];
        }
      }
      if (hit >= 5) {
        inside[j * cols + i] = 1;
        cells++;
      }
    }
  }
  let edges = 0;
  const at = (i: number, j: number) => (i >= 0 && j >= 0 && i < cols && j < rows ? inside[j * cols + i] : 0);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (inside[j * cols + i]) edges += 4 - (at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1));
  return { step: s, cols, rows, inside, cells, edges };
}

const trianglesOf = (g: Grid) => 4 * g.cells + 2 * g.edges;

export function buildRelief(inp: ReliefInput): ReliefMesh {
  const cap = inp.maxTriangles ?? RELIEF_MAX_TRIANGLES;
  const { width: W, height: Hpx, box: b, depth } = inp;
  const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
  let kept = 0;
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) kept += inp.mask[y * W + x];
  // start near the answer, then coarsen until the whole object fits
  let s = Math.max(1, Math.floor(Math.sqrt((kept * 4) / (cap * 0.9))));
  let g = gridAt(inp, s);
  while (trianglesOf(g) > cap && s < Math.max(bw, bh)) g = gridAt(inp, ++s);
  if (g.cells === 0) return { positions: new Float32Array(0), uvs: new Float32Array(0), indices: new Uint32Array(0), frontCount: 0, sideCount: 0, backCount: 0, triangles: 0, step: s, cells: 0, thickness: 0 };

  const { cols, rows, inside } = g;
  const at = (i: number, j: number) => (i >= 0 && j >= 0 && i < cols && j < rows ? inside[j * cols + i] : 0);
  const nodeCols = cols + 1;
  // node (i, j): the grid line's corner in picture pixels (the last line is the box's far edge)
  const nodePx = (i: number) => Math.min(b.x0 + i * s, b.x1 + 1);
  const nodePy = (j: number) => Math.min(b.y0 + j * s, b.y1 + 1);

  // depth at each node a kept cell touches, then normalised over the object (2nd to 98th percentile)
  const raw = new Float32Array(nodeCols * (rows + 1)).fill(NaN);
  const vals: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!inside[j * cols + i]) continue;
      for (const [ni, nj] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]] as const) {
        const k = nj * nodeCols + ni;
        if (Number.isNaN(raw[k])) {
          raw[k] = sampleDepth(depth, Math.min(nodePx(ni), W - 0.5) / W, Math.min(nodePy(nj), Hpx - 0.5) / Hpx);
          vals.push(raw[k]);
        }
      }
    }
  }
  vals.sort((p, q) => p - q);
  const lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.98))];
  const span = hi - lo;
  const norm = (v: number) => (span > 1e-6 ? Math.min(1, Math.max(0, (v - lo) / span)) : 0);

  // object-space frame: height 1, base at y = 0, x centred on the box, z centred on the slab
  const H = bh;
  const cx = (b.x0 + b.x1 + 1) / 2;
  const widthUnits = bw / H;
  const reliefDepth = Math.max(0, Math.min(1, inp.strength)) * RELIEF_DEPTH_OF_WIDTH * widthUnits;
  const thick = inp.baseThickness + reliefDepth;
  const zBack = -thick / 2;
  const X = (px: number) => (px - cx) / H;
  const Y = (py: number) => (b.y1 + 1 - py) / H;
  const frontZ = (k: number) => zBack + inp.baseThickness + norm(raw[k]) * reliefDepth;
  const U = (px: number) => px / W;
  const V = (py: number) => 1 - py / Hpx;

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const push = (px: number, py: number, z: number) => {
    pos.push(X(px), Y(py), z);
    uv.push(U(px), V(py));
    return pos.length / 3 - 1;
  };

  // front: one vertex per node, shared by its cells so the surface shades smoothly
  const frontIdx = new Int32Array(nodeCols * (rows + 1)).fill(-1);
  const front = (i: number, j: number) => {
    const k = j * nodeCols + i;
    if (frontIdx[k] < 0) frontIdx[k] = push(nodePx(i), nodePy(j), frontZ(k));
    return frontIdx[k];
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!inside[j * cols + i]) continue;
      const a = front(i, j), bb = front(i + 1, j), c = front(i + 1, j + 1), d = front(i, j + 1); // TL TR BR BL
      idx.push(a, d, c, a, c, bb);
    }
  }
  const frontCount = idx.length;

  // sides: a flat quad along every boundary edge, walking each cell counter-clockwise (BL, BR, TR, TL)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!inside[j * cols + i]) continue;
      const corners: [number, number][] = [[i, j + 1], [i + 1, j + 1], [i + 1, j], [i, j]]; // BL BR TR TL
      const outside = [!at(i, j + 1), !at(i + 1, j), !at(i, j - 1), !at(i - 1, j)]; // bottom, right, top, left
      for (let e = 0; e < 4; e++) {
        if (!outside[e]) continue;
        const [i0, j0] = corners[e], [i1, j1] = corners[(e + 1) % 4];
        const k0 = j0 * nodeCols + i0, k1 = j1 * nodeCols + i1;
        const f0 = push(nodePx(i0), nodePy(j0), frontZ(k0)), b0 = push(nodePx(i0), nodePy(j0), zBack);
        const b1 = push(nodePx(i1), nodePy(j1), zBack), f1 = push(nodePx(i1), nodePy(j1), frontZ(k1));
        idx.push(f0, b0, b1, f0, b1, f1);
      }
    }
  }
  const sideCount = idx.length - frontCount;

  // back: the same cells, flat, wound the other way
  const backIdx = new Int32Array(nodeCols * (rows + 1)).fill(-1);
  const back = (i: number, j: number) => {
    const k = j * nodeCols + i;
    if (backIdx[k] < 0) backIdx[k] = push(nodePx(i), nodePy(j), zBack);
    return backIdx[k];
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!inside[j * cols + i]) continue;
      const a = back(i, j), bb = back(i + 1, j), c = back(i + 1, j + 1), d = back(i, j + 1);
      idx.push(a, c, d, a, bb, c);
    }
  }
  const backCount = idx.length - frontCount - sideCount;

  return {
    positions: new Float32Array(pos),
    uvs: new Float32Array(uv),
    indices: new Uint32Array(idx),
    frontCount,
    sideCount,
    backCount,
    triangles: idx.length / 3,
    step: s,
    cells: g.cells,
    thickness: thick,
  };
}
