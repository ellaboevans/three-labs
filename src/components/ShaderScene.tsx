"use client";

import { useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { AdditiveBlending, BackSide, Color, DoubleSide, NormalBlending, type ShaderMaterial } from "three";
import {
  outlineFragment,
  outlineVertex,
  SHADERS,
  type ShaderKey,
} from "@/shaders/lab";

type GeoKey = "sphere" | "knot" | "torus";

function Geometry({ kind }: { kind: GeoKey }) {
  // Dense tessellation: the liquid shader displaces per-vertex.
  if (kind === "sphere") return <sphereGeometry args={[1.3, 160, 160]} />;
  if (kind === "torus") return <torusGeometry args={[1.1, 0.48, 96, 320]} />;
  return <torusKnotGeometry args={[1, 0.34, 600, 80, 2, 3]} />;
}

function ShaderMesh({
  shader,
  geo,
  color,
  intensity,
  speed,
}: {
  shader: ShaderKey;
  geo: GeoKey;
  color: string;
  intensity: number;
  speed: number;
}) {
  const def = SHADERS[shader];

  // Initial uniforms only. The per-frame values are written through the
  // material ref below, so r3f never sees a new uniforms object and resets it.
  const initialUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSpeed: { value: 1 },
      uIntensity: { value: 0.5 },
      uColor: { value: new Color("#ffffff") },
    }),
    [],
  );
  const outlineUniforms = useMemo(() => ({ uOutline: { value: 0.035 } }), []);
  const material = useRef<ShaderMaterial>(null);

  useFrame((state) => {
    const u = material.current?.uniforms;
    if (!u) return;
    u.uTime.value = state.clock.elapsedTime;
    u.uSpeed.value = speed;
    u.uIntensity.value = intensity;
    u.uColor.value.set(color);
  });

  return (
    <group>
      <mesh key={shader + geo}>
        <Geometry kind={geo} />
        <shaderMaterial
          key={shader}
          ref={material}
          uniforms={initialUniforms}
          vertexShader={def.vertex}
          fragmentShader={def.fragment}
          transparent={!!def.additive}
          depthWrite={!def.additive}
          blending={def.additive ? AdditiveBlending : NormalBlending}
          side={def.additive ? DoubleSide : undefined}
        />
      </mesh>
      {def.outline && (
        <mesh key={"outline" + geo}>
          <Geometry kind={geo} />
          <shaderMaterial
            uniforms={outlineUniforms}
            vertexShader={outlineVertex}
            fragmentShader={outlineFragment}
            side={BackSide}
          />
        </mesh>
      )}
    </group>
  );
}

const pill = (active: boolean) =>
  `rounded-lg px-3 py-1.5 text-sm transition ${
    active ? "bg-white text-black" : "text-white/65 hover:bg-white/10"
  }`;

export default function ShaderScene() {
  const [shader, setShader] = useState<ShaderKey>("hologram");
  const [geo, setGeo] = useState<GeoKey>("knot");
  const [color, setColor] = useState(SHADERS.hologram.defaults.color);
  const [intensity, setIntensity] = useState(SHADERS.hologram.defaults.intensity);
  const [speed, setSpeed] = useState(1);
  const [showSource, setShowSource] = useState(false);
  const [stage, setStage] = useState<"fragment" | "vertex">("fragment");

  const def = SHADERS[shader];

  const pick = (k: ShaderKey) => {
    setShader(k);
    setColor(SHADERS[k].defaults.color);
    setIntensity(SHADERS[k].defaults.intensity);
    setSpeed(SHADERS[k].defaults.speed);
  };

  return (
    <div className="relative h-screen w-full overflow-hidden bg-neutral-950 text-white">
      <Canvas camera={{ position: [0.8, 0.4, 6.6], fov: 40 }} dpr={[1, 2]}>
        <color attach="background" args={["#07070b"]} />
        <ShaderMesh shader={shader} geo={geo} color={color} intensity={intensity} speed={speed} />
        <OrbitControls enablePan={false} autoRotate autoRotateSpeed={1.2} minDistance={3.5} maxDistance={10} />
      </Canvas>

      {/* controls */}
      <div className="absolute left-4 top-4 w-[19rem] max-w-[calc(100vw-2rem)] space-y-4 rounded-2xl border border-white/10 bg-black/40 p-4 backdrop-blur-xl">
        <div>
          <h1 className="text-base font-medium">Shader Lab</h1>
          <p className="mt-1 text-xs text-white/50">{def.blurb}</p>
        </div>

        <div className="flex gap-1 rounded-xl bg-white/5 p-1">
          {(Object.keys(SHADERS) as ShaderKey[]).map((k) => (
            <button key={k} onClick={() => pick(k)} className={pill(shader === k)}>
              {SHADERS[k].label}
            </button>
          ))}
        </div>

        <div className="flex gap-1 rounded-xl bg-white/5 p-1">
          {(["sphere", "knot", "torus"] as GeoKey[]).map((k) => (
            <button key={k} onClick={() => setGeo(k)} className={`${pill(geo === k)} capitalize`}>
              {k}
            </button>
          ))}
        </div>

        <label className="block text-xs text-white/60">
          <span className="flex justify-between">
            {def.intensityLabel}
            <span className="font-mono tabular-nums">{intensity.toFixed(2)}</span>
          </span>
          <input
            type="range" min={0} max={1} step={0.01} value={intensity}
            onChange={(e) => setIntensity(Number(e.target.value))}
            className="mt-1 w-full accent-white"
          />
        </label>

        <label className="block text-xs text-white/60">
          <span className="flex justify-between">
            Speed
            <span className="font-mono tabular-nums">{speed.toFixed(2)}</span>
          </span>
          <input
            type="range" min={0} max={3} step={0.01} value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="mt-1 w-full accent-white"
          />
        </label>

        <label className="flex items-center justify-between text-xs text-white/60">
          Colour
          <input
            type="color" value={color} onChange={(e) => setColor(e.target.value)}
            className="h-7 w-12 cursor-pointer rounded border border-white/20 bg-transparent"
          />
        </label>

        <button
          onClick={() => setShowSource((s) => !s)}
          className="w-full rounded-lg border border-white/10 py-1.5 text-xs text-white/70 hover:bg-white/10"
        >
          {showSource ? "Hide GLSL" : "View GLSL"}
        </button>
      </div>

      {showSource && (
        <div className="absolute bottom-4 right-4 top-4 flex w-[28rem] max-w-[calc(100vw-21rem)] flex-col rounded-2xl border border-white/10 bg-black/60 backdrop-blur-xl max-md:hidden">
          <div className="flex gap-1 border-b border-white/10 p-2">
            {(["fragment", "vertex"] as const).map((s) => (
              <button key={s} onClick={() => setStage(s)} className={`${pill(stage === s)} capitalize`}>
                {s}
              </button>
            ))}
          </div>
          <pre className="flex-1 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-emerald-200/90">
            {(stage === "fragment" ? def.fragment : def.vertex).trim()}
          </pre>
        </div>
      )}
    </div>
  );
}
