import { gauss, mulberry32 } from "@/studio/rng";

export type Layout = "clusters" | "sphere" | "grid" | "galaxy";

export const CLUSTERS = 7;
export const PALETTE: [number, number, number][] = [
  [0.36, 0.55, 1.0], [0.98, 0.45, 0.62], [0.35, 0.9, 0.7], [1.0, 0.78, 0.3],
  [0.7, 0.5, 1.0], [0.3, 0.85, 1.0], [1.0, 0.55, 0.3],
];

export interface CloudData {
  count: number;
  cluster: Uint8Array;
  color: Float32Array;
  size: Float32Array;
  rand: Float32Array;
  layouts: Record<Layout, Float32Array>;
}

const R = 3;

/**
 * Points are generated sorted by cluster, so every layout can use the point
 * index directly and clusters stay contiguous (bands on the sphere, slabs in
 * the grid, arms in the galaxy). Colour follows cluster, so identity survives
 * every transition.
 */
export function buildCloud(count: number): CloudData {
  const rand = mulberry32(1337);

  // Uneven cluster sizes so it looks like real data.
  const weights = Array.from({ length: CLUSTERS }, () => 0.6 + rand());
  const wsum = weights.reduce((a, b) => a + b, 0);
  const cluster = new Uint8Array(count);
  let idx = 0;
  weights.forEach((w, c) => {
    const n = c === CLUSTERS - 1 ? count - idx : Math.round((w / wsum) * count);
    for (let k = 0; k < n && idx < count; k++) cluster[idx++] = c;
  });

  const color = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const rnd = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const c = PALETTE[cluster[i]];
    const shade = 0.75 + rand() * 0.35;
    color.set([c[0] * shade, c[1] * shade, c[2] * shade], i * 3);
    size[i] = 0.6 + rand() * 1.1;
    rnd[i] = rand();
  }

  // --- clusters: gaussian blobs around centres on a shell ---
  const centres = Array.from({ length: CLUSTERS }, () => {
    const z = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    return [Math.cos(a) * r * 2.2, z * 2.2, Math.sin(a) * r * 2.2];
  });
  const clusters = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const c = centres[cluster[i]];
    const s = 0.45 + (cluster[i] % 3) * 0.12;
    clusters.set([c[0] + gauss(rand) * s, c[1] + gauss(rand) * s, c[2] + gauss(rand) * s], i * 3);
  }

  // --- sphere: fibonacci, index-ordered => latitude bands per cluster ---
  const sphere = new Float32Array(count * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    const t = i * golden;
    const j = 1 + gauss(rand) * 0.012;
    sphere.set([Math.cos(t) * r * R * j, y * R * j, Math.sin(t) * r * R * j], i * 3);
  }

  // --- grid: a cube lattice, index-ordered => slabs per cluster ---
  const side = Math.ceil(Math.cbrt(count));
  const grid = new Float32Array(count * 3);
  const step = (R * 1.6) / side;
  for (let i = 0; i < count; i++) {
    const x = i % side;
    const y = Math.floor(i / side) % side;
    const z = Math.floor(i / (side * side));
    grid.set([(x - side / 2) * step, (y - side / 2) * step, (z - side / 2) * step], i * 3);
  }

  // --- galaxy: one spiral arm per cluster ---
  const galaxy = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const arm = cluster[i];
    const rad = 0.25 + rand() ** 0.7 * 3.6;
    const ang = (arm / CLUSTERS) * Math.PI * 2 + rad * 1.15 + gauss(rand) * (0.18 + 0.05 * rad);
    const thick = 0.22 * Math.exp(-rad * 0.45);
    galaxy.set([Math.cos(ang) * rad, gauss(rand) * thick, Math.sin(ang) * rad], i * 3);
  }

  return { count, cluster, color, size, rand: rnd, layouts: { clusters, sphere, grid, galaxy } };
}
