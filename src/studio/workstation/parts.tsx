"use client";

/**
 * The tether workstation's parts (PHASES "Phase 9", ADR-012), drawn in the desk's own frame from the
 * numbers in `layout.ts`: a trestle desk with a cable basket and grommet, a 27-inch photo-editing
 * monitor with its shading hood, a 14-inch laptop, a wireless keyboard, mouse and hotkey puck, a
 * task chair and a stack of apple boxes. Procedural, with no logos or brand text (RULES 6, 10).
 *
 * Everything here is static and sits under the dressing's `StaticBatch`, so equal materials merge
 * into one draw call each (RULES 20). The screens are textures passed in.
 */
import { useMemo } from "react";
import { CanvasTexture, CatmullRomCurve3, ExtrudeGeometry, Path, RepeatWrapping, Shape, SRGBColorSpace, TubeGeometry, Vector3 } from "three";
import { mulberry32 } from "@/dataviz/rng";
import { Rod } from "../softbox";
import { boxMakerTexture, chairMeshTexture, deckTexture, laptopMarkTexture, monitorWordmarkTexture, stencilTexture, wirelessKeyboardTexture } from "./textures";
import {
  APPLE, APPLE_BOXES, BASKET, CHAIR, CHAIR_AT, DESK, FLOOR_BOX, FLOOR_BOX_SOCKETS, GROMMET, GROMMET_R, LAPTOP, LAPTOP_AT, LAPTOP_PORTS,
  MONITOR, MONITOR_AT, MONITOR_PORTS, REAR_Y, STRIP, STRIP_SOCKETS, type AppleKind, type Place, type V3,
} from "./layout";

function B({ p, s, c, r = 0.7, m = 0, rot }: { p: V3; s: V3; c: string; r?: number; m?: number; rot?: V3 }) {
  return (
    <mesh position={p} rotation={rot}>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={r} metalness={m} />
    </mesh>
  );
}
function Cyl({ p, r, h, c, rough = 0.6, m = 0, rot, seg = 20 }: { p: V3; r: number; h: number; c: string; rough?: number; m?: number; rot?: V3; seg?: number }) {
  return (
    <mesh position={p} rotation={rot}>
      <cylinderGeometry args={[r, r, h, seg]} />
      <meshStandardMaterial color={c} roughness={rough} metalness={m} />
    </mesh>
  );
}
const at = (pl: Place) => ({ position: pl.at, rotation: [0, pl.yaw, 0] as V3 });

const STEEL = "#1b1c1f";
const PORT = "#050506";

/* ------------------------------------------------------------------ */
/* Desk                                                                 */
/* ------------------------------------------------------------------ */

function oakTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  const rnd = mulberry32(31);
  g.fillStyle = "#a88863";
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 140; i++) {
    const y = rnd() * 256;
    g.strokeStyle = `rgba(${rnd() < 0.5 ? "70,45,20" : "230,200,160"},${0.05 + rnd() * 0.1})`;
    g.lineWidth = 0.6 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 64) g.lineTo(x, y + (rnd() - 0.5) * 3);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function Desk() {
  const oak = useMemo(() => oakTexture(), []);
  const legH = DESK.top - DESK.thick;
  const bx0 = BASKET.x;
  return (
    <group>
      {/* the top: oak laminate with a darker edge band */}
      <mesh position={[0, DESK.top - DESK.thick / 2, 0]}>
        <boxGeometry args={[DESK.len, DESK.thick, DESK.depth]} />
        <meshStandardMaterial map={oak} color="#ffffff" roughness={0.55} />
      </mesh>
      {/* two trestle frames: legs, a rail under the top, and a foot runner on the floor */}
      {[-1, 1].map((sx) => (
        <group key={sx} position={[sx * DESK.frameX, 0, 0]}>
          {[-1, 1].map((sz) => (
            <B key={sz} p={[0, legH / 2, sz * DESK.legZ]} s={[DESK.leg, legH, DESK.leg]} c={STEEL} r={0.5} m={0.2} />
          ))}
          <B p={[0, DESK.top - DESK.thick - 0.035, 0]} s={[0.04, 0.07, DESK.legZ * 2]} c={STEEL} r={0.5} m={0.2} />
          <B p={[0, 0.015, 0]} s={[0.05, 0.03, 0.8]} c={STEEL} r={0.5} m={0.2} />
        </group>
      ))}
      {/* the cable basket under the back edge */}
      <B p={[bx0, BASKET.y - 0.005, BASKET.z]} s={[BASKET.len, 0.01, BASKET.depth]} c="#2a2c31" r={0.5} m={0.5} />
      {[-1, 1].map((sz) => (
        <B key={sz} p={[bx0, BASKET.y + BASKET.wall / 2, BASKET.z + (sz * BASKET.depth) / 2]} s={[BASKET.len, BASKET.wall, 0.006]} c="#2a2c31" r={0.5} m={0.5} />
      ))}
      {/* brackets that hold the basket to the underside of the top */}
      {[-0.5, 0.5].map((dx) => (
        <B key={dx} p={[bx0 + dx, BASKET.y + BASKET.wall + 0.003, BASKET.z]} s={[0.03, 0.006, BASKET.depth + 0.02]} c="#2a2c31" r={0.5} m={0.5} />
      ))}
      {/* the power strip lying in it, sockets up */}
      <B p={[STRIP.x, STRIP.y + STRIP.h / 2, STRIP.z]} s={[STRIP.len, STRIP.h, STRIP.w]} c="#d8d8d4" r={0.55} />
      {STRIP_SOCKETS.map((s, i) => (
        <B key={i} p={[s[0], s[1] + 0.0004, s[2]]} s={[0.036, 0.001, 0.036]} c={PORT} r={0.9} />
      ))}
      <B p={[STRIP.x + STRIP.len / 2 - 0.035, STRIP.y + STRIP.h + 0.001, STRIP.z + 0.02]} s={[0.02, 0.002, 0.01]} c="#b3261e" r={0.5} />
      {/* the grommet: a black ring and the dark hole */}
      <mesh position={[GROMMET[0], GROMMET[1] + 0.0008, GROMMET[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[GROMMET_R, GROMMET_R + 0.01, 24]} />
        <meshStandardMaterial color="#141416" roughness={0.6} />
      </mesh>
      <mesh position={[GROMMET[0], GROMMET[1] + 0.0004, GROMMET[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[GROMMET_R, 24]} />
        <meshStandardMaterial color={PORT} roughness={1} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* A box with rounded corners, standing on y = 0                        */
/* ------------------------------------------------------------------ */

/** A slab `w` (x) by `d` (z) by `h` (y) with rounded vertical corners of radius `r` and a small bevel. */
function slab(w: number, d: number, h: number, r: number, bev = 0.0012): ExtrudeGeometry {
  const hw = w / 2 - bev, hd = d / 2 - bev, rad = Math.max(0.0005, r - bev);
  const s = new Shape();
  s.moveTo(-hw + rad, -hd);
  s.lineTo(hw - rad, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + rad);
  s.lineTo(hw, hd - rad);
  s.quadraticCurveTo(hw, hd, hw - rad, hd);
  s.lineTo(-hw + rad, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - rad);
  s.lineTo(-hw, -hd + rad);
  s.quadraticCurveTo(-hw, -hd, -hw + rad, -hd);
  const g = new ExtrudeGeometry(s, { depth: Math.max(0.0002, h - 2 * bev), bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bev, 0);
  return g;
}

function Slab({ p, s, r, c, rough = 0.6, m = 0, bev, rot }: { p: V3; s: V3; r: number; c: string; rough?: number; m?: number; bev?: number; rot?: V3 }) {
  const geo = useMemo(() => slab(s[0], s[2], s[1], r, bev), [s, r, bev]);
  return (
    <mesh geometry={geo} position={p} rotation={rot}>
      <meshStandardMaterial color={c} roughness={rough} metalness={m} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* Monitor: a photo-editing monitor with its shading hood               */
/* ------------------------------------------------------------------ */

const GUNMETAL = "#3b3c40";
const HOOD_OUTER = "#74757a";

/** The neck: a flat column with a round cut-out through it, as the reference stand has. */
function neckGeometry(): ExtrudeGeometry {
  const w = MONITOR.neckW, h = 0.296;
  const s = new Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.closePath();
  const hole = new Path();
  hole.absarc(0, 0.15, 0.031, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new ExtrudeGeometry(s, { depth: 0.028, bevelEnabled: false, curveSegments: 28 });
  g.translate(0, 0, -0.014);
  return g;
}

/** One side of the hood, in the z–y plane: tall at the back, its lower front corner swept up in a curve. */
function hoodSideGeometry(depth: number, height: number): ExtrudeGeometry {
  const s = new Shape();
  const hh = height / 2;
  s.moveTo(-0.012, hh);
  s.lineTo(depth, hh);
  s.lineTo(depth, -hh * 0.05);
  s.quadraticCurveTo(depth * 0.55, -hh * 0.92, -0.012, -hh);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: 0.007, bevelEnabled: false, curveSegments: 18 });
  // shape x is the hood's depth (z in the monitor frame), shape y is height; extrusion goes along x
  g.rotateY(-Math.PI / 2);
  g.translate(-0.0035, 0, 0);
  return g;
}

function Monitor({ screen }: { screen: CanvasTexture }) {
  const pw = MONITOR.screenW + 2 * MONITOR.bezel;
  const ph = MONITOR.screenH + MONITOR.bezel + MONITOR.chin;
  const hd = MONITOR.hoodDepth;
  const cy = MONITOR.centerY;
  const neck = useMemo(() => neckGeometry(), []);
  const sideGeo = useMemo(() => hoodSideGeometry(hd, ph + 0.03), [hd, ph]);
  const wordChin = useMemo(() => monitorWordmarkTexture("#b4b5b9"), []);
  const wordHood = useMemo(() => monitorWordmarkTexture("#2f3033"), []);
  const chinY = cy - ph / 2 + MONITOR.chin / 2;
  const screenY = cy + (MONITOR.chin - MONITOR.bezel) / 2;
  return (
    <group {...at(MONITOR_AT)}>
      {/* the base: a wide flat plate, a round leatherette disc where the neck stands, and the neck itself */}
      <Slab p={[0, 0, MONITOR.baseZ]} s={[MONITOR.baseW, 0.012, MONITOR.baseD]} r={0.02} c="#47484c" rough={0.5} m={0.5} />
      <Cyl p={[0, 0.017, MONITOR.neckZ]} r={0.05} h={0.01} c="#17171a" rough={0.9} seg={32} />
      <mesh geometry={neck} position={[0, 0.012, MONITOR.neckZ]}>
        <meshStandardMaterial color={GUNMETAL} roughness={0.45} metalness={0.5} />
      </mesh>
      {/* the ring of blue light round the cut-out, on both faces of the neck */}
      {[-1, 1].map((sz) => (
        <mesh key={sz} position={[0, 0.162, MONITOR.neckZ + sz * 0.0145]}>
          <torusGeometry args={[0.0325, 0.0028, 8, 36]} />
          <meshBasicMaterial color="#5a8cff" toneMapped={false} />
        </mesh>
      ))}
      {/* the panel: a gunmetal back, a black face, the picture, and the deeper chin */}
      <B p={[0, cy, 0]} s={[pw, ph, MONITOR.thick]} c={GUNMETAL} r={0.45} m={0.4} />
      <B p={[0, cy, MONITOR.thick / 2 - 0.0008]} s={[pw, ph, 0.0016]} c="#07070a" r={0.35} m={0.1} />
      <B p={[0, REAR_Y, -MONITOR.thick / 2 - MONITOR.rearD / 2]} s={[MONITOR.rearW, MONITOR.rearH, MONITOR.rearD]} c={GUNMETAL} r={0.5} m={0.4} />
      <mesh position={[0, screenY, MONITOR.thick / 2 + 0.0004]}>
        <planeGeometry args={[MONITOR.screenW, MONITOR.screenH]} />
        <meshBasicMaterial map={screen} />
      </mesh>
      {/* on the chin: the maker's mark in the middle, and a row of six small buttons toward the right */}
      {wordChin && (
        <mesh position={[0, chinY, MONITOR.thick / 2 + 0.0012]}>
          <planeGeometry args={[0.032, 0.008]} />
          <meshBasicMaterial map={wordChin} transparent toneMapped={false} />
        </mesh>
      )}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <B key={i} p={[0.115 + i * 0.026, chinY, MONITOR.thick / 2 + 0.001]} s={[0.011, 0.007, 0.002]} c="#2a2b2f" r={0.4} m={0.3} />
      ))}
      <B p={[0.265, chinY, MONITOR.thick / 2 + 0.0012]} s={[0.003, 0.003, 0.001]} c="#e8eaee" r={0.4} />
      {/* the shading hood: a top that runs forward from the panel and two side walls, grey outside and black inside */}
      <B p={[0, cy + ph / 2 + 0.0075, hd / 2 - 0.006]} s={[pw + 0.038, 0.007, hd + 0.012]} c={HOOD_OUTER} r={0.6} m={0.3} />
      <B p={[0, cy + ph / 2 + 0.003, hd / 2 - 0.006]} s={[pw + 0.026, 0.002, hd + 0.012]} c="#050506" r={0.95} />
      {[-1, 1].map((sx) => (
        <group key={sx} position={[sx * (pw / 2 + 0.0095), cy + 0.01, 0]}>
          <mesh geometry={sideGeo}>
            <meshStandardMaterial color={HOOD_OUTER} roughness={0.6} metalness={0.3} />
          </mesh>
          {/* the black lining on the inside face */}
          <mesh geometry={sideGeo} position={[-sx * 0.0045, 0, 0]} scale={[0.1, 0.985, 0.985]}>
            <meshStandardMaterial color="#050506" roughness={0.95} />
          </mesh>
        </group>
      ))}
      {/* the maker's name on the outside of the hood's right wall, near the top at the back */}
      {wordHood && (
        <mesh position={[pw / 2 + 0.0095 + 0.0044, cy + ph / 2 - 0.02, 0.05]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.07, 0.0175]} />
          <meshBasicMaterial map={wordHood} transparent toneMapped={false} />
        </mesh>
      )}
      {/* ports on the underside of the rear housing */}
      {Object.values(MONITOR_PORTS).map((p, i) => (
        <B key={i} p={[p[0], p[1] + 0.0008, p[2]]} s={[0.022, 0.002, 0.012]} c={PORT} r={0.9} />
      ))}
      {[-0.03, 0.03].map((dx) => (
        <B key={dx} p={[dx, REAR_Y - MONITOR.rearH / 2 + 0.0008, -MONITOR.thick / 2 - MONITOR.rearD / 2]} s={[0.022, 0.002, 0.012]} c={PORT} r={0.9} />
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Laptop: a 14-inch laptop in Space Black                              */
/* ------------------------------------------------------------------ */

const SPACE_BLACK = "#2a2b2f";

function Laptop({ screen }: { screen: CanvasTexture }) {
  const { w, d, h, lidTilt } = LAPTOP;
  const lidH = 0.2185;
  const lidT = 0.0055;
  const deck = useMemo(() => deckTexture(w - 0.001, d - 0.001), [w, d]);
  const mark = useMemo(() => laptopMarkTexture("#8c8d93"), []);
  const sw = 0.304, sh = 0.1975;
  return (
    <group {...at(LAPTOP_AT)}>
      {/* the base, its top (keyboard, speaker grilles, trackpad) and the hinge */}
      <Slab p={[0, 0, 0]} s={[w, h, d]} r={0.011} c={SPACE_BLACK} rough={0.42} m={0.85} />
      <mesh position={[0, h + 0.0002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w - 0.001, d - 0.001]} />
        <meshStandardMaterial map={deck} roughness={0.5} metalness={0.45} />
      </mesh>
      <B p={[0, h + 0.0012, -d / 2 + 0.004]} s={[0.21, 0.0028, 0.007]} c="#131416" r={0.5} m={0.5} />
      {/* ports on the left side: the charging port, two Thunderbolt, headphones; on the right: card slot, HDMI, Thunderbolt */}
      {Object.values(LAPTOP_PORTS).map((p, i) => (
        <B key={i} p={[p[0] - 0.0004, p[1], p[2]]} s={[0.002, 0.0035, i === 3 ? 0.004 : 0.009]} c={PORT} r={0.9} />
      ))}
      {([[0.062, 0.0026, 0.024], [0.012, 0.0048, 0.0155], [-0.04, 0.0035, 0.009]] as [number, number, number][]).map(([z, hh, ww], i) => (
        <B key={i} p={[w / 2 + 0.0004, 0.0078, z]} s={[0.002, hh, ww]} c={PORT} r={0.9} />
      ))}
      {/* the lid, open, hinged at the back edge: a thin slab, a black glass face, the picture, the notch */}
      <group position={[0, h, -d / 2 + 0.004]} rotation={[-lidTilt, 0, 0]}>
        <Slab p={[0, 0, -lidT / 2 + 0.0003]} s={[w, lidH, lidT]} r={0.011} c={SPACE_BLACK} rough={0.42} m={0.85} />
        <B p={[0, lidH / 2, lidT / 2 - 0.0001]} s={[w - 0.004, lidH - 0.004, 0.0006]} c="#040405" r={0.15} />
        <mesh position={[0, lidH / 2, lidT / 2 + 0.0004]}>
          <planeGeometry args={[sw, sh]} />
          <meshBasicMaterial map={screen} />
        </mesh>
        {/* the camera notch at the top of the picture */}
        <B p={[0, lidH / 2 + sh / 2 - 0.0042, lidT / 2 + 0.0008]} s={[0.0565, 0.0085, 0.0004]} c="#030304" r={0.2} />
        <mesh position={[0, lidH / 2 + sh / 2 - 0.0042, lidT / 2 + 0.0012]}>
          <circleGeometry args={[0.0012, 10]} />
          <meshBasicMaterial color="#1a2438" />
        </mesh>
        {/* the logo on the back of the lid */}
        {mark && (
          <mesh position={[0, lidH / 2, -lidT / 2 - 0.0006]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.04, 0.04]} />
            <meshStandardMaterial map={mark} transparent roughness={0.3} metalness={0.7} />
          </mesh>
        )}
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Keyboard, mouse, puck, mug, notebook                                 */
/* ------------------------------------------------------------------ */

function Peripherals() {
  const top = DESK.top;
  const kb = useMemo(() => wirelessKeyboardTexture(0.279, 0.115), []);
  return (
    <group>
      {/* wireless keyboard (no cable): black aluminium with black keys */}
      <group position={[0.22, top, 0.23]} rotation={[0, 0.03, 0]}>
        <Slab p={[0, 0, 0]} s={[0.279, 0.0085, 0.115]} r={0.006} c="#1a1b1e" rough={0.4} m={0.8} bev={0.0006} />
        <mesh position={[0, 0.0087, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.279, 0.115]} />
          <meshStandardMaterial map={kb} roughness={0.5} metalness={0.2} />
        </mesh>
      </group>
      {/* mouse */}
      <mesh position={[0.46, top + 0.011, 0.24]} scale={[1, 0.55, 1.7]} rotation={[0, 0.2, 0]}>
        <sphereGeometry args={[0.032, 16, 12]} />
        <meshStandardMaterial color="#25262a" roughness={0.35} metalness={0.8} />
      </mesh>
      {/* the monitor's wireless hotkey puck: a dark round puck with a dial on top */}
      <Cyl p={[0.56, top + 0.011, 0.07]} r={0.045} h={0.022} c="#303135" rough={0.45} m={0.4} seg={32} />
      <Cyl p={[0.56, top + 0.0235, 0.07]} r={0.034} h={0.004} c="#46474c" rough={0.3} m={0.7} seg={32} />
      {/* mug and a notebook */}
      <Cyl p={[-0.12, top + 0.045, 0.27]} r={0.04} h={0.09} c="#e8e5df" rough={0.3} />
      <B p={[0.78, top + 0.007, 0.13]} s={[0.2, 0.014, 0.28]} c="#c0392b" r={0.8} rot={[0, 0.3, 0]} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Task chair: a black mesh high-back chair with a headrest             */
/* ------------------------------------------------------------------ */

const CHROME = "#d8dbe0";
const PLASTIC = "#101012";

function Chair() {
  const { seatY, seatW, seatD, baseR } = CHAIR;
  const mesh = useMemo(() => chairMeshTexture(), []);
  const arm = useMemo(
    () =>
      [-1, 1].map((sx) => {
        const x = sx * (seatW / 2 + 0.035);
        const pts = [
          [x, seatY - 0.01, 0.17], [x, seatY + 0.1, 0.21], [x, seatY + 0.2, 0.13], [x, seatY + 0.26, -0.01], [x, seatY + 0.255, -0.14], [x, seatY + 0.19, -0.215], [x, seatY + 0.02, -0.2],
        ].map(([a, b, c]) => new Vector3(a, b, c));
        return new TubeGeometry(new CatmullRomCurve3(pts, false, "centripetal"), 40, 0.0165, 8, false);
      }),
    [seatW, seatY],
  );
  return (
    <group {...at(CHAIR_AT)}>
      {/* five-star chrome base, each arm on a black twin-wheel caster */}
      {[0, 1, 2, 3, 4].map((kk) => {
        const a = (kk * 2 * Math.PI) / 5 + 0.3;
        const x = Math.cos(a) * baseR, z = Math.sin(a) * baseR;
        return (
          <group key={kk}>
            <Rod a={[0, 0.15, 0]} b={[x * 0.55, 0.1, z * 0.55]} r={0.02} color={CHROME} metalness={1} roughness={0.14} />
            <Rod a={[x * 0.55, 0.1, z * 0.55]} b={[x, 0.088, z]} r={0.0155} color={CHROME} metalness={1} roughness={0.14} />
            <Rod a={[x, 0.088, z]} b={[x, 0.058, z]} r={0.007} color={CHROME} metalness={1} roughness={0.14} />
            <B p={[x, 0.05, z]} s={[0.034, 0.03, 0.03]} c={PLASTIC} r={0.6} rot={[0, -a, 0]} />
            {[-1, 1].map((sw) => (
              <group key={sw} position={[x - Math.sin(a) * sw * 0.011, 0.025, z + Math.cos(a) * sw * 0.011]} rotation={[0, -a, 0]}>
                <Cyl p={[0, 0, 0]} r={0.025} h={0.011} c="#0b0b0c" rough={0.7} rot={[0, 0, Math.PI / 2]} seg={16} />
              </group>
            ))}
          </group>
        );
      })}
      <Cyl p={[0, 0.15, 0]} r={0.05} h={0.04} c={CHROME} m={1} rough={0.14} seg={24} />
      {/* the gas lift: a chrome piston and a black bellows cover under the seat */}
      <Cyl p={[0, 0.235, 0]} r={0.027} h={0.13} c={CHROME} m={1} rough={0.12} seg={20} />
      <Cyl p={[0, seatY - 0.12, 0]} r={0.043} h={0.11} c={PLASTIC} rough={0.55} seg={20} />
      {/* the seat's mechanism, with its lever on the left */}
      <Slab p={[0, seatY - 0.07, 0.02]} s={[0.3, 0.035, 0.26]} r={0.03} c={PLASTIC} rough={0.5} />
      <Rod a={[-0.12, seatY - 0.06, 0.02]} b={[-0.27, seatY - 0.19, 0.06]} r={0.0055} color={PLASTIC} roughness={0.5} />
      <mesh position={[-0.27, seatY - 0.19, 0.06]}>
        <sphereGeometry args={[0.013, 12, 10]} />
        <meshStandardMaterial color={PLASTIC} roughness={0.5} />
      </mesh>
      {/* the seat: a black plastic pan under a thick fabric cushion */}
      <Slab p={[0, seatY - 0.04, 0]} s={[seatW - 0.02, 0.012, seatD - 0.02]} r={0.05} c={PLASTIC} rough={0.5} />
      <Slab p={[0, seatY - 0.028, 0]} s={[seatW, 0.062, seatD]} r={0.06} c="#16161a" rough={0.95} bev={0.005} />
      {/* the backrest: a black plastic frame round a patterned mesh, on a curved spine, tilted back a little */}
      <Rod a={[0, seatY - 0.04, 0.15]} b={[0, seatY + 0.2, 0.27]} r={0.02} color={PLASTIC} roughness={0.5} />
      <group position={[0, seatY + 0.37, seatD / 2 + 0.065]} rotation={[-0.15, 0, 0]}>
        {[-1, 1].map((sx) => (
          <Slab key={sx} p={[sx * 0.2175, -0.32, 0]} s={[0.036, 0.64, 0.04]} r={0.014} c={PLASTIC} rough={0.5} bev={0.004} />
        ))}
        <B p={[0, 0.32, 0]} s={[0.4, 0.04, 0.04]} c={PLASTIC} r={0.5} />
        <B p={[0, -0.3, 0]} s={[0.4, 0.05, 0.04]} c={PLASTIC} r={0.5} />
        <mesh position={[0, 0.01, -0.0195]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.4, 0.55]} />
          <meshStandardMaterial map={mesh} roughness={0.9} side={2} />
        </mesh>
        {/* the headrest: two posts and a mesh-covered pad */}
        {[-0.06, 0.06].map((x) => (
          <Rod key={x} a={[x, 0.3, 0]} b={[x, 0.43, 0.012]} r={0.008} color={PLASTIC} roughness={0.5} />
        ))}
        <Slab p={[0, 0.4, 0.005]} s={[0.3, 0.15, 0.075]} r={0.05} c="#131316" rough={0.95} bev={0.012} rot={[Math.PI / 2, 0, 0]} />
      </group>
      {/* loop armrests with a flat pad on top */}
      {arm.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color={PLASTIC} roughness={0.55} />
        </mesh>
      ))}
      {[-1, 1].map((sx) => (
        <Slab key={sx} p={[sx * (seatW / 2 + 0.035), seatY + 0.262, -0.01]} s={[0.06, 0.02, 0.3]} r={0.02} c="#0c0c0e" rough={0.7} bev={0.004} />
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Apple boxes                                                          */
/* ------------------------------------------------------------------ */

function plywoodTexture() {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const rnd = mulberry32(77);
  g.fillStyle = "#c79d62";
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 220; i++) {
    const y = rnd() * S;
    g.strokeStyle = `rgba(${rnd() < 0.55 ? "92,58,24" : "240,214,170"},${0.06 + rnd() * 0.12})`;
    g.lineWidth = 0.6 + rnd() * 2.2;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= S; x += 48) g.lineTo(x, y + (rnd() - 0.5) * 5);
    g.stroke();
  }
  // a few darker cathedral patterns
  for (let i = 0; i < 6; i++) {
    const cx = rnd() * S, cy = rnd() * S;
    for (let k = 1; k < 5; k++) {
      g.strokeStyle = "rgba(100,64,28,0.13)";
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(cx, cy, 90 + k * 22, 7 + k * 5, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1 / 0.6, 1 / 0.6); // geometry uv are in metres
  t.anisotropy = 8;
  return t;
}

const STENCIL_WORDS: Record<AppleKind, string> = { full: "FULL", half: "HALF", quarter: "QUARTER" };

const T = 0.019; // three-quarter-inch plywood

/** A rectangle panel of plywood, `w` by `h`, `T` thick, with oval hand holes cut through it. */
function panel(w: number, h: number, holes: [number, number][]) {
  const s = new Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, h / 2);
  s.lineTo(-w / 2, h / 2);
  s.closePath();
  for (const [cx, cy] of holes) {
    const hole = new Path();
    hole.absellipse(cx, cy, 0.047, 0.016, 0, Math.PI * 2, true, 0);
    s.holes.push(hole);
  }
  const g = new ExtrudeGeometry(s, { depth: T, bevelEnabled: false, curveSegments: 14 });
  g.translate(0, 0, -T / 2);
  return g;
}

function AppleBox({ kind, place, wood, stencil, maker }: { kind: AppleKind; place: Place; wood: CanvasTexture; stencil: Record<AppleKind, CanvasTexture>; maker: CanvasTexture | null }) {
  const [L, H, W] = APPLE[kind];
  const hasHoles = kind === "full";
  const geo = useMemo(() => {
    const innerH = H - 2 * T;
    return {
      long: panel(L, innerH, hasHoles ? [[-0.12, 0.012], [0.12, 0.012]] : []),
      end: panel(W - 2 * T, innerH, hasHoles ? [[0, 0.012]] : []),
      plate: panel(L, W, []),
    };
  }, [L, H, W, hasHoles]);
  const mat = <meshStandardMaterial map={wood} color="#ffffff" roughness={0.78} />;
  return (
    <group {...at(place)}>
      {/* top and bottom plates */}
      <mesh geometry={geo.plate} position={[0, H / 2 - T / 2, 0]} rotation={[-Math.PI / 2, 0, 0]}>{mat}</mesh>
      <mesh geometry={geo.plate} position={[0, -H / 2 + T / 2, 0]} rotation={[-Math.PI / 2, 0, 0]}>{mat}</mesh>
      {/* the two long sides and the two ends */}
      {[-1, 1].map((sz) => (
        <mesh key={sz} geometry={geo.long} position={[0, 0, sz * (W / 2 - T / 2)]}>{mat}</mesh>
      ))}
      {[-1, 1].map((sx) => (
        <mesh key={sx} geometry={geo.end} position={[sx * (L / 2 - T / 2), 0, 0]} rotation={[0, Math.PI / 2, 0]}>{mat}</mesh>
      ))}
      {/* the dark inside, seen through the hand holes */}
      {hasHoles && <B p={[0, 0, 0]} s={[L - 2 * T - 0.002, H - 2 * T - 0.002, W - 2 * T - 0.002]} c="#150f08" r={1} />}
      {/* the maker's name, stencilled between the hand holes on each long side (not on the thin quarter box) */}
      {maker && kind !== "quarter" && [-1, 1].map((sz) => (
        <mesh key={sz} position={[0, 0, sz * (W / 2 + 0.0004)]} rotation={[0, sz > 0 ? 0 : Math.PI, 0]}>
          <planeGeometry args={[0.13, 0.026]} />
          <meshStandardMaterial map={maker} transparent alphaTest={0.4} roughness={0.9} />
        </mesh>
      ))}
      {/* the size, stencilled on the top */}
      <mesh position={[0, H / 2 + 0.0004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[L * 0.6, L * 0.3]} />
        <meshStandardMaterial map={stencil[kind]} transparent alphaTest={0.4} roughness={0.9} />
      </mesh>
    </group>
  );
}

function AppleBoxes() {
  const wood = useMemo(() => plywoodTexture(), []);
  const stencil = useMemo(
    () => ({ full: stencilTexture(STENCIL_WORDS.full), half: stencilTexture(STENCIL_WORDS.half), quarter: stencilTexture(STENCIL_WORDS.quarter) }),
    [],
  );
  const maker = useMemo(() => boxMakerTexture(), []);
  return (
    <group>
      {APPLE_BOXES.map((a, i) => (
        <AppleBox key={i} kind={a.kind} place={a.place} wood={wood} stencil={stencil} maker={maker} />
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* The floor outlet box                                                 */
/* ------------------------------------------------------------------ */

/** A floor outlet box with two sockets on its face, centred at `pos` (the desk's frame or the room's). */
export function FloorOutlet({ pos, size = FLOOR_BOX.size, sockets }: { pos: V3; size?: V3; sockets: V3[] }) {
  return (
    <group>
      <B p={[pos[0], size[1] / 2, pos[2]]} s={size} c="#3a3d42" r={0.45} m={0.6} />
      <B p={[pos[0], size[1] + 0.002, pos[2]]} s={[size[0] + 0.01, 0.004, size[2] + 0.01]} c="#4a4d53" r={0.4} m={0.6} />
      {sockets.map((s, i) => (
        <B key={i} p={[s[0], s[1], s[2] + 0.001]} s={[0.04, 0.04, 0.003]} c={PORT} r={0.9} />
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* The whole workstation                                                */
/* ------------------------------------------------------------------ */

/** In the desk's own frame: put it in a group at the tether station with its turn. */
export function Workstation({ monitor, laptop }: { monitor: CanvasTexture; laptop: CanvasTexture }) {
  return (
    <group>
      <Desk />
      <Monitor screen={monitor} />
      <Laptop screen={laptop} />
      <Peripherals />
      <Chair />
      <AppleBoxes />
      <FloorOutlet pos={FLOOR_BOX.at} sockets={FLOOR_BOX_SOCKETS} />
    </group>
  );
}

