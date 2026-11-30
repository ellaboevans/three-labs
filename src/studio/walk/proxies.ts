/**
 * Collision proxies for the first-person walk (ADR-005 item 7, PRD-004 stage A): simple shapes
 * that stand in for the room, the props and the stands. Plain data and pure functions, so it is
 * unit-tested (walk.test.ts) and the same list drives the physics in the browser and in Node.
 *
 * Placements come from the modules that draw the things (`layout.ts`, `shots.ts`, the lights'
 * own math), so a proxy follows its prop. Sizes are a little generous: a proxy must contain every
 * part of its prop between the ankles and just above the head (`BAND`), or the walker could put
 * its face through it. The dev coverage check (`__walk.coverage()`) tests exactly that against the
 * drawn meshes.
 *
 * Floor-level things (tape marks, the rug, cables) are not obstacles: you step over them.
 */
import { depthFor } from "../softboxGeo";
import { panelDims, SUBJECT_Y, type LightCfg, type Vec3 } from "../lights";
import { CYC, poseToPos, ROOM, TETHER, type CamPose } from "../shots";
import { TURNTABLE_RADIUS } from "../products/catalog";
import {
  C_STANDS,
  CARDS,
  CSTAND_FLAG,
  CSTAND_LEG,
  cStandTip,
  DISTRO,
  DISTRO_SIZE,
  LOUNGE,
  PAPER_ROLLS_AT,
  roadCases,
  SET_PROPS,
  TETHER_YAW,
  V_FLAT_BOARD,
  V_FLAT_OPEN,
  V_FLATS,
} from "../layout";

/** A quaternion, x y z w. */
export type Quat = [number, number, number, number];

export type Proxy =
  /** A box: centre, half extents, rotation. */
  | { kind: "box"; c: Vec3; h: Vec3; q: Quat; tag: string }
  /** An upright cylinder: centre, radius, half height. */
  | { kind: "cyl"; c: Vec3; r: number; hh: number; tag: string }
  | { kind: "ball"; c: Vec3; r: number; tag: string };

/**
 * Heights the proxies must cover: anything drawn between these, inside the room, is either inside
 * a proxy or out of reach. Below 10 cm: things you step over (cables, which bow up to 8 cm between
 * a stand and its power box; gaffer tape; the rug; the foot of the cyc's curve). Above 1.87 m:
 * higher than the walker's head (1.82 m), and at least 0.27 m above the eye, so the camera's near
 * plane (0.15 m) never cuts into it.
 */
export const BAND = { low: 0.1, high: 1.87 } as const;
/**
 * Every proxy that reaches into the band is made an upright column from the floor to at least
 * this height (`columns`). The walker then only ever touches vertical faces, so it slides
 * level and can never be pushed up, down or into anything; and you cannot duck under a
 * softbox or a C-stand's arm, which is as it should be.
 */
export const COLUMN_TOP = 2.0;

/**
 * How far in from each wall the walls' proxies reach. Window sills, door frames and baseboards
 * stand up to 0.25 m proud of the brick; this keeps the walker's face off them.
 */
export const WALL_BAND = 0.25;

/** Turn about the vertical axis, as three.js `rotation.y` does. */
export const yawQ = (yaw: number): Quat => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
const IDENT: Quat = [0, 0, 0, 1];

/** Rotate a vector by a quaternion. */
export function rotate(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q;
  const [vx, vy, vz] = v;
  // t = 2 q.xyz × v ; v' = v + w t + q.xyz × t
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}
const conj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** A box placed in a group that sits at `at` turned by `yaw` (how the props are written). */
function boxIn(tag: string, at: Vec3, yaw: number, local: Vec3, half: Vec3, localYaw = 0): Proxy {
  return { kind: "box", tag, c: add(at, rotate(yawQ(yaw), local)), h: half, q: yawQ(yaw + localYaw) };
}
const cyl = (tag: string, x: number, z: number, r: number, y0: number, y1: number): Proxy => ({ kind: "cyl", tag, c: [x, (y0 + y1) / 2, z], r, hh: (y1 - y0) / 2 });

/** Is the point inside the proxy, grown by `tol` metres? */
export function contains(p: Proxy, pt: Vec3, tol = 0): boolean {
  const d: Vec3 = [pt[0] - p.c[0], pt[1] - p.c[1], pt[2] - p.c[2]];
  if (p.kind === "ball") return Math.hypot(d[0], d[1], d[2]) <= p.r + tol;
  if (p.kind === "cyl") return Math.abs(d[1]) <= p.hh + tol && Math.hypot(d[0], d[2]) <= p.r + tol;
  const l = rotate(conj(p.q), d);
  return Math.abs(l[0]) <= p.h[0] + tol && Math.abs(l[1]) <= p.h[1] + tol && Math.abs(l[2]) <= p.h[2] + tol;
}

