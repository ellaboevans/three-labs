"use client";

import { useContext, useMemo } from "react";
import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  DoubleSide,
  Shape,
  ShapeGeometry,
  TubeGeometry,
  Vector3,
  Float32BufferAttribute,
  RepeatWrapping,
  type Texture,
} from "three";
import { mulberry32 } from "@/dataviz/rng";
import { EnvContext } from "./envmap";
import { Rod } from "./softbox";
import type { Vec3 } from "./lights";
import { CYC, ROOM, TETHER, poseToPos, type CamPose } from "./shots";
import { useBaked, withChart } from "./roomLight";
import { CARDS, SET_PROPS } from "./layout";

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

/** A paper sweep: the floor curves up into the wall with no visible corner. */
function makeSweep(): BufferGeometry {
  const W = CYC.halfW; // painted cyc wall
  const pts: { y: number; z: number; ny: number; nz: number }[] = [];
  for (let i = 0; i <= 12; i++) pts.push({ y: 0, z: CYC.floorZ - (i / 12) * (CYC.floorZ + 1), ny: 1, nz: 0 });
  const R = 2;
  for (let i = 1; i <= 32; i++) {
    const th = (i / 32) * (Math.PI / 2);
    pts.push({ y: R - R * Math.cos(th), z: -1 - R * Math.sin(th), ny: Math.cos(th), nz: Math.sin(th) });
  }
  for (let i = 1; i <= 6; i++) pts.push({ y: R + (i / 6) * (ROOM.h - R), z: -1 - R, ny: 0, nz: 1 });

  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let run = 0;
  pts.forEach((p, i) => {
    if (i > 0) run += Math.hypot(p.y - pts[i - 1].y, p.z - pts[i - 1].z);
    pos.push(-W, p.y, p.z, W, p.y, p.z);
    nor.push(0, p.ny, p.nz, 0, p.ny, p.nz);
    uv.push(0, run / 2.5, (2 * W) / 2.5, run / 2.5);
  });
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** The quarter-round profile that closes each end of the cyc's floor-to-wall curve. */
function makeEndCap(): ShapeGeometry {
  const R = 2;
  // local x runs along world -z (the mesh is rotated a quarter turn)
  const sh = new Shape();
  sh.moveTo(3, 0);
  sh.lineTo(1, 0);
  for (let i = 1; i <= 32; i++) {
    const th = (i / 32) * (Math.PI / 2);
    sh.lineTo(1 + R * Math.sin(th), R - R * Math.cos(th));
  }
  sh.lineTo(3, 0);
  return new ShapeGeometry(sh);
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
    <group visible={visible}>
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
export function CameraModel({ pose }: { pose: CamPose }) {
  const { map, exposure } = useContext(EnvContext);
  const pos = poseToPos(pose);
  const [px, py, pz] = pos;
  const az = (pose.az * Math.PI) / 180;
  const pitch = -Math.atan2(py - pose.ty, Math.max(0.01, pose.dist));
  const overhead = py > 2.3;
  const headY = py - 0.2;
  const feet: Vec3[] = [0, 1, 2].map((k) => {
    const a = (k * 2 * Math.PI) / 3 + Math.PI / 2;
    return [px + Math.cos(a) * 0.6, 0.02, pz + Math.sin(a) * 0.6] as Vec3;
  });
  const tether = useMemo(() => {
    const from = new Vector3(TETHER[0] - 0.2, 0.84, TETHER[2] + 0.1);
    const to = new Vector3(px, Math.min(py, 1.0) - 0.15, pz);
    const floorA = new Vector3(TETHER[0] - 0.5, 0.01, TETHER[2] + 0.2);
    const floorB = new Vector3(px + 0.3, 0.012, pz + 0.2);
    const pts = [from, from.clone().setY(0.4), floorA, floorA.clone().lerp(floorB, 0.5).setY(0.014), floorB, to];
    return new TubeGeometry(new CatmullRomCurve3(pts), 60, 0.008, 6);
  }, [px, py, pz]);

  return (
    <group>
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
          <mesh position={[px, headY + 0.05, pz]}>
            <cylinderGeometry args={[0.05, 0.06, 0.1, 20]} />
            <meshStandardMaterial color="#101013" roughness={0.5} metalness={0.5} />
          </mesh>
        </>
      )}
      <mesh geometry={tether}>
        <meshStandardMaterial color="#e8731a" roughness={0.5} />
      </mesh>
      {/* body, aimed at the subject */}
      <group position={pos} rotation={[pitch, az, 0, "YXZ"]}>
        <mesh>
          <boxGeometry args={[0.36, 0.23, 0.2]} />
          <meshStandardMaterial color="#141417" roughness={0.65} metalness={0.2} />
        </mesh>
        <mesh position={[0.12, -0.01, 0.01]}>
          <boxGeometry args={[0.1, 0.22, 0.22]} />
          <meshStandardMaterial color="#0c0c0e" roughness={0.95} />
        </mesh>
        <mesh position={[0, 0.14, 0.01]}>
          <boxGeometry args={[0.13, 0.07, 0.13]} />
          <meshStandardMaterial color="#141417" roughness={0.65} />
        </mesh>
        <mesh position={[0, 0, -0.2]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.085, 0.09, 0.22, 40]} />
          <meshStandardMaterial color="#101013" roughness={0.45} metalness={0.5} />
        </mesh>
        <mesh position={[0, 0, -0.24]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.092, 0.012, 10, 40]} />
          <meshStandardMaterial color="#26262b" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0, -0.312]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.01, 40]} />
          <meshStandardMaterial color="#0a1226" roughness={0.04} metalness={0.4} envMap={map ?? undefined} envMapIntensity={1.5 * exposure} />
        </mesh>
      </group>
    </group>
  );
}
