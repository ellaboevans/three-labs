"use client";

/**
 * The watch preset (PRD-005): a generic three-hand watch on a one-piece strap, standing on the
 * strap's loop with the dial toward the camera. Case, bezel, crown, dial, hands at 10:10, strap.
 *
 * It is an unofficial fan tribute (RULES 6): a design of its own, with no logo, no dial artwork
 * and no writing anywhere on it. The credit line lives in `credit.ts` and is shown by the UI.
 *
 * Authored in millimetres and scaled to the set. Everything that shares a material is one mesh
 * (RULES 20): six draw calls in all.
 */
import { useEffect, useMemo } from "react";
import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Vector2,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Fabric, Glass, Matte, Metal } from "../materialsLib";
import type { MetalFinish } from "../materials";
import { SET_SCALE, type WatchMetal, type WatchParams } from "./catalog";
import { handAngles, strapMesh, strapPoint, WATCH_MM as W, WATCH_TIME } from "./shapes";

const MM = SET_SCALE / 1000;
/** Which metal finish each part takes. Exported for the path-traced Render (render/productParts.ts). */
export const WATCH_FINISH: Record<WatchMetal, { brushed: MetalFinish; polished: MetalFinish; hands: MetalFinish }> = {
  // hands and markers have a satin finish: a mirror finish goes black whenever it reflects the dark room
  steel: { brushed: "steel", polished: "steelPolished", hands: "steelSatin" },
  gold: { brushed: "gold", polished: "goldPolished", hands: "goldSatin" },
  // on a black watch the hands and markers stay bright so the time can be read
  black: { brushed: "blackSteel", polished: "blackPolished", hands: "steelSatin" },
};

const lathe = (pts: [number, number][], segments: number) =>
  new LatheGeometry(pts.map(([r, z]) => new Vector2(r, z)), segments).rotateX(Math.PI / 2); // the lathe's axis becomes +Z
const merge = (parts: BufferGeometry[]) => {
  const g = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return g;
};

/** The watch's six geometries (millimetres) and how far to lift it onto its strap. Shared by the live watch and the Render. */
export function buildWatch() {
  // case body (brushed) with its four lugs
  const body = lathe([[0.01, 0], [17, 0], [19.2, 1], [20, 2.8], [20, 7.6], [19.4, 8.8], [18.8, 9.2]], 96);
  // lugs slope down from the case toward the strap
  const lugs = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => new BoxGeometry(3, 9.5, 3.6).rotateX(-0.42 * sy).translate(sx * 11.7, sy * 21.2, 3.3)));
  const brushed = merge([body, ...lugs]);

  // bezel, crown and buckle (polished)
  const bezel = lathe([[18.8, 9.2], [19.6, 9.6], [19.6, 10.6], [18.6, 11.3], [17.4, 11.3], [W.bezelInnerR, 11], [W.bezelInnerR, W.dialZ]], 96);
  const crown = new CylinderGeometry(3.1, 3.1, 4.4, 20).rotateZ(Math.PI / 2).translate(22.6, 0, 5.2);
  const stem = new CylinderGeometry(1.6, 1.6, 2.4, 12).rotateZ(Math.PI / 2).translate(20.4, 0, 5.2);
  // the buckle sits on the back of the loop, at the case's height; in the head's frame that is behind it
  const backZ = -(2 * W.loopB + W.strapT) - 1.2;
  const buckle = [
    new BoxGeometry(1.8, 15, 2).translate(-11.6, 0, backZ),
    new BoxGeometry(1.8, 15, 2).translate(11.6, 0, backZ),
    new BoxGeometry(25, 1.8, 2).translate(0, 7.5, backZ),
    new BoxGeometry(25, 1.8, 2).translate(0, -7.5, backZ),
    new BoxGeometry(1.3, 14, 1.3).translate(0, 0.5, backZ - 0.6),
  ];
  const polished = merge([bezel, crown, stem, ...buckle]);

  // hands at 10:10, hour markers and the minute track
  const z0 = W.dialZ;
  const a = handAngles(WATCH_TIME);
  const hand = (w: number, len: number, tail: number, deg: number, z: number) =>
    new BoxGeometry(w, len, 0.22).translate(0, len / 2 - tail, 0).rotateZ((-deg * Math.PI) / 180).translate(0, 0, z0 + z);
  const parts: BufferGeometry[] = [
    hand(1.7, 9.6, 1.6, a.hour, 0.35),
    hand(1.2, 14.4, 2, a.minute, 0.62),
    hand(0.36, 15.6, 3.6, a.second, 0.88),
    new CylinderGeometry(1.3, 1.3, 1.1, 20).rotateX(Math.PI / 2).translate(0, 0, z0 + 0.55),
  ];
  for (let i = 0; i < 60; i++) {
    const rot = (-i * 6 * Math.PI) / 180;
    if (i % 5 !== 0) parts.push(new BoxGeometry(0.22, 0.9, 0.1).translate(0, 16.2, 0).rotateZ(rot).translate(0, 0, z0 + 0.05));
    else if (i === 0) {
      // twelve o'clock is a double marker
      for (const dx of [-0.95, 0.95]) parts.push(new BoxGeometry(1.1, 3.6, 0.5).translate(dx, 14.2, 0).rotateZ(rot).translate(0, 0, z0 + 0.25));
    } else parts.push(new BoxGeometry(1.1, i % 15 === 0 ? 3.6 : 2.8, 0.5).translate(0, i % 15 === 0 ? 14.2 : 14.6, 0).rotateZ(rot).translate(0, 0, z0 + 0.25));
  }
  const hands = merge(parts);

  const dial = new CircleGeometry(W.bezelInnerR + 0.05, 96).translate(0, 0, z0);
  const crystal = new CircleGeometry(W.bezelInnerR + 0.15, 64).translate(0, 0, W.crystalZ);

  // strap: swept loop, in its own frame (y up from the loop's centre, z toward the dial)
  const s = strapMesh();
  const strap = new BufferGeometry();
  strap.setAttribute("position", new Float32BufferAttribute(s.positions, 3));
  strap.setAttribute("uv", new Float32BufferAttribute(s.uvs, 2));
  strap.setIndex(s.indices);
  strap.computeVertexNormals();

  // Lean the watch back and stand it on the strap: find how far the tilted loop dips below its centre.
  const sin = Math.sin(W.tilt), cos = Math.cos(W.tilt);
  let low = Infinity;
  for (let i = 0; i < 200; i++) {
    const [y, z] = strapPoint(i / 200);
    low = Math.min(low, y * cos + z * sin);
  }
  const lift = -low + W.strapT / 2;
  return { brushed, polished, hands, dial, crystal, strap, lift };
}

