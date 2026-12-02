"use client";

/**
 * The camera's picture of the set, for the screens on the tether desk and the camera's own rear
 * screen (PHASES "Phase 9", ADR-012).
 *
 * The scene is drawn from where the shot camera stands, with its lens and the viewfinder's own
 * framing, into a small offscreen render target that the screens show directly as a texture (no
 * readback, nothing through the CPU). It is drawn:
 *  - while anything is moving (a spinning turntable, a dragged light, the photographer carrying a
 *    light), once for every few main frames, at most 15 times a second, so the screens follow in real
 *    time; and
 *  - once more a moment after things stop, and after every change of the setup.
 * In Camera view the canvas itself is the picture and nobody can see the desk, so nothing is drawn;
 * while the render dialog's tracer has the GPU, nothing is drawn either. When nothing moves nothing
 * is drawn, so the canvas still rests at 0 frames a second. It is a plain picture: no depth of
 * field and no bloom, and in Studio view the glass is the cheap kind.
 */
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { isCrewIdleFrame } from "../crew/idleFrame";
import { HalfFloatType, LinearFilter, LinearSRGBColorSpace, PerspectiveCamera, RGBAFormat, WebGLRenderTarget, type Object3D } from "three";
import { ASPECTS, type StudioDoc } from "../doc";
import { poseToPos, type CamPose } from "../shots";
import { clearPreview, setPreview } from "./preview";
import { frameShare, previewFov } from "./previewMath";

export const PREVIEW_HEIGHT_PX = 480;
/** The least time between two pictures while things move, milliseconds (about 15 a second). */
export const PREVIEW_MIN_GAP_MS = 66;
/** How long after the last main frame the final picture is drawn, milliseconds. */
const TRAILING_MS = 140;

