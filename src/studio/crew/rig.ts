/**
 * The photographer's body (PRD-004 stage B; ADR-005 "Phase 7 as built"): a skeleton of 22 bones
 * and one skinned mesh made here in code from simple shapes, coloured by its own vertex colours.
 * No third-party model, texture or animation is used (ASSETS.md). Plain data and functions, so the
 * Node tests count its triangles and bones against PRD-004 R7 (at most 15,000 and 60).
 *
 * Bind pose: standing straight, arms hanging, facing +z, feet on the floor at y = 0, the left side
 * at +x. Every bone's rest rotation is the identity, so in the bind pose a bone's frame is its
 * parent's, moved by `offset`. Limbs hang along their bone's -y.
 *
 * Stylised and proportionate (PRD-004 "Risks"): no face, no real person's likeness.
 */
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
  Vector3,
} from "three";

/* ------------------------------------------------------------------ */
/* Measurements (metres)                                               */
/* ------------------------------------------------------------------ */

/** Height of the hip joints standing straight. */
export const HIP_Y = 0.93;
export const THIGH = 0.43;
export const SHIN = 0.42;
export const UPPER_ARM = 0.29;
export const FOREARM = 0.26;
/** The hip joints and shoulder joints from the middle, sideways. */
export const HIP_X = 0.095;
export const SHOULDER_X = 0.19;
/** The ankle above the floor, and the ball of the foot (the toe joint) relative to the ankle. */
export const ANKLE_Y = HIP_Y - THIGH - SHIN; // 0.08
export const BALL = { y: 0.03, z: 0.13 } as const;
/** Top of the head. */
export const HEIGHT = 1.77;

/* ------------------------------------------------------------------ */
/* The skeleton                                                        */
/* ------------------------------------------------------------------ */

export interface BoneDef {
  name: string;
  /** Index of the parent bone, -1 for the root. Parents come before children. */
  parent: number;
  /** Where the bone's joint is in its parent's frame, in the bind pose. */
  offset: [number, number, number];
}

const side = (s: 1 | -1, name: string) => `${name}${s > 0 ? "L" : "R"}`;

function skeleton(): BoneDef[] {
  const b: BoneDef[] = [
    { name: "root", parent: -1, offset: [0, 0, 0] },
    { name: "hips", parent: 0, offset: [0, HIP_Y, 0] },
    { name: "spine", parent: 1, offset: [0, 0.1, 0] },
    { name: "chest", parent: 2, offset: [0, 0.18, 0] },
    { name: "neck", parent: 3, offset: [0, 0.24, 0] },
    { name: "head", parent: 4, offset: [0, 0.09, 0] },
  ];
  for (const s of [1, -1] as const) {
    const sh = b.length;
    b.push({ name: side(s, "shoulder"), parent: 3, offset: [s * 0.06, 0.2, 0] });
    b.push({ name: side(s, "upperArm"), parent: sh, offset: [s * (SHOULDER_X - 0.06), 0, 0] });
    b.push({ name: side(s, "foreArm"), parent: sh + 1, offset: [0, -UPPER_ARM, 0] });
    b.push({ name: side(s, "hand"), parent: sh + 2, offset: [0, -FOREARM, 0] });
  }
  for (const s of [1, -1] as const) {
    const th = b.length;
    b.push({ name: side(s, "thigh"), parent: 1, offset: [s * HIP_X, 0, 0] });
    b.push({ name: side(s, "shin"), parent: th, offset: [0, -THIGH, 0] });
    b.push({ name: side(s, "foot"), parent: th + 1, offset: [0, -SHIN, 0] });
    b.push({ name: side(s, "toe"), parent: th + 2, offset: [0, BALL.y - ANKLE_Y, BALL.z] });
  }
  return b;
}

export const BONES: readonly BoneDef[] = skeleton();

/** Bone indices by name. */
export const B = Object.fromEntries(BONES.map((d, i) => [d.name, i])) as Record<string, number>;

/** Each bone's joint in the bind pose, in the character's own space. */
export const BIND: readonly [number, number, number][] = (() => {
  const out: [number, number, number][] = [];
  for (const d of BONES) {
    const p = d.parent < 0 ? [0, 0, 0] : out[d.parent];
    out.push([p[0] + d.offset[0], p[1] + d.offset[1], p[2] + d.offset[2]]);
  }
  return out;
})();

/* ------------------------------------------------------------------ */
/* The mesh                                                            */
/* ------------------------------------------------------------------ */

