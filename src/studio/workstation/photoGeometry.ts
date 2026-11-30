/**
 * The geometry of the camera's picture on a screen (PHASES "Phase 9"): quads laid over the places a
 * screen's drawing leaves for photographs, each fitted whole into its box at the picture's own
 * proportion, mapped onto the screen's plane. Plain three.js, no React, so it is tested.
 */
import { BufferGeometry, Float32BufferAttribute } from "three";

export interface PhotoBox {
  /** The box in the screen drawing's own pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 1 is the picture as it is; less is darker, more is brighter. */
  shade?: number;
}

/** Where a picture of `aspect` sits when fitted whole and centred in a box of `w` by `h`. */
export function fitBox(w: number, h: number, aspect: number): { w: number; h: number } {
  return w / h > aspect ? { w: h * aspect, h } : { w, h: w / aspect };
}

/** One geometry of quads: boxes in drawing pixels, mapped onto a plane `planeW` by `planeH` whose middle is at (0, `centerY`). */
export function photoGeometry(boxes: PhotoBox[], canvasW: number, canvasH: number, planeW: number, planeH: number, centerY: number, aspect: number): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  boxes.forEach((b, i) => {
    const f = fitBox(b.w, b.h, aspect);
    const x0 = b.x + (b.w - f.w) / 2, y0 = b.y + (b.h - f.h) / 2;
    const X = (px: number) => (px / canvasW - 0.5) * planeW;
    const Y = (py: number) => (0.5 - py / canvasH) * planeH + centerY;
    const s = Math.max(0, b.shade ?? 1);
    // left-bottom, right-bottom, right-top, left-top
    pos.push(X(x0), Y(y0 + f.h), 0, X(x0 + f.w), Y(y0 + f.h), 0, X(x0 + f.w), Y(y0), 0, X(x0), Y(y0), 0);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let k = 0; k < 4; k++) col.push(s, s, s);
    const o = i * 4;
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