/** The studio's tone curve (three's ACES filmic), for one linear colour, `exposure` as the renderer has it. Returns 0..1 sRGB. Used only by the development read-back below. */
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
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const held = useRef<{ rt: WebGLRenderTarget | null; aspect: number; last: number; trailing: number | null; cam: PerspectiveCamera | null; own: boolean }>({ rt: null, aspect: 0, last: -1e9, trailing: null, cam: null, own: false });
  const latest = useRef({ doc, pose, size, active });
  useEffect(() => {
    latest.current = { doc, pose, size, active };
  });

  /** Draw one picture now. Returns false if this browser cannot (no float targets). */
  const draw = useRef<() => boolean>(() => false);
  useEffect(() => {
    draw.current = () => {
      const { doc: d, pose: p, size: sz, active: on } = latest.current;
      if (!on) return false;
      const gl2 = gl.getContext();
      const floats = typeof WebGL2RenderingContext !== "undefined" && gl2 instanceof WebGL2RenderingContext && !!gl2.getExtension("EXT_color_buffer_float");
      if (!floats) return false;
      const aspect = ASPECTS[d.camera.aspect];
      const hd = held.current;
      if (!hd.rt || Math.abs(hd.aspect - aspect) > 1e-6) {
        hd.rt?.dispose();
        const h = PREVIEW_HEIGHT_PX, w = Math.round(h * aspect);
        hd.rt = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, colorSpace: LinearSRGBColorSpace, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: true, samples: 0 });
        hd.aspect = aspect;
        setPreview(hd.rt.texture, aspect);
      }
      if (!hd.cam) hd.cam = new PerspectiveCamera(30, aspect, 0.4, 80);
      const cam = hd.cam;
      cam.fov = (previewFov(p.focal, frameShare(sz.width, sz.height, aspect)) * 180) / Math.PI;
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
      const [px, py, pz] = poseToPos(p);
      cam.position.set(px, py, pz);
      cam.lookAt(0, p.ty, 0);
      cam.updateMatrixWorld();
      // leave out what the real camera view leaves out: the stands and softboxes, the cards, the camera and its tripod, the photographer
      const hidden: Object3D[] = [];
      scene.traverse((o) => {
        if (o.userData.studioOnly && o.visible) {
          o.visible = false;
          hidden.push(o);
        }
      });
      const prevTarget = gl.getRenderTarget();
      const prevAuto = gl.shadowMap.autoUpdate;
      try {
        gl.shadowMap.autoUpdate = false; // the lights have not moved since the main picture's shadow maps: reuse them
        gl.setRenderTarget(hd.rt);
        gl.clear();
        gl.render(scene, cam);
      } finally {
        gl.setRenderTarget(prevTarget);
        gl.shadowMap.autoUpdate = prevAuto;
        for (const o of hidden) o.visible = true;
      }
      return true;
    };
  }, [gl, scene]);

  // Development only: lets a browser check read the preview back as a PNG, to compare it with the viewfinder. Not in a production build.
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const w = window as unknown as { __preview?: { png: () => string | null; draw: () => boolean; hidePhotographer: (on: boolean) => void } };
    w.__preview = {
      draw: () => draw.current(),
      hidePhotographer: (on: boolean) => {
        scene.traverse((o) => {
          if (o.userData.studioKind === "photographer") o.visible = !on;
        });
        invalidate();
      },
      png: () => {
        const rt = held.current.rt;
        if (!rt) return null;
        const wpx = rt.width, hpx = rt.height;
        const buf = new Uint16Array(wpx * hpx * 4);
        gl.readRenderTargetPixels(rt, 0, 0, wpx, hpx, buf);
        const half = (h: number) => {
          const e = (h >> 10) & 31, m = h & 1023, sgn = h & 0x8000 ? -1 : 1;
          return e === 0 ? sgn * 2 ** -14 * (m / 1024) : sgn * 2 ** (e - 15) * (1 + m / 1024);
        };
        const ex = gl.toneMappingExposure;
        const c = document.createElement("canvas");
        c.width = wpx;
        c.height = hpx;
        const g = c.getContext("2d")!;
        const img = g.createImageData(wpx, hpx);
        for (let y = 0; y < hpx; y++)
          for (let x = 0; x < wpx; x++) {
            const s = ((hpx - 1 - y) * wpx + x) * 4, d = (y * wpx + x) * 4;
            const [r, gr, b] = toneMapAces(half(buf[s]), half(buf[s + 1]), half(buf[s + 2]), ex);
            img.data[d] = r * 255;
            img.data[d + 1] = gr * 255;
            img.data[d + 2] = b * 255;
            img.data[d + 3] = 255;
          }
        g.putImageData(img, 0, 0);
        return c.toDataURL("image/png");
      },
    };
    return () => {
      delete w.__preview;
    };
  }, [gl, scene, invalidate]);

  // while main frames are coming (something is moving): a picture at most every PREVIEW_MIN_GAP_MS, and a last one after they stop
  useFrame(() => {
    if (!latest.current.active) return;
    const hd = held.current;
    // the frame this preview asked for, to show a new picture on the screens, is not motion: it must
    // not arm another trailing picture, or each would ask for the next and Studio view never rests
    // (RULES 23; it rendered about 7 frames a second at rest, found 2026-12-02)
    if (hd.own) {
      hd.own = false;
      return;
    }
    // nor is a frame only the photographer's idle asked for: he is never in this picture
    if (isCrewIdleFrame()) return;
    const now = performance.now();
    if (now - hd.last >= PREVIEW_MIN_GAP_MS) {
      hd.last = now;
      draw.current();
    }
    if (hd.trailing !== null) window.clearTimeout(hd.trailing);
    hd.trailing = window.setTimeout(() => {
      hd.trailing = null;
      hd.last = performance.now();
      if (draw.current()) {
        hd.own = true;
        invalidate();
      }
    }, TRAILING_MS);
  });

  // after a change of the setup (and when Studio view is entered): one picture, a moment later
  useEffect(() => {
    if (!active) return;
    const id = window.setTimeout(() => {
      if (draw.current()) {
        held.current.own = true;
        invalidate();
      }
    }, 160);
    return () => window.clearTimeout(id);
  }, [doc, pose, active, invalidate]);

  useEffect(() => {
    const hd = held.current;
    return () => {
      if (hd.trailing !== null) window.clearTimeout(hd.trailing);
      hd.rt?.dispose();
      hd.rt = null;
      hd.aspect = 0;
      clearPreview();
    };
  }, []);
  return null;
}
