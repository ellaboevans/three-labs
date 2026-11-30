"use client";

/**
 * The side door and its exit sign (PHASES "Phase 9", ADR-012): a steel fire door with a push bar,
 * hinges, a vision panel and a kick plate, an exit sign above it that can be read, and a tactile
 * plate beside it. Drawn in the door's own frame: +x along the wall, +y up from the door's centre,
 * +z into the room. Procedural, no logos.
 *
 * The sign's numbers are in `exitSign.ts` and tested there. Its pictogram is our own simplified
 * running figure, not ISO 7010's artwork.
 */
import { useMemo } from "react";
import { CanvasTexture, Color, SRGBColorSpace } from "three";
import { EXIT_SIGN } from "./exitSign";

type V3 = [number, number, number];

function B({ p, s, c, r = 0.6, m = 0 }: { p: V3; s: V3; c: string; r?: number; m?: number }) {
  return (
    <mesh position={p}>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={r} metalness={m} />
    </mesh>
  );
}

/** The sign face: white letters and a running figure on safety green, drawn at EXIT_SIGN.pxPerM. */
export function exitFaceCanvas(): HTMLCanvasElement {
  const { w, h, letterH, green, white, pxPerM: k } = EXIT_SIGN;
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const g = c.getContext("2d")!;
  g.fillStyle = green;
  g.fillRect(0, 0, c.width, c.height);
  // a thin white border keeps the face's edge crisp against the housing
  g.strokeStyle = white;
  g.lineWidth = 0.006 * k;
  g.strokeRect(0.012 * k, 0.012 * k, c.width - 0.024 * k, c.height - 0.024 * k);
  // the running figure, in a square at the left
  const fx = 0.04 * k, fy = (c.height - 0.17 * k) / 2, fs = 0.17 * k;
  const P = (x: number, y: number) => [fx + x * fs, fy + y * fs] as const;
  g.strokeStyle = white;
  g.fillStyle = white;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = 0.1 * fs;
  const line = (pts: [number, number][]) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y))));
    g.stroke();
  };
  g.beginPath();
  g.arc(...P(0.64, 0.14), 0.095 * fs, 0, Math.PI * 2);
  g.fill();
  line([[0.56, 0.3], [0.46, 0.58]]); // torso
  line([[0.56, 0.32], [0.76, 0.4], [0.84, 0.28]]); // forward arm
  line([[0.56, 0.32], [0.36, 0.36], [0.26, 0.5]]); // back arm
  line([[0.46, 0.58], [0.66, 0.7], [0.6, 0.92]]); // forward leg
  line([[0.46, 0.58], [0.3, 0.76], [0.1, 0.78]]); // back leg
  // EXIT: bold capitals at the stated letter height, squeezed to fit beside the figure
  const font = 0.716; // Arial's capital height as a share of its font size
  const size = (letterH * k) / font;
  g.font = `700 ${size}px Arial, Helvetica, sans-serif`;
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const x0 = 0.23 * k, avail = c.width - x0 - 0.035 * k;
  const natural = g.measureText("EXIT").width;
  g.save();
  g.translate(x0, c.height / 2 + (letterH * k) / 2);
  g.scale(Math.min(1, avail / natural), 1);
  g.fillStyle = white;
  g.fillText("EXIT", 0, 0);
  g.restore();
  return c;
}

/** A small tactile plate: raised-look capitals and the same word in braille cells. */
function plateCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 340;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1f2226";
  g.fillRect(0, 0, 256, 340);
  g.strokeStyle = "#e9e9e6";
  g.lineWidth = 6;
  g.strokeRect(8, 8, 240, 324);
  g.fillStyle = "#f4f4f1";
  g.font = "700 70px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("EXIT", 128, 90);
  // braille, uncontracted: E, X, I, T (dots 1-3 down the left column, 4-6 down the right)
  const cells: number[][] = [[1, 5], [1, 3, 4, 6], [2, 4], [2, 3, 4, 5]];
  cells.forEach((dots, i) => {
    const cx = 48 + i * 52;
    for (let d = 1; d <= 6; d++) {
      const col = d <= 3 ? 0 : 1, row = (d - 1) % 3;
      g.beginPath();
      g.arc(cx + col * 20, 190 + row * 26, 7, 0, Math.PI * 2);
      g.fillStyle = dots.includes(d) ? "#f4f4f1" : "rgba(244,244,241,0.14)";
      g.fill();
    }
  });
  return c;
}

