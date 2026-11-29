/**
 * The cyc's shape: the sweep from floor to wall, and the quarter-round that closes each end.
 * Plain three.js geometry with no React and no room code, shared by the live backdrop (`set.tsx`)
 * and the path-traced Render (`render/tracedSet.ts`), so both draw the same cyc.
 */
import { BufferGeometry, Float32BufferAttribute, Shape, ShapeGeometry } from "three";
import { CYC, ROOM } from "./shots";

/** A paper sweep: the floor curves up into the wall with no visible corner. */
export function makeSweep(): BufferGeometry {
  const W = CYC.halfW; // painted cyc wall
  const pts: { y: number; z: number; ny: number; nz: number }[] = [];
  for (let i = 0; i <= 12; i++) pts.push({ y: 0, z: CYC.floorZ - (i / 12) * (CYC.floorZ + 1), ny: 1, nz: 0 });
  const R = 2;
  for (let i = 1; i <= 32; i++) {
    const th = (i / 32) * (Math.PI / 2);
    pts.push({ y: R - R * Math.cos(th), z: -1 - R * Math.sin(th), ny: Math.cos(th), nz: Math.sin(th) });
  }
  for (let i = 1; i <= 6; i++) pts.push({ y: R + (i / 6) * (ROOM.h - R), z: -1 - R, ny: 0, nz: 1 });

  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let run = 0;
  pts.forEach((p, i) => {
    if (i > 0) run += Math.hypot(p.y - pts[i - 1].y, p.z - pts[i - 1].z);
    pos.push(-W, p.y, p.z, W, p.y, p.z);
    nor.push(0, p.ny, p.nz, 0, p.ny, p.nz);
    uv.push(0, run / 2.5, (2 * W) / 2.5, run / 2.5);
  });
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** The quarter-round profile that closes each end of the cyc's floor-to-wall curve. */
export function makeEndCap(): ShapeGeometry {
  const R = 2;
  // local x runs along world -z (the mesh is rotated a quarter turn)
  const sh = new Shape();
  sh.moveTo(3, 0);
  sh.lineTo(1, 0);
  for (let i = 1; i <= 32; i++) {
    const th = (i / 32) * (Math.PI / 2);
    sh.lineTo(1 + R * Math.sin(th), R - R * Math.cos(th));
  }
  sh.lineTo(3, 0);
  return new ShapeGeometry(sh);
}
