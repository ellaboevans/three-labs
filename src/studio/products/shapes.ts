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
  /** The strap's loop: a closed oval in the Y-Z plane that passes behind the case, as a one-piece strap does. */
  loopA: 30, // half height
  loopB: 23, // half depth
  loopN: 2.8, // superellipse exponent: flatter front and back than an ellipse
  tilt: 0.16, // the watch leans back by this many radians
} as const;

/** A point on the strap's centre line, t in 0..1 around the loop. y up, z toward the dial. */
export function strapPoint(t: number): [number, number] {
  const a = t * Math.PI * 2;
  const e = 2 / WATCH_MM.loopN;
  const sg = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
  return [WATCH_MM.loopA * sg(Math.cos(a)), WATCH_MM.loopB * sg(Math.sin(a))];
}

/**
 * The strap as an indexed mesh: a rounded-rectangle section swept round the loop.
 * Returns positions (x across the strap, y up, z depth), uvs (u across, v along) and indices.
 */
export function strapMesh(segments = 120): { positions: number[]; uvs: number[]; indices: number[]; ring: number } {
  const w = WATCH_MM.strapW / 2, t = WATCH_MM.strapT / 2, r = 0.7;
  // section: [across, outward], counter-clockwise: a flat inside and a padded, domed outside that rolls off at the edges
  const section: [number, number][] = [
    [-w + r, -t], [w - r, -t], [w, -t + r], [w, t * 0.42], [w * 0.88, t * 0.78], [w * 0.62, t * 0.96], [w * 0.25, t], [-w * 0.25, t], [-w * 0.62, t * 0.96], [-w * 0.88, t * 0.78], [-w, t * 0.42], [-w, -t + r],
  ];
  const ring = section.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const [y, z] = strapPoint(u);
    const [y1, z1] = strapPoint(u + 1e-4);
    const [y0, z0] = strapPoint(u - 1e-4);
    const ty = y1 - y0, tz = z1 - z0;
    const tl = Math.hypot(ty, tz) || 1;
    // outward normal in the Y-Z plane (the loop runs counter-clockwise seen from +X... either way, away from the centre)
    let ny = tz / tl, nz = -ty / tl;
    if (ny * y + nz * z < 0) {
      ny = -ny;
      nz = -nz;
    }
    section.forEach(([sx, sn]) => {
      positions.push(sx, y + ny * sn, z + nz * sn);
      // u across the strap (0 to 1), v along it (0 to 1): one leather picture covers the strap (products/leather.ts)
      uvs.push((sx + w) / (2 * w), u);
    });
  }
  for (let i = 0; i < segments; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k, b = i * ring + ((k + 1) % ring), c = a + ring, d = b + ring;
      indices.push(a, c, b, b, c, d);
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
