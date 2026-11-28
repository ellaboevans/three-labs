import { ROOM } from "./shots";

/**
 * Construction of the Ghana flag (ADR-007, SPEC §9). Plain numbers only, no three.js
 * and no DOM, so every rule here is checked by `npm test` (src/studio/flag.test.ts).
 *
 * Two coordinate systems:
 * - Flag face (texture): origin top-left, x to the right, y **down**, in any unit (px or m).
 * - Cloth mesh: origin at the flag's centre, x right, y **up**, z out of the wall, in metres.
 */

/** Width and height in metres: exactly 2:3. */
export const FLAG_W = 3.0;
export const FLAG_H = 2.0;

/** Centre of the cloth on the back wall (SPEC §3): left of the cyc, bottom edge at 3.3 m. */
export const FLAG_CENTRE: [number, number, number] = [-8.0, 4.3, ROOM.z0 + 0.04];

/** The flag texture. 1365 × 1.5 = 2047.5, so this is 2:3 to within 0.03%, and 1365 splits into exact thirds. */
export const FLAG_TEX = { w: 2048, h: 1365 } as const;

/**
 * Cloth subdivisions. Folds run vertically, so most detail goes across.
 * 48 × 20 quads = 1,920 triangles, inside the 2k cloth budget (PRD-002).
 */
export const CLOTH_SEGMENTS = { x: 48, y: 20 } as const;

/**
 * The picture light over each flag: a slim bar above and in front of the cloth. Metres from the
 * flag's centre; the bar's half-length is `halfPerWidth` times the flag's width. The fixture is
 * emissive geometry; its light on the cloth is baked into the room's lightmap (ADR-002, Phase 4).
 */
export const PICTURE_LIGHT = { y: 1.27, z: 0.3, halfPerWidth: 0.3 } as const;

export type BandKey = "red" | "gold" | "green";
export interface Band {
  key: BandKey;
  /** Top and bottom of the band, measured down from the top edge. */
  y0: number;
  y1: number;
}

/** Three equal horizontal bands: red on top, gold in the middle, green at the bottom. */
export function flagBands(h: number): Band[] {
  const t = h / 3;
  return [
    { key: "red", y0: 0, y1: t },
    { key: "gold", y0: t, y1: 2 * t },
    { key: "green", y0: 2 * t, y1: h },
  ];
}

const DEG = Math.PI / 180;
/** Inner to outer radius of a regular five-pointed star (the pentagram {5/2}): cos 72° / cos 36°. */
export const STAR_INNER_RATIO = Math.cos(72 * DEG) / Math.cos(36 * DEG);

/**
 * The black star: a regular five-pointed star, one point straight up, centred
 * horizontally, whose vertical extent equals the gold band's height, so its top point
 * touches the top of the gold band and its two lower points touch the bottom.
 *
 * Returns ten vertices on the flag face (y down): outer and inner points alternating,
 * starting at the top point and going clockwise on screen.
 */
export function starPoints(w: number, h: number): [number, number][] {
  const band = h / 3;
  // Top point at R above the circumcentre; lower points at R·sin 54° below it.
  const R = band / (1 + Math.sin(54 * DEG));
  return starPolygon(w / 2, band + R, R);
}

/**
 * A regular five-pointed star around its circumcentre (cx, cy), outer radius R, one point
 * straight up, on a face whose y runs down. Ten vertices, outer and inner alternating,
 * starting at the top point and going clockwise on screen. Shared by both flags.
 */
export function starPolygon(cx: number, cy: number, R: number): [number, number][] {
  const r = R * STAR_INNER_RATIO;
  const pts: [number, number][] = [];
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rad = k % 2 === 0 ? R : r;
    pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
  }
  return pts;
}

/**
 * Static folds, as if the cloth were gathered on the rod: six soft swags across the
 * width (about 16° at their steepest, enough to catch the light) that relax toward the
 * hem, plus a smaller ripple so they are not too regular. The top 20 cm eases flat so
 * the edge sits snugly under the rod.
 * Distance out from the cloth plane in metres, for u (0 left to 1 right) and
 * v (0 top to 1 bottom). Never negative, so the cloth never goes behind its plane.
 *
 * Only depth changes, never x or y: from the front the flag keeps its exact 3 × 2 m
 * outline, so the folds cannot stretch or skew it.
 */
export function drape(u: number, v: number, swags: number = 6): number {
  const swag = 0.5 - 0.5 * Math.cos(2 * Math.PI * swags * u);
  const fall = 1 - 0.5 * v;
  const ripple = 0.5 + 0.5 * Math.sin(2 * Math.PI * (11 * u + 0.13) + 2.1 * v);
  const p = Math.min(1, v / 0.1);
  const pin = p * p * (3 - 2 * p);
  return 0.008 + pin * (0.045 * swag * fall + 0.008 * ripple);
}

export interface ClothData {
  /** xyz per vertex, metres, flag centre at the origin. */
  positions: Float32Array;
  /** uv per vertex: u = 0 on the left (hoist), v = 1 on the top edge (matches a flipY canvas texture). */
  uvs: Float32Array;
  /** Triangles, counter-clockwise seen from +Z (the room side). */
  indices: Uint16Array;
}

