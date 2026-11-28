"use client";

import { useContext, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MeshReflectorMaterial } from "@react-three/drei";
import { AdditiveBlending, CanvasTexture, DoubleSide, LatheGeometry, SRGBColorSpace, Vector2, type Group } from "three";
import { EnvContext } from "./envmap";
import { useAblations } from "./perf/bridge";

function labelTexture() {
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

const GLASS: [number, number][] = [
  [0.001, 0], [0.4, 0], [0.46, 0.05], [0.47, 0.2], [0.47, 0.95], [0.45, 1.05], [0.38, 1.15],
  [0.26, 1.25], [0.17, 1.33], [0.15, 1.4], [0.15, 1.55], [0.17, 1.58], [0.17, 1.6],
];
const LIQUID: [number, number][] = [
  [0.001, 0.07], [0.4, 0.07], [0.44, 0.11], [0.44, 0.95], [0.42, 1.03], [0.35, 1.1], [0.001, 1.1],
];
// rounded cap: flat sides, softened edges
const CAP: [number, number][] = [
  [0.001, 0], [0.19, 0], [0.205, 0.012], [0.208, 0.04], [0.208, 0.19], [0.203, 0.21], [0.19, 0.224], [0.001, 0.228],
];

/**
 * `transmission`: real refracting glass, which re-renders the scene behind it (an extra pass).
 * Off, the glass is a cheap stand-in (Studio view, Low tier): no diffuse colour, additive, so it
 * adds the same reflections and highlights over whatever is behind it with no extra pass. It does
 * not refract or tint. PRD-002: "fall back to a cheaper glass in Walk view".
 */
export function Bottle({ transmission: wanted = true }: { transmission?: boolean }) {
  const { map, exposure } = useContext(EnvContext);
  const env = map ?? undefined;
  const glass = useMemo(() => new LatheGeometry(GLASS.map(([x, y]) => new Vector2(x, y)), 128), []);
  const liquid = useMemo(() => new LatheGeometry(LIQUID.map(([x, y]) => new Vector2(x, y)), 96), []);
  const cap = useMemo(() => new LatheGeometry(CAP.map(([x, y]) => new Vector2(x, y)), 96), []);
  const label = useMemo(() => labelTexture(), []);
  const thetaLength = 2.3;
  // The dev perf harness can also switch transmission off (it then becomes opaque, as in Phase 0).
  const ablated = useAblations().transmission;
  const transmission = wanted && !ablated ? 1 : 0;
  const cheap = !wanted && !ablated;
  return (
    <group>
      <mesh geometry={liquid} castShadow>
        <meshPhysicalMaterial
          color="#8a3b0c"
          roughness={0.1}
          clearcoat={1}
          clearcoatRoughness={0.04}
          envMap={env}
          envMapIntensity={0.7 * exposure}
        />
      </mesh>
      {/* dip tube, visible through the glass and liquid */}
      <mesh position={[0.06, 0.72, 0]}>
        {cheap ? (
          <meshPhysicalMaterial key="cheap" color="#000000" ior={1.5} roughness={0.05} envMap={env} envMapIntensity={exposure} transparent blending={AdditiveBlending} depthWrite={false} />
        ) : (
          <meshPhysicalMaterial key={transmission} color="#ffffff" transmission={transmission} thickness={0.02} ior={1.5} roughness={0.05} envMap={env} envMapIntensity={exposure} />
        )}
      </mesh>
      <mesh geometry={glass}>
        {cheap ? (
          <meshPhysicalMaterial
            key="cheap"
            color="#000000"
            ior={1.5}
            roughness={0}
            envMap={env}
            envMapIntensity={1.4 * exposure}
            specularIntensity={1}
            transparent
            blending={AdditiveBlending}
            depthWrite={false}
          />
        ) : (
          <meshPhysicalMaterial
            key={transmission}
            color="#ffffff"
            transmission={transmission}
            thickness={0.35}
            ior={1.5}
            roughness={0}
            envMap={env}
            envMapIntensity={1.4 * exposure}
            specularIntensity={1}
            attenuationColor="#cfe8e4"
            attenuationDistance={4}
          />
        )}
      </mesh>
      {/* label wraps the front only */}
      <mesh position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.478, 0.478, 0.5, 96, 1, true, -thetaLength / 2, thetaLength]} />
        <meshStandardMaterial map={label} bumpMap={label} bumpScale={0.6} roughness={0.72} side={DoubleSide} envMap={env} envMapIntensity={0.25 * exposure} />
      </mesh>
      {/* neck collar and cap */}
      <mesh position={[0, 1.47, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.158, 0.02, 14, 48]} />
        <meshStandardMaterial color="#c9a45c" metalness={1} roughness={0.2} envMap={env} envMapIntensity={exposure} />
      </mesh>
      <mesh geometry={cap} position={[0, 1.6, 0]} castShadow>
        <meshStandardMaterial color="#c9a45c" metalness={1} roughness={0.22} envMap={env} envMapIntensity={1.1 * exposure} />
      </mesh>
    </group>
  );
}

/** The hero object on a mirror-like acrylic turntable. */
export function Subject({
  spin, mirror, mirrorSize = 512, transmission = true,
}: { spin: boolean; mirror: boolean; mirrorSize?: number; transmission?: boolean }) {
  const turntable = useRef<Group>(null);
  const { map, exposure } = useContext(EnvContext);
  useFrame((state, dt) => {
    if (!spin || !turntable.current) return;
    // dt is clamped: after an idle spell (on-demand rendering) the first delta can be seconds long.
    turntable.current.rotation.y += Math.min(dt, 0.1) * 0.5;
    // The canvas renders on demand; a spinning turntable needs the next frame.
    state.invalidate();
  });
  return (
    <group>
      {/* acrylic disc: glossy sides, mirror top that reflects the bottle */}
      <mesh position={[0, 0.04, 0]} castShadow>
        <cylinderGeometry args={[1.15, 1.15, 0.08, 96]} />
        <meshPhysicalMaterial color="#0a0a0c" roughness={0.08} clearcoat={1} envMap={map ?? undefined} envMapIntensity={exposure} />
      </mesh>
      <mesh position={[0, 0.0805, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.15, 96]} />
        {mirror ? (
          // A planar reflection re-renders the whole scene, so it's the most expensive thing here.
          <MeshReflectorMaterial
            key={mirrorSize}
            resolution={mirrorSize}
            blur={[260, 80]}
            mixBlur={0.6}
            mixStrength={4}
            mirror={1}
            depthScale={0.3}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.2}
            color="#0a0a0c"
            metalness={0}
            roughness={0.5}
          />
        ) : (
          <meshPhysicalMaterial color="#09090b" roughness={0.12} clearcoat={1} envMap={map ?? undefined} envMapIntensity={exposure} />
        )}
      </mesh>
      <group ref={turntable} position={[0, 0.08, 0]}>
        <Bottle transmission={transmission} />
      </group>
    </group>
  );
}