/* ------------------------------------------------------------------ */
/* The room and its fixed dressing                                     */
/* ------------------------------------------------------------------ */

/** Everything that never moves: walls, the cyc, the turntable and the set dressing. */
export function staticProxies(): Proxy[] {
  return columns(rawStatic());
}
function rawStatic(): Proxy[] {
  const out: Proxy[] = [];
  const { x0, x1, z0, z1, h } = ROOM;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0;
  const t = 1; // walls are 1 m thick outside the room, so nothing tunnels through
  out.push(
    { kind: "box", tag: "wall:left", c: [x0 - t / 2 + WALL_BAND / 2, h / 2, cz], h: [(t + WALL_BAND) / 2, h / 2, D / 2 + t], q: IDENT },
    { kind: "box", tag: "wall:right", c: [x1 + t / 2 - WALL_BAND / 2, h / 2, cz], h: [(t + WALL_BAND) / 2, h / 2, D / 2 + t], q: IDENT },
    { kind: "box", tag: "wall:back", c: [cx, h / 2, z0 - t / 2 + WALL_BAND / 2], h: [W / 2 + t, h / 2, (t + WALL_BAND) / 2], q: IDENT },
    { kind: "box", tag: "wall:front", c: [cx, h / 2, z1 + t / 2 - WALL_BAND / 2], h: [W / 2 + t, h / 2, (t + WALL_BAND) / 2], q: IDENT },
  );

  // The cyc: you walk on its floor, up to where the cove starts to rise (5 cm up at z = -1.4).
  const coveStart = -1.4;
  out.push({ kind: "box", tag: "cyc:cove", c: [0, h / 2, (z0 + coveStart) / 2], h: [CYC.halfW, h / 2, (coveStart - z0) / 2], q: IDENT });
  for (const s of [-1, 1]) out.push({ kind: "box", tag: "cyc:cap", c: [s * CYC.halfW, 1, -2], h: [0.06, 1, 1], q: IDENT });

  // The turntable and whatever stands on it, up to the ceiling.
  out.push(cyl("turntable", 0, 0, TURNTABLE_RADIUS, 0, h));

  // C-stands: the legs and riser, the arm, and the flag on the arm.
  for (const s of C_STANDS) {
    const at: Vec3 = [s.pos[0], 0, s.pos[1]];
    out.push(cyl("cstand", at[0], at[2], CSTAND_LEG + 0.03, 0, s.h + 0.05));
    const tip = cStandTip(s);
    const len = s.armLen;
    const phi = s.yaw + 0.9; // the arm points along (cos φ, sin φ)
    out.push(boxIn("cstand:arm", at, 0, [tip[0] / 2, s.h + 0.03, tip[2] / 2], [len / 2 + 0.04, 0.06, 0.04], -phi));
    if (s.flag !== "none") {
      const half = CSTAND_FLAG.size / 2 + 0.02;
      out.push(boxIn("cstand:flag", add(at, tip), 0, [0, -CSTAND_FLAG.drop, -0.006], [half, half, 0.04], s.flagRot));
    }
  }

  // V-flats: two boards each, hinged at the middle.
  for (const v of V_FLATS) {
    const at: Vec3 = [v.pos[0], 0, v.pos[1]];
    const { w, h: bh } = V_FLAT_BOARD;
    for (const [rot, k] of [[-V_FLAT_OPEN, 1], [V_FLAT_OPEN, -1]] as const) {
      out.push(boxIn("vflat", at, v.yaw + rot, [k * (w / 2), bh / 2, 0.007], [w / 2 + 0.02, bh / 2, 0.04]));
    }
  }

  // Road cases under the windows (the handles and rims stand a little proud).
  for (const c of roadCases()) {
    const top = c.top ? c.top.p[1] + c.top.s[1] / 2 : c.p[1] + c.s[1] / 2;
    out.push(boxIn("roadcase", [c.p[0], top / 2, c.p[2]], c.yaw, [0, 0, 0], [c.s[0] / 2 + 0.03, top / 2, c.s[2] / 2 + 0.04]));
  }

  // The paper rolls on their rack against the back wall (seven rolls 2.7 m tall, leaning a little).
  out.push(boxIn("paperrolls", PAPER_ROLLS_AT, 0, [1.05, 1.39, 0], [1.2, 1.39, 0.3]));

  // The tether station: desk with monitor and laptop, its task chair, the stack of apple boxes beside it
  // (PHASES "Phase 9"). The boxes under 10 cm (the quarter box, the floor outlet boxes) are stepped over.
  const T: Vec3 = [TETHER[0], 0, TETHER[2]];
  // (0.97 reaches the tether cable where it hangs past the desk's end)
  out.push(boxIn("tether:desk", T, TETHER_YAW, [0, 0.55, 0], [0.97, 0.55, 0.41]));
  out.push(boxIn("tether:chair", T, TETHER_YAW, [0.05, 0.55, 0.9], [0.37, 0.55, 0.4]));
  out.push(boxIn("tether:appleboxes", T, TETHER_YAW, [1.55, 0.153, 0.22], [0.28, 0.153, 0.2]));

  // The lounge: sofa, coffee table, the plant in its pot.
  out.push(boxIn("lounge:sofa", LOUNGE.pos, LOUNGE.yaw, [0, 0.45, 0.775], [1.22, 0.45, 0.49]));
  out.push(boxIn("lounge:table", LOUNGE.pos, LOUNGE.yaw, [0, 0.12, -0.6], [0.52, 0.12, 0.3]));
  {
    const p = add(LOUNGE.pos, rotate(yawQ(LOUNGE.yaw), [1.9, 0, 0.9]));
    out.push(cyl("lounge:plant", p[0], p[2], 0.36, 0, 1.55));
  }

  // The power distribution boxes the light stands' cables run to, with the cables rising into them.
  for (const k of ["L", "R"] as const) {
    const [x, , z] = DISTRO[k];
    out.push({ kind: "box", tag: "distro", c: [x, 0.12, z], h: [DISTRO_SIZE[0] / 2 + 0.12, 0.12, DISTRO_SIZE[2] / 2 + 0.18], q: IDENT });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Things that move with the scene document                            */
/* ------------------------------------------------------------------ */

/** A unit quaternion that turns +Z toward `dir` with +Y kept up (three.js `lookAt` for objects). */
export function lookQ(dir: Vec3): Quat {
  const n = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const z: Vec3 = [dir[0] / n, dir[1] / n, dir[2] / n];
  // x = up × z, y = z × x
  let x: Vec3 = [z[2], 0, -z[0]];
  const xl = Math.hypot(x[0], x[2]);
  x = xl < 1e-9 ? [1, 0, 0] : [x[0] / xl, 0, x[2] / xl];
  const y: Vec3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  // rotation matrix columns x, y, z → quaternion
  const m00 = x[0], m11 = y[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    return [(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, 0.25 / s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return [0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return [(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s];
}

/** A light on its stand: the softbox and monolight, and the stand's legs and column. */
export function lightProxies(l: Pick<LightCfg, "pos" | "shape" | "size">, tag: string): Proxy[] {
  const [x, y, z] = l.pos;
  const [w, h] = panelDims(l.shape, l.size);
  const depth = depthFor(w, h);
  const fwd: Vec3 = [-x, SUBJECT_Y - y, -z];
  const q = lookQ(fwd);
  const n = Math.hypot(...fwd) || 1;
  const back = depth + 0.22; // where the monolight sits, behind the speed ring
  const M: Vec3 = [x - (fwd[0] / n) * back, y - (fwd[1] / n) * back, z - (fwd[2] / n) * back];
  // the softbox from its front face back to the end of the monolight, in its own frame
  const zFront = 0.08, zBack = -(back + 0.22);
  const hx = Math.max(w / 2, 0.2) + 0.08, hy = Math.max(h / 2, 0.2) + 0.08;
  const centre = add([x, y, z], rotate(q, [0, 0, (zFront + zBack) / 2]));
  const topY = Math.max(0.9, M[1] - 0.34);
  return [
    { kind: "box", tag: `${tag}:softbox`, c: centre, h: [hx, hy, (zFront - zBack) / 2], q },
    cyl(`${tag}:stand`, M[0], M[2], 0.7, 0, Math.max(topY, M[1]) + 0.12),
  ];
}

/** The shooting camera on its tripod, or on a boom when it is overhead (Studio view draws it). */
export function cameraProxies(pose: CamPose): Proxy[] {
  const [px, py, pz] = poseToPos(pose);
  if (py > 2.3) {
    // a boom stand beside the camera; the camera itself is overhead, out of reach.
    // The tether cable rises to it from the floor under the camera.
    return [cyl("camera:boom", px + 1.4, pz, 0.74, 0, py + 0.2), cyl("camera:cable", px, pz, 0.25, 0, 0.95)];
  }
  return [cyl("camera:tripod", px, pz, 0.64, 0, py + 0.3)];
}

/** The black cards beside the turntable (drawn in Studio view when the "Black cards" switch is on). */
export function cardProxies(): Proxy[] {
  return [-1, 1].flatMap((s) => {
    const at: Vec3 = [s * CARDS.x, 0, CARDS.z];
    const yaw = s * -CARDS.yaw;
    const top = CARDS.y + CARDS.h / 2 + 0.03;
    return [
      boxIn("cards:card", at, yaw, [0, top / 2, -0.02], [CARDS.w / 2 + 0.03, top / 2, 0.07]),
      { kind: "cyl", tag: "cards:base", c: add(at, rotate(yawQ(yaw), [0, 0.025, -0.06])), r: CARDS.base + 0.02, hh: 0.025 } as Proxy,
    ];
  });
}

/** The "Props" switch: the chrome ball, the cube and the drum. */
export function propProxies(): Proxy[] {
  const P = SET_PROPS;
  return [
    { kind: "ball", tag: "props:ball", c: P.ball.p, r: P.ball.r + 0.01 },
    { kind: "box", tag: "props:cube", c: P.cube.p, h: [P.cube.size / 2 + 0.01, P.cube.size / 2 + 0.01, P.cube.size / 2 + 0.01], q: yawQ(P.cube.yaw) },
    cyl("props:drum", P.drum.p[0], P.drum.p[2], P.drum.r + 0.01, 0, P.drum.h + 0.01),
  ];
}

/** What the scene document puts in the walker's way. */
export interface DynamicScene {
  lights: Pick<LightCfg, "pos" | "shape" | "size">[];
  pose: CamPose;
  cards: boolean;
  props: boolean;
}

export function dynamicProxies(s: DynamicScene): Proxy[] {
  return columns([
    ...s.lights.flatMap((l, i) => lightProxies(l, `light${i}`)),
    ...cameraProxies(s.pose),
    ...(s.cards ? cardProxies() : []),
    ...(s.props ? propProxies() : []),
  ]);
}

/**
 * Upright columns (see COLUMN_TOP): a box keeps its turn about the vertical and covers the floor
 * plan of everything it held; a ball becomes a cylinder. Anything wholly above the band is
 * dropped: the walker passes under it.
 */
export function columns(list: Proxy[]): Proxy[] {
  const out: Proxy[] = [];
  for (const p of list) {
    if (p.kind === "box") {
      // the box's eight corners, in a frame turned by the box's heading
      const [qx, qy, qz, qw] = p.q;
      const ax = rotate(p.q, [1, 0, 0]);
      const level = Math.abs(qx) < 1e-9 && Math.abs(qz) < 1e-9;
      // heading: the box's local z (its facing) on the floor, or its x when it faces straight up or down
      const fz = rotate(p.q, [0, 0, 1]);
      const yaw = level ? 2 * Math.atan2(qy, qw) : Math.hypot(fz[0], fz[2]) > 1e-6 ? Math.atan2(fz[0], fz[2]) : Math.atan2(-ax[2], ax[0]);
      const back = yawQ(-yaw);
      let lo: Vec3 = [Infinity, Infinity, Infinity];
      let hi: Vec3 = [-Infinity, -Infinity, -Infinity];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const w = add(p.c, rotate(p.q, [sx * p.h[0], sy * p.h[1], sz * p.h[2]]));
        const l = rotate(back, [w[0] - p.c[0], w[1], w[2] - p.c[2]]);
        lo = [Math.min(lo[0], l[0]), Math.min(lo[1], l[1]), Math.min(lo[2], l[2])];
        hi = [Math.max(hi[0], l[0]), Math.max(hi[1], l[1]), Math.max(hi[2], l[2])];
      }
      if (lo[1] > BAND.high) continue;
      const top = Math.max(hi[1], COLUMN_TOP);
      const mid = rotate(yawQ(yaw), [(lo[0] + hi[0]) / 2, 0, (lo[2] + hi[2]) / 2]);
      out.push({ kind: "box", tag: p.tag, c: [p.c[0] + mid[0], top / 2, p.c[2] + mid[2]], h: [(hi[0] - lo[0]) / 2, top / 2, (hi[2] - lo[2]) / 2], q: yawQ(yaw) });
    } else {
      const bottom = p.c[1] - (p.kind === "cyl" ? p.hh : p.r);
      const top = Math.max(p.c[1] + (p.kind === "cyl" ? p.hh : p.r), COLUMN_TOP);
      if (bottom > BAND.high) continue;
      out.push({ kind: "cyl", tag: p.tag, c: [p.c[0], top / 2, p.c[2]], r: p.r, hh: top / 2 });
    }
  }
  return out;
}

/** Inside the walls' proxies: where the walker's centre may be. */
export const WALKABLE = {
  x0: ROOM.x0 + WALL_BAND,
  x1: ROOM.x1 - WALL_BAND,
  z0: ROOM.z0 + WALL_BAND,
  z1: ROOM.z1 - WALL_BAND,
} as const;
