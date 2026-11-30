/**
 * The tether workstation, in real metres (PHASES "Phase 9", ADR-012): one place for every number the
 * parts are drawn from, the ports the cables plug into, and the solids a cable must never pass
 * through. Plain numbers and functions, so it is unit-tested; nothing here imports React.
 *
 * Frame: "desk-local". The origin is on the floor under the middle of the desk, +x runs along the
 * desk's length, +y is up, +z is toward the person sitting at it. `toWorld` puts a desk-local point
 * in the room (the desk is at TETHER, turned by TETHER_YAW).
 *
 * Sizes follow real equipment, rounded: a 27-inch photo-editing monitor (active area 598 × 336 mm),
 * a 14-inch laptop (312.6 × 221.2 × 15.5 mm, MagSafe and two Thunderbolt ports on its left side), an
 * apple box (20 × 12 × 8 in for a full one) and a task chair. Brands, logos and brand text are not
 * drawn (RULES 6, 10).
 */
import { TETHER } from "../shots";
import { TETHER_YAW } from "../layout";

export type V3 = [number, number, number];

/** A point in desk-local space, in the room. */
export function toWorld(p: V3): V3 {
  const c = Math.cos(TETHER_YAW), s = Math.sin(TETHER_YAW);
  return [TETHER[0] + p[0] * c + p[2] * s, p[1], TETHER[2] - p[0] * s + p[2] * c];
}
/** A point in the room, in desk-local space. */
export function toDesk(p: V3): V3 {
  const c = Math.cos(TETHER_YAW), s = Math.sin(TETHER_YAW);
  const dx = p[0] - TETHER[0], dz = p[2] - TETHER[2];
  return [dx * c - dz * s, p[1], dx * s + dz * c];
}
/** A direction in desk-local space, as a direction in the room. */
export function dirToWorld(d: V3): V3 {
  const c = Math.cos(TETHER_YAW), s = Math.sin(TETHER_YAW);
  return [d[0] * c + d[2] * s, d[1], -d[0] * s + d[2] * c];
}

/** A part's own frame placed in the desk frame: origin and a turn about y. */
export interface Place {
  at: V3;
  yaw: number;
}
/** A point in a part's own frame, in the desk frame. */
export function inDesk(pl: Place, p: V3): V3 {
  const c = Math.cos(pl.yaw), s = Math.sin(pl.yaw);
  return [pl.at[0] + p[0] * c + p[2] * s, pl.at[1] + p[1], pl.at[2] - p[0] * s + p[2] * c];
}

/* ------------------------------------------------------------------ */
/* The desk                                                             */
/* ------------------------------------------------------------------ */

export const DESK = {
  len: 1.8,
  depth: 0.75,
  /** Height of the working surface. */
  top: 0.75,
  thick: 0.03,
  /** Trestle frames: centre of each leg pair along x, leg section, and where the legs stand in z. */
  frameX: 0.82,
  leg: 0.05,
  legZ: 0.3,
} as const;

/** The hole through the desk for cables, behind the monitor. */
export const GROMMET: V3 = [0.28, DESK.top, -0.31];
export const GROMMET_R = 0.03;

/** The cable basket under the desk's back edge, and the power strip lying in it (sockets up). */
export const BASKET = { x: 0.1, y: 0.655, z: -0.31, len: 1.3, depth: 0.12, wall: 0.07 } as const;
export const STRIP = { x: 0.24, y: 0.655, z: -0.31, len: 0.4, w: 0.07, h: 0.04 } as const;
/** Socket mouths on the strip's top face, along x. */
export const STRIP_SOCKETS: V3[] = [-0.12, -0.04, 0.04, 0.12].map((dx) => [STRIP.x + dx, STRIP.y + STRIP.h, STRIP.z] as V3);
/** Where the strip's own cord leaves it (its +x end). */
export const STRIP_CORD: V3 = [STRIP.x + STRIP.len / 2, STRIP.y + 0.02, STRIP.z];

/** The floor outlet box the strip's cord plugs into: sockets on its face toward the desk. */
export const FLOOR_BOX = { at: [1.05, 0, -0.5] as V3, size: [0.26, 0.09, 0.1] as V3 };
export const FLOOR_BOX_SOCKETS: V3[] = [-0.05, 0.05].map((dx) => [FLOOR_BOX.at[0] + dx, FLOOR_BOX.size[1] * 0.55, FLOOR_BOX.at[2] + FLOOR_BOX.size[2] / 2] as V3);

/* ------------------------------------------------------------------ */
/* The monitor                                                          */
/* ------------------------------------------------------------------ */

