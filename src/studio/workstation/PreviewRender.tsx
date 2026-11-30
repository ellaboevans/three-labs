"use client";

/**
 * The camera's picture of the set, for the screens on the tether desk (PHASES "Phase 9", ADR-012).
 *
 * Whenever the setup has settled in Studio view (about half a second after the last change), the
 * scene is drawn once from where the shot camera stands, with its lens, into a small offscreen
 * target; the result is tone-mapped the way the studio's canvas is and handed to the screens, so
 * what the photographer's monitor and laptop show is what the camera sees, whichever product is on
 * the turntable and however the lights are set. It is a plain picture: no depth of field, no bloom.
 * In Camera view the canvas itself is the picture and nobody can see the desk, so nothing is drawn;
 * the render dialog's tracer has the GPU, so nothing is drawn then either. One extra draw after each
 * settled change, never per frame: the canvas still rests at 0 frames a second.
 */
import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { FloatType, LinearSRGBColorSpace, PerspectiveCamera, RGBAFormat, WebGLRenderTarget } from "three";
import { ASPECTS, type StudioDoc } from "../doc";
import { poseToPos, type CamPose } from "../shots";
import { setPreview } from "./preview";

/** The viewfinder is this share of the canvas's height (StudioScene), so the picture's field of view is that share of the full one. */
const FRAME_SHARE = 0.78;
const SETTLE_MS = 450;
const HEIGHT_PX = 420;

/** The studio's tone curve (three's ACES filmic), for one linear colour, `exposure` as the renderer has it. Returns 0..1 sRGB. */
export function toneMapAces(r: number, g: number, b: number, exposure: number): [number, number, number] {
  const k = exposure / 0.6;
  r *= k;
  g *= k;
  b *= k;
  const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  let x = 0.59719 * r + 0.35458 * g + 0.04823 * b;
  let y = 0.076 * r + 0.90834 * g + 0.01566 * b;
  let z = 0.0284 * r + 0.13383 * g + 0.83777 * b;
  x = fit(x);
  y = fit(y);
  z = fit(z);
  const out = [1.60475 * x - 0.53108 * y - 0.07367 * z, -0.10208 * x + 1.10813 * y - 0.00605 * z, -0.00327 * x - 0.07276 * y + 1.07602 * z];
  return out.map((c) => {
    const v = Math.max(0, Math.min(1, c));
    return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  }) as [number, number, number];
}

export function PreviewRender({ doc, pose, active }: { doc: StudioDoc; pose: CamPose; active: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const held = useRef<{ rt: WebGLRenderTarget | null; w: number; h: number }>({ rt: null, w: 0, h: 0 });

  useEffect(() => {
    if (!active) return;
    const id = window.setTimeout(() => {
      try {
        const aspect = ASPECTS[doc.camera.aspect];
        const h = HEIGHT_PX, w = Math.round(h * aspect);
        const gl2 = gl.getContext();
        const floats = typeof WebGL2RenderingContext !== "undefined" && gl2 instanceof WebGL2RenderingContext && !!gl2.getExtension("EXT_color_buffer_float");
        if (!floats) return; // no float targets here: the screens keep their drawn picture
        const hd = held.current;
        if (!hd.rt || hd.w !== w || hd.h !== h) {
          hd.rt?.dispose();
          hd.rt = new WebGLRenderTarget(w, h, { type: FloatType, format: RGBAFormat, colorSpace: LinearSRGBColorSpace, depthBuffer: true, samples: 0 });
          hd.w = w;
          hd.h = h;
        }
        const vfull = 2 * Math.atan(12 / pose.focal); // a 24 mm sensor height, as the studio's camera has
        const vfov = 2 * Math.atan(Math.tan(vfull / 2) * FRAME_SHARE);
        const cam = new PerspectiveCamera((vfov * 180) / Math.PI, aspect, 0.4, 80);
        const [px, py, pz] = poseToPos(pose);
        cam.position.set(px, py, pz);
        cam.lookAt(0, pose.ty, 0);
        cam.updateMatrixWorld();
        const prev = gl.getRenderTarget();
        gl.setRenderTarget(hd.rt);
        gl.clear();
        gl.render(scene, cam);
        gl.setRenderTarget(prev);
        const buf = new Float32Array(w * h * 4);
        gl.readRenderTargetPixels(hd.rt, 0, 0, w, h, buf);
        const out = document.createElement("canvas");
        out.width = w;
        out.height = h;
        const g = out.getContext("2d")!;
        const img = g.createImageData(w, h);
        const ex = gl.toneMappingExposure;
        for (let y = 0; y < h; y++) {
          // the target's first row is the bottom of the picture
          const src = (h - 1 - y) * w * 4, dst = y * w * 4;
          for (let x = 0; x < w; x++) {
            const [r, gr, b] = toneMapAces(buf[src + x * 4], buf[src + x * 4 + 1], buf[src + x * 4 + 2], ex);
            img.data[dst + x * 4] = r * 255;
            img.data[dst + x * 4 + 1] = gr * 255;
            img.data[dst + x * 4 + 2] = b * 255;
            img.data[dst + x * 4 + 3] = 255;
          }
        }
        g.putImageData(img, 0, 0);
        setPreview(out);
        invalidate(); // one more frame, to show the screens' new picture
      } catch {
        /* a picture that cannot be drawn leaves the screens as they were */
      }
    }, SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [doc, pose, active, gl, scene, invalidate]);

  useEffect(
    () => () => {
      held.current.rt?.dispose();
      held.current.rt = null;
    },
    [],
  );
  return null;
}