/** Clothes and skin, as sRGB colours (turned into linear vertex colours below). */
export const COLOURS = {
  shirt: "#5b6a7c",
  trousers: "#2c2f35",
  shoes: "#1d1b1a",
  skin: "#8a5a3c",
  hair: "#1a1613",
  camera: "#17171a",
  lens: "#26262b",
  strap: "#2a2420",
} as const;
type Paint = keyof typeof COLOURS;

/** Up to two bones per vertex, with their weights. */
type Weights = (p: Vector3) => [number, number, number, number];
const rigid = (bone: number): Weights => () => [bone, 1, bone, 0];
/**
 * Blend a limb into the next bone near a joint at height `y`: `below` gets the weight below the
 * joint, `above` above it, over `band` metres either side (bind pose heights; limbs hang down).
 */
const across = (above: number, below: number, y: number, band: number): Weights => (p) => {
  const t = Math.min(1, Math.max(0, (y + band - p.y) / (2 * band)));
  return [above, 1 - t, below, t];
};
/** `inner` for most of the part; blended into `outer` within `band` of height `y` at its top. */
const topInto = (own: number, outer: number, y: number, band: number): Weights => (p) => {
  const t = Math.min(1, Math.max(0, (p.y - (y - band)) / band)) * 0.5;
  return [own, 1 - t, outer, t];
};

interface Part {
  geo: BufferGeometry;
  paint: Paint;
  weights: Weights;
}

const m4 = new Matrix4();
const q4 = new Quaternion();
const e4 = new Euler();
function placed(geo: BufferGeometry, at: [number, number, number], scale: [number, number, number] = [1, 1, 1], rot: [number, number, number] = [0, 0, 0]): BufferGeometry {
  q4.setFromEuler(e4.set(rot[0], rot[1], rot[2]));
  m4.compose(new Vector3(...at), q4, new Vector3(...scale));
  return geo.applyMatrix4(m4);
}
/** A tapered limb from `top` down to `bottom` (both [x, y, z]), as an upright cylinder. */
function limb(top: [number, number, number], bottom: [number, number, number], rTop: number, rBottom: number, radial = 10, rings = 3, zScale = 1): BufferGeometry {
  const h = top[1] - bottom[1];
  const g = new CylinderGeometry(rTop, rBottom, h, radial, rings, false);
  return placed(g, [(top[0] + bottom[0]) / 2, (top[1] + bottom[1]) / 2, (top[2] + bottom[2]) / 2], [1, 1, zScale]);
}
/** A thin box from `a` to `b`, for the camera strap. */
function strip(a: [number, number, number], b: [number, number, number], w: number, t: number): BufferGeometry {
  const A = new Vector3(...a), Bv = new Vector3(...b);
  const len = A.distanceTo(Bv);
  const g = new BoxGeometry(t, len, w);
  const dir = Bv.clone().sub(A).normalize();
  q4.setFromUnitVectors(new Vector3(0, 1, 0), dir);
  m4.compose(A.clone().add(Bv).multiplyScalar(0.5), q4, new Vector3(1, 1, 1));
  return g.applyMatrix4(m4);
}

