/**
 * Every cable in the studio, as a route with two declared ends (PHASES "Phase 9", ADR-012).
 *
 * A cable is a list of points through which a smooth curve runs, plus what each end is plugged
 * into. The routes are written once, here, from the same numbers the parts are drawn from; the
 * drawing only turns a route into a tube with a plug at each end. A test walks every route and
 * checks that both ends are on a real port, and that nothing in between passes through a solid, so
 * "no cable lies around loose" is a checked fact and not a look. No React.
 *
 * Cables in the studio:
 *  - at the desk: monitor mains and the monitor's USB-C to the laptop go down through the grommet
 *    or lie along the back of the desk; the power strip's cord runs to a floor outlet box;
 *  - the tether: laptop to camera, over the desk's end, along the floor to the tripod and up to the
 *    camera's side port. It follows the camera;
 *  - each light's mains: from the monolight's back inlet, down the stand's column, out between two
 *    legs, along the floor to a socket on its side's distribution box;
 *  - each distribution box's feeder: to a floor outlet box beside it.
 * The keyboard, mouse and the monitor's hotkey puck are wireless, and so draw no cable.
 */
import { BufferGeometry, BoxGeometry, CatmullRomCurve3, Euler, Matrix4, Quaternion, TubeGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DISTRO, DISTRO_SIZE } from "../layout";
import type { LightCfg } from "../lights";
import { CAMERA_PORT_AT } from "../camera/spec";
import { standGeo, HEAD_R, LEG_R } from "../standGeo";
import {
  FLOOR_BOX_SOCKETS, DESK, GROMMET, GROMMET_R, inDesk, LAPTOP_AT, LAPTOP_PORTS, MONITOR_AT, MONITOR_PORTS,
  STRIP_CORD, STRIP_SOCKETS, toDesk, toWorld, worldSolids, type Solid, type V3,
} from "./layout";

export type CableKind = "mains" | "usbc" | "tether" | "feeder" | "light";

export interface Cable {
  id: string;
  kind: CableKind;
  radius: number;
  /** Points along the cable, in the room, about 2 cm apart. */
  pts: V3[];
  /** The solids each end is plugged into (a cable may touch these near that end). */
  owners: [string | null, string | null];
  length: number;
}

const v = (p: V3) => new Vector3(p[0], p[1], p[2]);

/** A smooth route through `ctrl`, sampled about every 2 cm. The curve passes through every point. */
export function route(id: string, kind: CableKind, radius: number, ctrl: V3[], owners: [string | null, string | null]): Cable {
  const curve = new CatmullRomCurve3(ctrl.map(v), false, "centripetal");
  const n = Math.max(8, Math.ceil(curve.getLength() / 0.02));
  // a cable lies on the floor, it does not sink into it: a smooth curve can dip a hair under a sharp bend
  const pts = curve.getSpacedPoints(n).map((p) => [p.x, Math.max(p.y, radius + 0.0003), p.z] as V3);
  // getSpacedPoints can drift a hair at the ends: pin them to the declared ends
  pts[0] = ctrl[0];
  pts[pts.length - 1] = ctrl[ctrl.length - 1];
  return { id, kind, radius, pts, owners, length: curve.getLength() };
}

const world = (pts: V3[]) => pts.map(toWorld);

/* ------------------------------------------------------------------ */
/* At the desk                                                          */
/* ------------------------------------------------------------------ */

/** Lay a cable on the desk top where it crosses it: a smooth curve can dip a hair into the wood at a bend. */
function restOnDesk(c: Cable): Cable {
  const g = toWorld(GROMMET);
  const pts = c.pts.map((p) => {
    const d = toDesk(p);
    const over = Math.abs(d[0]) < DESK.len / 2 && Math.abs(d[2]) < DESK.depth / 2 && d[1] > DESK.top - 0.012;
    const hole = Math.hypot(p[0] - g[0], p[2] - g[2]) < GROMMET_R;
    return over && !hole ? ([p[0], Math.max(p[1], DESK.top + c.radius + 0.0003), p[2]] as V3) : p;
  });
  return { ...c, pts };
}

