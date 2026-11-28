"use client";

/**
 * Development only (lazy-loaded behind a NODE_ENV check, like PerfProbe; not in production builds).
 *
 * `window.__capture.shot(...)` renders one object under the studio's current softboxes and
 * reflection map, on a transparent background, and returns it as a PNG data URL: a stand-in for a
 * product photo with a clean cut-out (ADR-006 §10). `scripts/picture-testset.mjs` drives it.
 */
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  Group,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Sphere,
  Vector3,
  type Light,
  type Mesh,
  type Object3D,
  type Texture,
} from "three";
import { CAPTURE_OBJECTS, CAPTURE_PLAN, FRESH_PLAN, HOLDOUT_PLAN } from "./captureObjects";

export interface CaptureOptions {
  /** A key of CAPTURE_OBJECTS, or "product" for whatever is on the turntable. */
  object: string;
  az: number;
  elev: number;
  /** Lean the object sideways by this many degrees (about the camera's line of sight). */
  tiltDeg?: number;
  /** Longer side of the PNG. */
  size?: number;
}

declare global {
  interface Window {
    __capture?: { shot: (o: CaptureOptions) => Promise<string>; objects: string[]; plans: { set: typeof CAPTURE_PLAN; holdout: typeof HOLDOUT_PLAN; fresh: typeof FRESH_PLAN } };
  }
}

export default function CaptureProbe() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const shot = async (o: CaptureOptions): Promise<string> => {
      const { gl, scene: live, invalidate } = get();
      // the studio's reflection map and softboxes, as they are now
      let env: Texture | null = null;
      const lights: Light[] = [];
      live.updateMatrixWorld(true);
      let turntable: Object3D | null = null;
      live.traverse((x) => {
        const m = x as Mesh & { material?: { envMap?: Texture | null } };
        if (!env && m.material && !Array.isArray(m.material) && m.material.envMap) env = m.material.envMap;
        const l = x as Light & { isRectAreaLight?: boolean };
        if (l.isRectAreaLight && l.visible && l.intensity > 0) {
          const c = l.clone();
          x.matrixWorld.decompose(c.position, c.quaternion, c.scale);
          lights.push(c);
        }
        if (x.name === "turntable") turntable = x;
      });
      const scene = new Scene();
      scene.environment = env;
      scene.environmentIntensity = 1;
      lights.forEach((l) => scene.add(l));
      scene.add(new HemisphereLight(new Color("#c7cfe0"), new Color("#2a2824"), 0.35));

      let object: Object3D;
      if (o.object === "product") {
        const t = turntable as Object3D | null;
        if (!t || !t.children[0]) throw new Error("no product on the turntable");
        object = t.children[0].clone(true);
      } else {
        const make = CAPTURE_OBJECTS[o.object];
        if (!make) throw new Error(`unknown object ${o.object}`);
        object = make();
      }
      const holder = new Group();
      holder.add(object);
      holder.position.y = 0.08; // stands where the turntable top is, among the same lights
      if (o.tiltDeg) {
        holder.rotation.z = (-o.tiltDeg * Math.PI) / 180;
      }
      scene.add(holder);
      scene.updateMatrixWorld(true);
      const sphere = new Box3().setFromObject(holder).getBoundingSphere(new Sphere());

      const canvas = gl.domElement;
      const cam = new PerspectiveCamera(26, canvas.width / canvas.height, 0.01, 100);
      const dist = (sphere.radius / Math.sin(((26 / 2) * Math.PI) / 180)) * 1.08;
      const az = (o.az * Math.PI) / 180, el = (o.elev * Math.PI) / 180;
      cam.position.copy(sphere.center).add(new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist));
      cam.lookAt(sphere.center);

      // render straight to the canvas with the studio's tone mapping, on a clear background
      const saved = { tm: gl.toneMapping, exp: gl.toneMappingExposure, cc: gl.getClearColor(new Color()), ca: gl.getClearAlpha(), rt: gl.getRenderTarget(), ac: gl.autoClear };
      try {
        gl.setRenderTarget(null);
        gl.toneMapping = ACESFilmicToneMapping;
        gl.toneMappingExposure = 1;
        gl.autoClear = true;
        gl.setClearColor(0x000000, 0);
        gl.render(scene, cam);
        // crop to the object (with a margin) and reduce, which also smooths the edges
        const full = document.createElement("canvas");
        full.width = canvas.width;
        full.height = canvas.height;
        const fg = full.getContext("2d", { willReadFrequently: true })!;
        fg.drawImage(canvas, 0, 0);
        const px = fg.getImageData(0, 0, full.width, full.height).data;
        let x0 = full.width, y0 = full.height, x1 = -1, y1 = -1;
        for (let y = 0; y < full.height; y++) {
          for (let x = 0; x < full.width; x++) {
            if (px[(y * full.width + x) * 4 + 3] > 8) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
          }
        }
        if (x1 < 0) throw new Error("nothing rendered");
        const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.06);
        x0 = Math.max(0, x0 - m);
        y0 = Math.max(0, y0 - m);
        x1 = Math.min(full.width - 1, x1 + m);
        y1 = Math.min(full.height - 1, y1 + m);
        const w = x1 - x0 + 1, h = y1 - y0 + 1;
        const k = Math.min(1, (o.size ?? 512) / Math.max(w, h));
        const out = document.createElement("canvas");
        out.width = Math.round(w * k);
        out.height = Math.round(h * k);
        const og = out.getContext("2d")!;
        og.imageSmoothingQuality = "high";
        og.drawImage(full, x0, y0, w, h, 0, 0, out.width, out.height);
        return out.toDataURL("image/png");
      } finally {
        gl.toneMapping = saved.tm;
        gl.toneMappingExposure = saved.exp;
        gl.setClearColor(saved.cc, saved.ca);
        gl.autoClear = saved.ac;
        gl.setRenderTarget(saved.rt);
        if (o.object !== "product") {
          object.traverse((x) => {
            const mm = x as Mesh;
            if (!mm.isMesh) return;
            mm.geometry.dispose();
            for (const mat of Array.isArray(mm.material) ? mm.material : [mm.material]) {
              const any = mat as unknown as Record<string, unknown>;
              (any.map as Texture | undefined)?.dispose?.();
              mat.dispose();
            }
          });
        }
        invalidate();
      }
    };
    window.__capture = { shot, objects: Object.keys(CAPTURE_OBJECTS), plans: { set: CAPTURE_PLAN, holdout: HOLDOUT_PLAN, fresh: FRESH_PLAN } };
    return () => {
      delete window.__capture;
    };
  }, [get]);
  return null;
}
