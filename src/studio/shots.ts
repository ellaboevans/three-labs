import type { Vec3 } from "./lights";
import { GALLERY_NAME } from "./gallery/works";

/** The room: a converted warehouse studio. Units are metres. */
export const ROOM = { x0: -12, x1: 12, z0: -3, z1: 13, h: 7 } as const;
/** Half-width of the painted cyc wall, and how far its floor runs toward the camera. */
export const CYC = { halfW: 4.5, floorZ: 9 } as const;
/** The tether station: laptop and monitor the photographer shoots to. */
export const TETHER: Vec3 = [6.9, 0, 3.8];

/* ---------- the shooting camera ---------- */

export interface CamPose {
  /** Degrees around the subject; 0 is straight on from the front. */
  az: number;
  /** Lens height above the floor. */
  h: number;
  /** Horizontal distance from the subject. */
  dist: number;
  focal: number;
  aperture: number;
  /** Height of the point it looks at. */
  ty: number;
}

export function poseToPos(p: CamPose): Vec3 {
  const a = (p.az * Math.PI) / 180;
  return [Math.sin(a) * p.dist, p.h, Math.cos(a) * p.dist];
}

/** Distance from the lens to the plane of focus: the near face of the product (`radius` in set units). */
export function focusDistance(p: CamPose, radius = 0.45): number {
  const [x, y, z] = poseToPos(p);
  return Math.max(0.1, Math.hypot(x, y - p.ty, z) - radius);
}

export interface Shot {
  key: string;
  label: string;
  blurb: string;
  pose: CamPose;
}

/** The shots a product photographer actually runs through on a bottle. */
export const SHOTS: Shot[] = [
  {
    key: "hero",
    label: "Hero 3/4",
    blurb: "Slightly off-axis and a touch above, 50 mm. The catalogue hero.",
    pose: { az: 24, h: 1.2, dist: 5.8, focal: 50, aperture: 4, ty: 0.85 },
  },
  {
    key: "front",
    label: "Front",
    blurb: "Dead centre at label height, 50 mm. The clean packshot.",
    pose: { az: 0, h: 0.95, dist: 5.2, focal: 50, aperture: 5.6, ty: 0.85 },
  },
  {
    key: "low",
    label: "Low hero",
    blurb: "Lens near the floor looking up, 35 mm. Makes the bottle monumental.",
    pose: { az: 14, h: 0.28, dist: 3.8, focal: 35, aperture: 4, ty: 1.05 },
  },
  {
    key: "high",
    label: "High 45°",
    blurb: "Raised and angled down, 50 mm. Shows the shoulder, cap and the surface.",
    pose: { az: -26, h: 3.0, dist: 4.4, focal: 50, aperture: 5.6, ty: 0.7 },
  },
  {
    key: "macro",
    label: "Label macro",
    blurb: "135 mm close in, wide open. Only the label is sharp.",
    pose: { az: 10, h: 0.92, dist: 3.1, focal: 135, aperture: 2.8, ty: 0.9 },
  },
  {
    key: "overhead",
    label: "Overhead",
    blurb: "Straight down from a boom, 28 mm. The flat-lay view.",
    pose: { az: 0, h: 4.1, dist: 0.5, focal: 28, aperture: 8, ty: 0.3 },
  },
];

export const DEFAULT_POSE: CamPose = SHOTS[0].pose;

/* ---------- views of the room (Studio mode) ---------- */

export interface RoomView {
  key: string;
  label: string;
  pos: Vec3;
  target: Vec3;
}

/** The Studio-view camera's vertical field of view, degrees. (Walking widens it; the shooting camera has its own lens.) */
export const STUDIO_FOV = 45;

export const VIEWS: RoomView[] = [
  // Wide: from the front of the room, a little right of centre, looking across the set to the back-left
  // corner, so the whole Ghana flag is in frame and clear of the control panel (ADR-007; flag.test.ts
  // checks it). Reframed 2026-11-29: from the old place by the windows only the flag's edge showed.
  { key: "wide", label: "Wide", pos: [1.25, 3.3, 12.3], target: [-3.5, 1.25, 1.6] },
  { key: "set", label: "Set", pos: [4.4, 5.6, 7.8], target: [0, 0.85, 0] },
  { key: "tether", label: "Tether", pos: [2.4, 1.8, 7.2], target: [6.9, 0.9, 3.8] },
  { key: "plan", label: "Plan", pos: [0.01, 15.5, 5.2], target: [0, 0, 4.6] },
  // The gallery (its name is GALLERY_NAME): standing with your back to the set, facing the framed pictures and the
  // title plate on the front wall (PRD-006, ADR-013; gallery.test.ts checks that all of them are in
  // the picture). Its key stays "gallery" (saved setups name it); its label is the gallery's name.
  // The view stays if the gallery is ever emptied, so a saved setup that names it still opens.
  { key: "gallery", label: GALLERY_NAME.name, pos: [0, 1.8, 5.8], target: [0, 1.5, 13] },
];

/**
 * Where a point in the room lands in a Studio view's picture: x and y from -1 (left, bottom) to 1
 * (right, top), and its depth in front of the camera (negative: behind it). `aspect` is the
 * picture's width over its height. Plain maths, matching the camera three.js builds from the same
 * position, target and field of view, so framing can be unit-tested.
 */
export function viewPoint(view: Pick<RoomView, "pos" | "target">, p: Vec3, aspect: number, fov = STUDIO_FOV): { x: number; y: number; depth: number } {
  const f = [view.target[0] - view.pos[0], view.target[1] - view.pos[1], view.target[2] - view.pos[2]];
  const fl = Math.hypot(f[0], f[1], f[2]) || 1;
  f[0] /= fl; f[1] /= fl; f[2] /= fl;
  // right = forward × up (0, 1, 0); up' = right × forward
  let r = [-f[2], 0, f[0]];
  const rl = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / rl, 0, r[2] / rl];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [p[0] - view.pos[0], p[1] - view.pos[1], p[2] - view.pos[2]];
  const depth = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  const t = Math.tan((fov * Math.PI) / 360);
  return { x: (d[0] * r[0] + d[2] * r[2]) / depth / (t * aspect), y: (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / depth / t, depth };
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
