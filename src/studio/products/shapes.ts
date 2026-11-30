/**
 * Shapes of the presets as plain numbers (no three.js, so they are unit-tested): the bottle's
 * parametric profile, the watch's hand angles and strap, and the dimensions both the watch and
 * the ring are built from.
 */
import { BOTTLE_REF_CM, cmToSet, type BottleParams } from "./catalog";

/* ------------------------------------------------------------------ */
/* Bottle                                                              */
/* ------------------------------------------------------------------ */

export type Profile = [number, number][];

export interface BottleShape {
  /** Lathe profiles in set units: [radius, height]. */
  glass: Profile;
  liquid: Profile;
  /** Where the cap's base sits (the top of the neck). */
  capY: number;
  collarY: number;
  /** The paper label: centre height and height. */
  labelY: number;
  labelH: number;
  /** Total height with the cap. */
  height: number;
}

const BASE = 0.2;
const SHOULDER = 0.38;
const NECK = 0.27;
export const CAP_H = 0.228;
const MIN_BODY = 0.55;
const LABEL_H = 0.5;
/** A macro of the bottle looks this far above the label's centre (the brand line). */
export const BOTTLE_DETAIL_ABOVE_LABEL = 0.1;

/**
 * The bottle for a set of parameters. Height stretches the straight body; the shoulder parameter
 * makes the shoulder longer and more sloping (0) or shorter and squarer (1), and the body takes
 * up the difference so the total height is always what was asked. At the default parameters this
 * is exactly the profile the studio has always had.
 */
export function bottleShape(p: Pick<BottleParams, "heightCm" | "shoulder">): BottleShape {
  const H = p.heightCm === BOTTLE_REF_CM ? 1.828 : cmToSet(p.heightCm);
  let f = p.shoulder <= 0.5 ? 1.6 - 1.2 * p.shoulder : 1 - 1.1 * (p.shoulder - 0.5);
  // never squeeze the straight body below what the label needs
  f = Math.min(f, (H - BASE - NECK - CAP_H - MIN_BODY) / SHOULDER);
  const body = H - BASE - NECK - CAP_H - SHOULDER * f;
  const top = BASE + body; // where the shoulder starts
  const neck = top + SHOULDER * f; // where the neck starts
  const glass: Profile = [
    [0.001, 0], [0.4, 0], [0.46, 0.05], [0.47, BASE], [0.47, top], [0.45, top + 0.1 * f], [0.38, top + 0.2 * f],
    [0.26, top + 0.3 * f], [0.17, neck], [0.15, neck + 0.07], [0.15, neck + 0.22], [0.17, neck + 0.25], [0.17, neck + NECK],
  ];
  const liquid: Profile = [
    [0.001, 0.07], [0.4, 0.07], [0.44, 0.11], [0.44, top], [0.42, top + 0.08 * f], [0.35, top + 0.15 * f], [0.001, top + 0.15 * f],
  ];
  return {
    glass,
    liquid,
    capY: neck + NECK,
    collarY: neck + 0.14,
    // the label hangs from the top of the straight body (it laps 2 mm of the set onto the shoulder, as it always has)
    labelY: top + 0.02 - LABEL_H / 2,
    labelH: LABEL_H,
    height: H,
  };
}

/* ------------------------------------------------------------------ */
/* Watch (millimetres; the dial faces +Z, 12 o'clock is +Y)            */
/* ------------------------------------------------------------------ */

/** The time the hands show. 10:10 is the convention in watch photography; the seconds hand rests low. */
export const WATCH_TIME = { h: 10, m: 10, s: 35 } as const;

/** Clockwise angles from 12 o'clock, in degrees, for a time. */
export function handAngles(t: { h: number; m: number; s: number }): { hour: number; minute: number; second: number } {
  const second = (t.s % 60) * 6;
  const minute = ((t.m % 60) + t.s / 60) * 6;
  const hour = ((t.h % 12) + t.m / 60 + t.s / 3600) * 30;
  return { hour, minute, second };
}

export const WATCH_MM = {
  caseR: 20,
  caseT: 11,
  bezelInnerR: 17.2,
  dialZ: 9.6,
  crystalZ: 11,
  strapW: 20,
  strapT: 3.2,
  /** The strap's loop, a rounded oval in the Y-Z plane; the strap is the back of it, held at the lugs (below). */
  loopA: 30, // half height
  loopB: 23, // half depth
  loopN: 2.8, // superellipse exponent: flatter front and back than an ellipse
  tilt: 0.16, // the watch leans back by this many radians
} as const;

/**
 * Where the strap is held. The strap is one piece, an open arc: its two ends are pinned between the case's
 * lugs (the spring bars, at the lugs' middle height `LUG_Z` and `STRAP_ATTACH_Y` from the case's centre
 * toward each end), and it runs round behind to where the wrist would be. The front of the loop, which a
 * one-piece loop would pass across behind the case, is left open, as on a real watch.
 */
