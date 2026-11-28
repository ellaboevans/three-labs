/**
 * A round brilliant cut as plain numbers (no three.js, so it is unit-tested).
 *
 * 57 facets plus the girdle: a table, 8 stars, 8 bezels (kites) and 16 upper-girdle facets on the
 * crown; 16 lower-girdle facets and 8 mains on the pavilion, meeting at the culet. Proportions
 * are those of a standard "ideal" cut, as fractions of the girdle radius R:
 * table 55% of the diameter, crown 16.2% deep, pavilion 43% deep.
 *
 * Two triangle lists come out:
 * - `shell`: the whole stone, one flat normal per facet, wound outward. Drawn as the polished surface.
 * - `fire`: what is seen *inside* the stone, drawn just under the surface as small mirrors. A
 *   brilliant cut works by total internal reflection: light that enters is bounced between the
 *   pavilion facets and comes back out of the crown, so from any side each facet shows a different
 *   patch of the stone's surroundings, bright next to dark. No ray is traced here. Instead every
 *   facet is split in four and each piece gets an *optical* normal: the normal of the single
 *   mirror that sends light roughly where the real stone would.
 *     - `inner`: the pavilion seen from above through the table. A double bounce off two opposite
 *       pavilion facets sends light almost straight back up, so these lean only a little from
 *       vertical, more for the lower-girdle facets than for the mains.
 *     - `crown`: the crown facets seen from outside. Light entering one is bent steeply down and
 *       returned by the pavilion, so these sit between the facet's own normal and straight up.
 *     - `outer`: the pavilion seen from the side or below.
 *     - `girdle`: the thin frosted band round the widest part.
 *   The lean of each piece is a fixed pattern repeated eight times round the stone (as the cut
 *   itself is), which is what breaks the reflection into sparkle. Vertex colours dim about a third
 *   of the pieces (a stone always shows dark facets beside bright ones) and give a few a spectral
 *   tint for the fire.
 */

export interface GemMesh {
  /** xyz per vertex, three vertices per triangle, not indexed. */
  positions: number[];
  normals: number[];
  /** rgb per vertex (fire only). */
  colors?: number[];
}

