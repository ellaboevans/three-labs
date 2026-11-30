"use client";

/**
 * The watch preset (PRD-005): a generic three-hand watch on a one-piece strap, standing on the
 * strap's loop with the dial toward the camera. Case, bezel, crown, dial, hands at 10:10, strap.
 *
 * It is an unofficial fan tribute to one watch (RULES 6 as amended 2026-11-30): a round case, a
 * brushed dial with printed numerals, the maker's name and the Ghana coat of arms (watchFace.ts), and
 * thin hands. The maker's name lives only in `credit.ts`, with the credit line the UI shows.
 *
 * Authored in millimetres and scaled to the set. Everything that shares a material is one mesh
 * (RULES 20): six draw calls in all.
 */
import { useEffect, useMemo, useState } from "react";
import { useThree } from "@react-three/fiber";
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
import { Glass, Leather, Matte, Metal } from "../materialsLib";
import type { MetalFinish } from "../materials";
import { SET_SCALE, type WatchMetal, type WatchParams } from "./catalog";
import { handAngles, HEAD_Z, LUG_Z, STRAP_ATTACH_Y, strapMesh, strapPoint, WATCH_MM as W, WATCH_TIME } from "./shapes";
import { armsIfReady, loadArms } from "./arms";
import { watchDialTexture } from "./watchFace";
import { strapLeatherTexture } from "./leather";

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
  const backZ = -W.loopB - HEAD_Z - W.strapT / 2 - 1.2;
  const buckle = [
    new BoxGeometry(1.8, 15, 2).translate(-11.6, 0, backZ),
    new BoxGeometry(1.8, 15, 2).translate(11.6, 0, backZ),
    new BoxGeometry(25, 1.8, 2).translate(0, 7.5, backZ),
    new BoxGeometry(25, 1.8, 2).translate(0, -7.5, backZ),
    new BoxGeometry(1.3, 14, 1.3).translate(0, 0.5, backZ - 0.6),
  ];
  // the spring bars that hold the strap's ends between the lugs
  const bars = [-1, 1].map((sy) => new CylinderGeometry(0.75, 0.75, 22.2, 16).rotateZ(Math.PI / 2).translate(0, sy * STRAP_ATTACH_Y, LUG_Z));
  const polished = merge([bezel, crown, stem, ...buckle, ...bars]);

  // hands at 10:10: thin sticks, the second hand long with a short tail. The dial's numerals are printed
  // (watchFace.ts), so there are no applied markers and no minute track.
  const z0 = W.dialZ;
  const a = handAngles(WATCH_TIME);
  const hand = (w: number, len: number, tail: number, deg: number, z: number) =>
    new BoxGeometry(w, len, 0.22).translate(0, len / 2 - tail, 0).rotateZ((-deg * Math.PI) / 180).translate(0, 0, z0 + z);
  const parts: BufferGeometry[] = [
    hand(0.3, 9.9, 1.6, a.hour, 0.35),
    hand(0.24, 15.2, 2.2, a.minute, 0.62),
    hand(0.13, 16.4, 3.6, a.second, 0.88),
    new CylinderGeometry(0.75, 0.75, 1.1, 20).rotateX(Math.PI / 2).translate(0, 0, z0 + 0.55),
  ];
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
    body: { position: [0, lift, -(HEAD_Z + W.caseT - (W.loopB + W.strapT / 2)) / 2] as [number, number, number], rotationX: -W.tilt },
    headZ: HEAD_Z,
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
  // the printed dial: the colour you chose, brushed, with the numerals, the maker's name and the arms
  const invalidate = useThree((s) => s.invalidate);
  const [arms, setArms] = useState<HTMLCanvasElement | null>(armsIfReady());
  useEffect(() => {
    let live = true;
    void loadArms().then((a) => live && setArms(a));
    return () => {
      live = false;
    };
  }, []);
  // the strap's leather: the colour you chose, with its pebbled grain, patina, burnished edges and stitching
  const strapPrint = useMemo(() => strapLeatherTexture(params.strap), [params.strap]);
  useEffect(() => () => strapPrint.dispose(), [strapPrint]);
  const dialPrint = useMemo(() => watchDialTexture(params.dial, arms), [params.dial, arms]);
  useEffect(() => {
    invalidate(); // the coat of arms arrives after the first picture: ask for another
    return () => dialPrint.dispose();
  }, [dialPrint, invalidate]);
  const f = WATCH_FINISH[params.metal];
  const at = watchPlacement(g.lift);
  const headZ = at.headZ;
  return (
    <group scale={at.scale}>
      <group position={at.body.position} rotation={[at.body.rotationX, 0, 0]}>
        <mesh geometry={g.strap} castShadow>
          <Leather print={strapPrint} />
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
            <Matte color={params.dial} print={dialPrint} />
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
