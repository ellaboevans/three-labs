"use client";

import { useMemo, useRef } from "react";
import { type ThreeEvent } from "@react-three/fiber";
import { DoubleSide, Object3D, Plane, Quaternion, Vector3 } from "three";
import {
  backRing,
  buildBody,
  buildPanel,
  buildTrim,
  depthFor,
  diffuserTexture,
  ring,
} from "./softboxGeo";
import { kelvinToColor, panelDims, SUBJECT_Y, type LightCfg, type Vec3 } from "./lights";
import { useAblations } from "./perf/bridge";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const KEEP_OUT = 1.9; // radius around the subject (turntable is 1.15) that softboxes can't enter
const _plane = new Plane(new Vector3(0, 1, 0), 0);
const _hit = new Vector3();
const Y = new Vector3(0, 1, 0);

/** A cylinder between two points. Works in any space, since it only needs the two ends. */
export function Rod({
  a, b, r, color = "#1b1b1f", metalness = 0.7, roughness = 0.45,
}: {
  a: Vec3; b: Vec3; r: number; color?: string; metalness?: number; roughness?: number;
}) {
  const { mid, quat, len } = useMemo(() => {
    const va = new Vector3(...a);
    const vb = new Vector3(...b);
    const d = vb.clone().sub(va);
    const length = d.length();
    return {
      mid: va.clone().add(vb).multiplyScalar(0.5).toArray() as Vec3,
      quat: new Quaternion().setFromUnitVectors(Y, length > 1e-6 ? d.normalize() : Y),
      len: length,
    };
  }, [a, b]);
  return (
    <mesh position={mid} quaternion={quat}>
      <cylinderGeometry args={[r, r, len, 10]} />
      <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} />
    </mesh>
  );
}

