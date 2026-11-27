import {
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  PlaneGeometry,
  Shape,
  SRGBColorSpace,
} from "three";
import type { BoxShape } from "./lights";

export type Pt = [number, number];

/** Outline of the front opening (or any scaled version of it). `grow` adds a margin all round. */
export function ring(shape: BoxShape, w: number, h: number, grow = 0): Pt[] {
  if (shape === "octa") {
    const r = w / 2 + grow;
    return Array.from({ length: 8 }, (_, k) => {
      const a = Math.PI / 8 + (k * Math.PI) / 4;
      return [Math.cos(a) * r, Math.sin(a) * r] as Pt;
    });
  }
  const hw = w / 2 + grow;
  const hh = h / 2 + grow;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
}

/** The small opening at the back, where the speed ring clamps on. */
export function backRing(shape: BoxShape): Pt[] {
  if (shape === "octa") return ring("octa", 0.34, 0.34);
  return ring("rect", 0.34, 0.34);
}

/** How deep the box is: real boxes are roughly a third to half as deep as they are long. */
export const depthFor = (w: number, h: number) => 0.25 + 0.28 * Math.max(w, h);

/**
 * The tapered fabric body: a loft from the front outline (z = 0) back to the
 * speed-ring outline (z = -depth). Flat-shaded, because real softboxes are
 * made of flat panels.
 */
export function buildBody(shape: BoxShape, w: number, h: number): BufferGeometry {
  const front = ring(shape, w, h);
  const back = backRing(shape);
  const depth = depthFor(w, h);
  const n = front.length;
  const pos: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const f0 = front[i], f1 = front[j], b0 = back[i], b1 = back[j];
    pos.push(f0[0], f0[1], 0, f1[0], f1[1], 0, b1[0], b1[1], -depth);
    pos.push(f0[0], f0[1], 0, b1[0], b1[1], -depth, b0[0], b0[1], -depth);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The black binding that frames the diffuser. */
export function buildTrim(shape: BoxShape, w: number, h: number): BufferGeometry {
  const toPath = <T extends Shape | Path>(p: T, pts: Pt[]) => {
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
    p.closePath();
    return p;
  };
  const s = toPath(new Shape(), ring(shape, w, h, 0.06));
  s.holes.push(toPath(new Path(), ring(shape, w, h, -0.002).slice().reverse()));
  return new ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false });
}

/** The glowing front face. */
export function buildPanel(shape: BoxShape, w: number, h: number): BufferGeometry {
  return shape === "octa" ? new CircleGeometry(w / 2, 8, Math.PI / 8) : new PlaneGeometry(w, h);
}

const textures = new Map<BoxShape, CanvasTexture>();

/**
 * The diffuser fabric: brightest in the middle (the flash tube sits behind
 * it) and falling off toward the edges, a fine woven texture, and the faint
 * outline of the inner baffle showing through.
 */
export function diffuserTexture(shape: BoxShape): CanvasTexture {
  const cached = textures.get(shape);
  if (cached) return cached;

  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const g = c.getContext("2d")!;

  const grad = g.createRadialGradient(S / 2, S / 2, S * 0.04, S / 2, S / 2, S * 0.72);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.45, "#f1f1f1");
  grad.addColorStop(1, "#b9b9b9");
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);

  // inner baffle, seen through the outer fabric
  g.strokeStyle = "rgba(0,0,0,0.10)";
  g.lineWidth = 5;
  g.fillStyle = "rgba(255,255,255,0.10)";
  const inset = S * 0.13;
  g.beginPath();
  if (shape === "octa") {
    const r = S / 2 - inset;
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (k * Math.PI) / 4;
      const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
  } else {
    g.rect(inset, inset, S - inset * 2, S - inset * 2);
  }
  g.fill();
  g.stroke();

  // weave
  g.lineWidth = 1;
  g.strokeStyle = "rgba(0,0,0,0.055)";
  for (let i = 0; i < S; i += 3) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke();
  }
  g.strokeStyle = "rgba(255,255,255,0.05)";
  for (let i = 1; i < S; i += 6) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke();
  }

  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  textures.set(shape, t);
  return t;
}
