/**
 * Geometry for picture products, as plain numbers (no three.js, so it is unit-tested).
 *
 * Units: the object's height is 1, its base is at y = 0, its axis at x = 0, the picture faces +z.
 * UVs map straight back into the picture, so the front shows the picture as photographed.
 *
 * - Revolve (ADR-006 §4): the half-outline as a radius-by-height profile, smoothed and simplified
 *   to at most 80 points, spun about the axis. The picture is projected onto it from the front;
 *   the back gets the same projection (the picture mirrored) or a plain colour.
 * - Card: the outline traced with marching squares (outer edges and holes), simplified; the
 *   caller extrudes it to the card's thickness.
 */
import type { Silhouette } from "./silhouette";
import type { Mask } from "./raster";

export type Pt = [number, number];

/* ------------------------------------------------------------------ */
/* Simplification                                                      */
/* ------------------------------------------------------------------ */

function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Douglas-Peucker on an open polyline; the end points are kept. */
export function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1, far = tol;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i], pts[a], pts[b]);
      if (d > far) {
        far = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Simplify with a growing tolerance until there are at most `max` points. */
function simplifyTo(pts: Pt[], tol: number, max: number): Pt[] {
  let out = simplify(pts, tol);
  while (out.length > max) {
    tol *= 1.5;
    out = simplify(pts, tol);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Revolve                                                             */
/* ------------------------------------------------------------------ */

export const PROFILE_MAX_POINTS = 80;

/**
 * The revolve profile in object units: [radius, height] from the base centre (0, 0) up the
 * outline to the top centre (0, 1). Smoothed over about 1% of the height, then simplified.
 */
export function revolveProfile(s: Silhouette): Pt[] {
  const H = s.profile.length;
  if (H < 2) return [[0, 0], [0.25, 0], [0.25, 1], [0, 1]];
  const win = Math.max(1, Math.round(H * 0.005));
  const pts: Pt[] = [];
  for (let k = 0; k < H; k++) {
    let sum = 0, n = 0;
    for (let j = Math.max(0, k - win); j <= Math.min(H - 1, k + win); j++) {
      sum += s.profile[j];
      n++;
    }
    // row k spans heights k..k+1 pixels; use its middle, and pin the first and last rows to the ends
    const y = k === 0 ? 0 : k === H - 1 ? H : k + 0.5;
    pts.push([sum / n / H, y / H]);
  }
  const body = simplifyTo(pts, 0.0015, PROFILE_MAX_POINTS - 2);
  return [[0, 0], ...body.map(([r, y]) => [Math.max(r, 1e-4), y] as Pt), [0, 1]];
}

export interface RevolveMesh {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  /** Triangles facing the camera (front) come first; then the back. Counts in indices. */
  frontCount: number;
  backCount: number;
}

/**
 * Spin the profile into a mesh. The seam is at the back, so the front is one smooth surface.
 * UVs project the picture straight from the front: u from the vertex's x, v from its height.
 */
export function revolveMesh(profile: Pt[], s: Silhouette, segments = 96): RevolveMesh {
  const H = s.profile.length;
  const n = profile.length;
  const cols = segments + 1;
  const positions = new Float32Array(cols * n * 3);
  const uvs = new Float32Array(cols * n * 2);
  for (let i = 0; i < cols; i++) {
    // from the back (phi = pi) all the way round and back again
    const phi = Math.PI + (i / segments) * Math.PI * 2;
    const sx = Math.sin(phi), cz = Math.cos(phi);
    for (let j = 0; j < n; j++) {
      const [r, y] = profile[j];
      const v = (i * n + j) * 3;
      positions[v] = r * sx;
      positions[v + 1] = y;
      positions[v + 2] = r * cz;
      const px = s.axisX + r * sx * H; // picture x, in pixel-edge units
      const py = s.bbox.y1 + 1 - y * H; // picture y, top-down
      uvs[(i * n + j) * 2] = px / s.width;
      uvs[(i * n + j) * 2 + 1] = 1 - py / s.height;
    }
  }
  const front: number[] = [], back: number[] = [];
  for (let i = 0; i < segments; i++) {
    const mid = Math.PI + ((i + 0.5) / segments) * Math.PI * 2;
    const list = Math.cos(mid) >= 0 ? front : back;
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = (i + 1) * n + j, c = a + 1, d = b + 1;
      // wound counter-clockwise seen from outside
      list.push(a, b, c, c, b, d);
    }
  }
  return { positions, uvs, indices: Uint32Array.from([...front, ...back]), frontCount: front.length, backCount: back.length };
}

/* ------------------------------------------------------------------ */
/* Card outline                                                        */
/* ------------------------------------------------------------------ */

export interface Outline {
  /** Outer edge, then its holes, as closed loops in object units (no repeated end point). */
  shapes: { outer: Pt[]; holes: Pt[][] }[];
  /** Width of the outlined object, in object units (height is 1). */
  width: number;
}

/**
 * Trace the mask's boundaries with marching squares and return the shapes to extrude, in object
 * units: x from the bounding box's centre, y up from its bottom, height 1. Specks smaller than
 * `minShare` of the main part, and pin-holes, are dropped. Loops are simplified to within
 * `tolPx` pixels, and to at most `maxPoints` points in all.
 */
export function cardOutline(mask: Mask, s: Silhouette, tolPx = 0.75, minShare = 0.02, maxPoints = 1200): Outline {
  // normalised to the box round every kept piece, not just the main one
  const { width: w, height: h, cardBox: bbox } = s;
  // corners are pixel centres; pad with a ring of zeros so every loop closes
  const W = w + 2, Hh = h + 2;
  const at = (x: number, y: number) => (x >= 1 && y >= 1 && x <= w && y <= h ? mask[(y - 1) * w + (x - 1)] : 0);
  // edge ids: horizontal edge from corner (x,y) to (x+1,y) is 2*(y*W+x); vertical from (x,y) to (x,y+1) is 2*(y*W+x)+1
  const hE = (x: number, y: number) => 2 * (y * W + x);
  const vE = (x: number, y: number) => 2 * (y * W + x) + 1;
  const edgePt = (e: number): Pt => {
    const c = e >> 1, x = c % W, y = (c - x) / W;
    // corner (x, y) of the padded grid is the centre of pixel (x - 1, y - 1)
    return e & 1 ? [x - 1, y - 1 + 0.5] : [x - 1 + 0.5, y - 1];
  };
  const segA: number[] = [], segB: number[] = [];
  const link = new Map<number, number[]>();
  const add = (a: number, b: number) => {
    const k = segA.length;
    segA.push(a);
    segB.push(b);
    (link.get(a) ?? link.set(a, []).get(a)!).push(k);
    (link.get(b) ?? link.set(b, []).get(b)!).push(k);
  };
  for (let y = 0; y < Hh - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const tl = at(x, y), tr = at(x + 1, y), br = at(x + 1, y + 1), bl = at(x, y + 1);
      const c = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (c === 0 || c === 15) continue;
      const T = hE(x, y), B = hE(x, y + 1), L = vE(x, y), R = vE(x + 1, y);
      switch (c) {
        case 1: case 14: add(L, B); break;
        case 2: case 13: add(B, R); break;
        case 3: case 12: add(L, R); break;
        case 4: case 11: add(T, R); break;
        case 6: case 9: add(T, B); break;
        case 7: case 8: add(L, T); break;
        // saddles: keep the kept corners joined (the diagonal of 1s is one region)
        case 5: add(L, T); add(B, R); break;
        case 10: add(T, R); add(L, B); break;
      }
    }
  }
  // walk the segments into loops
  const used = new Uint8Array(segA.length);
  const loops: Pt[][] = [];
  for (let s0 = 0; s0 < segA.length; s0++) {
    if (used[s0]) continue;
    const loop: Pt[] = [];
    let seg = s0, from = segA[s0];
    for (;;) {
      used[seg] = 1;
      loop.push(edgePt(from));
      const to = segA[seg] === from ? segB[seg] : segA[seg];
      const nextSeg = (link.get(to) ?? []).find((k) => !used[k]);
      if (nextSeg === undefined) break;
      seg = nextSeg;
      from = to;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  // simplify each closed loop: split at its first point and the point farthest from it
  const closedSimplify = (loop: Pt[], tol: number): Pt[] => {
    let far = 0, fi = 0;
    for (let i = 1; i < loop.length; i++) {
      const d = Math.hypot(loop[i][0] - loop[0][0], loop[i][1] - loop[0][1]);
      if (d > far) {
        far = d;
        fi = i;
      }
    }
    const a = simplify(loop.slice(0, fi + 1), tol);
    const b = simplify([...loop.slice(fi), loop[0]], tol);
    return [...a.slice(0, -1), ...b.slice(0, -1)];
  };
  const area = (p: Pt[]) => {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
      const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
      a += x1 * y2 - x2 * y1;
    }
    return a / 2;
  };
  const inside = (pt: Pt, poly: Pt[]) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const big = Math.max(1, ...loops.map((l) => Math.abs(area(l))));
  let kept = loops.filter((l) => Math.abs(area(l)) >= big * Math.min(minShare, 0.005) && Math.abs(area(l)) >= 4);
  let tol = tolPx;
  let simple = kept.map((l) => closedSimplify(l, tol));
  while (simple.reduce((n, l) => n + l.length, 0) > maxPoints && tol < 50) {
    tol *= 1.5;
    simple = kept.map((l) => closedSimplify(l, tol));
  }
  kept = simple.filter((l) => l.length >= 3);
  // nesting depth decides outer edge or hole
  const info = kept.map((l) => ({ l, a: Math.abs(area(l)), depth: 0, parent: -1 }));
  info.forEach((p, i) => {
    let best = -1;
    info.forEach((q, j) => {
      if (i === j || q.a <= p.a || !inside(p.l[0], q.l)) return;
      p.depth++;
      if (best < 0 || q.a < info[best].a) best = j;
    });
    p.parent = best;
  });
  const shapes: Outline["shapes"] = [];
  const index = new Map<number, number>();
  const H = bbox.y1 - bbox.y0 + 1;
  const cx = (bbox.x0 + bbox.x1 + 1) / 2;
  const toObj = (p: Pt): Pt => [(p[0] + 0.5 - cx) / H, (bbox.y1 + 1 - (p[1] + 0.5)) / H];
  // an even depth is an outer edge (a part inside a hole counts as a new part)
  info.forEach((p, i) => {
    if (p.depth % 2 === 0 && p.a >= big * minShare) {
      index.set(i, shapes.length);
      shapes.push({ outer: orient(p.l.map(toObj), 1), holes: [] });
    }
  });
  info.forEach((p) => {
    if (p.depth % 2 === 1 && p.a >= Math.max(9, big * 0.0005) && index.has(p.parent)) shapes[index.get(p.parent)!].holes.push(orient(p.l.map(toObj), -1));
  });
  let minX = Infinity, maxX = -Infinity;
  for (const sh of shapes) {
    for (const [x] of sh.outer) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
  }
  return { shapes, width: Number.isFinite(minX) ? maxX - minX : 0 };

  /** Wind a loop counter-clockwise (sign 1) or clockwise (sign -1) in y-up units. */
  function orient(p: Pt[], sign: 1 | -1): Pt[] {
    return Math.sign(area(p)) === sign ? p : p.slice().reverse();
  }
}