export const STRAP_ATTACH_Y = 22.5;
export const LUG_Z = 3.3;
/** The loop's angle where its height is STRAP_ATTACH_Y. */
const A0 = Math.acos(Math.pow(STRAP_ATTACH_Y / WATCH_MM.loopA, WATCH_MM.loopN / 2));
const loopAt = (a: number): [number, number] => {
  const e = 2 / WATCH_MM.loopN;
  const sg = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
  return [WATCH_MM.loopA * sg(Math.cos(a)), WATCH_MM.loopB * sg(Math.sin(a))];
};

/** A point on the strap's centre line, t in 0..1 from the lower lug, round the back, to the upper lug. y up, z toward the dial (the loop's own frame). */
export function strapPoint(t: number): [number, number] {
  const from = -Math.PI - A0, to = A0;
  return loopAt(from + t * (to - from));
}

/** Where the case's back sits in the loop's frame, so that its lugs meet the strap's ends. */
export const HEAD_Z = strapPoint(1)[1] - LUG_Z;

/**
 * The strap as an indexed mesh, closed with an end at each lug and wound so its faces point outward: a padded,
 * domed section swept along the arc. Returns positions (x across the strap, y up, z depth), uvs (u across,
 * v along) and indices.
 */
export function strapMesh(segments = 120): { positions: number[]; uvs: number[]; indices: number[]; ring: number } {
  const w = WATCH_MM.strapW / 2, t = WATCH_MM.strapT / 2, r = 0.7;
  // section: [across, outward]: a flat inside and a padded, domed outside that rolls off at the edges
  const section: [number, number][] = [
    [-w + r, -t], [w - r, -t], [w, -t + r], [w, t * 0.42], [w * 0.88, t * 0.78], [w * 0.62, t * 0.96], [w * 0.25, t], [-w * 0.25, t], [-w * 0.62, t * 0.96], [-w * 0.88, t * 0.78], [-w, t * 0.42], [-w, -t + r],
  ];
  const ring = section.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const centre: [number, number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const [y, z] = strapPoint(u);
    const [y1, z1] = strapPoint(Math.min(1, u + 1e-4));
    const [y0, z0] = strapPoint(Math.max(0, u - 1e-4));
    const ty = y1 - y0, tz = z1 - z0;
    const tl = Math.hypot(ty, tz) || 1;
    // the normal in the Y-Z plane that points away from the inside of the strap's curve
    let ny = tz / tl, nz = -ty / tl;
    // outward = away from the loop's middle, the same side at every point of the arc
    if (ny * y + nz * z < 0) {
      ny = -ny;
      nz = -nz;
    }
    centre.push([0, y, z]);
    section.forEach(([sx, sn]) => {
      positions.push(sx, y + ny * sn, z + nz * sn);
      // u across the strap (0 to 1), v along it (0 to 1): one leather picture covers the strap (products/leather.ts)
      uvs.push((sx + w) / (2 * w), u);
    });
  }
  // the sides: each quad as two triangles
  for (let i = 0; i < segments; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k, b = i * ring + ((k + 1) % ring), c = a + ring, d = b + ring;
      indices.push(a, c, b, b, c, d);
    }
  }
  const P = (n: number): [number, number, number] => [positions[n * 3], positions[n * 3 + 1], positions[n * 3 + 2]];
  const sub = (p: number[], q: number[]) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const cross = (p: number[], q: number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const dot = (p: number[], q: number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  // wind the sides so that they face away from the strap's inside: test one triangle against the direction out of the section's middle
  {
    const a = 6, b = 7, c = a + ring; // a triangle on the domed top (a, c, b as pushed above)
    const n = cross(sub(P(c), P(a)), sub(P(b), P(a)));
    if (dot(n, sub(P(a), centre[0])) < 0) for (let q = 0; q < indices.length; q += 3) [indices[q + 1], indices[q + 2]] = [indices[q + 2], indices[q + 1]];
  }
  // the two ends: a fan from the middle of each end's section, facing back along the strap at the start and forward at the end
  for (const end of [0, 1] as const) {
    const i = end === 0 ? 0 : segments;
    const cNew = positions.length / 3;
    positions.push(...centre[i]);
    uvs.push(0.5, end === 0 ? 0 : 1);
    const along = sub(centre[end === 0 ? 1 : segments - 1], centre[i]); // pointing into the strap
    const outward = end === 0 ? [-along[0], -along[1], -along[2]] : [-along[0], -along[1], -along[2]]; // away from the strap, at either end
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k, b = i * ring + ((k + 1) % ring);
      const n = cross(sub(P(a), centre[i]), sub(P(b), centre[i]));
      if (dot(n, outward) >= 0) indices.push(cNew, a, b);
      else indices.push(cNew, b, a);
    }
  }
  return { positions, uvs, indices, ring };
}

/* ------------------------------------------------------------------ */
/* Ring (millimetres; stands upright, the stone on top)                */
/* ------------------------------------------------------------------ */

export const RING_MM = {
  /** Band: centre-line radius and the radius of its round section. Inside diameter 17.4 mm (about UK size N). */
  bandR: 9.6,
  bandr: 0.9,
  /** A one-carat round brilliant is about 6.5 mm across. */
  gemR: 3.25,
  /** Height of the stone's girdle above the base. */
  girdleY: 24.4,
  prongs: 6,
} as const;
