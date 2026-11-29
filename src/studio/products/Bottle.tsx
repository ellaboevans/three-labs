"use client";

import { useEffect, useMemo } from "react";
import { CanvasTexture, LatheGeometry, SRGBColorSpace, TorusGeometry, Vector2 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Glass, Metal, Paper, Plastic } from "../materialsLib";
import { useAblations } from "../perf/bridge";
import type { BottleParams } from "./catalog";
import { bottleShape } from "./shapes";

/** The label's print, drawn in code. Exported for the path-traced Render (render/productParts.ts), which draws the same label. */
export function labelTexture() {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 1024;
  const g = c.getContext("2d")!;
  // paper
  g.fillStyle = "#eee6d6";
  g.fillRect(0, 0, c.width, c.height);
  // fine paper fibre, deterministic so the label doesn't change between loads
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${rnd() > 0.5 ? "120,100,70" : "255,255,255"},${0.03 + rnd() * 0.05})`;
    g.fillRect(rnd() * c.width, rnd() * c.height, 2 + rnd() * 5, 1);
  }
  g.strokeStyle = "#b08d45";
  g.lineWidth = 12;
  g.strokeRect(72, 72, c.width - 144, c.height - 144);
  g.lineWidth = 4;
  g.strokeRect(104, 104, c.width - 208, c.height - 208);
  g.fillStyle = "#2a2118";
  g.textAlign = "center";
  g.font = "600 300px Georgia, 'Times New Roman', serif";
  g.fillText("AURÉ", c.width / 2, 500);
  g.font = "400 76px Georgia, serif";
  g.fillText("E A U   D E   P A R F U M", c.width / 2, 640);
  g.fillStyle = "#b08d45";
  g.fillRect(c.width / 2 - 140, 700, 280, 6);
  g.fillStyle = "#2a2118";
  g.font = "400 60px Georgia, serif";
  g.fillText("N° 7  ·  50 ML  ·  1.7 FL OZ", c.width / 2, 820);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** For the review's ID pass (play/masks.ts): the label's region, and glass it sees through. Shared objects, never changed. */
const LABEL = { region: "label" } as const;
const SEE_THROUGH = { seeThrough: true } as const;

// rounded cap: flat sides, softened edges
const CAP: [number, number][] = [
  [0.001, 0], [0.19, 0], [0.205, 0.012], [0.208, 0.04], [0.208, 0.19], [0.203, 0.21], [0.19, 0.224], [0.001, 0.228],
];
const lathe = (pts: [number, number][], segments: number) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), segments);

/** The label wraps the front of the body: its radius, and the angle it covers. */
export const LABEL_WRAP = { radius: 0.478, theta: 2.3 } as const;

/** The bottle's geometry for a height and shoulder. Shared by the live bottle and the path-traced Render. */
export function buildBottle(p: Pick<BottleParams, "heightCm" | "shoulder">) {
  const shape = bottleShape(p);
  // neck collar and cap share one metal, so they are one mesh
  const cap = lathe(CAP, 96).translate(0, shape.capY, 0);
  const collar = new TorusGeometry(0.158, 0.02, 14, 48).rotateX(Math.PI / 2).translate(0, shape.collarY, 0);
  const metal = mergeGeometries([cap, collar], false)!;
  cap.dispose();
  collar.dispose();
  return { shape, glass: lathe(shape.glass, 128), liquid: lathe(shape.liquid, 96), metal };
}

/**
 * The parametric bottle (PRD-005): height, shoulder, glass tint and liquid colour. Everything is
 * in set units; the pivot is the centre of the base. The label is the made-up "AURÉ" (RULES 10).
 *
 * `transmission`: real refracting glass, which re-renders the scene behind it (an extra pass).
 * Off, the glass is the library's cheap stand-in (Studio view, Low tier).
 */
export function Bottle({ params, transmission: wanted = true }: { params: BottleParams; transmission?: boolean }) {
  const { heightCm, shoulder } = params;
  const geo = useMemo(() => buildBottle({ heightCm, shoulder }), [heightCm, shoulder]);
  useEffect(
    () => () => {
      geo.glass.dispose();
      geo.liquid.dispose();
      geo.metal.dispose();
    },
    [geo],
  );
  const label = useMemo(() => labelTexture(), []);
  const thetaLength = LABEL_WRAP.theta;
  // The dev perf harness can also switch transmission off (it then becomes opaque, as in Phase 0).
  const ablated = useAblations().transmission;
  const mode = ablated ? "opaque" : wanted ? "refract" : "cheap";
  return (
    <group>
      <mesh geometry={geo.liquid} castShadow>
        <Plastic kind="liquid" color={params.liquid} />
      </mesh>
      {/* userData tells the review's ID pass what these are (play/masks.ts) */}
      <mesh geometry={geo.glass} userData={SEE_THROUGH}>
        <Glass kind="bottle" mode={mode} tint={params.tint} />
      </mesh>
      {/* label wraps the front only */}
      <mesh position={[0, geo.shape.labelY, 0]} castShadow userData={LABEL}>
        <cylinderGeometry args={[LABEL_WRAP.radius, LABEL_WRAP.radius, geo.shape.labelH, 96, 1, true, -thetaLength / 2, thetaLength]} />
        <Paper map={label} />
      </mesh>
      <mesh geometry={geo.metal} castShadow>
        <Metal finish="gold" />
      </mesh>
    </group>
  );
}