export const MONITOR_AT: Place = { at: [0.28, DESK.top, -0.12], yaw: 0 };
export const MONITOR = {
  /** Active picture, 27-inch 16:9. */
  screenW: 0.598,
  screenH: 0.336,
  bezel: 0.009,
  /** The lower edge of the bezel is deeper: it carries the maker's mark and the row of buttons. */
  chin: 0.03,
  /** Centre of the panel above the desk when the stand is at its lowest. */
  centerY: 0.33,
  thick: 0.025,
  baseW: 0.44,
  baseD: 0.23,
  baseZ: -0.015,
  neckW: 0.1,
  neckZ: -0.045,
  /** Rear housing the ports sit under. */
  rearW: 0.42,
  rearH: 0.2,
  rearD: 0.035,
  hoodDepth: 0.2,
} as const;
/** The rear housing's centre height, and the underside the ports face down from. */
export const REAR_Y = MONITOR.centerY - 0.02;
const portsY = REAR_Y - MONITOR.rearH / 2;
const portsZ = -MONITOR.thick / 2 - MONITOR.rearD / 2;
/** Ports on the underside of the rear housing, monitor-local. */
export const MONITOR_PORTS = {
  usbc: [-0.1, portsY, portsZ] as V3,
  mains: [0.1, portsY, portsZ] as V3,
};

/* ------------------------------------------------------------------ */
/* The laptop                                                           */
/* ------------------------------------------------------------------ */

export const LAPTOP_AT: Place = { at: [-0.5, DESK.top, 0.02], yaw: 0.14 };
export const LAPTOP = { w: 0.3126, d: 0.2212, h: 0.0155, lidTilt: 0.34 } as const;
/** Ports on the left side, laptop-local, front to back: MagSafe, Thunderbolt 1, Thunderbolt 2, headphones. */
export const LAPTOP_PORTS = {
  magsafe: [-LAPTOP.w / 2, 0.0075, 0.075] as V3,
  tb1: [-LAPTOP.w / 2, 0.0075, 0.03] as V3,
  tb2: [-LAPTOP.w / 2, 0.0075, -0.01] as V3,
  audio: [-LAPTOP.w / 2, 0.0075, -0.055] as V3,
};

/* ------------------------------------------------------------------ */
/* The chair                                                            */
/* ------------------------------------------------------------------ */

export const CHAIR_AT: Place = { at: [0.05, 0, 0.82], yaw: 0.18 };
/** A high-back mesh chair with a headrest: `backH` is from the top of the seat to the top of the headrest. */
export const CHAIR = { seatY: 0.47, seatW: 0.5, seatD: 0.48, baseR: 0.33, backH: 0.9 } as const;

/* ------------------------------------------------------------------ */
/* Apple boxes beside the desk                                          */
/* ------------------------------------------------------------------ */

export const INCH = 0.0254;
export type AppleKind = "full" | "half" | "quarter";
/** Real sizes: 20 × 12 in, 8 / 4 / 2 in tall. */
export const APPLE: Record<AppleKind, V3> = {
  full: [20 * INCH, 8 * INCH, 12 * INCH],
  half: [20 * INCH, 4 * INCH, 12 * INCH],
  quarter: [20 * INCH, 2 * INCH, 12 * INCH],
};
export interface AppleSpot {
  kind: AppleKind;
  place: Place;
}
/** A full box with a half box on it, and a quarter box lying beside them (desk-local). */
export const APPLE_BOXES: AppleSpot[] = [
  { kind: "full", place: { at: [1.55, APPLE.full[1] / 2, 0.22], yaw: 0.12 } },
  { kind: "half", place: { at: [1.56, APPLE.full[1] + APPLE.half[1] / 2, 0.23], yaw: -0.1 } },
  { kind: "quarter", place: { at: [1.2, APPLE.quarter[1] / 2, 0.75], yaw: 0.6 } },
];

/* ------------------------------------------------------------------ */
/* Solids a cable must stay out of                                      */
/* ------------------------------------------------------------------ */

export interface Solid {
  id: string;
  min: V3;
  max: V3;
}

/** The axis-aligned box of a box of size `s` centred at `at`, turned by `yaw`, in the desk frame. */
function turned(id: string, at: V3, s: V3, yaw: number): Solid {
  const c = Math.abs(Math.cos(yaw)), sn = Math.abs(Math.sin(yaw));
  const hx = (s[0] * c + s[2] * sn) / 2, hz = (s[0] * sn + s[2] * c) / 2;
  return { id, min: [at[0] - hx, at[1] - s[1] / 2, at[2] - hz], max: [at[0] + hx, at[1] + s[1] / 2, at[2] + hz] };
}

