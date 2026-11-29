"use client";

/**
 * The jewellery preset (PRD-005): a solitaire ring standing upright. A round band, a six-prong
 * setting and a one-carat round brilliant with the library's gem material.
 *
 * Authored in millimetres and scaled to the set. Three draw calls: the metal, and the stone's
 * two layers.
 */
import { useEffect, useMemo } from "react";
import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GEM_DEFS, type MetalFinish } from "../materials";
import { GemFire, GemShell, Metal } from "../materialsLib";
import { SET_SCALE, type GemKind, type RingMetal, type RingParams } from "./catalog";
import { brilliantCut } from "./gemGeometry";
import { RING_MM as R } from "./shapes";

const MM = SET_SCALE / 1000;
/** The band's finish per metal, and how the ring stands. Exported for the path-traced Render (render/productParts.ts). */
export const RING_FINISH: Record<RingMetal, MetalFinish> = { gold: "goldPolished", platinum: "platinum", rose: "roseGold" };
// turned so the band is seen at an angle, as rings are usually shot
export const RING_PLACEMENT = { scale: MM, rotationY: -0.5 } as const;
const UP = new Vector3(0, 1, 0);

/** A round bar from a to b, tapering from r0 to r1. */
function bar(a: Vector3, b: Vector3, r0: number, r1: number) {
  const d = b.clone().sub(a);
  const len = d.length();
  const q = new Quaternion().setFromUnitVectors(UP, d.normalize());
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return new CylinderGeometry(r1, r0, len, 10).applyQuaternion(q).translate(mid.x, mid.y, mid.z);
}

export function buildRingMetal() {
  const top = R.bandR * 2 + R.bandr * 2; // the band's highest point
  const parts: BufferGeometry[] = [
    // the band: a round wire, a little wider than it is thick, standing on its edge
    new TorusGeometry(R.bandR, R.bandr, 24, 96).scale(1, 1, 1.25).translate(0, R.bandR + R.bandr, 0),
    // where the setting grows out of the band
    new CylinderGeometry(1.5, 2.0, 1.0, 24).translate(0, top - 0.2, 0),
    // the rail that ties the prongs together under the stone
    new TorusGeometry(2.55, 0.28, 10, 48).rotateX(Math.PI / 2).translate(0, top + 1.7, 0),
  ];
  for (let k = 0; k < R.prongs; k++) {
    const a = ((k + 0.5) / R.prongs) * Math.PI * 2;
    const at = (r: number, y: number) => new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const foot = at(1.3, top - 0.3);
    const shoulder = at(R.gemR + 0.2, R.girdleY - 0.1);
    const claw = at(R.gemR - 0.5, R.girdleY + 0.65);
    parts.push(bar(foot, shoulder, 0.42, 0.36), bar(shoulder, claw, 0.36, 0.33));
    parts.push(new SphereGeometry(0.36, 10, 8).translate(shoulder.x, shoulder.y, shoulder.z));
    parts.push(new SphereGeometry(0.4, 10, 8).translate(claw.x, claw.y, claw.z));
  }
  const g = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return g;
}

export function buildGem(gem: GemKind) {
  const cut = brilliantCut(R.gemR, GEM_DEFS[gem].fire);
  const make = (m: { positions: number[]; normals: number[]; colors?: number[] }) => {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(m.positions, 3));
    g.setAttribute("normal", new Float32BufferAttribute(m.normals, 3));
    if (m.colors) g.setAttribute("color", new Float32BufferAttribute(m.colors, 3));
    return g;
  };
  // the inner facets sit just inside the surface so the two layers never fight for depth
  return { shell: make(cut.shell), fire: make(cut.fire).scale(0.975, 0.975, 0.975) };
}

export function Ring({ params }: { params: RingParams }) {
  const metal = useMemo(() => buildRingMetal(), []);
  const gem = useMemo(() => buildGem(params.gem), [params.gem]);
  useEffect(() => () => metal.dispose(), [metal]);
  useEffect(
    () => () => {
      gem.shell.dispose();
      gem.fire.dispose();
    },
    [gem],
  );
  return (
    <group scale={RING_PLACEMENT.scale} rotation={[0, RING_PLACEMENT.rotationY, 0]}>
      <mesh geometry={metal} castShadow>
        <Metal finish={RING_FINISH[params.metal]} />
      </mesh>
      <group position={[0, R.girdleY, 0]}>
        <mesh geometry={gem.fire} castShadow>
          <GemFire gem={params.gem} />
        </mesh>
        <mesh geometry={gem.shell} renderOrder={2}>
          <GemShell gem={params.gem} />
        </mesh>
      </group>
    </group>
  );
}
