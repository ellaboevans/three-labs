/**
 * Small geometry helpers for the workstation and the camera (PHASES "Phase 9"): rounded slabs, and a
 * builder that collects many parts and merges them by material, so a model of thirty parts is a
 * handful of draw calls (RULES 20). Plain three.js, no React.
 */
import { BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Shape } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** A slab `w` (x) by `d` (z) by `h` (y), standing on y = 0, with rounded vertical corners of radius `r` and a small bevel. */
export function slab(w: number, d: number, h: number, r: number, bev = 0.0012): ExtrudeGeometry {
  const hw = w / 2 - bev, hd = d / 2 - bev, rad = Math.max(0.0005, r - bev);
  const s = new Shape();
  s.moveTo(-hw + rad, -hd);
  s.lineTo(hw - rad, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + rad);
  s.lineTo(hw, hd - rad);
  s.quadraticCurveTo(hw, hd, hw - rad, hd);
  s.lineTo(-hw + rad, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - rad);
  s.lineTo(-hw, -hd + rad);
  s.quadraticCurveTo(-hw, -hd, -hw + rad, -hd);
  const g = new ExtrudeGeometry(s, { depth: Math.max(0.0002, h - 2 * bev), bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bev, 0);
  return g;
}

/** What a part is made of. Parts with the same material are merged into one mesh. */
export interface Mat {
  color: string;
  rough: number;
  metal: number;
  /** Reflects the room (lens glass, chrome). */
  env?: boolean;
  /** Seen from both sides (an open cone, a hood). */
  double?: boolean;
}
const keyOf = (m: Mat) => `${m.color}|${m.rough}|${m.metal}|${m.env ? 1 : 0}|${m.double ? 1 : 0}`;

/** Collects parts and merges them by material. Geometries are consumed (moved into the merged ones). */
export class Parts {
  private groups = new Map<string, { mat: Mat; geos: BufferGeometry[] }>();
  add(mat: Mat, geo: BufferGeometry): this {
    const k = keyOf(mat);
    const g = this.groups.get(k) ?? { mat, geos: [] };
    // every part needs the same attributes to merge: drop what the others lack
    g.geos.push(geo);
    this.groups.set(k, g);
    return this;
  }
  /** A box, centred at (x, y, z). */
  box(mat: Mat, w: number, h: number, d: number, x: number, y: number, z: number): this {
    return this.add(mat, new BoxGeometry(w, h, d).translate(x, y, z));
  }
  /** A slab standing on y = `y`, centred in x and z at (x, z). */
  slab(mat: Mat, w: number, h: number, d: number, r: number, x: number, y: number, z: number, bev?: number): this {
    return this.add(mat, slab(w, d, h, r, bev).translate(x, y, z));
  }
  /** An upright cylinder standing on y = `y`, centred at (x, z). */
  cylY(mat: Mat, r: number, h: number, x: number, y: number, z: number, seg = 28): this {
    return this.add(mat, new CylinderGeometry(r, r, h, seg).translate(x, y + h / 2, z));
  }
  /** A cylinder or cone about the z axis from `z0` to `z1`, radius `r0` at z0 and `r1` at z1. */
  cylZ(mat: Mat, r0: number, r1: number, z0: number, z1: number, seg = 40, open = false): this {
    const len = Math.abs(z1 - z0);
    // CylinderGeometry's top (radiusTop) is at +y; rotating by -90° about x puts +y at -z
    const geo = new CylinderGeometry(z1 < z0 ? r1 : r0, z1 < z0 ? r0 : r1, len, seg, 1, open).rotateX(-Math.PI / 2).translate(0, 0, (z0 + z1) / 2);
    return this.add(mat, geo);
  }
  /** `n` thin ridges round the z axis at radius `r`, each `w` wide and `h` tall, over z0..z1: a knurled ring. */
  ridgesZ(mat: Mat, n: number, r: number, w: number, h: number, z0: number, z1: number): this {
    for (let i = 0; i < n; i++) {
      this.add(mat, new BoxGeometry(w, h, Math.abs(z1 - z0)).translate(0, r + h / 2 - 0.0002, (z0 + z1) / 2).rotateZ((i / n) * Math.PI * 2));
    }
    return this;
  }
  /** One merged geometry per material. */
  build(): { mat: Mat; geo: BufferGeometry }[] {
    return [...this.groups.values()].map(({ mat, geos }) => {
      const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false) ?? geos[0];
      geos.forEach((g) => g !== merged && g.dispose());
      return { mat, geo: merged };
    });
  }
}