/** Size and fold count of a cloth; defaults are the Ghana flag's. */
export interface ClothSpec {
  w: number;
  h: number;
  /** Whole number, so both side edges sit at the bottom of a swag. */
  swags: number;
}

export function clothGeometry(
  nx: number = CLOTH_SEGMENTS.x,
  ny: number = CLOTH_SEGMENTS.y,
  { w, h, swags }: ClothSpec = { w: FLAG_W, h: FLAG_H, swags: 6 },
): ClothData {
  const cols = nx + 1;
  const rows = ny + 1;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  for (let j = 0; j < rows; j++) {
    const v = j / ny; // 0 at the top
    for (let i = 0; i < cols; i++) {
      const u = i / nx;
      const k = j * cols + i;
      positions[k * 3] = (u - 0.5) * w;
      positions[k * 3 + 1] = (0.5 - v) * h;
      positions[k * 3 + 2] = drape(u, v, swags);
      uvs[k * 2] = u;
      uvs[k * 2 + 1] = 1 - v;
    }
  }
  const indices = new Uint16Array(nx * ny * 6);
  let n = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * cols + i; // top-left
      const b = a + 1; // top-right
      const c = a + cols; // bottom-left
      const d = c + 1; // bottom-right
      indices.set([a, c, b, b, c, d], n);
      n += 6;
    }
  }
  return { positions, uvs, indices };
}

/* ------------------------------------------------------------------ */
/* The flag of the United States (ADR-008)                             */
/* ------------------------------------------------------------------ */

/**
 * Proportions from Executive Order 10834 (1959), as fractions of the hoist:
 * fly 1.9, union 7/13 of the hoist by 0.76, star diameter 0.0616, 13 stripes.
 * The order prints the star spacing rounded (E = F = 0.054, G = H = 0.063); those are the
 * union divided evenly, 7/13 ÷ 10 and 0.76 ÷ 12, which is what is used here.
 */
export const US_SPEC = {
  fly: 1.9,
  stripes: 13,
  unionStripes: 7,
  unionFly: 0.76,
  starDiameter: 0.0616,
  rows: 9,
  columns: 11,
} as const;

/**
 * Same hoist (2.0 m) and centre height (4.3 m) as the Ghana flag: two nations' flags at
 * the same height and of approximately equal size (4 U.S.C. §7(g)).
 */
export const US_FLAG_H = FLAG_H;
export const US_FLAG_W = US_FLAG_H * US_SPEC.fly;

/** 2470 × 1300 is exactly 1.9:1, and 1300 splits into 13 stripes of 100 px. */
export const US_FLAG_TEX = { w: 2470, h: 1300 } as const;

/** 48 × 20 quads, the Ghana flag's count: 1,920 triangles, inside the 2k cloth budget. */
export const US_CLOTH: ClothSpec = { w: US_FLAG_W, h: US_FLAG_H, swags: 8 };

/** The right wall's back section, between the back corner (z −3.0) and the roll-up door's frame (z 2.85). */
export const RIGHT_WALL_BAY = { z0: ROOM.z0, z1: 2.85 } as const;

/**
 * On the right wall, centred in that bay, at the Ghana flag's height. The cloth's plane is
 * 7 cm off the brick, as the Ghana flag's is off the back wall.
 */
export const US_FLAG_CENTRE: [number, number, number] = [
  ROOM.x1 - 0.07,
  FLAG_CENTRE[1],
  Math.round(((RIGHT_WALL_BAY.z0 + RIGHT_WALL_BAY.z1) / 2) * 1000) / 1000,
];
/** Faces into the room (−X). The flag's own +x then points toward the front of the room, so the union is at the observer's left. */
export const US_FLAG_YAW = -Math.PI / 2;

export interface Stripe {
  color: "red" | "white";
  y0: number;
  y1: number;
}

/** Thirteen equal horizontal stripes, red at top and bottom, alternating. */
export function usStripes(h: number): Stripe[] {
  const t = h / US_SPEC.stripes;
  return Array.from({ length: US_SPEC.stripes }, (_, i) => ({
    color: i % 2 === 0 ? "red" : "white",
    y0: i * t,
    y1: (i + 1) * t,
  }));
}

/** The blue union in the top hoist corner (top-left on the face): seven stripes tall, 0.76 of the hoist wide. */
export function usUnion(h: number) {
  return { x0: 0, y0: 0, x1: US_SPEC.unionFly * h, y1: (US_SPEC.unionStripes / US_SPEC.stripes) * h };
}

/**
 * The fifty stars: nine rows alternating six and five, starting with six. Rows of six sit
 * on the even columns of an 11-column grid, rows of five on the odd ones.
 * Returns circumcentres and the outer radius, on the face (y down).
 */
export function usStars(h: number): { centres: [number, number][]; R: number } {
  const u = usUnion(h);
  const rowStep = (u.y1 - u.y0) / (US_SPEC.rows + 1);
  const colStep = (u.x1 - u.x0) / (US_SPEC.columns + 1);
  const centres: [number, number][] = [];
  for (let row = 0; row < US_SPEC.rows; row++) {
    for (let col = row % 2; col < US_SPEC.columns; col += 2) {
      centres.push([u.x0 + (col + 1) * colStep, u.y0 + (row + 1) * rowStep]);
    }
  }
  return { centres, R: (US_SPEC.starDiameter / 2) * h };
}
