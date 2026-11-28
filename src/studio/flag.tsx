"use client";

import { useMemo } from "react";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32 } from "@/dataviz/rng";
import { GHANA_FLAG } from "./identity";
import {
  clothGeometry,
  FLAG_CENTRE,
  FLAG_H,
  FLAG_TEX,
  FLAG_W,
  flagBands,
  starPoints,
} from "./flagGeometry";

/**
 * The Ghana flag on the back wall (ADR-007, SPEC §9): a cloth banner with static folds,
 * hung from a dark wooden rod with two finials and two cords, under a slim picture light.
 *
 * Cost: four meshes (cloth, wood, dark hardware, the picture light's glowing strip), one
 * 2048 × 1365 texture plus a small tiling weave bump, no per-frame work. Nothing casts or
 * receives shadows. The picture light is emissive geometry only, not a real light.
 */

/** The face of the flag, drawn as vector shapes so the construction is exact. */
function flagTexture() {
  const { w, h } = FLAG_TEX;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  for (const b of flagBands(h)) {
    g.fillStyle = GHANA_FLAG[b.key];
    g.fillRect(0, b.y0, w, b.y1 - b.y0);
  }
  g.fillStyle = GHANA_FLAG.black;
  g.beginPath();
  starPoints(w, h).forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
  g.closePath();
  g.fill();
  // hem stitching, a faint running stitch just inside the edge
  g.strokeStyle = "rgba(0,0,0,0.22)";
  g.lineWidth = 3;
  g.setLineDash([16, 11]);
  g.strokeRect(20, 20, w - 40, h - 40);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A plain-weave cloth bump: warp and weft threads with a little seeded unevenness. */
function weaveTexture() {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const g = c.getContext("2d")!;
  const rnd = mulberry32(11);
  const cell = 4;
  for (let y = 0; y < S; y += cell) {
    for (let x = 0; x < S; x += cell) {
      const over = ((x + y) / cell) % 2 === 0;
      const v = Math.round((over ? 165 : 95) + (rnd() - 0.5) * 30);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, cell, cell);
    }
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  // one tile is 2 cm of cloth
  t.repeat.set(FLAG_W / 0.02, FLAG_H / 0.02);
  t.anisotropy = 8;
  return t;
}

const UP = new Vector3(0, 1, 0);
/** A cylinder between two points, baked into the geometry (built once, never per frame). */
function rodBetween(a: [number, number, number], b: [number, number, number], r: number, seg = 8) {
  const A = new Vector3(...a);
  const B = new Vector3(...b);
  const dir = B.clone().sub(A);
  const geo = new CylinderGeometry(r, r, dir.length(), seg);
  geo.applyQuaternion(new Quaternion().setFromUnitVectors(UP, dir.normalize()));
  const mid = A.add(B).multiplyScalar(0.5);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}
function at<T extends BufferGeometry>(geo: T, x: number, y: number, z: number) {
  geo.translate(x, y, z);
  return geo;
}

// Hardware layout, in metres relative to the flag's centre (the wall is about z = -0.07).
const TOP = FLAG_H / 2;
const ROD_Y = TOP + 0.028; // the rod sits just above the cloth, never over its face
const ROD_Z = 0.03;
const ROD_HALF = FLAG_W / 2 + 0.12;
const HOOK_Y = 1.4; // 5.70 m: below the ceiling duct
const LIGHT_Y = 1.27; // 5.57 m
const LIGHT_Z = 0.3;
const LIGHT_HALF = 0.9;
const STRIP_COLOR = new Color(2.2, 2.0, 1.65);

function buildFlag() {
  const c = clothGeometry();
  const cloth = new BufferGeometry();
  cloth.setAttribute("position", new BufferAttribute(c.positions, 3));
  cloth.setAttribute("uv", new BufferAttribute(c.uvs, 2));
  cloth.setIndex(new BufferAttribute(c.indices, 1));
  cloth.computeVertexNormals();

  const rodGeo = new CylinderGeometry(0.022, 0.022, ROD_HALF * 2, 16).rotateZ(Math.PI / 2);
  const wood = mergeGeometries([
    at(rodGeo, 0, ROD_Y, ROD_Z),
    at(new SphereGeometry(0.045, 16, 12), -ROD_HALF - 0.03, ROD_Y, ROD_Z),
    at(new SphereGeometry(0.045, 16, 12), ROD_HALF + 0.03, ROD_Y, ROD_Z),
  ])!;

  const cordX = FLAG_W / 2 + 0.06;
  const hookX = FLAG_W / 2 - 0.05;
  const barGeo = new CylinderGeometry(0.03, 0.03, LIGHT_HALF * 2, 20).rotateZ(Math.PI / 2);
  const hardware = mergeGeometries([
    // two cords from the rod ends up to hooks in the wall
    rodBetween([-cordX, ROD_Y, ROD_Z], [-hookX, HOOK_Y, -0.05], 0.005),
    rodBetween([cordX, ROD_Y, ROD_Z], [hookX, HOOK_Y, -0.05], 0.005),
    at(new SphereGeometry(0.014, 10, 8), -hookX, HOOK_Y, -0.05),
    at(new SphereGeometry(0.014, 10, 8), hookX, HOOK_Y, -0.05),
    // picture light: a slim bar on two arms
    at(barGeo, 0, LIGHT_Y, LIGHT_Z),
    rodBetween([-0.6, LIGHT_Y + 0.08, -0.06], [-0.6, LIGHT_Y, LIGHT_Z], 0.011),
    rodBetween([0.6, LIGHT_Y + 0.08, -0.06], [0.6, LIGHT_Y, LIGHT_Z], 0.011),
    at(new BoxGeometry(0.07, 0.1, 0.02), -0.6, LIGHT_Y + 0.08, -0.06),
    at(new BoxGeometry(0.07, 0.1, 0.02), 0.6, LIGHT_Y + 0.08, -0.06),
  ])!;

  // the lamp's lit strip on the underside of the bar, facing down at the flag
  const strip = at(new PlaneGeometry(LIGHT_HALF * 2 - 0.08, 0.026).rotateX(Math.PI / 2), 0, LIGHT_Y - 0.031, LIGHT_Z);

  return { cloth, wood, hardware, strip, map: flagTexture(), weave: weaveTexture() };
}

export function GhanaFlag() {
  const f = useMemo(() => buildFlag(), []);
  return (
    <group position={FLAG_CENTRE} name="ghana-flag">
      <mesh geometry={f.cloth} castShadow={false} receiveShadow={false}>
        <meshStandardMaterial map={f.map} bumpMap={f.weave} bumpScale={0.35} roughness={0.9} metalness={0} />
      </mesh>
      <mesh geometry={f.wood} castShadow={false} receiveShadow={false}>
        <meshStandardMaterial color="#3b2617" roughness={0.55} metalness={0} />
      </mesh>
      <mesh geometry={f.hardware} castShadow={false} receiveShadow={false}>
        <meshStandardMaterial color="#1c1b1a" roughness={0.5} metalness={0.5} />
      </mesh>
      <mesh geometry={f.strip} castShadow={false} receiveShadow={false}>
        <meshBasicMaterial color={STRIP_COLOR} toneMapped />
      </mesh>
    </group>
  );
}
