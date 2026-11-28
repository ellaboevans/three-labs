/**
 * The lightmap's layout (ADR-002 "Phase 4 notes"): where each baked surface sits in the one
 * texture both moods share. Plain numbers, so it is unit-tested.
 *
 * Charts are laid out by real size in a square of ATLAS_M metres, so every surface gets the same
 * texel density (the flags get 1.5 times that: their folds are fine detail, and they are identity).
 * Charts are at least GUTTER_M apart and from the edge, so filtering never reaches a neighbour.
 *
 * Each surface's own `uv` already runs over it in a known way; `chartUv` turns that into the
 * second UV set (`uv1`) the lightmap is read with. The bake writes with the same coordinates.
 */
import { CYC, ROOM } from "../shots";
import { FLAG_H, FLAG_W, US_FLAG_H, US_FLAG_W } from "../flagGeometry";

export const ATLAS_M = 41.2;
export const GUTTER_M = 0.4;
const FLAG_DENSITY = 1.5;

const W = ROOM.x1 - ROOM.x0; // 24
const D = ROOM.z1 - ROOM.z0; // 16
const H = ROOM.h; // 7
/** The cyc's profile: floor run, quarter-round fillet (radius 2), wall to the ceiling. */
export const SWEEP_LENGTH = CYC.floorZ + 1 + (Math.PI / 2) * 2 + (ROOM.h - 2);
const SWEEP_W = CYC.halfW * 2; // 9

export type ChartId = "floor" | "wallBack" | "wallFront" | "wallLeft" | "wallRight" | "sweep" | "capL" | "capR" | "flagGH" | "flagUS";

export interface Chart {
  /** Bottom-left corner and size in the atlas, metres. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** From the surface's own uv to metres inside the chart: a = u·su + ou, b = v·sv + ov. */
  su: number;
  sv: number;
  ou: number;
  ov: number;
  /** Walls do not shadow the bake's fill light (it stands in for light bouncing inside the room). */
  group: "solid" | "wall";
}

const plane = (x: number, y: number, w: number, h: number, group: Chart["group"]): Chart => ({ x, y, w, h, su: w, sv: h, ou: 0, ov: 0, group });
const G = GUTTER_M;

export const CHARTS: Record<ChartId, Chart> = {
  // planes: uv runs 0..1 across the surface
  floor: plane(G, G, W, D, "solid"),
  wallLeft: plane(W + 2 * G, G, D, H, "wall"),
  wallRight: plane(W + 2 * G, H + 2 * G, D, H, "wall"),
  wallBack: plane(G, D + 2 * G, W, H, "wall"),
  wallFront: plane(G, D + H + 3 * G, W, H, "wall"),
  // the cyc sweep: its uv is (across, along the profile) in units of 2.5 m
  sweep: { x: W + 2 * G, y: 2 * H + 3 * G, w: SWEEP_W, h: Math.ceil(SWEEP_LENGTH * 10) / 10, su: 2.5, sv: 2.5, ou: 0, ov: 0, group: "solid" },
  // the cyc's end caps: a ShapeGeometry whose uv is the shape's own x (1..3) and y (0..2)
  capL: { x: W + SWEEP_W + 3 * G, y: 2 * H + 3 * G, w: 2, h: 2, su: 1, sv: 1, ou: -1, ov: 0, group: "solid" },
  capR: { x: W + SWEEP_W + 2 + 4 * G, y: 2 * H + 3 * G, w: 2, h: 2, su: 1, sv: 1, ou: -1, ov: 0, group: "solid" },
  // the flags' cloth: uv runs 0..1 across the cloth
  flagGH: plane(W + SWEEP_W + 3 * G, 2 * H + 2 + 4 * G, FLAG_W * FLAG_DENSITY, FLAG_H * FLAG_DENSITY, "solid"),
  flagUS: plane(W + SWEEP_W + 3 * G, 2 * H + 2 + FLAG_H * FLAG_DENSITY + 5 * G, US_FLAG_W * FLAG_DENSITY, US_FLAG_H * FLAG_DENSITY, "solid"),
};

/** `uv1` for a surface, from its own uv (pairs). */
export function chartUv(id: ChartId, uv: ArrayLike<number>): Float32Array {
  const c = CHARTS[id];
  const out = new Float32Array(uv.length);
  for (let i = 0; i < uv.length; i += 2) {
    out[i] = (c.x + uv[i] * c.su + c.ou) / ATLAS_M;
    out[i + 1] = (c.y + uv[i + 1] * c.sv + c.ov) / ATLAS_M;
  }
  return out;
}

/** Which chart an atlas coordinate (0..1) falls in, or null in a gutter. `slack` (metres) widens the charts. */
export function chartAt(u: number, v: number, slack = 0): ChartId | null {
  const x = u * ATLAS_M, y = v * ATLAS_M;
  for (const id of Object.keys(CHARTS) as ChartId[]) {
    const c = CHARTS[id];
    if (x >= c.x - slack && x <= c.x + c.w + slack && y >= c.y - slack && y <= c.y + c.h + slack) return id;
  }
  return null;
}

/** Centimetres of surface per texel at a lightmap size (flags: divide by 1.5). */
export const texelCm = (res: number) => (ATLAS_M / res) * 100;
