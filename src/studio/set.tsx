"use client";

import { useContext, useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CanvasTexture,
  DoubleSide,
  Group,
  type Object3D,
  RepeatWrapping,
  type Texture,
} from "three";
import { mulberry32 } from "@/dataviz/rng";
import { EnvContext } from "./envmap";
import { Rod } from "./softbox";
import { CYC, ROOM, poseToPos, type CamPose } from "./shots";
import { boosterGeometry, cableGeometry, tapeGeometry, tetherCable, tripod } from "./workstation/cables";
import { tetherLabelTexture } from "./workstation/textures";
import { CanonR5 } from "./camera/CanonR5";
import { STUDIO_ONLY } from "./studioOnly";
import { hideWhilePassingThrough } from "./camera/passing";
import { useBaked, withChart } from "./roomLight";
import { CARDS, SET_PROPS } from "./layout";
import { makeEndCap, makeSweep } from "./cycGeometry";

/** Fine paper grain, deterministic. Used as a bump map so light rakes across it. */
function paperGrain(): Texture {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const g = c.getContext("2d")!;
  const rnd = mulberry32(11);
  const img = g.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const v = 128 + (rnd() - 0.5) * 70 + (rnd() - 0.5) * 40;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * The cyc: a hard plaster wall that curves into the floor with no corner, painted
 * whatever colour the job needs. The rest of the room is concrete and brick.
 */
export function Backdrop({ color }: { color: string }) {
  // the sweep and its two end caps take the room's light from the lightmap (ADR-002)
  const geo = useMemo(() => withChart(makeSweep(), "sweep"), []);
  const caps = useMemo(() => [withChart(makeEndCap(), "capL"), withChart(makeEndCap(), "capR")], []);
  const grain = useMemo(() => paperGrain(), []);
  const baked = useBaked();
  return (
    // named so the room bake can find it: it never moves, so it casts baked shadows
    <group name="cyc">
      <mesh geometry={geo} receiveShadow>
        <meshStandardMaterial
          color={color}
          roughness={0.92}
          metalness={0}
          side={DoubleSide}
          bumpMap={grain}
          bumpScale={0.18}
          {...baked}
        />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh geometry={caps[s < 0 ? 0 : 1]} position={[s * CYC.halfW, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <meshStandardMaterial color={color} roughness={0.92} side={DoubleSide} {...baked} />
          </mesh>
          {/* a vertical trim where the cyc meets the brick */}
          <mesh position={[s * (CYC.halfW + 0.05), ROOM.h / 2, -2.95]}>
            <boxGeometry args={[0.12, ROOM.h, 0.1]} />
            <meshStandardMaterial color="#d8d6d0" roughness={0.8} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function Props() {
  const { map, exposure } = useContext(EnvContext);
  const P = SET_PROPS;
  return (
    <group>
      <mesh position={P.ball.p} castShadow receiveShadow>
        <sphereGeometry args={[P.ball.r, 64, 64]} />
        <meshStandardMaterial color="#e2e2e7" metalness={1} roughness={0.05} envMap={map ?? undefined} envMapIntensity={1.2 * exposure} />
      </mesh>
      <mesh position={P.cube.p} rotation={[0, P.cube.yaw, 0]} castShadow receiveShadow>
        <boxGeometry args={[P.cube.size, P.cube.size, P.cube.size]} />
        <meshStandardMaterial color="#d8c3a3" roughness={0.42} />
      </mesh>
      <mesh position={P.drum.p} castShadow receiveShadow>
        <cylinderGeometry args={[P.drum.r, P.drum.r, P.drum.h, 64]} />
        <meshStandardMaterial color="#1c1c20" roughness={0.3} metalness={0.2} envMap={map ?? undefined} envMapIntensity={exposure} />
      </mesh>
    </group>
  );
}

/**
 * Black cards on stands beside the subject. Their effect (dark reflections on
 * the glass) is baked into the reflection map; here they're just visible. In
 * Camera view they're hidden, the way a photographer keeps them out of frame.
 */
export function Flags({ visible }: { visible: boolean }) {
  return (
    <group visible={visible} userData={STUDIO_ONLY}>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * CARDS.x, 0, CARDS.z]} rotation={[0, s * -CARDS.yaw, 0]}>
          <mesh position={[0, CARDS.y, 0]}>
            <boxGeometry args={[CARDS.w, CARDS.h, 0.03]} />
            <meshStandardMaterial color="#050506" roughness={0.9} />
          </mesh>
          <Rod a={[0, 0, -0.06]} b={[0, 0.5, -0.06]} r={0.02} color="#1b1b1f" />
          <mesh position={[0, 0.015, -0.06]}>
            <cylinderGeometry args={[CARDS.base, CARDS.base, 0.03, 24]} />
            <meshStandardMaterial color="#18181b" roughness={0.6} metalness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** The camera you're shooting with, on a tripod (or an overhead boom), tethered to the laptop. */
export function CameraModel({ pose, viewer }: { pose: CamPose; /** The studio's own camera (the one you orbit or walk with), whichever camera is the default right now. */ viewer: RefObject<Object3D | null> }) {
  const pos = poseToPos(pose);
  const [px, py, pz] = pos;
  const az = (pose.az * Math.PI) / 180;
  const pitch = -Math.atan2(py - pose.ty, Math.max(0.01, pose.dist));
  const overhead = py > 2.3;
  const trip = tripod([px, py, pz]);
  const headY = trip.hub[1];
  const feet = trip.feet;
  // The tether runs from the laptop's Thunderbolt port to the camera's side port (workstation/cables.ts):
  // its route is checked never to float or pass through anything, and it follows the camera.
  const { tether, tape, booster, boosterAt } = useMemo(() => {
    const r = tetherCable([px, py, pz], pitch, az);
    return { tether: cableGeometry(r.cable), tape: tapeGeometry(r.tabs), booster: r.booster ? boosterGeometry(r.booster) : null, boosterAt: r.booster };
  }, [px, py, pz, pitch, az]);
  const boosterLabel = useMemo(() => tetherLabelTexture(), []);
  useEffect(
    () => () => {
      tether.dispose();
      tape?.dispose();
      booster?.dispose();
    },
    [tether, tape, booster],
  );

  // step out of the way when the studio camera passes through (camera/passing.ts), so a slice of the lens never fills the view
  const root = useRef<Group>(null);
  useFrame((state) => {
    const g = root.current;
    if (!g) return;
    const c = viewer.current?.position ?? state.camera.position;
    const ctl = state.controls as { target?: { x: number; y: number; z: number } } | null;
    const t = ctl?.target ?? { x: 0, y: 0.85, z: 0 };
    const hide = hideWhilePassingThrough([c.x, c.y, c.z], [t.x, t.y, t.z], [px, py, pz]);
    if (g.visible === hide) g.visible = !hide;
    if (process.env.NODE_ENV === "development") (window as unknown as { __cameraModel?: object }).__cameraModel = { hidden: hide, viewer: [c.x, c.y, c.z], target: [t.x, t.y, t.z], model: [px, py, pz] };
  });
  return (
    <group ref={root} userData={STUDIO_ONLY}>
      {overhead ? (
        <>
          {/* a boom stand beside the camera with a horizontal arm */}
          {[0, 1, 2].map((k) => {
            const a = (k * 2 * Math.PI) / 3;
            return <Rod key={k} a={[px + 1.4, 0.2, pz]} b={[px + 1.4 + Math.cos(a) * 0.7, 0.02, pz + Math.sin(a) * 0.7]} r={0.025} color="#141417" />;
          })}
          <Rod a={[px + 1.4, 0.2, pz]} b={[px + 1.4, py + 0.1, pz]} r={0.03} color="#1b1b1f" />
          <Rod a={[px + 1.4, py + 0.1, pz]} b={[px, py + 0.1, pz]} r={0.022} color="#1b1b1f" />
        </>
      ) : (
        <>
          {feet.map((f, i) => (
            <Rod key={i} a={[px, headY, pz]} b={f} r={0.02} color="#151518" />
          ))}
          {/* the head: a hub where the legs meet, a ball and its clamp plate, just under the body */}
          <mesh position={[px, headY + 0.015, pz]}>
            <cylinderGeometry args={[0.04, 0.045, 0.03, 24]} />
            <meshStandardMaterial color="#101013" roughness={0.5} metalness={0.5} />
          </mesh>
          <mesh position={[px, headY + 0.045, pz]}>
            <sphereGeometry args={[0.027, 20, 16]} />
            <meshStandardMaterial color="#17171a" roughness={0.35} metalness={0.8} />
          </mesh>
          <mesh position={[px, py - 0.063, pz]}>
            <cylinderGeometry args={[0.024, 0.024, 0.012, 20]} />
            <meshStandardMaterial color="#17171a" roughness={0.5} metalness={0.6} />
          </mesh>
        </>
      )}
      <mesh geometry={tether}>
        <meshStandardMaterial color="#e8731a" roughness={0.5} />
      </mesh>
      {tape && (
        <mesh geometry={tape}>
          <meshStandardMaterial color="#2b2d31" roughness={0.55} />
        </mesh>
      )}
      {booster && (
        <mesh geometry={booster}>
          <meshStandardMaterial color="#1a1b1e" roughness={0.5} metalness={0.3} />
        </mesh>
      )}
      {boosterAt && boosterLabel && (
        <group position={[boosterAt.at[0], 0.0312, boosterAt.at[2]]} rotation={[0, boosterAt.yaw - Math.PI / 2, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.1, 0.05]} />
            <meshStandardMaterial map={boosterLabel} roughness={0.7} />
          </mesh>
        </group>
      )}
      {/* the camera, aimed at the subject (camera/CanonR5.tsx) */}
      <group position={pos} rotation={[pitch, az, 0, "YXZ"]}>
        <CanonR5 />
      </group>
    </group>
  );
}