function parts(): Part[] {
  const out: Part[] = [];
  const add = (geo: BufferGeometry, paint: Paint, weights: Weights) => out.push({ geo, paint, weights });
  const { hips, spine, chest, neck, head } = B;
  const kneeY = HIP_Y - THIGH;

  // legs and shoes
  for (const s of [1, -1] as const) {
    const x = s * HIP_X;
    const th = B[side(s, "thigh")], sh = B[side(s, "shin")], ft = B[side(s, "foot")], to = B[side(s, "toe")];
    add(limb([x, HIP_Y + 0.02, 0], [x, kneeY - 0.02, 0], 0.07, 0.056, 10, 4), "trousers", across(th, sh, kneeY, 0.05));
    add(limb([x, kneeY + 0.02, 0], [x, ANKLE_Y + 0.01, 0], 0.056, 0.047, 10, 3), "trousers", across(th, sh, kneeY, 0.05));
    // the shoe: heel to ball on the foot, the toe cap on the toe
    add(placed(new BoxGeometry(0.094, 0.085, 0.2, 1, 1, 2), [x, 0.0425, 0.035]), "shoes", rigid(ft));
    add(placed(new SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), [x, 0.0, BALL.z + 0.03], [0.94, 0.95, 1.35]), "shoes", rigid(to));
    add(placed(new BoxGeometry(0.092, 0.05, 0.07), [x, 0.025, BALL.z + 0.02]), "shoes", rigid(to));
  }

  // pelvis, abdomen, chest, shoulders
  add(limb([0, 1.05, 0], [0, 0.86, 0], 0.165, 0.17, 12, 2, 0.74), "trousers", rigid(hips));
  add(limb([0, 1.21, 0], [0, 1.0, 0], 0.162, 0.168, 12, 2, 0.72), "shirt", across(spine, hips, 1.02, 0.03));
  add(limb([0, 1.44, 0], [0, 1.19, 0], 0.19, 0.163, 12, 3, 0.68), "shirt", across(chest, spine, 1.21, 0.04));
  add(placed(new SphereGeometry(0.19, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), [0, 1.435, 0], [1, 0.42, 0.68]), "shirt", rigid(chest));

  // neck, head, hair
  add(limb([0, 1.57, 0], [0, 1.41, 0], 0.048, 0.054, 10, 1), "skin", across(neck, chest, 1.44, 0.02));
  add(placed(new SphereGeometry(0.1, 14, 10), [0, 1.66, 0.01], [0.88, 1.12, 1.0]), "skin", rigid(head));
  add(placed(new SphereGeometry(0.105, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.46), [0, 1.668, -0.01], [0.93, 1.08, 1.06], [-0.12, 0, 0]), "hair", rigid(head));

  // arms: sleeves to just below the elbow, then forearm and hand
  for (const s of [1, -1] as const) {
    const x = s * SHOULDER_X;
    const shY = BIND[B[side(s, "upperArm")]][1];
    const elY = shY - UPPER_ARM;
    const wrY = elY - FOREARM;
    const ua = B[side(s, "upperArm")], fa = B[side(s, "foreArm")], hd = B[side(s, "hand")];
    add(placed(new SphereGeometry(0.058, 10, 8), [x, shY, 0], [1, 1, 0.95]), "shirt", topInto(ua, chest, shY + 0.06, 0.06));
    add(limb([x, shY, 0], [x, elY - 0.01, 0], 0.052, 0.045, 10, 3), "shirt", across(ua, fa, elY, 0.035));
    add(limb([x, elY - 0.005, 0], [x, elY - 0.085, 0], 0.046, 0.043, 10, 1), "shirt", across(ua, fa, elY, 0.035));
    add(limb([x, elY - 0.08, 0], [x, wrY, 0], 0.04, 0.032, 10, 2), "skin", rigid(fa));
    add(placed(new BoxGeometry(0.03, 0.16, 0.082, 1, 2, 1), [x, wrY - 0.08, 0.005]), "skin", rigid(hd));
  }

  // the camera on its strap, against the chest
  add(placed(new BoxGeometry(0.125, 0.085, 0.06), [0, 1.2, 0.165]), "camera", rigid(chest));
  add(placed(new CylinderGeometry(0.031, 0.034, 0.06, 12, 1), [0, 1.192, 0.222], [1, 1, 1], [Math.PI / 2, 0, 0]), "lens", rigid(chest));
  for (const s of [1, -1] as const) add(strip([s * 0.055, 1.235, 0.15], [s * 0.075, 1.45, 0.03], 0.016, 0.004), "strap", rigid(chest));
  return out;
}

export interface MeshData {
  geometry: BufferGeometry;
  triangles: number;
  vertices: number;
}

/** The whole body as one indexed geometry with colours and skin weights: one draw call. */
export function buildMesh(): MeshData {
  const list = parts();
  let nv = 0, ni = 0;
  for (const p of list) {
    nv += p.geo.attributes.position.count;
    ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count;
  }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  const idx = new Uint32Array(ni);
  const c = new Color();
  const v = new Vector3();
  let vo = 0, io = 0;
  for (const p of list) {
    const P = p.geo.attributes.position, N = p.geo.attributes.normal;
    c.set(COLOURS[p.paint]); // sRGB in, linear out (three's colour management)
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const k = vo + i;
      pos.set([v.x, v.y, v.z], k * 3);
      nor.set([N.getX(i), N.getY(i), N.getZ(i)], k * 3);
      col.set([c.r, c.g, c.b], k * 3);
      const [b0, w0, b1, w1] = p.weights(v);
      si.set([b0, b1, 0, 0], k * 4);
      sw.set([w0, w1, 0, 0], k * 4);
    }
    if (p.geo.index) for (let i = 0; i < p.geo.index.count; i++) idx[io + i] = p.geo.index.getX(i) + vo;
    else for (let i = 0; i < P.count; i++) idx[io + i] = vo + i;
    io += p.geo.index ? p.geo.index.count : P.count;
    vo += P.count;
    p.geo.dispose();
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.setAttribute("skinIndex", new Uint16BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new Float32BufferAttribute(sw, 4));
  g.setIndex(nv > 65535 ? new Uint32BufferAttribute(idx, 1) : new Uint16BufferAttribute(Uint16Array.from(idx), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return { geometry: g, triangles: ni / 3, vertices: nv };
}
