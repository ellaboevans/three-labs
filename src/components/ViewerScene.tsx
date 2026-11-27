"use client";

import { useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Float,
  Html,
  OrbitControls,
} from "@react-three/drei";
import type { Mesh } from "three";

export type Finish = "chrome" | "matte" | "glass" | "gold";

const FINISHES: Record<
  Finish,
  { color: string; metalness: number; roughness: number; transmission?: number }
> = {
  chrome: { color: "#ffffff", metalness: 1, roughness: 0.05 },
  matte: { color: "#6366f1", metalness: 0, roughness: 0.8 },
  glass: { color: "#ffffff", metalness: 0, roughness: 0, transmission: 1 },
  gold: { color: "#f5c04a", metalness: 1, roughness: 0.25 },
};

const HOTSPOTS = [
  { position: [1.4, 0.9, 0.4] as const, label: "Tube radius" },
  { position: [-1.3, -0.6, 0.8] as const, label: "Knot p/q = 2/3" },
];

function Knot({ finish, spin }: { finish: Finish; spin: boolean }) {
  const ref = useRef<Mesh>(null);
  useFrame((_, dt) => {
    if (spin && ref.current) ref.current.rotation.y += dt * 0.4;
  });
  const f = FINISHES[finish];
  return (
    <mesh ref={ref} castShadow>
      <torusKnotGeometry args={[1, 0.34, 256, 48, 2, 3]} />
      <meshPhysicalMaterial
        key={finish}
        color={f.color}
        metalness={f.metalness}
        roughness={f.roughness}
        transmission={f.transmission ?? 0}
        thickness={0.8}
        ior={1.4}
        clearcoat={1}
      />
    </mesh>
  );
}

export default function ViewerScene() {
  const [finish, setFinish] = useState<Finish>("chrome");
  const [spin, setSpin] = useState(true);
  const [hotspots, setHotspots] = useState(true);

  return (
    <div className="relative h-screen w-full bg-neutral-950">
      <Canvas shadows camera={{ position: [0, 0.5, 5], fov: 40 }} dpr={[1, 2]}>
        <color attach="background" args={["#0a0a0a"]} />
        <Environment preset="city" />
        <Float speed={1.5} floatIntensity={0.6} rotationIntensity={0.2}>
          <Knot finish={finish} spin={spin} />
          {hotspots &&
            HOTSPOTS.map((h) => (
              <Html key={h.label} position={[...h.position]} distanceFactor={8}>
                <div className="flex items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-black/60 px-3 py-1 text-xs text-white backdrop-blur">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  {h.label}
                </div>
              </Html>
            ))}
        </Float>
        <ContactShadows position={[0, -1.8, 0]} opacity={0.5} blur={2.5} scale={10} />
        <OrbitControls enablePan={false} minDistance={3} maxDistance={9} />
      </Canvas>

      <div className="pointer-events-none absolute inset-x-0 bottom-8 flex justify-center">
        <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-2 backdrop-blur-xl">
          {(Object.keys(FINISHES) as Finish[]).map((k) => (
            <button
              key={k}
              onClick={() => setFinish(k)}
              className={`rounded-xl px-4 py-2 text-sm capitalize transition ${
                finish === k
                  ? "bg-white text-black"
                  : "text-white/70 hover:bg-white/10"
              }`}
            >
              {k}
            </button>
          ))}
          <span className="mx-1 h-6 w-px bg-white/15" />
          <button
            onClick={() => setSpin((s) => !s)}
            className="rounded-xl px-3 py-2 text-sm text-white/70 hover:bg-white/10"
          >
            {spin ? "Pause" : "Spin"}
          </button>
          <button
            onClick={() => setHotspots((s) => !s)}
            className="rounded-xl px-3 py-2 text-sm text-white/70 hover:bg-white/10"
          >
            {hotspots ? "Hide tags" : "Show tags"}
          </button>
        </div>
      </div>
    </div>
  );
}
