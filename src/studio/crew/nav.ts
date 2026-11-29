/**
 * Navigation for the photographer (PRD-004 R1, ADR-005 §4): a grid of 0.25 m cells over the floor,
 * built from the same collision proxies the first-person walk uses (walk/proxies.ts), A* over it,
 * and string pulling so the path runs straight wherever it can. Cables, tape and the rug are not
 * obstacles: the proxies already leave out what is below 10 cm.
 *
 * Exact clearance comes from a finer distance field (0.1 m): a path is only accepted where the
 * character's whole footprint stays clear of every proxy. Plain functions, unit-tested
 * (crew.test.ts). Built when a job starts or the setup changes, never per frame (RULES 22).
 */
import { ROOM } from "../shots";
import { columns, type Proxy } from "../walk/proxies";

export type P2 = [number, number]; // x, z on the floor

/** A* cells (ADR-005: 0.25 m). */
export const CELL = 0.25;
/** The distance field's spacing. */
const RES = 0.1;
/** Beyond this the field stops measuring: nothing plans with a bigger clearance than this. */
const FAR = 0.9;

/* ------------------------------------------------------------------ */
/* Distance from obstacles                                             */
/* ------------------------------------------------------------------ */

/** How far a point on the floor is from a proxy's footprint (0 inside it). Proxies are upright columns. */
export function footprintDistance(p: Proxy, x: number, z: number): number {
  if (p.kind !== "box") return Math.max(0, Math.hypot(x - p.c[0], z - p.c[2]) - p.r);
  // a level box (columns() makes them so): turn the point into the box's frame
  const yaw = 2 * Math.atan2(p.q[1], p.q[3]);
  const dx = x - p.c[0], dz = z - p.c[2];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const lx = c * dx - s * dz, lz = s * dx + c * dz;
  const ex = Math.max(0, Math.abs(lx) - p.h[0]), ez = Math.max(0, Math.abs(lz) - p.h[2]);
  return Math.hypot(ex, ez);
}

/** The floor's distance field: how much room there is around each point, up to FAR. */
export interface Field {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  d: Float32Array;
}

export function buildField(proxies: Proxy[]): Field {
  const x0 = ROOM.x0, z0 = ROOM.z0;
  const nx = Math.round((ROOM.x1 - ROOM.x0) / RES) + 1, nz = Math.round((ROOM.z1 - ROOM.z0) / RES) + 1;
  const d = new Float32Array(nx * nz);
  // the walls first
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * RES, z = z0 + j * RES;
      d[j * nx + i] = Math.min(FAR, x - ROOM.x0, ROOM.x1 - x, z - ROOM.z0, ROOM.z1 - z);
    }
  for (const p of columns(proxies)) {
    // the footprint's floor-plan box (a turned rectangle's exact extent), grown by FAR
    const cx = p.c[0], cz = p.c[2];
    let ex: number, ez: number, c = 1, sn = 0, hx = 0, hz = 0;
    if (p.kind === "box") {
      const yaw = 2 * Math.atan2(p.q[1], p.q[3]);
      c = Math.cos(yaw);
      sn = Math.sin(yaw);
      hx = p.h[0];
      hz = p.h[2];
      ex = Math.abs(c) * hx + Math.abs(sn) * hz;
      ez = Math.abs(sn) * hx + Math.abs(c) * hz;
    } else ex = ez = p.r;
    const i0 = Math.max(0, Math.floor((cx - ex - FAR - x0) / RES)), i1 = Math.min(nx - 1, Math.ceil((cx + ex + FAR - x0) / RES));
    const j0 = Math.max(0, Math.floor((cz - ez - FAR - z0) / RES)), j1 = Math.min(nz - 1, Math.ceil((cz + ez + FAR - z0) / RES));
    for (let j = j0; j <= j1; j++) {
      const dz = z0 + j * RES - cz;
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + i * RES - cx;
        let v: number;
        if (p.kind === "box") {
          const lx = c * dx - sn * dz, lz = sn * dx + c * dz;
          const ox = Math.abs(lx) - hx, oz = Math.abs(lz) - hz;
          v = ox <= 0 && oz <= 0 ? 0 : ox <= 0 ? oz : oz <= 0 ? ox : Math.sqrt(ox * ox + oz * oz);
        } else {
          v = Math.sqrt(dx * dx + dz * dz) - p.r;
          if (v < 0) v = 0;
        }
        const k = j * nx + i;
        if (v < d[k]) d[k] = v;
      }
    }
  }
  return { x0, z0, nx, nz, d };
}

/**
 * Room around a point, a little pessimistic: the nearest sample less the most it can differ by
 * half a sample's spacing (the distance changes by at most 1 m per metre).
 */
export function clearance(f: Field, x: number, z: number): number {
  const i = Math.round((x - f.x0) / RES), j = Math.round((z - f.z0) / RES);
  if (i < 0 || j < 0 || i >= f.nx || j >= f.nz) return 0;
  return f.d[j * f.nx + i] - RES * 0.71;
}

/** Is the straight line from a to b clear by `r` everywhere along it? */
export function lineClear(f: Field, a: P2, b: P2, r: number): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(len / 0.05));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    if (clearance(f, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) < r) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* A* on the grid                                                      */
/* ------------------------------------------------------------------ */

export interface Grid {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  /** Is the cell's centre clear by the clearance asked for? */
  free: Uint8Array;
}