export function SoftBox({
  cfg, selected, gizmo, exposure, shadow, shadowMapSize = 1024, onSelect, onMove, onDrag,
}: {
  cfg: LightCfg;
  selected: boolean;
  gizmo: boolean;
  exposure: number;
  shadow: boolean;
  /** From the quality tier. A new size needs a new shadow map, so the light is remounted. */
  shadowMapSize?: number;
  onSelect: () => void;
  onMove: (x: number, z: number) => void;
  onDrag: (dragging: boolean) => void;
}) {
  const [x, y, z] = cfg.pos;
  const [w, h] = panelDims(cfg.shape, cfg.size);
  const depth = depthFor(w, h);
  const grab = useRef<{ dx: number; dz: number } | null>(null);
  // Dev perf harness only: stops the key spot casting. Always false otherwise.
  const noShadows = useAblations().shadows;

  // Orientation: the box always faces the subject.
  const { quaternion, fwd } = useMemo(() => {
    const o = new Object3D();
    o.position.set(x, y, z);
    o.lookAt(0, SUBJECT_Y, 0); // a plain Object3D aims +Z at the target
    const f = new Vector3(0 - x, SUBJECT_Y - y, 0 - z).normalize();
    return { quaternion: o.quaternion.clone(), fwd: f };
  }, [x, y, z]);

  const geo = useMemo(
    () => ({
      body: buildBody(cfg.shape, w, h),
      trim: buildTrim(cfg.shape, w, h),
      panel: buildPanel(cfg.shape, w, h),
      front: ring(cfg.shape, w, h),
      back: backRing(cfg.shape),
    }),
    [cfg.shape, w, h],
  );
  const tex = useMemo(() => diffuserTexture(cfg.shape), [cfg.shape]);

  const color = useMemo(() => kelvinToColor(cfg.temp), [cfg.temp]);
  const glow = useMemo(
    () => color.clone().multiplyScalar(cfg.on ? 0.9 + cfg.intensity * 0.12 : 0.05),
    [color, cfg.on, cfg.intensity],
  );

  // Where the monolight sits (behind the speed ring) and the stand that carries it.
  const stand = useMemo(() => {
    const M = new Vector3(x, y, z).addScaledVector(fwd, -(depth + 0.22));
    const topY = Math.max(0.9, M.y - 0.34);
    const rear = new Vector3(-fwd.x, 0, -fwd.z);
    if (rear.lengthSq() < 1e-6) rear.set(0, 0, -1);
    rear.normalize();
    const a0 = Math.atan2(rear.z, rear.x);
    const legs = [0, 1, 2].map((k) => {
      const a = a0 + (k * 2 * Math.PI) / 3;
      return [M.x + Math.cos(a) * 0.66, 0.02, M.z + Math.sin(a) * 0.66] as Vec3;
    });
    return { M: M.toArray() as Vec3, topY, legs, a0, hub: [M.x, 0.5, M.z] as Vec3 };
  }, [x, y, z, fwd, depth]);

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    onSelect();
    onDrag(true);
    _plane.constant = -y;
    if (e.ray.intersectPlane(_plane, _hit)) grab.current = { dx: x - _hit.x, dz: z - _hit.z };
  };
  const move = (e: ThreeEvent<PointerEvent>) => {
    const g = grab.current;
    if (!g) return;
    _plane.constant = -y;
    if (!e.ray.intersectPlane(_plane, _hit)) return;
    let nx = clamp(_hit.x + g.dx, -9.5, 9.5);
    let nz = clamp(_hit.z + g.dz, -2.6, 9);
    const r = Math.hypot(nx, nz);
    if (r < KEEP_OUT) {
      if (r < 1e-3) { nx = KEEP_OUT; nz = 0; }
      else { nx *= KEEP_OUT / r; nz *= KEEP_OUT / r; }
    }
    onMove(nx, nz);
  };
  const up = () => {
    grab.current = null;
    onDrag(false);
  };
  const handlers = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up };

  // An octabox's light is a circle; keep the same emitting area as the square the light model needs.
  const lw = cfg.shape === "octa" ? w * 0.91 : w;
  const lh = cfg.shape === "octa" ? w * 0.91 : h;
  const intensity = cfg.on ? cfg.intensity * exposure : 0;

  const [sx, , sz] = stand.M;
  const T: Vec3 = [sx, stand.topY, sz];
  const lowerTop = 0.5 + (stand.topY - 0.5) * 0.55;

  return (
    <group>
      {/* ---------------- tripod stand (world space) ---------------- */}
      <group visible={gizmo}>
        {stand.legs.map((f, i) => (
          <Rod key={i} a={stand.hub} b={f} r={0.022} color="#18181b" />
        ))}
        <Rod a={[sx, 0.5, sz]} b={[sx, lowerTop, sz]} r={0.03} color="#202024" metalness={0.85} roughness={0.35} />
        <Rod a={[sx, lowerTop, sz]} b={[sx, stand.topY, sz]} r={0.022} color="#2b2b30" metalness={0.9} roughness={0.3} />
        {/* column locks */}
        <mesh position={[sx, 0.5, sz]}>
          <cylinderGeometry args={[0.055, 0.055, 0.1, 16]} />
          <meshStandardMaterial color="#111114" roughness={0.6} />
        </mesh>
        <mesh position={[sx, lowerTop, sz]}>
          <cylinderGeometry args={[0.042, 0.042, 0.07, 16]} />
          <meshStandardMaterial color="#111114" roughness={0.6} />
        </mesh>
        {/* swivel head + tilt arm up to the monolight */}
        <mesh position={T}>
          <boxGeometry args={[0.09, 0.07, 0.09]} />
          <meshStandardMaterial color="#111114" roughness={0.5} metalness={0.5} />
        </mesh>
        <Rod a={T} b={stand.M} r={0.026} color="#26262b" />
        {/* sandbag on the rear leg */}
        <mesh
          position={[sx + Math.cos(stand.a0) * 0.36, 0.075, sz + Math.sin(stand.a0) * 0.36]}
          rotation={[0, -stand.a0, 0]}
        >
          <boxGeometry args={[0.2, 0.15, 0.36]} />
          <meshStandardMaterial color="#2a2c31" roughness={0.95} />
        </mesh>
      </group>

      {/* ---------------- the softbox (faces the subject) ---------------- */}
      <group position={[x, y, z]} quaternion={quaternion}>
        <group visible={gizmo}>
          {/* black nylon outer */}
          <mesh geometry={geo.body} {...handlers}>
            <meshStandardMaterial color="#0d0d10" roughness={0.88} metalness={0} side={DoubleSide} />
          </mesh>
          {/* spring rods along each corner */}
          {geo.front.map((f, i) => (
            <Rod
              key={i}
              a={[f[0], f[1], 0]}
              b={[geo.back[i][0], geo.back[i][1], -depth]}
              r={0.013}
              color="#4a4a52"
              metalness={0.9}
              roughness={0.35}
            />
          ))}
          {/* binding around the diffuser; lights up in the light's colour when selected */}
          <mesh geometry={geo.trim} position={[0, 0, -0.056]} {...handlers}>
            <meshStandardMaterial
              color="#09090b"
              roughness={0.55}
              emissive={cfg.accent}
              emissiveIntensity={selected ? 0.7 : 0}
            />
          </mesh>
          {/* outer diffuser */}
          <mesh geometry={geo.panel} position={[0, 0, 0.003]} {...handlers}>
            <meshBasicMaterial map={tex} color={glow} toneMapped={false} />
          </mesh>

          {/* speed ring (in the light's accent colour so you can tell the lights apart from behind) */}
          <mesh position={[0, 0, -depth]}>
            <torusGeometry args={[0.2, 0.024, 12, 40]} />
            <meshStandardMaterial color={cfg.accent} metalness={0.7} roughness={0.35} />
          </mesh>
          {/* monolight head */}
          <group position={[0, 0, -depth - 0.22]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} {...handlers}>
              <cylinderGeometry args={[0.19, 0.19, 0.36, 32]} />
              <meshStandardMaterial color="#26262b" metalness={0.55} roughness={0.5} />
            </mesh>
            {[-0.1, 0, 0.1].map((o) => (
              <mesh key={o} position={[0, 0, o]}>
                <torusGeometry args={[0.192, 0.008, 8, 40]} />
                <meshStandardMaterial color="#0e0e11" roughness={0.6} />
              </mesh>
            ))}
            <mesh position={[0, 0, -0.18]}>
              <cylinderGeometry args={[0.15, 0.15, 0.02, 32]} />
              <meshStandardMaterial color="#111114" roughness={0.7} />
              {/* flash-ready LED */}
            </mesh>
            <mesh position={[0.06, 0.12, -0.19]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.014, 0.014, 0.01, 12]} />
              <meshBasicMaterial color={cfg.on ? "#52ff7a" : "#ff4a3d"} toneMapped={false} />
            </mesh>
          </group>
        </group>

        {/* RectAreaLight emits along local -Z, so turn it to face +Z (the subject) */}
        <rectAreaLight
          position={[0, 0, 0.06]}
          rotation={[0, Math.PI, 0]}
          width={lw}
          height={lh}
          intensity={intensity}
          color={color}
        />
        {shadow && cfg.on && (
          // Rect lights can't cast shadows, so a dim spot in the same place does it.
          <spotLight
            key={shadowMapSize}
            position={[0, 0, 0.1]}
            angle={0.55}
            penumbra={1}
            intensity={cfg.intensity * exposure * 2.2}
            color={color}
            castShadow={!noShadows}
            shadow-mapSize={[shadowMapSize, shadowMapSize]}
            shadow-radius={7}
            shadow-blurSamples={16}
            shadow-bias={-0.0004}
            shadow-camera-near={0.5}
            shadow-camera-far={14}
          />
        )}
      </group>
    </group>
  );
}