/** The cables that never move: everything at the desk, and each distribution box's feeder. */
export function fixedCables(): Cable[] {
  const m = (p: V3) => inDesk(MONITOR_AT, p);
  const l = (p: V3) => inDesk(LAPTOP_AT, p);
  const top = GROMMET[1];
  const out: Cable[] = [];

  // monitor mains: out of the underside of the monitor, back behind its base, down through the grommet into the strip
  const mains = m(MONITOR_PORTS.mains);
  out.push(
    route(
      "monitor-mains", "mains", 0.0055,
      world([
        mains,
        [mains[0], mains[1] - 0.05, mains[2] - 0.045],
        [mains[0] - 0.04, top + 0.05, GROMMET[2] + 0.02],
        [GROMMET[0] + 0.012, top + 0.012, GROMMET[2]],
        [GROMMET[0], top - 0.03, GROMMET[2]],
        [STRIP_SOCKETS[2][0], STRIP_SOCKETS[2][1] + 0.02, STRIP_SOCKETS[2][2]],
        STRIP_SOCKETS[2],
      ]),
      ["monitor:rear", "strip"],
    ),
  );

  // monitor USB-C to the laptop: down behind the base, along the back of the desk, round to the laptop's left side
  const usbc = m(MONITOR_PORTS.usbc);
  const tb1 = l(LAPTOP_PORTS.tb1);
  const lo = (dx: number, dz: number) => [tb1[0] + dx, tb1[1], tb1[2] + dz] as V3;
  const onDesk = top + 0.004;
  out.push(
    route(
      "monitor-usbc", "usbc", 0.0042,
      world([
        usbc,
        [usbc[0] - 0.01, usbc[1] - 0.06, usbc[2] - 0.05],
        [usbc[0] - 0.03, top + 0.05, -0.31],
        [usbc[0] - 0.08, onDesk, -0.315],
        [-0.1, onDesk, -0.32],
        [-0.55, onDesk, -0.3],
        [-0.76, onDesk, -0.12],
        lo(-0.1, 0.05),
        lo(-0.05, 0.02),
        tb1,
      ]),
      ["monitor:rear", "laptop"],
    ),
  );

  // the strip's cord: out of its end, down behind the right frame, round the foot runner, into the floor box
  const sc = STRIP_CORD;
  const fb = FLOOR_BOX_SOCKETS[0];
  out.push(
    route(
      "strip-cord", "mains", 0.0075,
      world([
        sc,
        [sc[0] + 0.14, sc[1] - 0.003, sc[2]],
        [0.76, 0.664, sc[2]],
        [0.772, 0.5, sc[2]],
        [0.765, 0.2, sc[2] - 0.02],
        [0.72, 0.05, -0.34],
        [0.73, 0.008, -0.4],
        [0.78, 0.008, -0.445],
        [0.9, 0.008, -0.42],
        [fb[0] - 0.01, 0.03, -0.37],
        [fb[0], fb[1], fb[2] + 0.05],
        fb,
      ]),
      ["strip", "floorbox"],
    ),
  );

  // each distribution box: a feeder from the floor outlet box beside it, into the back of the box
  for (const side of ["L", "R"] as const) {
    const d = DISTRO[side];
    const sx = side === "L" ? -1 : 1;
    const fbx = d[0], fbz = d[2] - 0.6;
    const back = d[2] - DISTRO_SIZE[2] / 2;
    out.push(
      route(
        `feeder-${side}`, "mains", 0.0095,
        [
          [fbx + 0.05 * sx, 0.0495, fbz + 0.05],
          [fbx + 0.05 * sx, 0.0495, fbz + 0.1],
          [fbx + 0.2 * sx, 0.014, fbz + 0.2],
          [fbx + 0.22 * sx, 0.014, back - 0.12],
          [fbx + 0.12 * sx, 0.07, back - 0.04],
          [fbx + 0.1 * sx, d[1], back],
        ],
        [`floorbox:${side}`, `distro:${side}`],
      ),
    );
  }
  return out.map(restOnDesk);
}

/** The floor outlet boxes beside the distribution boxes, and where each sits. */
export function distroFloorBox(side: "L" | "R"): { at: V3; size: V3 } {
  const d = DISTRO[side];
  return { at: [d[0], 0, d[2] - 0.6], size: [0.26, 0.09, 0.1] };
}