const LABEL = { region: "label" } as const;
const SEE_THROUGH = { seeThrough: true } as const;

/** Where the parts sit: the whole watch scaled from millimetres, leaned back on its strap, the head in front of the loop. */
export function watchPlacement(lift: number) {
  return {
    scale: MM,
    // set back so the whole watch, strap and head together, is centred on the turntable
    body: { position: [0, lift, -(W.caseT + 0.3) / 2] as [number, number, number], rotationX: -W.tilt },
    headZ: W.loopB + W.strapT / 2,
  };
}

export function Watch({ params }: { params: WatchParams }) {
  const g = useMemo(() => buildWatch(), []);
  useEffect(
    () => () => {
      for (const geo of [g.brushed, g.polished, g.hands, g.dial, g.crystal, g.strap]) geo.dispose();
    },
    [g],
  );
  const f = WATCH_FINISH[params.metal];
  const at = watchPlacement(g.lift);
  const headZ = at.headZ;
  return (
    <group scale={at.scale}>
      <group position={at.body.position} rotation={[at.body.rotationX, 0, 0]}>
        <mesh geometry={g.strap} castShadow>
          <Fabric kind="leather" color={params.strap} />
        </mesh>
        <group position={[0, 0, headZ]}>
          <mesh geometry={g.brushed} castShadow>
            <Metal finish={f.brushed} />
          </mesh>
          <mesh geometry={g.polished} castShadow>
            <Metal finish={f.polished} />
          </mesh>
          {/* the dial and hands are the watch's "label" for the review; the crystal is seen through (play/masks.ts) */}
          <mesh geometry={g.dial} userData={LABEL}>
            <Matte color={params.dial} />
          </mesh>
          <mesh geometry={g.hands} userData={LABEL}>
            <Metal finish={f.hands} />
          </mesh>
          <mesh geometry={g.crystal} userData={SEE_THROUGH}>
            <Glass kind="crystal" mode="cheap" />
          </mesh>
        </group>
      </group>
    </group>
  );
}