export interface BrilliantCut {
  shell: GemMesh;
  fire: GemMesh;
  /** Where each part of `fire` sits: [first triangle, number of triangles]. */
  fireGroups: Record<"inner" | "crown" | "outer" | "girdle", [number, number]>;
  /** Facets by kind, for tests. Each entry is a flat polygon as a list of [x, y, z]. */
  facets: { kind: "table" | "star" | "bezel" | "upperGirdle" | "girdle" | "lowerGirdle" | "main"; points: V3[] }[];
  /** y of the table, girdle top, girdle bottom and culet. */
  levels: { table: number; girdleTop: number; girdleBottom: number; culet: number };
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const CUT = { table: 0.55, crown: 0.324, crownMid: 0.8, girdle: 0.04, pavilion: 0.86, lowerMid: 0.24 } as const;

/** Deterministic 0..1 from two integers (no shared generator state, so order does not matter). */
function hash(a: number, b: number): number {
  let h = (Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/** Hue (0..1) to a pale spectral colour: mostly white, a little rainbow. */
function fireColour(hue: number, amount: number): V3 {
  const f = (n: number) => {
    const k = (n + hue * 6) % 6;
    return 1 - Math.max(0, Math.min(k, 4 - k, 1));
  };
  const rgb: V3 = [f(5), f(3), f(1)];
  return [1 - amount + amount * rgb[0], 1 - amount + amount * rgb[1], 1 - amount + amount * rgb[2]];
}

/**
 * Round brilliant with girdle radius `R`; the girdle's top edge is at y = 0, the table above it.
 * `fireAmount` (0..1) scales the spectral tint on the inner facets.
 */
export function brilliantCut(R = 1, fireAmount = 1): BrilliantCut {
  const polar = (r: number, y: number, deg: number): V3 => {
    // wrapped, so the vertex at 360° is exactly the vertex at 0° and the surface closes
    const a = ((((deg % 360) + 360) % 360) * Math.PI) / 180;
    return [Math.cos(a) * r * R, y * R, Math.sin(a) * r * R];
  };
  const c225 = Math.cos(Math.PI / 8);
  // Heights that keep the kite-shaped bezels and mains flat (their four corners in one plane).
  const hMid = (CUT.crown * (1 - CUT.crownMid * c225)) / (1 - CUT.table);
  const yLow = -CUT.girdle - CUT.pavilion * (1 - CUT.lowerMid * c225);
  const yCulet = -CUT.girdle - CUT.pavilion;

  const T = (i: number) => polar(CUT.table, CUT.crown, i * 45);
  const M = (i: number) => polar(CUT.crownMid, hMid, i * 45 + 22.5);
  const G = (j: number) => polar(1, 0, j * 22.5);
  const H = (j: number) => polar(1, -CUT.girdle, j * 22.5);
  const L = (i: number) => polar(CUT.lowerMid, yLow, i * 45 + 22.5);
  const C: V3 = [0, yCulet * R, 0];

  const facets: BrilliantCut["facets"] = [];
  facets.push({ kind: "table", points: [0, 1, 2, 3, 4, 5, 6, 7].map(T) });
  for (let i = 0; i < 8; i++) {
    facets.push({ kind: "star", points: [T(i), T(i + 1), M(i)] });
    facets.push({ kind: "bezel", points: [T(i), M(i), G(2 * i), M(i - 1)] });
    facets.push({ kind: "upperGirdle", points: [M(i), G(2 * i + 1), G(2 * i)] });
    facets.push({ kind: "upperGirdle", points: [M(i), G(2 * i + 2), G(2 * i + 1)] });
    facets.push({ kind: "lowerGirdle", points: [L(i), H(2 * i), H(2 * i + 1)] });
    facets.push({ kind: "lowerGirdle", points: [L(i), H(2 * i + 1), H(2 * i + 2)] });
    facets.push({ kind: "main", points: [C, L(i - 1), H(2 * i), L(i)] });
  }
  for (let j = 0; j < 16; j++) facets.push({ kind: "girdle", points: [G(j), G(j + 1), H(j + 1), H(j)] });

  // Shell: fan each polygon, wound so its normal points away from the stone's axis.
  const shell: GemMesh = { positions: [], normals: [] };
  const centre: V3 = [0, ((CUT.crown + yCulet) / 2) * R, 0];
  for (const f of facets) {
    const p = f.points;
    let n = norm(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    const mid: V3 = [0, 0, 0];
    for (const q of p) for (let k = 0; k < 3; k++) mid[k] += q[k] / p.length;
    const flip = dot(n, sub(mid, centre)) < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    for (let k = 1; k < p.length - 1; k++) {
      const tri = flip ? [p[0], p[k + 1], p[k]] : [p[0], p[k], p[k + 1]];
      for (const q of tri) {
        shell.positions.push(...q);
        shell.normals.push(...n);
      }
    }
  }

  // Fire: mirrors with optical normals (see the note at the top of this file).
  const fire: GemMesh = { positions: [], normals: [], colors: [] };
  const groups: BrilliantCut["fireGroups"] = { inner: [0, 0], crown: [0, 0], outer: [0, 0], girdle: [0, 0] };
  const UPV: V3 = [0, 1, 0];
  /**
   * One triangle, split in four. `optical(out, tan, geo, a, b)` gives each piece's normal from the
   * outward and tangent directions at the piece, the facet's own normal, and two seeded numbers in
   * -0.5..0.5. `id` picks the pattern: it is the same for the same facet in each of the eight
   * sectors. `faceUp` winds the pieces to face into the stone from above; otherwise outward.
   */
  const addFire = (
    a: V3, b: V3, c: V3, id: number, faceUp: boolean,
    optical: (out: V3, tan: V3, geo: V3, r1: number, r2: number) => V3,
  ) => {
    let geo = norm(cross(sub(b, a), sub(c, a)));
    const mid3: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    if (dot(geo, sub(mid3, centre)) < 0) geo = [-geo[0], -geo[1], -geo[2]];
    const ab = mix(a, b, 0.5), bc = mix(b, c, 0.5), ca = mix(c, a, 0.5);
    const parts: [V3, V3, V3][] = [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
    parts.forEach((tri, k) => {
      const m: V3 = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, 0, (tri[0][2] + tri[1][2] + tri[2][2]) / 3];
      const out = norm([m[0], 0, m[2]]);
      const tan: V3 = [-out[2], 0, out[0]];
      const n = norm(optical(out, tan, geo, hash(id, k) - 0.5, hash(id, k + 11) - 0.5));
      // A cut stone is a mosaic of light and dark: some pieces return the dark of the lens and the room
      // whatever the lighting. About a third are dimmed; one in eight carries a clear spectral tint.
      const tint = fireColour(hash(id, k + 23), (hash(id, k + 37) < 0.125 ? 0.5 : 0.04) * fireAmount);
      const d = hash(id, k + 51);
      const level = d < 0.34 ? 0.1 + d * 0.9 : 1;
      const col: V3 = [tint[0] * level, tint[1] * level, tint[2] * level];
      const g = cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]));
      const facing = faceUp ? g[1] >= 0 : dot(g, geo) >= 0;
      for (const q of facing ? tri : [tri[0], tri[2], tri[1]]) {
        fire.positions.push(...q);
        fire.normals.push(...n);
        fire.colors!.push(...col);
      }
    });
  };
  const add3 = (o: V3, s1: number, a1: V3, s2: number, a2: V3, s3: number, a3: V3): V3 => [
    o[0] + s1 * a1[0] + s2 * a2[0] + s3 * a3[0],
    o[1] + s1 * a1[1] + s2 * a2[1] + s3 * a3[1],
    o[2] + s1 * a1[2] + s2 * a2[2] + s3 * a3[2],
  ];
  const ZERO: V3 = [0, 0, 0];
  /** Each facet's triangles with a pattern id that repeats per sector: (kind, which of the pair, which triangle). */
  const each = (kinds: string[], run: (a: V3, b: V3, c: V3, id: number) => void) => {
    const seen: Record<string, number> = {};
    for (const f of facets) {
      if (!kinds.includes(f.kind)) continue;
      const nth = (seen[f.kind] = (seen[f.kind] ?? -1) + 1);
      const perSector = f.kind === "upperGirdle" || f.kind === "lowerGirdle" ? 2 : 1;
      const which = nth % perSector;
      for (let k = 1; k < f.points.length - 1; k++) {
        run(f.points[0], f.points[k], f.points[k + 1], kinds.indexOf(f.kind) * 100 + f.kind.length * 10 + which * 4 + k);
      }
    }
  };
  const start = () => fire.positions.length / 9;

  groups.inner[0] = start();
  each(["lowerGirdle", "main"], (a, b, c, id) => {
    const lean = id < 100 ? 0.42 : 0.16;
    addFire(a, b, c, id, true, (out, tan, _g, r1, r2) => add3(UPV, lean + r1 * 0.5, out, r2 * 0.7, tan, 0, ZERO));
  });
  groups.inner[1] = start() - groups.inner[0];

  groups.crown[0] = start();
  each(["star", "bezel", "upperGirdle"], (a, b, c, id) => {
    addFire(a, b, c, id + 1000, false, (out, tan, geo, r1, r2) => add3(ZERO, 0.6, geo, 0.45 + r1 * 0.5, UPV, r2 * 0.8, tan));
  });
  groups.crown[1] = start() - groups.crown[0];

  groups.outer[0] = start();
  each(["lowerGirdle", "main"], (a, b, c, id) => {
    addFire(a, b, c, id + 2000, false, (out, tan, geo, r1, r2) => add3(ZERO, 0.75, geo, 0.5 + r1 * 0.6, out, r2 * 0.8, tan));
  });
  groups.outer[1] = start() - groups.outer[0];

  groups.girdle[0] = start();
  for (const f of facets) {
    if (f.kind !== "girdle") continue;
    const p = f.points;
    const n = norm(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    const flip = dot(n, [p[0][0], 0, p[0][2]]) < 0;
    const o: V3 = flip ? [-n[0], -n[1], -n[2]] : n;
    for (const tri of [[p[0], p[1], p[2]], [p[0], p[2], p[3]]]) {
      for (const q of flip ? [tri[0], tri[2], tri[1]] : tri) {
        fire.positions.push(...q);
        fire.normals.push(...o);
        fire.colors!.push(0.55, 0.55, 0.55);
      }
    }
  }
  groups.girdle[1] = start() - groups.girdle[0];

  return { shell, fire, fireGroups: groups, facets, levels: { table: CUT.crown * R, girdleTop: 0, girdleBottom: -CUT.girdle * R, culet: yCulet * R } };
}