/** Solids in the room that a light's or the tether's cable must stay out of (not the desk's own). */
export function roomSolids(): Solid[] {
  const out: Solid[] = worldSolids();
  for (const side of ["L", "R"] as const) {
    const d = DISTRO[side];
    out.push({ id: `distro:${side}`, min: [d[0] - DISTRO_SIZE[0] / 2, 0, d[2] - DISTRO_SIZE[2] / 2], max: [d[0] + DISTRO_SIZE[0] / 2, DISTRO_SIZE[1], d[2] + DISTRO_SIZE[2] / 2] });
    const f = distroFloorBox(side);
    out.push({ id: `floorbox:${side}`, min: [f.at[0] - f.size[0] / 2, 0, f.at[2] - f.size[2] / 2], max: [f.at[0] + f.size[0] / 2, f.size[1], f.at[2] + f.size[2] / 2] });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* A light's mains                                                      */
/* ------------------------------------------------------------------ */

/** The sockets on a distribution box's face, left to right. */
export const DISTRO_SOCKET_DX = [-0.1, 0, 0.1] as const;

/**
 * One light's cable: from the inlet on the monolight's back, round and down the stand's column on
 * the side between two legs that is nearest the distribution box, out along the floor and into
 * socket `slot` on that box's face.
 */
export function lightCable(cfg: LightCfg, slot: number): Cable {
  const g = standGeo(cfg.pos, cfg.shape, cfg.size);
  const side: "L" | "R" = cfg.pos[0] < 0 ? "L" : "R";
  const d = DISTRO[side];
  const [mx, , mz] = g.M;
  const inlet = v(g.inlet);
  const into = v(g.inletDir);
  // the three gaps between legs, and the one that faces the distribution box best
  const toBox = new Vector3(d[0] - mx, 0, d[2] - mz).normalize();
  let gap = g.a0 + Math.PI / 3;
  let best = -2;
  // (never the gap in front of the light, where the softbox and head are: only the two behind it)
  for (const k of [0, 2]) {
    const a = g.a0 + Math.PI / 3 + (k * 2 * Math.PI) / 3;
    const dot = Math.cos(a) * toBox.x + Math.sin(a) * toBox.z;
    if (dot > best) { best = dot; gap = a; }
  }
  const ca = Math.cos(gap), sa = Math.sin(gap);
  const stub = inlet.clone().addScaledVector(into, -0.07);
  // hang below the head in the light's own frame (a steeply tilted light has its "down" turned too)
  const down = new Vector3(0, -1, 0).applyQuaternion(g.quaternion);
  const drop = inlet.clone().addScaledVector(into, -0.2).addScaledVector(down, 0.5);
  // the inlet is over the leg behind the light: step sideways, toward the box, before coming down
  const px = -Math.sin(g.a0), pz = Math.cos(g.a0);
  const lean = (px * ca + pz * sa >= 0 ? 1 : -1) * 0.24;
  drop.x += px * lean;
  drop.z += pz * lean;
  const hug = (y: number, r = 0.075) => [mx + ca * r, y, mz + sa * r] as V3;
  // down the column on the gap's side, only at heights below where the cable already is
  const hugs: V3[] = [g.topY - 0.2, g.topY - 0.5, 0.5, 0.2, 0.06].filter((y) => y < drop.y - 0.06).map((y) => hug(y, y === 0.06 ? 0.09 : 0.075));
  const socketX = d[0] + DISTRO_SOCKET_DX[Math.min(2, slot)];
  const faceZ = d[2] + DISTRO_SIZE[2] / 2;
  const out0 = [mx + ca * 0.5, 0.012, mz + sa * 0.5] as V3;
  const out1 = [mx + ca * 0.95, 0.012, mz + sa * 0.95] as V3;
  // meet the box from in front of it, along z, so the plug goes straight in
  const ctrl: V3[] = [
    g.inlet,
    stub.toArray() as V3,
    drop.toArray() as V3,
    ...hugs,
    out0,
    out1,
  ];
  // from the end of the floor run to the box: a few points, ending in a straight stub into the socket
  const last = ctrl[ctrl.length - 1];
  const mid: V3 = [(last[0] + socketX) / 2, 0.012, Math.max(faceZ + 0.5, (last[2] + faceZ) / 2)];
  ctrl.push(mid, [socketX, 0.012, faceZ + 0.28], [socketX, 0.05, faceZ + 0.14], [socketX, d[1], faceZ + 0.05], [socketX, d[1], faceZ]);
  return route(`light-${cfg.id}`, "light", 0.011, dedupe(ctrl), [null, `distro:${side}`]);
}

/** Drop control points closer than 4 mm to the one before (a curve cannot pass through two equal points). */
function dedupe(ctrl: V3[]): V3[] {
  const out: V3[] = [ctrl[0]];
  for (let i = 1; i < ctrl.length; i++) {
    const p = ctrl[i], q = out[out.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 0.004 || i === ctrl.length - 1) out.push(p);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* The tether                                                           */
/* ------------------------------------------------------------------ */

/** The camera body's side port, in the body's own frame (the grip is on the other side): camera/spec.ts. */
export const CAMERA_PORT: V3 = CAMERA_PORT_AT;

/** The tripod under a camera at `camPos`: where its legs meet, and its three feet on the floor. Shared by the drawing and the cable. */
export const TRIPOD = { reach: 0.6, headDrop: 0.12, legR: 0.02 } as const;
export function tripod(camPos: V3): { hub: V3; feet: V3[] } {
  const [px, py, pz] = camPos;
  const feet = [0, 1, 2].map((k) => {
    const a = (k * 2 * Math.PI) / 3 + Math.PI / 2;
    return [px + Math.cos(a) * TRIPOD.reach, 0.02, pz + Math.sin(a) * TRIPOD.reach] as V3;
  });
  return { hub: [px, py - TRIPOD.headDrop, pz], feet };
}
/** How far a cable stays from the tripod's legs (negative: it touches one). */
export function tripodClearance(c: Cable, camPos: V3): number {
  const t = tripod(camPos);
  let min = Infinity;
  for (const foot of t.feet) {
    const a = v(t.hub), b = v(foot);
    const ab = b.clone().sub(a);
    for (const p of c.pts) {
      const k = Math.max(0, Math.min(1, v(p).sub(a).dot(ab) / ab.lengthSq()));
      const d = v(p).distanceTo(a.clone().addScaledVector(ab, k)) - TRIPOD.legR - c.radius;
      if (d < min) min = d;
    }
  }
  return min;
}

/** The camera's side port in the room, and the way a plug goes into it. */
export function cameraPort(pos: V3, pitch: number, az: number): { at: V3; into: V3 } {
  const q = new Quaternion().setFromEuler(new Euler(pitch, az, 0, "YXZ"));
  const at = v(CAMERA_PORT).applyQuaternion(q).add(v(pos));
  const into = new Vector3(1, 0, 0).applyQuaternion(q);
  return { at: at.toArray() as V3, into: into.toArray() as V3 };
}

/**
 * The longest tether run allowed, in metres. A placeholder, not a vendor figure. A plain USB-C cable is 4.6 m (15 ft);
 * runs longer than that use an in-line active extension, which is drawn as a small box in the cable.
 */
export const TETHER_MAX_M = 15;

/** The tether's centre height on the floor (its radius, a hair over). */
const FY = 0.0052;
/** Floor distance between tape tabs holding the tether down. */
export const TAPE_EVERY = 0.9;

/**
 * The tether from the laptop's second Thunderbolt port to the camera: over the desk's end, down to
 * the floor, along the floor with a little slack, in between two of the tripod's legs, and up to
 * the camera's side port.
 */
export function tetherCable(camPos: V3, pitch: number, az: number): { cable: Cable; tabs: { at: V3; yaw: number }[]; booster: { at: V3; yaw: number } | null } {
  const l = (p: V3) => inDesk(LAPTOP_AT, p);
  const tb2 = l(LAPTOP_PORTS.tb2);
  const onDesk = tb2[1] + 0.0005;
  const start = world([
    tb2,
    [tb2[0] - 0.045, onDesk, tb2[2] + 0.012],
    [-0.8, onDesk, tb2[2] + 0.05],
    [-0.915, 0.745, tb2[2] + 0.07],
    [-0.945, 0.6, tb2[2] + 0.075],
    [-0.95, 0.2, tb2[2] + 0.08],
    [-0.95, FY, tb2[2] + 0.09],
    // out past the end of the desk before turning toward the camera, so it clears the frame's foot
    [-1.22, FY, tb2[2] + 0.2],
  ]);
  const F = v(start[start.length - 1]);
  const port = cameraPort(camPos, pitch, az);
  const P = v(port.at);
  const into = v(port.into);
  // the tripod: floor point under the camera, and the angles of its three feet (as CameraModel draws them)
  const base = new Vector3(camPos[0], 0, camPos[2]);
  const feet = [0, 1, 2].map((k) => (k * 2 * Math.PI) / 3 + Math.PI / 2);
  // the cable enters the tripod through the gap between two feet that faces the desk
  const toDesk = F.clone().sub(base).setY(0).normalize();
  let gap = feet[0] + Math.PI / 3;
  let best = -2;
  for (let k = 0; k < 3; k++) {
    const a = feet[0] + Math.PI / 3 + (k * 2 * Math.PI) / 3;
    const dot = Math.cos(a) * toDesk.x + Math.sin(a) * toDesk.z;
    if (dot > best) { best = dot; gap = a; }
  }
  const gx = Math.cos(gap), gz = Math.sin(gap);
  const approach = (r: number) => new Vector3(base.x + gx * r, FY, base.z + gz * r);
  const outer = approach(0.95);
  // the floor run: a straight line from the desk to the tripod with a gentle sideways bow for slack
  const runDir = outer.clone().sub(F);
  const runLen = runDir.length();
  const side = new Vector3(-runDir.z, 0, runDir.x).normalize();
  const bow = Math.min(0.35, runLen * 0.06);
  const along = (t: number, b: number) => F.clone().addScaledVector(runDir, t).addScaledVector(side, b).setY(FY);
  const floor: V3[] = [along(0.2, bow * 0.8), along(0.45, bow), along(0.72, -bow * 0.4)].map((p) => p.toArray() as V3);
  const inner = approach(0.3);
  // up to the camera: climb in the gap between two legs, then reach in to the port with a loop that hangs below it
  const portOut = P.clone().addScaledVector(into, -0.07);
  const colR = 0.3;
  const col = (y: number) => [base.x + gx * colR, y, base.z + gz * colR] as V3;
  const hang = Math.max(0.35, portOut.y - 0.16);
  const ctrl: V3[] = [
    ...start,
    ...floor,
    outer.toArray() as V3,
    approach(0.55).toArray() as V3,
    inner.toArray() as V3,
    col(0.25),
    col(Math.max(0.5, hang * 0.55)),
    col(hang),
    [portOut.x * 0.5 + col(hang)[0] * 0.5, portOut.y - 0.05, portOut.z * 0.5 + col(hang)[2] * 0.5],
    portOut.toArray() as V3,
    port.at,
  ];
  const cable = route("tether", "tether", 0.0045, dedupe(ctrl), ["laptop", null]);
  // tape tabs on the floor stretch
  const tabs: { at: V3; yaw: number }[] = [];
  const n = Math.max(1, Math.floor(runLen / TAPE_EVERY));
  const yaw = Math.atan2(runDir.x, runDir.z);
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    const near = nearestOnPath(cable.pts, along(t, 0));
    tabs.push({ at: [near[0], 0.0, near[2]], yaw });
  }
  // a run longer than a plain cable (4.57 m, 15 ft) has an in-line active extension in the middle of the floor stretch
  const booster = cable.length > PLAIN_CABLE_M ? { at: nearestOnPath(cable.pts, along(0.5, bow)), yaw } : null;
  return { cable, tabs, booster };
}

/** The length of an ordinary USB-C tether cable: 15 ft. */
export const PLAIN_CABLE_M = 4.572;

/** The in-line extension: a small box the cable runs through, lying on the floor along the cable. */
export function boosterGeometry(b: { at: V3; yaw: number }): BufferGeometry {
  const g = new BoxGeometry(0.05, 0.03, 0.11);
  g.applyMatrix4(new Matrix4().compose(new Vector3(b.at[0], 0.0155, b.at[2]), new Quaternion().setFromEuler(new Euler(0, b.yaw, 0)), new Vector3(1, 1, 1)));
  return g;
}

function nearestOnPath(pts: V3[], p: Vector3): V3 {
  let best = pts[0], bd = Infinity;
  for (const q of pts) {
    if (q[1] > 0.03) continue;
    const d = (q[0] - p.x) ** 2 + (q[2] - p.z) ** 2;
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Checks                                                               */
/* ------------------------------------------------------------------ */

export interface Violation {
  cable: string;
  what: string;
  at: V3;
}

const inside = (p: V3, s: Solid, pad: number) =>
  p[0] > s.min[0] - pad && p[0] < s.max[0] + pad && p[1] > s.min[1] - pad && p[1] < s.max[1] + pad && p[2] > s.min[2] - pad && p[2] < s.max[2] + pad;

/** Along-the-cable distance from each end, in metres, for every point. */
function endDistances(c: Cable): { fromA: number[]; fromB: number[] } {
  const fromA = [0];
  for (let i = 1; i < c.pts.length; i++) fromA.push(fromA[i - 1] + Math.hypot(c.pts[i][0] - c.pts[i - 1][0], c.pts[i][1] - c.pts[i - 1][1], c.pts[i][2] - c.pts[i - 1][2]));
  const total = fromA[fromA.length - 1];
  return { fromA, fromB: fromA.map((d) => total - d) };
}

/** The grommet's hole through the desk top, in the room. */
function inGrommet(p: V3, r: number): boolean {
  const g = toWorld(GROMMET);
  return Math.hypot(p[0] - g[0], p[2] - g[2]) < GROMMET_R - r;
}

/**
 * What is wrong with a cable: an end that is not where its plug goes, a point in the floor, or a point
 * inside a solid. A point within `reach` metres of an end may touch the solid that end is plugged into.
 */
export function checkCable(c: Cable, solids: Solid[], ends: [V3, V3], tol = 0.0015, reach = 0.07): Violation[] {
  const out: Violation[] = [];
  const first = c.pts[0], lastP = c.pts[c.pts.length - 1];
  const miss = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  if (miss(first, ends[0]) > tol) out.push({ cable: c.id, what: `start is ${(miss(first, ends[0]) * 1000).toFixed(1)} mm from its port`, at: first });
  if (miss(lastP, ends[1]) > tol) out.push({ cable: c.id, what: `end is ${(miss(lastP, ends[1]) * 1000).toFixed(1)} mm from its port`, at: lastP });
  const { fromA, fromB } = endDistances(c);
  c.pts.forEach((p, i) => {
    if (p[1] < c.radius - 0.002) out.push({ cable: c.id, what: "goes below the floor", at: p });
    for (const s of solids) {
      const own = (fromA[i] < reach && s.id === c.owners[0]) || (fromB[i] < reach && s.id === c.owners[1]);
      if (own) continue;
      if (s.id === "desk:top" && inGrommet(p, c.radius)) continue;
      if (inside(p, s, c.radius * 0.8)) {
        out.push({ cable: c.id, what: `passes through ${s.id}`, at: p });
        break;
      }
    }
  });
  return out;
}

/** The two ends a fixed cable is meant to join, in the room (for the check). */
export function fixedEnds(): Record<string, [V3, V3]> {
  const m = (p: V3) => toWorld(inDesk(MONITOR_AT, p));
  const l = (p: V3) => toWorld(inDesk(LAPTOP_AT, p));
  const out: Record<string, [V3, V3]> = {
    "monitor-mains": [m(MONITOR_PORTS.mains), toWorld(STRIP_SOCKETS[2])],
    "monitor-usbc": [m(MONITOR_PORTS.usbc), l(LAPTOP_PORTS.tb1)],
    "strip-cord": [toWorld(STRIP_CORD), toWorld(FLOOR_BOX_SOCKETS[0])],
  };
  for (const side of ["L", "R"] as const) {
    const f = distroFloorBox(side);
    const d = DISTRO[side];
    const sx = side === "L" ? -1 : 1;
    out[`feeder-${side}`] = [
      [f.at[0] + 0.05 * sx, 0.0495, f.at[2] + 0.05],
      [d[0] + 0.1 * sx, d[1], d[2] - DISTRO_SIZE[2] / 2],
    ];
  }
  return out;
}

/** The ends a light's cable is meant to join. */
export function lightEnds(cfg: LightCfg, slot: number): [V3, V3] {
  const g = standGeo(cfg.pos, cfg.shape, cfg.size);
  const d = DISTRO[cfg.pos[0] < 0 ? "L" : "R"];
  return [g.inlet, [d[0] + DISTRO_SOCKET_DX[Math.min(2, slot)], d[1], d[2] + DISTRO_SIZE[2] / 2]];
}

/** The stand's legs as solids a cable must keep clear of (thin rods, tested by distance). */
export function legClearance(c: Cable, cfg: LightCfg): number {
  const g = standGeo(cfg.pos, cfg.shape, cfg.size);
  let min = Infinity;
  for (const foot of g.legs) {
    const a = v(g.hub), b = v(foot as V3);
    const ab = b.clone().sub(a);
    for (const p of c.pts) {
      const t = Math.max(0, Math.min(1, v(p).sub(a).dot(ab) / ab.lengthSq()));
      const d = v(p).distanceTo(a.clone().addScaledVector(ab, t)) - LEG_R - c.radius;
      if (d < min) min = d;
    }
  }
  return min;
}

/** Distance from a cable to the monolight's head cylinder (its axis through M along the light's forward). */
export function headClearance(c: Cable, cfg: LightCfg): number {
  const g = standGeo(cfg.pos, cfg.shape, cfg.size);
  const M = v(g.M), f = g.fwd.clone();
  let min = Infinity;
  for (const p of c.pts) {
    const r = v(p).sub(M);
    const along = r.dot(f);
    // the head's own length is -0.19 (its back face, where the inlet is) to +0.18 from its centre
    if (along < -0.185 || along > 0.18) continue;
    const radial = r.clone().addScaledVector(f, -along).length();
    const d = radial - HEAD_R - c.radius;
    if (d < min) min = d;
  }
  return min;
}

/* ------------------------------------------------------------------ */
/* Drawing: a route as geometry                                         */
/* ------------------------------------------------------------------ */

/** Plug body sizes (width, height, length), metres, by cable kind. */
const PLUG: Record<CableKind, [number, number, number]> = {
  usbc: [0.012, 0.0065, 0.034],
  tether: [0.012, 0.0065, 0.034],
  mains: [0.026, 0.018, 0.045],
  feeder: [0.034, 0.024, 0.06],
  light: [0.034, 0.026, 0.06],
};

/** A tube along the route with a plug body at each end, as one geometry. */
export function cableGeometry(c: Cable): BufferGeometry {
  const curve = new CatmullRomCurve3(c.pts.map(v), false, "centripetal");
  const tube = new TubeGeometry(curve, Math.min(400, c.pts.length * 2), c.radius, 6, false);
  const parts: BufferGeometry[] = [tube];
  const [pw, ph, pl] = PLUG[c.kind === "feeder" ? "mains" : c.kind];
  const ends: [V3, V3][] = [
    [c.pts[0], c.pts[Math.min(3, c.pts.length - 1)]],
    [c.pts[c.pts.length - 1], c.pts[Math.max(0, c.pts.length - 4)]],
  ];
  for (const [end, other] of ends) {
    // the way into the port: from the cable toward its end
    const dir = v(end).sub(v(other)).normalize();
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), dir);
    const g = new BoxGeometry(pw, ph, pl);
    const mat = new Matrix4().compose(v(end).addScaledVector(dir, -pl / 2), q, new Vector3(1, 1, 1));
    g.applyMatrix4(mat);
    parts.push(g);
  }
  // every part needs the same attributes to merge
  const merged = mergeGeometries(parts, false);
  return merged ?? tube;
}

/** Gaffer tape tabs over a cable on the floor, as one geometry. */
export function tapeGeometry(tabs: { at: V3; yaw: number }[]): BufferGeometry | null {
  if (!tabs.length) return null;
  // each tab is two wings of tape that slope from the top of the cable down to the floor on either side
  const parts: BufferGeometry[] = [];
  const one = new Vector3(1, 1, 1);
  for (const t of tabs) {
    const qy = new Quaternion().setFromEuler(new Euler(0, t.yaw, 0));
    for (const sgn of [-1, 1]) {
      const g = new BoxGeometry(0.036, 0.0016, 0.1);
      const q = qy.clone().multiply(new Quaternion().setFromEuler(new Euler(0, 0, -sgn * 0.3)));
      const off = new Vector3(sgn * 0.0145, 0.0062, 0).applyQuaternion(qy);
      g.applyMatrix4(new Matrix4().compose(off.add(new Vector3(t.at[0], 0, t.at[2])), q, one));
      parts.push(g);
    }
  }
  return mergeGeometries(parts, false);
}

