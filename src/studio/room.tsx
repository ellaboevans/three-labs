"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import {
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Group,
  RepeatWrapping,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from "three";
import { mulberry32 } from "@/dataviz/rng";
import { Rod } from "./softbox";
import { BACKDROPS, type LightCfg, type LightId, type Vec3 } from "./lights";
import { ROOM, TETHER } from "./shots";
import { useAblations } from "./perf/bridge";
import { GhanaFlag, UsFlag } from "./flag";
import { StaticBatch } from "./batch";
import { STUDIO_SIGN } from "./identity";

/* ------------------------------------------------------------------ */
/* Procedural textures                                                 */
/* ------------------------------------------------------------------ */

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

function tex(c: HTMLCanvasElement, rx: number, ry: number, color: boolean) {
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (color) t.colorSpace = SRGBColorSpace;
  return t;
}

/** Painted white brick: 4 bricks wide, 8 courses, one tile is 0.9 m x 0.6 m. */
function brickCanvas() {
  const W = 512, H = 320;
  const { c, g } = canvas(W, H);
  const rnd = mulberry32(5);
  g.fillStyle = "#8f8c86";
  g.fillRect(0, 0, W, H);
  const bh = H / 8, bw = W / 4;
  for (let r = 0; r < 8; r++) {
    for (let k = -1; k < 5; k++) {
      const x = k * bw + (r % 2 ? bw / 2 : 0);
      const v = 222 + (rnd() - 0.5) * 22;
      g.fillStyle = `rgb(${v},${v - 2},${v - 7})`;
      g.fillRect(x + 3, r * bh + 3, bw - 6, bh - 6);
      // paint pooling at the bottom of each brick
      g.fillStyle = "rgba(0,0,0,0.07)";
      g.fillRect(x + 3, r * bh + bh - 9, bw - 6, 6);
    }
  }
  return c;
}

