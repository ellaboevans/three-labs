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
import type { ChartId } from "./bake/atlas";
import { GHANA_FLAG, US_FLAG } from "./identity";
import { useBaked, withChart } from "./roomLight";
import {
  clothGeometry,
  CLOTH_SEGMENTS,
  FLAG_CENTRE,
  FLAG_H,
  FLAG_TEX,
  FLAG_W,
  flagBands,
  PICTURE_LIGHT,
  starPoints,
  starPolygon,
  US_CLOTH,
  US_FLAG_CENTRE,
  US_FLAG_TEX,
  US_FLAG_YAW,
  usStars,
  usStripes,
  usUnion,
  type ClothSpec,
} from "./flagGeometry";

/**
 * The two national flags on the walls: the Ghana flag on the back wall (ADR-007, SPEC §9)
 * and the flag of the United States on the right wall (ADR-008, SPEC §9a). Both are made
 * the same way: a cloth banner with static folds, hung from a dark wooden rod with two
 * finials and two cords, under a slim picture light.
 *
 * Cost per flag: four meshes (cloth, wood, dark hardware, the picture light's glowing
 * strip), one face texture plus a small tiling weave bump, no per-frame work. Nothing
 * casts or receives shadows from the set lights. The picture light is emissive geometry; its
 * light on the cloth, and the room's, is baked into the room's lightmap (ADR-002, Phase 4),
 * which the cloth reads through its second UV set. No live light is added for the flags.
 */

function canvas2d(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

function fillPolygon(g: CanvasRenderingContext2D, pts: [number, number][]) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
  g.closePath();
  g.fill();
}

