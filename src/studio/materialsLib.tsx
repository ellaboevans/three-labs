"use client";

/**
 * The material library as components (see `materials.ts` for the numbers). Each returns one
 * three.js material with the studio's reflection map and exposure applied, to be placed inside
 * a `<mesh>`. No custom shaders: everything is a standard three.js material, so the studio stays
 * portable to WebGPU (RULES 26).
 */
import { useContext } from "react";
import { AdditiveBlending, CanvasTexture, DoubleSide, RepeatWrapping, type Side, type Texture } from "three";
import { mulberry32 } from "@/dataviz/rng";
import { EnvContext } from "./envmap";
import { FABRICS, GEM_DEFS, GLASSES, MATTE, METALS, PAPER, PICTURE_SURFACES, PLASTICS, type FabricKind, type GlassKind, type MetalFinish, type PictureSurfaceDef, type PlasticKind } from "./materials";
import type { GemKind, PictureMaterial } from "./products/catalog";

export function Metal({ finish, side }: { finish: MetalFinish; side?: Side }) {
  const { map, exposure } = useContext(EnvContext);
  const d = METALS[finish];
  return <meshStandardMaterial color={d.color} metalness={d.metalness} roughness={d.roughness} envMap={map ?? undefined} envMapIntensity={d.env * exposure} side={side} />;
}

export function Plastic({ kind, color }: { kind: PlasticKind; color?: string }) {
  const { map, exposure } = useContext(EnvContext);
  const d = PLASTICS[kind];
  return (
    <meshPhysicalMaterial
      color={color ?? d.color}
      roughness={d.roughness}
      clearcoat={d.clearcoat ?? 0}
      clearcoatRoughness={"clearcoatRoughness" in d ? d.clearcoatRoughness : 0}
      envMap={map ?? undefined}
      envMapIntensity={d.env * exposure}
    />
  );
}

export function Matte({ color, print }: { color: string; /** A printed face (the watch's dial): the picture is the colour. */ print?: Texture }) {
  const { map, exposure } = useContext(EnvContext);
  return <meshStandardMaterial color={print ? "#ffffff" : color} map={print} roughness={MATTE.roughness} metalness={MATTE.metalness} envMap={map ?? undefined} envMapIntensity={MATTE.env * exposure} />;
}

/** A printed leather (the watch strap): the picture is the colour and also the bump, so the grain, pores and stitches catch the light. */
export function Leather({ print }: { print: Texture }) {
  const { map, exposure } = useContext(EnvContext);
  return <meshStandardMaterial map={print} bumpMap={print} bumpScale={1.4} roughness={0.5} metalness={0.02} envMap={map ?? undefined} envMapIntensity={0.45 * exposure} />;
}

export function Paper({ map: image }: { map: Texture }) {
  const { map, exposure } = useContext(EnvContext);
  return <meshStandardMaterial map={image} bumpMap={image} bumpScale={0.6} roughness={PAPER.roughness} side={DoubleSide} envMap={map ?? undefined} envMapIntensity={PAPER.env * exposure} />;
}