const tex = (c: HTMLCanvasElement) => {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

export function ExitSign({ position }: { position: V3 }) {
  const face = useMemo(() => tex(exitFaceCanvas()), []);
  // a little over 1 so the green keeps its colour after tone mapping and the white reads clearly
  const lit = useMemo(() => new Color(1.25, 1.25, 1.25), []);
  const { w, h, depth } = EXIT_SIGN;
  return (
    <group position={position}>
      <B p={[0, 0, 0]} s={[w + 0.03, h + 0.03, depth]} c="#26282c" r={0.5} m={0.3} />
      <mesh position={[0, 0, depth / 2 + 0.001]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={face} color={lit} />
      </mesh>
      {/* the ceiling-side bracket */}
      <B p={[0, h / 2 + 0.06, -depth / 2 + 0.02]} s={[0.04, 0.12, 0.04]} c="#26282c" r={0.5} m={0.3} />
    </group>
  );
}

export function SideDoor() {
  const plate = useMemo(() => tex(plateCanvas()), []);
  const steel = "#4b5056";
  return (
    <group>
      {/* the leaf, its frame, a vision panel and a kick plate */}
      <B p={[0, 0, 0]} s={[1.05, 2.2, 0.05]} c={steel} r={0.5} m={0.4} />
      <B p={[0, 1.13, 0.01]} s={[1.2, 0.07, 0.09]} c="#26282c" r={0.5} m={0.3} />
      {[-1, 1].map((sx) => (
        <B key={sx} p={[sx * 0.6, 0, 0.01]} s={[0.07, 2.2, 0.09]} c="#26282c" r={0.5} m={0.3} />
      ))}
      <B p={[0, 0.5, 0.027]} s={[0.22, 0.6, 0.004]} c="#0b1318" r={0.15} m={0.2} />
      <B p={[0, 0.5, 0.0295]} s={[0.24, 0.62, 0.002]} c="#26282c" r={0.5} m={0.3} />
      <B p={[0, -0.95, 0.027]} s={[0.9, 0.25, 0.005]} c="#9a9da3" r={0.35} m={0.8} />
      {/* a push bar across the leaf, on two brackets */}
      <B p={[0, -0.05, 0.06]} s={[0.84, 0.045, 0.04]} c="#c3c6cb" r={0.3} m={0.9} />
      {[-0.4, 0.4].map((x) => (
        <B key={x} p={[x, -0.05, 0.035]} s={[0.05, 0.07, 0.03]} c="#9a9da3" r={0.4} m={0.8} />
      ))}
      {/* three hinges on the left */}
      {[-0.85, 0, 0.85].map((y) => (
        <B key={y} p={[-0.54, y, 0.03]} s={[0.035, 0.12, 0.03]} c="#9a9da3" r={0.4} m={0.8} />
      ))}
      {/* the tactile plate on the wall beside the latch side, at hand height */}
      <mesh position={[0.85, 0.35, 0.012]}>
        <planeGeometry args={[0.15, 0.2]} />
        <meshStandardMaterial map={plate} roughness={0.6} />
      </mesh>
      <B p={[0.85, 0.35, 0.006]} s={[0.158, 0.208, 0.012]} c="#1f2226" r={0.5} />
      {/* the exit sign above the frame */}
      <ExitSign position={[0, 1.4, 0.04]} />
    </group>
  );
}