/** Hem stitching, a faint running stitch just inside the edge, then the texture. */
function finish(c: HTMLCanvasElement, g: CanvasRenderingContext2D) {
  g.strokeStyle = "rgba(0,0,0,0.22)";
  g.lineWidth = 3;
  g.setLineDash([16, 11]);
  g.strokeRect(20, 20, c.width - 40, c.height - 40);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The face of the Ghana flag, drawn as vector shapes so the construction is exact. */
function ghanaTexture() {
  const { w, h } = FLAG_TEX;
  const { c, g } = canvas2d(w, h);
  for (const b of flagBands(h)) {
    g.fillStyle = GHANA_FLAG[b.key];
    g.fillRect(0, b.y0, w, b.y1 - b.y0);
  }
  g.fillStyle = GHANA_FLAG.black;
  fillPolygon(g, starPoints(w, h));
  return finish(c, g);
}

/** The face of the US flag: stripes, the union in the top hoist corner, fifty stars. */
function usTexture() {
  const { w, h } = US_FLAG_TEX;
  const { c, g } = canvas2d(w, h);
  for (const s of usStripes(h)) {
    g.fillStyle = US_FLAG[s.color];
    g.fillRect(0, s.y0, w, s.y1 - s.y0);
  }
  const u = usUnion(h);
  g.fillStyle = US_FLAG.blue;
  g.fillRect(u.x0, u.y0, u.x1 - u.x0, u.y1 - u.y0);
  g.fillStyle = US_FLAG.white;
  const { centres, R } = usStars(h);
  for (const [x, y] of centres) fillPolygon(g, starPolygon(x, y, R));
  return finish(c, g);
}

/** A plain-weave cloth bump: warp and weft threads with a little seeded unevenness. */
function weaveTexture(w: number, h: number) {
  const S = 128;
  const { c, g } = canvas2d(S, S);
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
  t.repeat.set(w / 0.02, h / 0.02);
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

// Hardware heights, in metres from the flag's centre; the wall is about 7 cm behind the cloth.
const ROD_Z = 0.03;
const HOOK_Y = 1.4; // 5.70 m: below the ceiling
const LIGHT_Y = PICTURE_LIGHT.y; // 5.57 m
const LIGHT_Z = PICTURE_LIGHT.z;
const STRIP_COLOR = new Color(2.2, 2.0, 1.65);
/** Read by the room bake: a mesh with this on its material is left out of the baked shadows. */
const NO_BAKED_SHADOW = { noBakedShadow: true };

/** Cloth and hardware for a flag of size w × h. The rod, cords and lamp scale with the width. */
function buildFlag(spec: ClothSpec, chart: ChartId) {
  const { w, h } = spec;
  const c = clothGeometry(CLOTH_SEGMENTS.x, CLOTH_SEGMENTS.y, spec);
  const cloth = new BufferGeometry();
  cloth.setAttribute("position", new BufferAttribute(c.positions, 3));
  cloth.setAttribute("uv", new BufferAttribute(c.uvs, 2));
  cloth.setIndex(new BufferAttribute(c.indices, 1));
  cloth.computeVertexNormals();
  withChart(cloth, chart);

  const rodY = h / 2 + 0.028; // the rod sits just above the cloth, never over its face
  const rodHalf = w / 2 + 0.12;
  const rodGeo = new CylinderGeometry(0.022, 0.022, rodHalf * 2, 16).rotateZ(Math.PI / 2);
  const wood = mergeGeometries([
    at(rodGeo, 0, rodY, ROD_Z),
    at(new SphereGeometry(0.045, 16, 12), -rodHalf - 0.03, rodY, ROD_Z),
    at(new SphereGeometry(0.045, 16, 12), rodHalf + 0.03, rodY, ROD_Z),
  ])!;

  const cordX = w / 2 + 0.06;
  const hookX = w / 2 - 0.05;
  const lightHalf = PICTURE_LIGHT.halfPerWidth * w;
  const armX = 0.2 * w;
  const barGeo = new CylinderGeometry(0.03, 0.03, lightHalf * 2, 20).rotateZ(Math.PI / 2);
  const hardware = mergeGeometries([
    // two cords from the rod ends up to hooks in the wall
    rodBetween([-cordX, rodY, ROD_Z], [-hookX, HOOK_Y, -0.05], 0.005),
    rodBetween([cordX, rodY, ROD_Z], [hookX, HOOK_Y, -0.05], 0.005),
    at(new SphereGeometry(0.014, 10, 8), -hookX, HOOK_Y, -0.05),
    at(new SphereGeometry(0.014, 10, 8), hookX, HOOK_Y, -0.05),
    // picture light: a slim bar on two arms
    at(barGeo, 0, LIGHT_Y, LIGHT_Z),
    rodBetween([-armX, LIGHT_Y + 0.08, -0.06], [-armX, LIGHT_Y, LIGHT_Z], 0.011),
    rodBetween([armX, LIGHT_Y + 0.08, -0.06], [armX, LIGHT_Y, LIGHT_Z], 0.011),
    at(new BoxGeometry(0.07, 0.1, 0.02), -armX, LIGHT_Y + 0.08, -0.06),
    at(new BoxGeometry(0.07, 0.1, 0.02), armX, LIGHT_Y + 0.08, -0.06),
  ])!;

  // the lamp's lit strip on the underside of the bar, facing down at the flag
  const strip = at(new PlaneGeometry(lightHalf * 2 - 0.08, 0.026).rotateX(Math.PI / 2), 0, LIGHT_Y - 0.031, LIGHT_Z);

  return { cloth, wood, hardware, strip, weave: weaveTexture(w, h) };
}

function WallFlag({
  name, position, yaw = 0, spec, face, chart,
}: {
  name: string;
  position: [number, number, number];
  yaw?: number;
  spec: ClothSpec;
  face: () => CanvasTexture;
  chart: ChartId;
}) {
  // `spec`, `face` and `chart` are module constants for each flag, so this builds once per flag.
  const f = useMemo(() => ({ ...buildFlag(spec, chart), map: face() }), [spec, face, chart]);
  const baked = useBaked();
  return (
    <group position={position} rotation={[0, yaw, 0]} name={name}>
      <mesh geometry={f.cloth} castShadow={false} receiveShadow={false}>
        <meshStandardMaterial map={f.map} bumpMap={f.weave} bumpScale={0.35} roughness={0.9} metalness={0} {...baked} />
      </mesh>
      {/* The rod, cords and lamp cast no shadow, live or baked: nothing shadows a flag (SPEC §9).
          The mark is on the material because the two flags' hardware is merged into one mesh. */}
      <mesh geometry={f.wood} castShadow={false} receiveShadow={false}>
        <meshStandardMaterial color="#3b2617" roughness={0.55} metalness={0} userData={NO_BAKED_SHADOW} />
      </mesh>
      <mesh geometry={f.hardware} castShadow={false} receiveShadow={false}>
        <meshStandardMaterial color="#1c1b1a" roughness={0.5} metalness={0.5} userData={NO_BAKED_SHADOW} />
      </mesh>
      <mesh geometry={f.strip} castShadow={false} receiveShadow={false}>
        <meshBasicMaterial color={STRIP_COLOR} toneMapped userData={NO_BAKED_SHADOW} />
      </mesh>
    </group>
  );
}

const GHANA_CLOTH: ClothSpec = { w: FLAG_W, h: FLAG_H, swags: 6 };

/** Back wall, left of the cyc. Permanent studio identity (ADR-007). */
export function GhanaFlag() {
  return <WallFlag name="ghana-flag" position={FLAG_CENTRE} spec={GHANA_CLOTH} face={ghanaTexture} chart="flagGH" />;
}

/** Right wall, between the back corner and the roll-up door (ADR-008). */
export function UsFlag() {
  return <WallFlag name="us-flag" position={US_FLAG_CENTRE} yaw={US_FLAG_YAW} spec={US_CLOTH} face={usTexture} chart="flagUS" />;
}