/** Polished concrete with saw-cut joints every tile (4 m). */
function concreteCanvas() {
  const S = 512;
  const { c, g } = canvas(S, S);
  const rnd = mulberry32(21);
  g.fillStyle = "#8d8d8b";
  g.fillRect(0, 0, S, S);
  // soft mottling
  for (let i = 0; i < 160; i++) {
    const x = rnd() * S, y = rnd() * S, r = 20 + rnd() * 90;
    const v = rnd() < 0.5 ? 255 : 0;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${v},${v},${v},0.05)`);
    gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // fine aggregate
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < S * S; i++) {
    const n = (rnd() - 0.5) * 22;
    img.data[i * 4] += n;
    img.data[i * 4 + 1] += n;
    img.data[i * 4 + 2] += n;
  }
  g.putImageData(img, 0, 0);
  g.fillStyle = "rgba(20,20,20,0.55)";
  g.fillRect(0, 0, S, 2);
  g.fillRect(0, 0, 2, S);
  return c;
}

function skyCanvas() {
  const { c, g } = canvas(32, 256);
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, "#9fbbe0");
  gr.addColorStop(0.6, "#d3e2f4");
  gr.addColorStop(1, "#f2f1ea");
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 256);
  return c;
}

function doorCanvas() {
  const { c, g } = canvas(64, 256);
  for (let i = 0; i < 16; i++) {
    const gr = g.createLinearGradient(0, i * 16, 0, i * 16 + 16);
    gr.addColorStop(0, "#b4b7bb");
    gr.addColorStop(0.5, "#8e9196");
    gr.addColorStop(1, "#5d6065");
    g.fillStyle = gr;
    g.fillRect(0, i * 16, 64, 16);
  }
  return c;
}

/** What the photographer's tethered capture software might show. */
function screenCanvas(seed: number) {
  const W = 640, H = 400;
  const { c, g } = canvas(W, H);
  const rnd = mulberry32(seed);
  g.fillStyle = "#0f1012";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#1a1b1e";
  g.fillRect(0, 0, W, 26);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = "#34363b";
    g.fillRect(14 + i * 64, 8, 50, 10);
  }
  // filmstrip
  for (let i = 0; i < 6; i++) {
    const y = 40 + i * 58;
    const gr = g.createLinearGradient(0, y, 0, y + 50);
    gr.addColorStop(0, "#4a4a52");
    gr.addColorStop(1, "#1d1d22");
    g.fillStyle = gr;
    g.fillRect(12, y, 76, 50);
    g.fillStyle = i === 2 ? "#e8c37a" : "#a9a9b0";
    g.fillRect(44, y + 8, 12, 34);
    g.fillRect(48, y + 4, 4, 6);
    if (i === 2) {
      g.strokeStyle = "#f0b94d";
      g.lineWidth = 2;
      g.strokeRect(11, y - 1, 78, 52);
    }
  }
  // preview
  const gr = g.createLinearGradient(100, 40, 520, 360);
  gr.addColorStop(0, "#55565e");
  gr.addColorStop(1, "#202126");
  g.fillStyle = gr;
  g.fillRect(100, 40, 420, 330);
  g.fillStyle = "#16171b";
  g.beginPath();
  g.roundRect(268, 90, 84, 250, 14);
  g.fill();
  g.fillStyle = "#c9a45a";
  g.fillRect(292, 62, 36, 32);
  g.fillStyle = "#dedde2";
  g.fillRect(274, 170, 72, 90);
  g.fillStyle = "rgba(255,255,255,0.7)";
  g.fillRect(272, 96, 3, 240);
  g.fillRect(345, 96, 3, 240);
  // histogram + sliders
  g.fillStyle = "#17181b";
  g.fillRect(532, 40, 98, 90);
  g.fillStyle = "#8d8f98";
  for (let i = 0; i < 48; i++) {
    const h = 6 + Math.abs(Math.sin(i * 0.2) * 40 + rnd() * 14);
    g.fillRect(536 + i * 1.9, 126 - h, 1.5, h);
  }
  for (let i = 0; i < 6; i++) {
    g.fillStyle = "#2c2e33";
    g.fillRect(536, 150 + i * 28, 90, 3);
    g.fillStyle = "#e0e0e6";
    g.fillRect(536 + 20 + rnd() * 50, 146 + i * 28, 6, 11);
  }
  return c;
}

/* ------------------------------------------------------------------ */
/* Little helpers                                                      */
/* ------------------------------------------------------------------ */

function B({
  p, s, c, r = 0.8, m = 0, rot,
}: {
  p: Vec3; s: Vec3; c: string; r?: number; m?: number; rot?: Vec3;
}) {
  return (
    <mesh position={p} rotation={rot}>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={r} metalness={m} />
    </mesh>
  );
}

function Cyl({
  p, r, h, c, rough = 0.6, m = 0, rot, seg = 24,
}: {
  p: Vec3; r: number; h: number; c: string; rough?: number; m?: number; rot?: Vec3; seg?: number;
}) {
  return (
    <mesh position={p} rotation={rot}>
      <cylinderGeometry args={[r, r, h, seg]} />
      <meshStandardMaterial color={c} roughness={rough} metalness={m} />
    </mesh>
  );
}

const WINDOW_ZS = [-0.6, 2.4, 5.4, 8.4, 11.4];

function Window({ z, sky, glow }: { z: number; sky: CanvasTexture; glow: Color }) {
  const W = 2.2, H = 3.6, Y = 2.9, X = ROOM.x0 + 0.04;
  const f = "#1c1e22";
  return (
    <group position={[X, Y, z]} rotation={[0, Math.PI / 2, 0]}>
      <mesh>
        <planeGeometry args={[W, H]} />
        <meshBasicMaterial map={sky} color={glow} />
      </mesh>
      {/* steel frame, two mullions and two transoms */}
      <B p={[0, H / 2, 0.03]} s={[W + 0.1, 0.07, 0.08]} c={f} r={0.5} m={0.6} />
      <B p={[0, -H / 2, 0.03]} s={[W + 0.1, 0.07, 0.08]} c={f} r={0.5} m={0.6} />
      <B p={[-W / 2, 0, 0.03]} s={[0.07, H, 0.08]} c={f} r={0.5} m={0.6} />
      <B p={[W / 2, 0, 0.03]} s={[0.07, H, 0.08]} c={f} r={0.5} m={0.6} />
      {[-W / 6, W / 6].map((x) => (
        <B key={x} p={[x, 0, 0.03]} s={[0.035, H, 0.05]} c={f} r={0.5} m={0.6} />
      ))}
      {[-H / 6, H / 6].map((y) => (
        <B key={y} p={[0, y, 0.03]} s={[W, 0.035, 0.05]} c={f} r={0.5} m={0.6} />
      ))}
      <B p={[0, -H / 2 - 0.05, 0.1]} s={[W + 0.2, 0.05, 0.22]} c="#cfccc5" r={0.7} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* The room shell                                                      */
/* ------------------------------------------------------------------ */

export function Room({ exposure }: { exposure: number }) {
  // Dev perf harness only: removes the five point lights. Always false otherwise.
  const noPointLights = useAblations().pointLights;
  const { brickW, brickD, concrete, rough, sky, door, glow } = useMemo(() => {
    const bc = brickCanvas();
    const cc = concreteCanvas();
    const wallW = ROOM.x1 - ROOM.x0;
    const wallD = ROOM.z1 - ROOM.z0;
    return {
      // [colour map, bump map] for the long walls (24 m) and the side walls (16 m)
      brickW: [tex(bc, wallW / 0.9, ROOM.h / 0.6, true), tex(bc, wallW / 0.9, ROOM.h / 0.6, false)],
      brickD: [tex(bc, wallD / 0.9, ROOM.h / 0.6, true), tex(bc, wallD / 0.9, ROOM.h / 0.6, false)],
      concrete: tex(cc, wallW / 4, wallD / 4, true),
      rough: tex(cc, wallW / 4, wallD / 4, false),
      sky: new CanvasTexture(skyCanvas()),
      door: tex(doorCanvas(), 1, 4.2 / 1, true),
      glow: new Color(1.7, 1.8, 2.0),
    };
  }, []);

  const cx = (ROOM.x0 + ROOM.x1) / 2;
  const cz = (ROOM.z0 + ROOM.z1) / 2;
  const wallMat = (t: CanvasTexture[]) => (
    <meshStandardMaterial map={t[0]} bumpMap={t[1]} bumpScale={1.2} color="#e9e6df" roughness={0.88} />
  );
  const doorZ = 5.2;

  return (
    // Static: merged by material into a few draw calls (RULES 20). The lights below are not meshes.
    <StaticBatch name="room">
      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.012, cz]} receiveShadow>
        <planeGeometry args={[ROOM.x1 - ROOM.x0, ROOM.z1 - ROOM.z0]} />
        <meshStandardMaterial map={concrete} roughnessMap={rough} roughness={0.9} metalness={0.05} />
      </mesh>

      {/* walls, all facing inward */}
      <mesh position={[cx, ROOM.h / 2, ROOM.z0 - 0.03]}>
        <planeGeometry args={[ROOM.x1 - ROOM.x0, ROOM.h]} />
        {wallMat(brickW)}
      </mesh>
      <mesh position={[cx, ROOM.h / 2, ROOM.z1]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[ROOM.x1 - ROOM.x0, ROOM.h]} />
        {wallMat(brickW)}
      </mesh>
      <mesh position={[ROOM.x0, ROOM.h / 2, cz]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[ROOM.z1 - ROOM.z0, ROOM.h]} />
        {wallMat(brickD)}
      </mesh>
      <mesh position={[ROOM.x1, ROOM.h / 2, cz]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[ROOM.z1 - ROOM.z0, ROOM.h]} />
        {wallMat(brickD)}
      </mesh>

      {/* a black baseboard all round, the way studios kill floor bounce on the walls */}
      <B p={[cx, 0.12, ROOM.z1 - 0.02]} s={[24, 0.24, 0.04]} c="#111113" />
      <B p={[ROOM.x0 + 0.02, 0.12, cz]} s={[0.04, 0.24, 16]} c="#111113" />
      <B p={[ROOM.x1 - 0.02, 0.12, cz]} s={[0.04, 0.24, 16]} c="#111113" />
      <B p={[-8.2, 0.12, ROOM.z0 + 0.0]} s={[7.4, 0.24, 0.04]} c="#111113" />
      <B p={[8.2, 0.12, ROOM.z0 + 0.0]} s={[7.4, 0.24, 0.04]} c="#111113" />

      {/* tall steel windows down the left wall */}
      {WINDOW_ZS.map((z) => (
        <Window key={z} z={z} sky={sky} glow={glow} />
      ))}

      {/* roll-up loading door in the right wall */}
      <group position={[ROOM.x1 - 0.04, 2.15, doorZ]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh>
          <planeGeometry args={[4.4, 4.2]} />
          <meshStandardMaterial map={door} roughness={0.55} metalness={0.55} />
        </mesh>
        <B p={[0, 2.15, 0.04]} s={[4.7, 0.3, 0.2]} c="#2a2c30" m={0.5} r={0.5} />
        <B p={[-2.3, 0, 0.04]} s={[0.12, 4.2, 0.1]} c="#2a2c30" m={0.5} r={0.5} />
        <B p={[2.3, 0, 0.04]} s={[0.12, 4.2, 0.1]} c="#2a2c30" m={0.5} r={0.5} />
        <B p={[0, -1.9, 0.08]} s={[0.5, 0.08, 0.05]} c="#d6d6d6" m={0.8} r={0.3} />
      </group>
      {/* a side door with a lit exit sign */}
      <group position={[ROOM.x1 - 0.04, 1.1, 10.8]} rotation={[0, -Math.PI / 2, 0]}>
        <B p={[0, 0, 0]} s={[1.05, 2.2, 0.05]} c="#3b2a28" r={0.6} m={0.3} />
        <B p={[0, 1.15, 0.01]} s={[1.25, 0.1, 0.1]} c="#1a1a1c" />
        <mesh position={[0, 1.55, 0.05]}>
          <boxGeometry args={[0.45, 0.17, 0.05]} />
          <meshBasicMaterial color={new Color(0.2, 1.7, 0.5)} toneMapped />
        </mesh>
      </group>

      {/* Sign on the back wall. The name is longer than the old one, so the letters are smaller
          to keep the same 5.4 m footprint between the cyc and the corner; the glow scales with them. */}
      <group position={[8.0, 4.3, ROOM.z0 + 0.04]}>
        <Text
          font="/fonts/Geist-Regular.ttf"
          fontSize={0.38}
          letterSpacing={0.22}
          color="#ffd7a1"
          outlineWidth={0.0074}
          outlineBlur={0.049}
          outlineColor="#ff9d3c"
          anchorX="center"
          anchorY="middle"
        >
          {STUDIO_SIGN}
        </Text>
      </group>

      {/* the Ghana flag, left of the cyc: permanent studio identity (ADR-007) */}
      <GhanaFlag />
      {/* the flag of the United States, on the right wall (ADR-008) */}
      <UsFlag />

      {/* The room's work lights. They only reach the walls and floor around the edges, so
          they light the room without washing out the lighting you're building on the set. */}
      <hemisphereLight args={["#c7cfe0", "#2a2824", 0.45 * exposure]} />
      {[
        [-10, 4.8, 1],
        [-10, 4.8, 8.5],
        [10, 4.8, 1],
        [10, 4.8, 8.5],
        [0, 4.8, 12],
      ].map(([x, y, z], i) =>
        noPointLights ? null : (
          <pointLight key={i} position={[x, y, z]} intensity={26 * exposure} distance={10.5} decay={2} color="#ffe4c4" />
        ),
      )}
    </StaticBatch>
  );
}

/* ------------------------------------------------------------------ */
/* Ceiling, beams, ducting and the lighting grid                       */
/* ------------------------------------------------------------------ */

/** Hidden when the camera rises above it, like a dolls'-house cutaway. */
export function Ceiling() {
  const g = useRef<Group>(null);
  useFrame(({ camera }) => {
    if (g.current) g.current.visible = camera.position.y < ROOM.h - 1.7;
  });
  const cx = (ROOM.x0 + ROOM.x1) / 2;
  const cz = (ROOM.z0 + ROOM.z1) / 2;
  const steel = "#2b2d31";
  const gridY = 5.2;

  return (
    <group ref={g}>
      <StaticBatch name="ceiling">
      <mesh position={[cx, ROOM.h, cz]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[24, 16]} />
        <meshStandardMaterial color="#1b1c1f" roughness={0.95} />
      </mesh>

      {/* I-beams across the room, with LED battens hung beneath */}
      {[-0.4, 5.2, 10.6].map((z) => (
        <group key={z} position={[0, 0, z]}>
          <B p={[0, ROOM.h - 0.12, 0]} s={[24, 0.03, 0.22]} c={steel} m={0.5} r={0.5} />
          <B p={[0, ROOM.h - 0.47, 0]} s={[24, 0.03, 0.22]} c={steel} m={0.5} r={0.5} />
          <B p={[0, ROOM.h - 0.3, 0]} s={[24, 0.34, 0.025]} c={steel} m={0.5} r={0.5} />
          <mesh position={[0, ROOM.h - 0.55, 0]}>
            <boxGeometry args={[20, 0.04, 0.1]} />
            <meshBasicMaterial color={new Color(1.5, 1.45, 1.3)} />
          </mesh>
        </group>
      ))}

      {/* spiral duct along the left side */}
      <Cyl p={[-8.4, ROOM.h - 0.9, cz]} r={0.34} h={16} c="#9ea3a8" m={0.8} rough={0.4} rot={[Math.PI / 2, 0, 0]} seg={32} />
      {[-2, 1.2, 4.5, 7.8, 11].map((z) => (
        <Cyl key={z} p={[-8.4, ROOM.h - 0.9, z]} r={0.355} h={0.06} c="#6d7176" m={0.8} rough={0.4} rot={[Math.PI / 2, 0, 0]} seg={32} />
      ))}

      {/* the lighting grid: pipes on threaded rods, over the set */}
      {[-1.2, 1.2, 3.6, 6].map((z) => (
        <Cyl key={"px" + z} p={[0, gridY, z]} r={0.024} h={10.4} c="#8a8d92" m={0.9} rough={0.35} rot={[0, 0, Math.PI / 2]} seg={12} />
      ))}
      {[-4.8, -2.4, 0, 2.4, 4.8].map((x) => (
        <Cyl key={"pz" + x} p={[x, gridY + 0.05, 2.4]} r={0.024} h={8.2} c="#8a8d92" m={0.9} rough={0.35} rot={[Math.PI / 2, 0, 0]} seg={12} />
      ))}
      {[-4.8, 4.8].flatMap((x) => [-1.2, 6].map((z) => [x, z] as const)).map(([x, z]) => (
        <Rod key={`${x}${z}`} a={[x, gridY, z]} b={[x, ROOM.h - 0.5, z]} r={0.007} color="#7a7d82" />
      ))}
      {/* a few fixtures hung from the grid */}
      {[-2.4, 0, 2.4].map((x) => (
        <group key={x} position={[x, gridY - 0.02, 1.2]}>
          <Cyl p={[0, -0.18, 0]} r={0.09} h={0.3} c="#141416" m={0.3} rough={0.5} />
          <mesh position={[0, -0.42, 0]}>
            <cylinderGeometry args={[0.09, 0.22, 0.2, 24, 1, true]} />
            <meshStandardMaterial color="#0b0b0c" roughness={0.7} metalness={0.3} side={DoubleSide} />
          </mesh>
          <Rod a={[0, 0.05, 0]} b={[0, -0.05, 0]} r={0.02} color="#222" />
        </group>
      ))}
      </StaticBatch>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Set dressing: stands, flats, cases, rolls, tether station, lounge   */
/* ------------------------------------------------------------------ */

function CStand({
  pos, h = 1.8, yaw, armLen = 1.1, flag = "black", flagRot = 0,
}: {
  pos: [number, number]; h?: number; yaw: number; armLen?: number;
  flag?: "black" | "white" | "silver" | "none"; flagRot?: number;
}) {
  const a0 = yaw;
  const feet = [0, 1, 2].map((k) => {
    const a = a0 + (k * 2 * Math.PI) / 3;
    return [Math.cos(a) * 0.62, 0.02, Math.sin(a) * 0.62] as Vec3;
  });
  const tip: Vec3 = [Math.cos(yaw + 0.9) * armLen, h + 0.06, Math.sin(yaw + 0.9) * armLen];
  const col = flag === "white" ? "#eeeeea" : flag === "silver" ? "#c9ccd0" : "#060607";
  return (
    <group position={[pos[0], 0, pos[1]]}>
      {feet.map((f, i) => (
        <Rod key={i} a={[0, 0.2, 0]} b={f} r={0.02} color="#2a2b2f" metalness={0.85} roughness={0.35} />
      ))}
      <Rod a={[0, 0.2, 0]} b={[0, 0.95, 0]} r={0.032} color="#a9adb2" metalness={0.9} roughness={0.3} />
      <Rod a={[0, 0.9, 0]} b={[0, h, 0]} r={0.022} color="#c7cacf" metalness={0.9} roughness={0.28} />
      <Cyl p={[0, 0.95, 0]} r={0.05} h={0.07} c="#111" m={0.6} />
      <Cyl p={[0, h, 0]} r={0.05} h={0.07} c="#111" m={0.6} />
      <Rod a={[0, h, 0]} b={tip} r={0.014} color="#c7cacf" metalness={0.9} roughness={0.28} />
      <B p={[Math.cos(a0 + 0.2) * 0.36, 0.055, Math.sin(a0 + 0.2) * 0.36]} s={[0.34, 0.11, 0.2]} c="#2d3029" r={0.95} rot={[0, -a0, 0]} />
      {flag !== "none" && (
        <group position={tip} rotation={[0, flagRot, 0]}>
          <B p={[0, -0.12, 0]} s={[0.9, 0.9, 0.018]} c={col} r={flag === "silver" ? 0.25 : 0.9} m={flag === "silver" ? 0.8 : 0} />
          <B p={[0, -0.12, -0.012]} s={[0.94, 0.94, 0.006]} c="#1a1a1c" />
        </group>
      )}
    </group>
  );
}

function VFlat({ pos, yaw }: { pos: [number, number]; yaw: number }) {
  const open = 0.55;
  const board = (rot: number, k: number) => (
    <group key={k} rotation={[0, rot, 0]}>
      <B p={[k * 0.6, 1.2, 0.014]} s={[1.2, 2.4, 0.014]} c="#f1f0ec" r={0.85} />
      <B p={[k * 0.6, 1.2, -0.0]} s={[1.2, 2.4, 0.014]} c="#07070a" r={0.9} />
    </group>
  );
  return (
    <group position={[pos[0], 0, pos[1]]} rotation={[0, yaw, 0]}>
      {board(-open, 1)}
      {board(open, -1)}
    </group>
  );
}

function RoadCase({ p, s, yaw = 0 }: { p: Vec3; s: Vec3; yaw?: number }) {
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <B p={[0, 0, 0]} s={s} c="#141416" r={0.7} m={0.2} />
      <B p={[0, s[1] * 0.2, 0]} s={[s[0] + 0.012, 0.025, s[2] + 0.012]} c="#a9adb2" m={0.9} r={0.35} />
      <B p={[0, -s[1] * 0.46, 0]} s={[s[0] + 0.012, 0.025, s[2] + 0.012]} c="#a9adb2" m={0.9} r={0.35} />
      {[-0.28, 0.28].map((x) => (
        <B key={x} p={[x * s[0] * 1.5, s[1] * 0.2, s[2] / 2 + 0.01]} s={[0.07, 0.05, 0.02]} c="#c9ccd0" m={0.9} r={0.3} />
      ))}
    </group>
  );
}

function PaperRolls() {
  return (
    <group position={[5.8, 0, ROOM.z0 + 0.45]}>
      <B p={[1.05, 0.03, 0]} s={[2.3, 0.06, 0.55]} c="#26272b" m={0.4} />
      {BACKDROPS.map((b, i) => (
        <group key={b.name} position={[i * 0.3 + 0.15, 1.38, 0.02 * (i % 2)]} rotation={[-0.045, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.135, 0.135, 2.7, 24]} />
            <meshStandardMaterial color={b.color} roughness={0.9} />
          </mesh>
          <mesh position={[0, 1.351, 0]}>
            <cylinderGeometry args={[0.07, 0.07, 0.01, 16]} />
            <meshStandardMaterial color="#b49a74" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Laptop({ screen }: { screen: CanvasTexture }) {
  return (
    <group>
      <B p={[0, 0.008, 0]} s={[0.34, 0.016, 0.23]} c="#b9bcc2" m={0.9} r={0.35} />
      <B p={[0, 0.0175, 0.03]} s={[0.3, 0.002, 0.1]} c="#2b2c30" r={0.7} />
      <group position={[0, 0.016, -0.115]} rotation={[-0.32, 0, 0]}>
        <B p={[0, 0.108, 0]} s={[0.34, 0.216, 0.008]} c="#b9bcc2" m={0.9} r={0.35} />
        <mesh position={[0, 0.108, 0.0046]}>
          <planeGeometry args={[0.32, 0.2]} />
          <meshBasicMaterial map={screen} />
        </mesh>
      </group>
    </group>
  );
}

function TetherStation() {
  const { monitor, lap } = useMemo(() => {
    const m = new CanvasTexture(screenCanvas(3));
    m.colorSpace = SRGBColorSpace;
    const l = new CanvasTexture(screenCanvas(8));
    l.colorSpace = SRGBColorSpace;
    return { monitor: m, lap: l };
  }, []);
  return (
    <group position={[TETHER[0], 0, TETHER[2]]} rotation={[0, -Math.PI / 2, 0]}>
      {/* desk */}
      <B p={[0, 0.76, 0]} s={[1.9, 0.04, 0.8]} c="#1a1a1d" r={0.4} m={0.1} />
      {[-0.9, 0.9].flatMap((x) => [-0.34, 0.34].map((z) => [x, z] as const)).map(([x, z]) => (
        <Rod key={`${x}${z}`} a={[x, 0, z]} b={[x, 0.74, z]} r={0.022} color="#2b2c30" />
      ))}
      {/* 27-inch monitor */}
      <group position={[0.35, 0.78, -0.18]}>
        <B p={[0, 0.005, 0]} s={[0.3, 0.01, 0.2]} c="#25262a" m={0.6} r={0.4} />
        <B p={[0, 0.16, -0.03]} s={[0.05, 0.3, 0.025]} c="#25262a" m={0.6} r={0.4} />
        <group position={[0, 0.4, 0]}>
          <B p={[0, 0, 0]} s={[0.64, 0.38, 0.03]} c="#0e0e10" r={0.5} m={0.3} />
          <mesh position={[0, 0, 0.0165]}>
            <planeGeometry args={[0.61, 0.35]} />
            <meshBasicMaterial map={monitor} />
          </mesh>
        </group>
      </group>
      <group position={[-0.45, 0.78, 0.08]} rotation={[0, 0.18, 0]}>
        <Laptop screen={lap} />
      </group>
      {/* mug and a notebook */}
      <Cyl p={[-0.1, 0.84, 0.2]} r={0.04} h={0.09} c="#e8e5df" rough={0.3} />
      <B p={[0.75, 0.785, 0.2]} s={[0.2, 0.012, 0.28]} c="#c0392b" r={0.8} rot={[0, 0.3, 0]} />
      {/* stool */}
      <group position={[0, 0, 1.0]}>
        <Cyl p={[0, 0.62, 0]} r={0.2} h={0.05} c="#222226" rough={0.6} />
        {[0, 1, 2, 3].map((k) => {
          const a = (k * Math.PI) / 2 + Math.PI / 4;
          return <Rod key={k} a={[0, 0.6, 0]} b={[Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22]} r={0.014} color="#8c8f94" metalness={0.9} />;
        })}
      </group>
      {/* apple boxes beside the desk */}
      <B p={[1.35, 0.1, 0.1]} s={[0.5, 0.2, 0.3]} c="#b88a55" r={0.7} rot={[0, 0.1, 0]} />
      <B p={[1.4, 0.3, 0.12]} s={[0.5, 0.2, 0.3]} c="#b88a55" r={0.7} rot={[0, -0.08, 0]} />
      <B p={[1.15, 0.05, 0.62]} s={[0.5, 0.1, 0.3]} c="#a8794a" r={0.7} rot={[0, 0.5, 0]} />
    </group>
  );
}

function Lounge() {
  const fab = "#4b5058";
  return (
    <group position={[-8.2, 0, 10.6]} rotation={[0, 0.25, 0]}>
      <mesh position={[0, 0.006, -0.1]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.6, 2.6]} />
        <meshStandardMaterial color="#6b5a4a" roughness={1} />
      </mesh>
      <B p={[0, 0.27, 0.75]} s={[2.1, 0.4, 0.9]} c={fab} r={0.95} />
      <B p={[0, 0.62, 1.1]} s={[2.1, 0.5, 0.22]} c={fab} r={0.95} />
      <B p={[-1.12, 0.38, 0.8]} s={[0.16, 0.6, 0.9]} c={fab} r={0.95} />
      <B p={[1.12, 0.38, 0.8]} s={[0.16, 0.6, 0.9]} c={fab} r={0.95} />
      <B p={[-0.5, 0.52, 0.8]} s={[0.4, 0.4, 0.12]} c="#c9a36a" r={0.95} rot={[-0.25, 0.3, 0.15]} />
      <B p={[0, 0.2, -0.6]} s={[1.0, 0.04, 0.55]} c="#151517" r={0.35} m={0.1} />
      {[-0.45, 0.45].flatMap((x) => [-0.25, 0.25].map((z) => [x, z] as const)).map(([x, z]) => (
        <Rod key={`${x}${z}`} a={[x, 0, -0.6 + z]} b={[x, 0.19, -0.6 + z]} r={0.015} color="#8c8f94" metalness={0.9} />
      ))}
      {/* a plant in the corner */}
      <group position={[1.9, 0, 0.9]}>
        <Cyl p={[0, 0.24, 0]} r={0.2} h={0.48} c="#d9d4c9" rough={0.8} />
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <mesh key={k} position={[Math.cos(k * 1.1) * 0.12, 0.8 + (k % 3) * 0.2, Math.sin(k * 1.1) * 0.12]} scale={[1, 1.5, 1]}>
            <sphereGeometry args={[0.2, 12, 10]} />
            <meshStandardMaterial color="#2f5c35" roughness={0.85} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Gaffer-tape marks on the floor around the turntable. */
function TapeMarks() {
  return (
    <group position={[0, 0.006, 0]}>
      {[0, 1, 2, 3].map((k) => (
        <group key={k} rotation={[0, (k * Math.PI) / 2 + Math.PI / 4, 0]}>
          <B p={[1.32, 0, 0.08]} s={[0.04, 0.004, 0.2]} c="#e4b800" r={0.7} />
          <B p={[1.4, 0, 0.0]} s={[0.2, 0.004, 0.04]} c="#e4b800" r={0.7} />
        </group>
      ))}
    </group>
  );
}

const DISTRO: Record<"L" | "R", Vec3> = { L: [-5.4, 0.1, -1.8], R: [5.4, 0.1, -1.8] };

/** Mains cables from each light stand to a power distribution box. */
function Cables({ lights }: { lights: Record<LightId, LightCfg> }) {
  const key = JSON.stringify((Object.values(lights) as LightCfg[]).map((l) => l.pos));
  const geos = useMemo(
    () =>
      (Object.values(lights) as LightCfg[]).map((l, i) => {
        const [x, , z] = l.pos;
        const d = Math.hypot(x, z) || 1;
        const base = new Vector3(x + (x / d) * 0.75, 0.02, z + (z / d) * 0.75);
        const to = new Vector3(...DISTRO[x < 0 ? "L" : "R"]);
        const mid = base.clone().lerp(to, 0.5);
        const side = (i % 2 ? 1 : -1) * 0.35;
        const pts = [
          base,
          base.clone().add(new Vector3((x / d) * 0.25, 0.012, (z / d) * 0.25)),
          mid.clone().add(new Vector3(side, 0.012, side * 0.4)),
          to.clone().lerp(mid, 0.25).setY(0.012),
          to.clone().setY(0.14),
        ];
        return new TubeGeometry(new CatmullRomCurve3(pts), 40, 0.011, 6);
      }),
    // `key` covers lights' positions
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return (
    <group>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color="#0a0a0b" roughness={0.6} />
        </mesh>
      ))}
      {(["L", "R"] as const).map((k) => (
        <group key={k} position={DISTRO[k]}>
          <B p={[0, 0, 0]} s={[0.34, 0.2, 0.24]} c="#111113" r={0.5} m={0.3} />
          <B p={[0, 0.115, 0]} s={[0.2, 0.03, 0.04]} c="#e07b00" r={0.5} />
          <B p={[0, 0.0, 0.122]} s={[0.3, 0.1, 0.004]} c="#2c2d31" r={0.5} />
        </group>
      ))}
    </group>
  );
}

export function SetDressing({ lights }: { lights: Record<LightId, LightCfg> }) {
  return (
    <group>
      {/* the cables follow the light stands, so they stay out of the static batch */}
      <Cables lights={lights} />
      <StaticBatch name="dressing">
      <TapeMarks />
      <PaperRolls />
      <TetherStation />
      <Lounge />

      {/* V-flats leaning on the back wall */}
      <VFlat pos={[-8.6, ROOM.z0 + 0.55]} yaw={0.05} />
      <VFlat pos={[-6.9, ROOM.z0 + 0.5]} yaw={-0.1} />

      {/* stands holding flags and a silver reflector around the set */}
      <CStand pos={[-5.4, 1.4]} h={1.9} yaw={0.4} flag="black" flagRot={0.7} />
      <CStand pos={[-5.9, 3.4]} h={1.6} yaw={1.6} flag="white" flagRot={0.9} armLen={0.9} />
      <CStand pos={[5.6, -1.2]} h={2.0} yaw={2.6} flag="silver" flagRot={-0.8} />
      <CStand pos={[5.4, 8.4]} h={1.5} yaw={3.4} flag="none" armLen={0.8} />

      {/* road cases under the windows */}
      {[1.6, 3.4, 5.2, 7.0, 9.0].map((z, i) => (
        <group key={z}>
          <RoadCase p={[ROOM.x0 + 0.5, 0.26, z]} s={[0.6, 0.52, 0.9 + (i % 2) * 0.2]} yaw={0.02 * i} />
          {i % 2 === 0 && <RoadCase p={[ROOM.x0 + 0.5, 0.78, z]} s={[0.56, 0.5, 0.8]} yaw={-0.03} />}
        </group>
      ))}
      </StaticBatch>
    </group>
  );
}