/** The grid a character of radius `r` can stand on (cell centres clear by r). */
export function buildGrid(f: Field, r: number): Grid {
  const x0 = ROOM.x0, z0 = ROOM.z0;
  const nx = Math.floor((ROOM.x1 - ROOM.x0) / CELL), nz = Math.floor((ROOM.z1 - ROOM.z0) / CELL);
  const free = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) free[j * nx + i] = clearance(f, x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL) >= r ? 1 : 0;
  return { x0, z0, nx, nz, free };
}

const centre = (g: Grid, k: number): P2 => [g.x0 + ((k % g.nx) + 0.5) * CELL, g.z0 + (Math.floor(k / g.nx) + 0.5) * CELL];
function cellOf(g: Grid, p: P2): number {
  const i = Math.min(g.nx - 1, Math.max(0, Math.floor((p[0] - g.x0) / CELL)));
  const j = Math.min(g.nz - 1, Math.max(0, Math.floor((p[1] - g.z0) / CELL)));
  return j * g.nx + i;
}

/** The free cell nearest to `k` (breadth first), or -1 if there is none. */
function nearestFree(g: Grid, k: number): number {
  if (g.free[k]) return k;
  const seen = new Uint8Array(g.nx * g.nz);
  const queue = [k];
  seen[k] = 1;
  for (let h = 0; h < queue.length; h++) {
    const c = queue[h];
    if (g.free[c]) return c;
    const i = c % g.nx, j = Math.floor(c / g.nx);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= g.nx || nj >= g.nz) continue;
      const n = nj * g.nx + ni;
      if (!seen[n]) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  return -1;
}

/**
 * A* with eight neighbours and no cutting of corners. If the goal cannot be reached it returns the
 * path to the reached cell nearest the goal: there is no failure (RULES 8), only "as near as I can get".
 */
function astar(g: Grid, s: number, t: number): { cells: number[]; reached: boolean } {
  const n = g.nx * g.nz;
  const gs = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const ti = t % g.nx, tj = Math.floor(t / g.nx);
  const h = (k: number) => {
    const dx = Math.abs((k % g.nx) - ti), dz = Math.abs(Math.floor(k / g.nx) - tj);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };
  // binary heap of [f, k]
  const heap: number[] = [];
  const fOf: number[] = [];
  const push = (k: number, f: number) => {
    heap.push(k);
    fOf.push(f);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (fOf[p] <= fOf[i]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      [fOf[p], fOf[i]] = [fOf[i], fOf[p]];
      i = p;
    }
  };
  const pop = (): number => {
    const top = heap[0];
    const lk = heap.pop()!, lf = fOf.pop()!;
    if (heap.length) {
      heap[0] = lk;
      fOf[0] = lf;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && fOf[l] < fOf[m]) m = l;
        if (r < heap.length && fOf[r] < fOf[m]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        [fOf[m], fOf[i]] = [fOf[i], fOf[m]];
        i = m;
      }
    }
    return top;
  };
  gs[s] = 0;
  push(s, h(s));
  let best = s;
  while (heap.length) {
    const k = pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (h(k) < h(best) || (h(k) === h(best) && gs[k] < gs[best])) best = k;
    if (k === t) break;
    const i = k % g.nx, j = Math.floor(k / g.nx);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= g.nx || nj >= g.nz) continue;
        const nk = nj * g.nx + ni;
        if (!g.free[nk] || closed[nk]) continue;
        if (di && dj && (!g.free[j * g.nx + ni] || !g.free[nj * g.nx + i])) continue; // no corner cutting
        const cost = gs[k] + (di && dj ? Math.SQRT2 : 1);
        if (cost < gs[nk]) {
          gs[nk] = cost;
          from[nk] = k;
          push(nk, cost + h(nk));
        }
      }
  }
  const end = closed[t] ? t : best;
  const cells: number[] = [];
  for (let k = end; k >= 0; k = from[k]) cells.push(k);
  cells.reverse();
  return { cells, reached: end === t };
}

export interface Path {
  points: P2[];
  /** The goal itself was reached; false means the path ends as near to it as the room allows. */
  reached: boolean;
  length: number;
}

export const pathLength = (pts: P2[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

/**
 * A path from `a` to `b` for a character of radius `r`: straight if the straight line is clear,
 * otherwise A* on the grid and then string pulling (each point joined to the farthest later point
 * it can see). Starting or ending in a blocked spot (beside a stand, say) is allowed: the path
 * leaves or reaches it by the nearest free cell.
 */
export function planPath(f: Field, a: P2, b: P2, r: number): Path {
  if (lineClear(f, a, b, r)) return { points: [a, b], reached: true, length: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  const g = buildGrid(f, r);
  const s = nearestFree(g, cellOf(g, a)), t = nearestFree(g, cellOf(g, b));
  if (s < 0 || t < 0) return { points: [a, b], reached: false, length: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  // a goal too tight to stand in is replaced by the free cell nearest it: the path ends there
  const goalFree = g.free[cellOf(g, b)] === 1;
  const found = astar(g, s, t);
  const reached = found.reached && goalFree;
  const raw: P2[] = [a, ...found.cells.map((k) => centre(g, k)), ...(reached ? [b] : [])];
  // string pulling
  const pts: P2[] = [raw[0]];
  let i = 0;
  while (i < raw.length - 1) {
    let j = raw.length - 1;
    while (j > i + 1 && !lineClear(f, raw[i], raw[j], r)) j--;
    pts.push(raw[j]);
    i = j;
  }
  return { points: pts, reached, length: pathLength(pts) };
}