/** Solids in the desk frame. Thin things (the laptop's lid, the hood) are boxes that enclose them. */
export function deskSolids(): Solid[] {
  const out: Solid[] = [];
  out.push({ id: "desk:top", min: [-DESK.len / 2, DESK.top - DESK.thick, -DESK.depth / 2], max: [DESK.len / 2, DESK.top, DESK.depth / 2] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * DESK.frameX, z = sz * DESK.legZ, h = DESK.leg / 2;
      out.push({ id: `desk:leg${sx}${sz}`, min: [x - h, 0, z - h], max: [x + h, DESK.top - DESK.thick, z + h] });
    }
    // the foot runner on the floor under each frame
    out.push({ id: `desk:foot${sx}`, min: [sx * DESK.frameX - 0.025, 0, -0.4], max: [sx * DESK.frameX + 0.025, 0.03, 0.4] });
    // the rail between the legs of a frame, just under the top
    out.push({ id: `desk:rail${sx}`, min: [sx * DESK.frameX - 0.02, DESK.top - DESK.thick - 0.07, -DESK.legZ], max: [sx * DESK.frameX + 0.02, DESK.top - DESK.thick, DESK.legZ] });
  }
  // the basket is open at the top and both ends: a floor and two walls, so a cable may lie in it
  const bx0 = BASKET.x - BASKET.len / 2, bx1 = BASKET.x + BASKET.len / 2, bz0 = BASKET.z - BASKET.depth / 2, bz1 = BASKET.z + BASKET.depth / 2;
  out.push({ id: "basket:floor", min: [bx0, BASKET.y - 0.01, bz0], max: [bx1, BASKET.y, bz1] });
  out.push({ id: "basket:back", min: [bx0, BASKET.y, bz0 - 0.004], max: [bx1, BASKET.y + BASKET.wall, bz0 + 0.004] });
  out.push({ id: "basket:front", min: [bx0, BASKET.y, bz1 - 0.004], max: [bx1, BASKET.y + BASKET.wall, bz1 + 0.004] });
  out.push({ id: "strip", min: [STRIP.x - STRIP.len / 2, STRIP.y, STRIP.z - STRIP.w / 2], max: [STRIP.x + STRIP.len / 2, STRIP.y + STRIP.h, STRIP.z + STRIP.w / 2] });
  // the monitor: base, neck, and the panel with its rear housing and hood, in one box each
  const m = MONITOR_AT;
  const mb = turned("monitor:base", inDesk(m, [0, 0.007, MONITOR.baseZ]), [MONITOR.baseW, 0.014, MONITOR.baseD], m.yaw);
  out.push(mb);
  out.push(turned("monitor:neck", inDesk(m, [0, 0.16, MONITOR.neckZ]), [MONITOR.neckW, 0.3, 0.03], m.yaw));
  const pw = MONITOR.screenW + 2 * MONITOR.bezel, ph = MONITOR.screenH + MONITOR.bezel + MONITOR.chin;
  // the panel and its hood, from the panel's back face to the hood's front edge
  out.push(turned("monitor:panel", inDesk(m, [0, MONITOR.centerY, (MONITOR.hoodDepth - MONITOR.thick / 2) / 2]), [pw, ph, MONITOR.hoodDepth + MONITOR.thick / 2], m.yaw));
  out.push(turned("monitor:rear", inDesk(m, [0, REAR_Y, -MONITOR.thick / 2 - MONITOR.rearD / 2]), [MONITOR.rearW, MONITOR.rearH, MONITOR.rearD], m.yaw));
  // the laptop: one box that encloses base and open lid
  const l = LAPTOP_AT;
  out.push(turned("laptop", inDesk(l, [0, 0.11, -0.02]), [LAPTOP.w, 0.22, LAPTOP.d], l.yaw));
  // the chair: seat, back and base as one column and a seat box
  const ch = CHAIR_AT;
  out.push(turned("chair:seat", inDesk(ch, [0, CHAIR.seatY, 0]), [CHAIR.seatW, 0.08, CHAIR.seatD], ch.yaw));
  out.push(turned("chair:back", inDesk(ch, [0, CHAIR.seatY + CHAIR.backH / 2 + 0.05, CHAIR.seatD / 2 + 0.02]), [CHAIR.seatW, CHAIR.backH, 0.06], ch.yaw));
  out.push(turned("chair:base", inDesk(ch, [0, 0.06, 0]), [CHAIR.baseR * 2, 0.12, CHAIR.baseR * 2], ch.yaw));
  APPLE_BOXES.forEach((a, i) => out.push(turned(`apple:${i}`, a.place.at, APPLE[a.kind], a.place.yaw)));
  out.push({ id: "floorbox", min: [FLOOR_BOX.at[0] - FLOOR_BOX.size[0] / 2, 0, FLOOR_BOX.at[2] - FLOOR_BOX.size[2] / 2], max: [FLOOR_BOX.at[0] + FLOOR_BOX.size[0] / 2, FLOOR_BOX.size[1], FLOOR_BOX.at[2] + FLOOR_BOX.size[2] / 2] });
  return out;
}

/** The same solids in the room. The desk is turned by a quarter turn, so a box stays a box. */
export function worldSolids(): Solid[] {
  return deskSolids().map((s) => {
    const a = toWorld(s.min), b = toWorld(s.max);
    return { id: s.id, min: [Math.min(a[0], b[0]), s.min[1], Math.min(a[2], b[2])] as V3, max: [Math.max(a[0], b[0]), s.max[1], Math.max(a[2], b[2])] as V3 };
  });
}
