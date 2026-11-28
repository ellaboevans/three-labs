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
  const r = R * STAR_INNER_RATIO;
  const cx = w / 2;
  const cy = band + R;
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
export function drape(u: number, v: number): number {
  const swag = 0.5 - 0.5 * Math.cos(2 * Math.PI * 6 * u);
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

export function clothGeometry(nx: number = CLOTH_SEGMENTS.x, ny: number = CLOTH_SEGMENTS.y): ClothData {
  const cols = nx + 1;
  const rows = ny + 1;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  for (let j = 0; j < rows; j++) {
    const v = j / ny; // 0 at the top
    for (let i = 0; i < cols; i++) {
      const u = i / nx;
      const k = j * cols + i;
      positions[k * 3] = (u - 0.5) * FLAG_W;
      positions[k * 3 + 1] = (0.5 - v) * FLAG_H;
      positions[k * 3 + 2] = drape(u, v);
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
