"use client";

import { Suspense, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { Plane, Vector3 } from "three";
import { Environment, Html, RoundedBox } from "@react-three/drei";
import {
  Physics,
  RigidBody,
  usePrismaticJoint,
  useRevoluteJoint,
  type RapierRigidBody,
} from "@react-three/rapier";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Rotation about Z / X extracted from a unit quaternion. */
const angleZ = (q: { z: number; w: number }) => wrapPi(2 * Math.atan2(q.z, q.w));
const angleX = (q: { x: number; w: number }) => wrapPi(2 * Math.atan2(q.x, q.w));

type Vec3 = [number, number, number];

const _plane = new Plane(new Vector3(0, 0, 1), 0);
const _hit = new Vector3();

/**
 * Pointer position on the plane z = `z`, from the live pointer ray.
 * Don't use e.point for drags: while a pointer is captured, fiber replays the
 * original hit once the cursor leaves the mesh, so e.point goes stale.
 */
function pointerOnPlane(e: ThreeEvent<PointerEvent>, z: number) {
  _plane.constant = -z;
  return e.ray.intersectPlane(_plane, _hit);
}

/** Rapier's joint hooks want RefObject<T>, React 19's useRef(null) gives RefObject<T | null>. */
const useBodyRef = () => useRef<RapierRigidBody>(null) as RefObject<RapierRigidBody>;

function Label({ position, children }: { position: Vec3; children: string }) {
  return (
    <Html position={position} center pointerEvents="none">
      <span className="select-none whitespace-nowrap text-[10px] uppercase tracking-[0.2em] text-white/50">
        {children}
      </span>
    </Html>
  );
}

function Led({ position, on, color }: { position: Vec3; on: boolean; color: string }) {
  return (
    <mesh position={position}>
      <sphereGeometry args={[0.06, 24, 24]} />
      <meshStandardMaterial
        color={on ? color : "#222"}
        emissive={color}
        emissiveIntensity={on ? 3 : 0}
      />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* Push button: prismatic joint along Z, spring motor returns it.      */
/* ------------------------------------------------------------------ */
function PushButton({
  position,
  onPressedChange,
  onPress,
}: {
  position: Vec3;
  onPressedChange: (p: boolean) => void;
  onPress: () => void;
}) {
  const anchor = useBodyRef();
  const body = useBodyRef();
  const joint = usePrismaticJoint(anchor, body, [[0, 0, 0], [0, 0, 0], [0, 0, 1], [-0.14, 0]]);
  const ready = useRef(false);
  const pressed = useRef(false);

  useFrame(() => {
    if (!joint.current || !body.current) return;
    if (!ready.current) {
      joint.current.configureMotorPosition(0, 140, 9);
      ready.current = true;
    }
    const z = body.current.translation().z - position[2];
    const now = z < -0.09;
    if (now !== pressed.current) {
      pressed.current = now;
      onPressedChange(now);
      if (now) onPress();
    }
  });

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    joint.current?.configureMotorPosition(-0.14, 400, 14);
  };
  const up = () => joint.current?.configureMotorPosition(0, 140, 9);

  return (
    <>
      <RigidBody ref={anchor} type="fixed" position={position} colliders={false} />
      <RigidBody
        ref={body}
        position={position}
        colliders="cuboid"
        canSleep={false}
        enabledRotations={[false, false, false]}
        enabledTranslations={[false, false, true]}
      >
        <mesh
          rotation={[Math.PI / 2, 0, 0]}
          onPointerDown={down}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <cylinderGeometry args={[0.38, 0.4, 0.2, 48]} />
          <meshStandardMaterial color="#e5484d" metalness={0.3} roughness={0.35} />
        </mesh>
      </RigidBody>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Rocker: revolute joint about X with limits, bistable motor.         */
/* ------------------------------------------------------------------ */
function Rocker({
  position,
  onChange,
}: {
  position: Vec3;
  onChange: (on: boolean) => void;
}) {
  const LIM = 0.38;
  const anchor = useBodyRef();
  const body = useBodyRef();
  const joint = useRevoluteJoint(anchor, body, [[0, 0, 0], [0, 0, 0], [1, 0, 0], [-LIM, LIM]]);
  const on = useRef(false);
  const ready = useRef(false);
  const reported = useRef(false);

  const drive = () => joint.current?.configureMotorPosition(on.current ? LIM : -LIM, 180, 10);

  useFrame(() => {
    if (!joint.current || !body.current) return;
    if (!ready.current) {
      drive();
      ready.current = true;
    }
    const a = angleX(body.current.rotation());
    const now = a > 0;
    if (now !== reported.current) {
      reported.current = now;
      onChange(now);
    }
  });

  return (
    <>
      <RigidBody ref={anchor} type="fixed" position={position} colliders={false} />
      <RigidBody
        ref={body}
        position={position}
        colliders="cuboid"
        canSleep={false}
      >
        <RoundedBox
          args={[0.5, 0.95, 0.22]}
          radius={0.07}
          smoothness={4}
          onPointerDown={(e) => {
            e.stopPropagation();
            on.current = !on.current;
            drive();
          }}
        >
          <meshStandardMaterial color="#d4d4d8" metalness={0.8} roughness={0.25} />
        </RoundedBox>
      </RigidBody>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Dial: revolute joint about Z; pointer drives a motor, release spins */
/* freely with inertia.                                                */
/* ------------------------------------------------------------------ */
function Dial({
  position,
  onChange,
}: {
  position: Vec3;
  onChange: (pct: number) => void;
}) {
  const LIM = 2.3;
  const anchor = useBodyRef();
  const body = useBodyRef();
  const joint = useRevoluteJoint(anchor, body, [[0, 0, 0], [0, 0, 0], [0, 0, 1], [-LIM, LIM]]);
  const drag = useRef<{ p0: number; a0: number } | null>(null);
  const last = useRef(-1);

  const pointerAngle = (p: { x: number; y: number }) =>
    Math.atan2(-(p.x - position[0]), p.y - position[1]);

  useFrame(() => {
    if (!body.current) return;
    const a = angleZ(body.current.rotation());
    const pct = Math.round(((a + LIM) / (2 * LIM)) * 100);
    if (pct !== last.current) {
      last.current = pct;
      onChange(clamp(pct, 0, 100));
    }
  });

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    const p = pointerOnPlane(e, position[2]);
    if (!body.current || !p) return;
    drag.current = { p0: pointerAngle(p), a0: angleZ(body.current.rotation()) };
  };
  const move = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current;
    const p = pointerOnPlane(e, position[2]);
    if (!d || !p) return;
    const target = clamp(d.a0 + wrapPi(pointerAngle(p) - d.p0), -LIM, LIM);
    joint.current?.configureMotorPosition(target, 90, 11);
  };
  const up = () => {
    drag.current = null;
    joint.current?.configureMotorPosition(0, 0, 0.6); // free spin, light friction
  };

  // Handlers go on each mesh (not the wrapping group) so a press registers anywhere on the knob.
  const handlers = {
    onPointerDown: down,
    onPointerMove: move,
    onPointerUp: up,
    onPointerCancel: up,
  };

  return (
    <>
      <RigidBody ref={anchor} type="fixed" position={position} colliders={false} />
      <RigidBody
        ref={body}
        position={position}
        colliders="cuboid"
        canSleep={false}
      >
        <group>
          <mesh rotation={[Math.PI / 2, 0, 0]} {...handlers}>
            <cylinderGeometry args={[0.6, 0.64, 0.34, 64]} />
            <meshStandardMaterial color="#27272a" metalness={0.9} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0, 0.18]} rotation={[Math.PI / 2, 0, 0]} {...handlers}>
            <cylinderGeometry args={[0.5, 0.5, 0.04, 64]} />
            <meshStandardMaterial color="#52525b" metalness={1} roughness={0.15} />
          </mesh>
          <mesh position={[0, 0.38, 0.21]} {...handlers}>
            <boxGeometry args={[0.07, 0.2, 0.04]} />
            <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={2} />
          </mesh>
        </group>
      </RigidBody>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Slider: vertical prismatic joint; weighted motor chases the pointer. */
/* ------------------------------------------------------------------ */
function Slider({
  position,
  onChange,
}: {
  position: Vec3;
  onChange: (pct: number) => void;
}) {
  const HALF = 0.95;
  const anchor = useBodyRef();
  const body = useBodyRef();
  const joint = usePrismaticJoint(anchor, body, [[0, 0, 0], [0, 0, 0], [0, 1, 0], [-HALF, HALF]]);
  const grab = useRef<number | null>(null);
  const last = useRef(-1);

  useFrame(() => {
    if (!body.current) return;
    const y = body.current.translation().y - position[1];
    const pct = Math.round(((y + HALF) / (2 * HALF)) * 100);
    if (pct !== last.current) {
      last.current = pct;
      onChange(clamp(pct, 0, 100));
    }
  });

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    const p = pointerOnPlane(e, position[2]);
    if (!p) return;
    const cur = body.current ? body.current.translation().y - position[1] : 0;
    grab.current = p.y - position[1] - cur;
  };
  const move = (e: ThreeEvent<PointerEvent>) => {
    const p = pointerOnPlane(e, position[2]);
    if (grab.current === null || !p) return;
    const target = clamp(p.y - position[1] - grab.current, -HALF, HALF);
    joint.current?.configureMotorPosition(target, 70, 9);
  };
  const up = () => {
    grab.current = null;
    joint.current?.configureMotorPosition(0, 0, 4); // brake where it is
  };

  return (
    <>
      {/* track */}
      <RoundedBox args={[0.12, HALF * 2 + 0.5, 0.06]} radius={0.04} position={[position[0], position[1], 0.01]}>
        <meshStandardMaterial color="#09090b" roughness={0.9} />
      </RoundedBox>
      <RigidBody ref={anchor} type="fixed" position={position} colliders={false} />
      <RigidBody
        ref={body}
        position={[position[0], position[1], position[2]]}
        colliders="cuboid"
        canSleep={false}
        linearDamping={1}
        enabledRotations={[false, false, false]}
        enabledTranslations={[false, true, false]}
      >
        <RoundedBox
          args={[0.5, 0.26, 0.22]}
          radius={0.05}
          smoothness={4}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <meshStandardMaterial color="#a3e635" metalness={0.4} roughness={0.35} />
        </RoundedBox>
      </RigidBody>
    </>
  );
}

function CameraRig() {
  useFrame(({ camera, pointer }) => {
    camera.position.x += (pointer.x * 0.7 - camera.position.x) * 0.05;
    camera.position.y += (pointer.y * 0.45 + 0.2 - camera.position.y) * 0.05;
    camera.lookAt(0, 0, 0);
  });
  return null;
}

export default function PhysicalUIScene() {
  const [btnDown, setBtnDown] = useState(false);
  const [presses, setPresses] = useState(0);
  const [rocker, setRocker] = useState(false);
  const [dial, setDial] = useState(0);
  const [slider, setSlider] = useState(50);

  return (
    <div className="relative h-screen w-full bg-neutral-950 text-white">
      <Canvas camera={{ position: [0, 0.2, 6.5], fov: 38 }} dpr={[1, 2]}>
        <color attach="background" args={["#0a0a0a"]} />
        <Environment preset="studio" />
        <directionalLight position={[3, 4, 5]} intensity={1.2} />
        <CameraRig />

        {/* panel */}
        <RoundedBox args={[6.4, 3.4, 0.3]} radius={0.12} smoothness={4} position={[0, 0, -0.15]}>
          <meshStandardMaterial color="#18181b" metalness={0.6} roughness={0.45} />
        </RoundedBox>

        <Suspense fallback={null}>
          <Physics gravity={[0, 0, 0]}>
            <PushButton
              position={[-2.3, -0.1, 0.1]}
              onPressedChange={setBtnDown}
              onPress={() => setPresses((n) => n + 1)}
            />
            <Rocker position={[-1.0, -0.1, 0.11]} onChange={setRocker} />
            <Dial position={[0.55, 0, 0.17]} onChange={setDial} />
            <Slider position={[2.4, 0, 0.11]} onChange={setSlider} />
          </Physics>
        </Suspense>

        <Led position={[-2.3, 0.75, 0.03]} on={btnDown} color="#ff4d4f" />
        <Led position={[-1.0, 0.75, 0.03]} on={rocker} color="#4ade80" />
        <Label position={[-2.3, -0.95, 0.02]}>Press</Label>
        <Label position={[-1.0, -0.95, 0.02]}>Rocker</Label>
        <Label position={[0.55, -1.0, 0.02]}>Dial</Label>
        <Label position={[2.4, -1.45, 0.02]}>Level</Label>
      </Canvas>

      <div className="pointer-events-none absolute left-0 right-0 top-8 text-center">
        <h1 className="text-lg font-medium">Physical UI</h1>
        <p className="mt-1 text-sm text-white/50">
          Every control is a Rapier body on a joint. Push, flip, spin the dial, drag the slider.
        </p>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-8 flex justify-center">
        <dl className="grid grid-cols-4 gap-6 rounded-2xl border border-white/10 bg-white/5 px-8 py-4 text-center backdrop-blur-xl">
          {[
            ["Presses", String(presses)],
            ["Rocker", rocker ? "ON" : "OFF"],
            ["Dial", `${dial}%`],
            ["Level", `${slider}%`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[10px] uppercase tracking-[0.2em] text-white/40">{k}</dt>
              <dd className="mt-1 font-mono text-xl tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