/** Fine leather grain, deterministic. Made once and shared. */
let grain: Texture | null = null;
function leatherGrain(): Texture {
  if (grain) return grain;
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const rnd = mulberry32(31);
  g.fillStyle = "#808080";
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * S, y = rnd() * S, r = 1.5 + rnd() * 3.5;
    const v = rnd() < 0.5 ? 40 : 215;
    g.fillStyle = `rgba(${v},${v},${v},${0.1 + rnd() * 0.18})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.5 + rnd() * 0.6), rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(2, 1);
  t.anisotropy = 8;
  grain = t;
  return t;
}

export function Fabric({ kind, color }: { kind: FabricKind; color?: string }) {
  const { map, exposure } = useContext(EnvContext);
  const d = FABRICS[kind];
  return <meshStandardMaterial color={color ?? d.color} roughness={d.roughness} bumpMap={leatherGrain()} bumpScale={0.9} envMap={map ?? undefined} envMapIntensity={d.env * exposure} />;
}

/**
 * Glass. `mode` picks how it is drawn:
 * - "refract": real refracting glass, which re-renders the scene behind it (an extra pass);
 * - "cheap":   a stand-in with no diffuse colour, drawn additively: the same reflections and
 *              highlights over whatever is behind it, no extra pass, no refraction or tint;
 * - "opaque":  the dev perf harness's "transmission removed" state.
 * The watch crystal is always "cheap": a flat pane has nothing to refract.
 */
export function Glass({
  kind, mode, tint, thickness = 0.35, env = 1,
}: { kind: GlassKind; mode: "refract" | "cheap" | "opaque"; tint?: string; thickness?: number; env?: number }) {
  const { map, exposure } = useContext(EnvContext);
  const d = GLASSES[kind];
  const ior = Math.min(d.ior, 2.333); // three.js's upper limit
  if (mode === "cheap") {
    return (
      <meshPhysicalMaterial
        key="cheap"
        color="#000000"
        ior={ior}
        roughness={d.roughness}
        envMap={map ?? undefined}
        envMapIntensity={d.env * env * exposure}
        specularIntensity={1}
        transparent
        blending={AdditiveBlending}
        depthWrite={false}
      />
    );
  }
  const transmission = mode === "refract" ? 1 : 0;
  return (
    <meshPhysicalMaterial
      key={transmission}
      color="#ffffff"
      transmission={transmission}
      thickness={thickness}
      ior={ior}
      roughness={d.roughness}
      envMap={map ?? undefined}
      envMapIntensity={d.env * env * exposure}
      specularIntensity={1}
      attenuationColor={tint ?? "#ffffff"}
      attenuationDistance={4}
    />
  );
}

/**
 * The gem material, in two layers (see `gemGeometry.ts`):
 *
 * `GemFire` goes on the stone's inner mirrors (under every facet, and the pavilion seen through
 * the table). Each has its own optical normal, so each shows a different patch of the softboxes
 * and the room: bright next to dark, changing piece by piece as the stone or the camera turns. That mosaic is what makes a cut stone read as
 * a gem rather than as glass. Vertex colours carry a faint spectral tint (the fire), scaled per
 * stone; the body colour tints the lot.
 *
 * `GemShell` goes on the outside: the polished surface, which adds crisp reflections facet by
 * facet on top, at the stone's own refractive index.
 *
 * It is an approximation built from standard materials: no ray is traced inside the stone, so
 * there is no true refraction of what lies behind it.
 */
export function GemFire({ gem }: { gem: GemKind }) {
  const { map, exposure } = useContext(EnvContext);
  const d = GEM_DEFS[gem];
  return (
    <meshStandardMaterial
      color={d.color}
      metalness={1}
      roughness={0.03}
      vertexColors
      envMap={map ?? undefined}
      envMapIntensity={d.brilliance * exposure}
    />
  );
}

export function GemShell({ gem }: { gem: GemKind }) {
  const { map, exposure } = useContext(EnvContext);
  const d = GEM_DEFS[gem];
  return (
    <meshPhysicalMaterial
      color="#000000"
      ior={Math.min(d.ior, 2.333)}
      roughness={0}
      specularIntensity={1}
      envMap={map ?? undefined}
      envMapIntensity={0.8 * exposure}
      transparent
      blending={AdditiveBlending}
      depthWrite={false}
    />
  );
}

/**
 * A product made from a picture (Phase 3): the picture (`map`) or a plain colour, finished as the
 * material class the user picked. Used for the front, back and edges of Card and Revolve products.
 */
export function PictureSurface({ kind, map, color = "#ffffff", attach }: { kind: PictureMaterial; map?: Texture | null; color?: string; attach?: string }) {
  const { map: env, exposure } = useContext(EnvContext);
  const d: PictureSurfaceDef = PICTURE_SURFACES[kind];
  const seeThrough = d.opacity !== undefined && d.opacity < 1;
  return (
    <meshPhysicalMaterial
      attach={attach}
      map={map ?? null}
      color={color}
      roughness={d.roughness}
      metalness={d.metalness}
      clearcoat={d.clearcoat ?? 0}
      clearcoatRoughness={0.08}
      bumpMap={d.grain ? leatherGrain() : null}
      bumpScale={d.grain ? 0.6 : 1}
      transparent={seeThrough}
      opacity={d.opacity ?? 1}
      depthWrite={!seeThrough}
      envMap={env ?? undefined}
      envMapIntensity={d.env * exposure}
    />
  );
}
