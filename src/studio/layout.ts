/**
 * Where the room's set dressing stands. Plain numbers, shared by the props that draw it (`room.tsx`)
 * and the collision proxies the first-person walk bumps into (`walk/proxies.ts`), so the two cannot
 * drift apart. Moving anything here moves a static, baked prop: re-bake (RULES 25a).
 */
import type { Vec3 } from "./lights";
import { ROOM } from "./shots";

export type FlagKind = "black" | "white" | "silver" | "none";

export interface CStandSpot {
  pos: [number, number];
  /** Height of the riser's top. */
  h: number;
  /** Turns the legs and, with 0.9 added, the arm. */
  yaw: number;
  armLen: number;
  flag: FlagKind;
  /** The flag's turn about the arm's tip. */
  flagRot: number;
}

/** A C-stand's three legs reach this far from the riser. */
export const CSTAND_LEG = 0.62;
/** The flag on a C-stand's arm: a square cloth in a slightly larger frame, hung 0.12 m below the tip. */
export const CSTAND_FLAG = { size: 0.94, cloth: 0.9, drop: 0.12 } as const;

/** Stands holding flags and a silver reflector around the set. */
export const C_STANDS: CStandSpot[] = [
  { pos: [-5.4, 1.4], h: 1.9, yaw: 0.4, armLen: 1.1, flag: "black", flagRot: 0.7 },
  { pos: [-5.9, 3.4], h: 1.6, yaw: 1.6, armLen: 0.9, flag: "white", flagRot: 0.9 },
  { pos: [5.6, -1.2], h: 2.0, yaw: 2.6, armLen: 1.1, flag: "silver", flagRot: -0.8 },
  { pos: [5.4, 8.4], h: 1.5, yaw: 3.4, armLen: 0.8, flag: "none", flagRot: 0 },
];

/** The tip of a C-stand's arm, relative to the stand. */
export const cStandTip = (s: CStandSpot): Vec3 => [Math.cos(s.yaw + 0.9) * s.armLen, s.h + 0.06, Math.sin(s.yaw + 0.9) * s.armLen];

/** V-flats leaning on the back wall: two 1.2 × 2.4 m boards hinged at the middle, each opened this far. */
export const V_FLATS: { pos: [number, number]; yaw: number }[] = [
  { pos: [-8.6, ROOM.z0 + 0.55], yaw: 0.05 },
  { pos: [-6.9, ROOM.z0 + 0.5], yaw: -0.1 },
];
export const V_FLAT_OPEN = 0.55;
export const V_FLAT_BOARD = { w: 1.2, h: 2.4 } as const;

/** Road cases under the windows: centre, size and turn. Every other one has a second case on top. */
export const ROAD_CASE_ZS = [1.6, 3.4, 5.2, 7.0, 9.0];
export function roadCases(): { p: Vec3; s: Vec3; yaw: number; top: { p: Vec3; s: Vec3; yaw: number } | null }[] {
  return ROAD_CASE_ZS.map((z, i) => ({
    p: [ROOM.x0 + 0.5, 0.26, z],
    s: [0.6, 0.52, 0.9 + (i % 2) * 0.2],
    yaw: 0.02 * i,
    top: i % 2 === 0 ? { p: [ROOM.x0 + 0.5, 0.78, z], s: [0.56, 0.5, 0.8], yaw: -0.03 } : null,
  }));
}

/** The rack of backdrop paper rolls against the back wall (its left end; the rolls run +x). */
export const PAPER_ROLLS_AT: Vec3 = [5.8, 0, ROOM.z0 + 0.45];

/** The lounge corner: sofa, coffee table, rug and a plant. */
export const LOUNGE = { pos: [-8.2, 0, 10.6] as Vec3, yaw: 0.25 } as const;

/** Power distribution boxes the light stands' cables run to. */
export const DISTRO: Record<"L" | "R", Vec3> = { L: [-5.4, 0.1, -1.8], R: [5.4, 0.1, -1.8] };
export const DISTRO_SIZE: Vec3 = [0.34, 0.2, 0.24];

/** The tether station faces the set: its desk runs along z. */
export const TETHER_YAW = -Math.PI / 2;

/** The "Props" switch: a chrome ball, a wooden cube and a black cylinder on the cyc floor. Not baked. */
export const SET_PROPS = {
  ball: { p: [-2.3, 0.5, -0.9] as Vec3, r: 0.5 },
  cube: { p: [2.4, 0.42, -0.9] as Vec3, size: 0.84, yaw: 0.55 },
  drum: { p: [1.7, 0.28, 1.5] as Vec3, r: 0.36, h: 0.56 },
} as const;

/** The "Black cards" switch: a 1.2 × 1.7 m card on a stand either side of the turntable, turned in. */
export const CARDS = { x: 1.55, z: 0.5, yaw: 0.35, w: 1.2, h: 1.7, y: 0.95, base: 0.3 } as const;
