/**
 * Which way a mesh's triangles face, for the path-traced Render (ADR-011).
 *
 * The WebGPU tracer shades both sides of a surface, so a part wound inside out is lit from behind
 * and traces black. The watch strap is wound that way: the live view never shows it (it draws the
 * tube's inner wall, 2.4 mm behind), so the Render turns its own copy round.
 */
import type { BufferGeometry } from "three";

/** The volume a closed mesh encloses: positive when its triangles face outward. */
export function signedVolume(geometry: BufferGeometry): number {
  const p = geometry.attributes.position, ix = geometry.index, n = ix ? ix.count : p.count;
  let v = 0;
  for (let i = 0; i < n; i += 3) {
    const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, c = ix ? ix.getX(i + 2) : i + 2;
    v +=
      (p.getX(a) * (p.getY(b) * p.getZ(c) - p.getZ(b) * p.getY(c)) -
        p.getY(a) * (p.getX(b) * p.getZ(c) - p.getZ(b) * p.getX(c)) +
        p.getZ(a) * (p.getX(b) * p.getY(c) - p.getY(b) * p.getX(c))) /
      6;
  }
  return v;
}

/** Turns every triangle of an indexed mesh round, and its normals with them. */
export function faceOutward(geometry: BufferGeometry) {
  const index = geometry.index;
  if (!index) return;
  for (let i = 0; i < index.count; i += 3) {
    const b = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, b);
  }
  index.needsUpdate = true;
  geometry.computeVertexNormals();
}
