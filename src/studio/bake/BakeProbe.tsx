"use client";

/**
 * Development only (lazy-loaded behind a NODE_ENV check; not in production builds).
 * The room bake (ADR-002 "Phase 4 notes"): `window.__bake`, driven by `npm run bake`.
 *
 * Method, as the Phase 1b spike chose: three's ProgressiveLightMap in a separate, offscreen
 * WebGLRenderer, accumulating many jittered samples of each light so shadows come out soft.
 *
 * Four components are baked, each as plain (white) irradiance, once for the room's shape:
 *   work     the five room work lights, each jittered inside a 0.25 m ball;
 *   windows  skylight from the five windows: a source jittered over each pane, shining into the room;
 *   dome     even fill from above (one direction per sample), shadowed by props, cyc and floor,
 *            but not by the walls: it stands in for light bouncing around inside the room;
 *   picture  the picture light over each flag: a source jittered along its bar.
 * A mood's lightmap is then a mix of the four (weights and colours in `mood.ts`), so the balance
 * can be changed without baking again.
 *
 * Baked: every surface with a `uv1` (floor, walls, cyc, flag cloths), except the gallery's frames, which
 * borrow the front wall's light and are in neither list (ADR-013). Shadow casters: everything
 * static (the room and dressing batches, the cyc). Nothing that moves or can be switched off is
 * in the bake (RULES 25). Seeded (`mulberry32`), so the same room bakes the same way (RULES 29).
 */
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import {
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix3,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  SpotLight,
  Vector3,
  WebGLRenderer,
  type Object3D,
  type WebGLRenderTarget,
} from "three";
import { ProgressiveLightMap } from "three/examples/jsm/misc/ProgressiveLightMap.js";
import { mulberry32 } from "@/dataviz/rng";
import { FLAG_CENTRE, FLAG_W, PICTURE_LIGHT, US_FLAG_CENTRE, US_FLAG_W, US_FLAG_YAW } from "../flagGeometry";
import { BAKE_COMPONENTS, MOOD_SPECS, type BakeComponent, type BakeMix, type Mood } from "../mood";
import { ROOM } from "../shots";
import { CHARTS, chartAt, type ChartId } from "./atlas";

/** The room's work lights: where the five live point lights were until Phase 4, and what they were. */
export const WORK_LIGHTS: [number, number, number][] = [
  [-10, 4.8, 1],
  [-10, 4.8, 8.5],
  [10, 4.8, 1],
  [10, 4.8, 8.5],
  [0, 4.8, 12],
];
const WORK = { intensity: 26, distance: 10.5, decay: 2, radius: 0.25 };
/** Window panes in the left wall: centres along z, size, centre height (as in room.tsx). */
const WINDOWS = { zs: [-0.6, 2.4, 5.4, 8.4, 11.4], w: 2.2, h: 3.6, y: 2.9, x: ROOM.x0 + 0.14, candela: 100 };

export interface BakeComponents {
  res: number;
  samples: number;
  data: Record<BakeComponent, Float32Array>;
}
export interface ComponentsReport {
  res: number;
  samples: number;
  ms: Record<BakeComponent, number>;
  totalMs: number;
  casters: number;
  triangles: { solid: number; wall: number };
  /** Share of the texture's texels that a surface covers. */
  coverage: number;
  /** Mean irradiance of each component over each chart (weight 1). */
  charts: Record<ChartId, Record<BakeComponent, number>>;
}
export interface ComposeResult {
  mood: Mood;
  res: number;
  /** The linear value the stored 1.0 stands for. */
  max: number;
  type: string;
  bytes: number;
  dataUrl: string;
  /** Largest and mean difference from the lossless picture, in 8-bit levels (lossy formats only). */
  error?: { max: number; mean: number };
  /** Mean irradiance over each chart after mixing: [r, g, b]. */
  charts: Record<ChartId, [number, number, number]>;
  /** Share of texels whose highlights were compressed. */
  squeezed: number;
}

declare global {
  interface Window {
    __bake?: {
      components: (o: { res: number; samples: number }) => Promise<ComponentsReport>;
      compose: (o: { mood: Mood; mix?: BakeMix; type?: string; quality?: number }) => Promise<ComposeResult>;
    };
  }
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const worldVisible = (o: Object3D) => {
  for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};
const under = (o: Object3D, names: string[]) => {
  for (let p: Object3D | null = o; p; p = p.parent) if (names.includes(p.name)) return true;
  return false;
};
const srgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
/** Irradiance above `knee` is compressed toward `knee + span` when a lightmap is encoded. */
export const HIGHLIGHT = { knee: 3, span: 3 } as const;

/** Every baked surface in the scene as two world-space triangle soups whose uv is the atlas: solid things and walls. */
function collectTargets(scene: Object3D) {
  const soup = { solid: { pos: [] as number[], nor: [] as number[], uv: [] as number[] }, wall: { pos: [] as number[], nor: [] as number[], uv: [] as number[] } };
  const v = new Vector3(), n = new Vector3(), nm = new Matrix3();
  scene.traverse((ob) => {
    const m = ob as Mesh;
    if (!m.isMesh || !worldVisible(m)) return;
    const g = m.geometry;
    const uv1 = g.getAttribute("uv1"), pos = g.getAttribute("position"), nor = g.getAttribute("normal");
    if (!uv1 || !pos || !nor) return;
    // the gallery's frames read the wall's light under them (gallery/Gallery.tsx): they are not surfaces of the lightmap
    if (!Array.isArray(m.material) && m.material.userData.borrowsLight) return;
    nm.getNormalMatrix(m.matrixWorld);
    const count = g.index ? g.index.count : pos.count;
    const at = (i: number) => (g.index ? g.index.getX(i) : i);
    for (let t = 0; t < count; t += 3) {
      const ia = at(t);
      let ib = at(t + 1), ic = at(t + 2);
      const cu = (uv1.getX(ia) + uv1.getX(ib) + uv1.getX(ic)) / 3, cv = (uv1.getY(ia) + uv1.getY(ib) + uv1.getY(ic)) / 3;
      const chart = chartAt(cu, cv, 0.02);
      if (!chart) throw new Error("__bake: a surface with uv1 lies outside every chart");
      // counter-clockwise in the atlas, so the bake's UV-space pass draws it front-facing
      const area = (uv1.getX(ib) - uv1.getX(ia)) * (uv1.getY(ic) - uv1.getY(ia)) - (uv1.getX(ic) - uv1.getX(ia)) * (uv1.getY(ib) - uv1.getY(ia));
      if (area < 0) [ib, ic] = [ic, ib];
      const s = soup[CHARTS[chart].group];
      for (const i of [ia, ib, ic]) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
        s.pos.push(v.x, v.y, v.z);
        s.nor.push(n.x, n.y, n.z);
        s.uv.push(uv1.getX(i), uv1.getY(i));
      }
    }
  });
  const mesh = (s: (typeof soup)["solid"]) => {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(s.pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(s.nor, 3));
    g.setAttribute("uv", new Float32BufferAttribute(s.uv, 2));
    return new Mesh(g, new MeshPhongMaterial());
  };
  return { solid: mesh(soup.solid), wall: mesh(soup.wall), triangles: { solid: soup.solid.pos.length / 9, wall: soup.wall.pos.length / 9 } };
}

/** Everything static that is not itself baked: it only casts shadows in the bake. */
function collectCasters(scene: Object3D): Mesh[] {
  const hidden = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, side: DoubleSide });
  const out: Mesh[] = [];
  scene.traverse((ob) => {
    const m = ob as Mesh;
    if (!m.isMesh || !worldVisible(m) || !under(m, ["static:room", "static:dressing", "cyc"]) || under(m, ["ghana-flag", "us-flag"])) return;
    const g = m.geometry as BufferGeometry & { isInstancedBufferGeometry?: boolean };
    if (!g?.getAttribute("position") || g.getAttribute("uv1") || g.isInstancedBufferGeometry) return;
    // the flags' rod, cords and lamp: nothing shadows a flag (SPEC §9)
    if (!Array.isArray(m.material) && m.material.userData.noBakedShadow) return;
    const c = new Mesh(g, hidden);
    c.matrixAutoUpdate = false;
    c.matrix.copy(m.matrixWorld);
    c.matrixWorld.copy(m.matrixWorld);
    c.castShadow = true;
    c.frustumCulled = false;
    out.push(c);
  });
  return out;
}

async function bakeComponents(scene: Object3D, res: number, samples: number): Promise<{ comps: BakeComponents; report: ComponentsReport }> {
  const t00 = performance.now();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const renderer = new WebGLRenderer({ canvas, antialias: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  scene.updateMatrixWorld(true);

  const targets = collectTargets(scene);
  const casters = collectCasters(scene);
  // ProgressiveLightMap moves its targets in and out of its own scene and needs a parent to return them to.
  const holder = new Group();
  holder.add(targets.solid, targets.wall);

  const plm = new ProgressiveLightMap(renderer, res);
  const inner = plm as unknown as { scene: Object3D; uvMat: MeshPhongMaterial; buffer1Active: boolean; progressiveLightMap1: WebGLRenderTarget; progressiveLightMap2: WebGLRenderTarget };
  inner.uvMat.specular.setScalar(0); // diffuse only: a highlight depends on the view, and the bake has none
  inner.uvMat.shadowSide = DoubleSide;
  plm.addObjectsToLightMap([targets.solid, targets.wall]);
  // Use the atlas coordinates exactly, not the library's own packing (which gives every object an equal square).
  for (const t of [targets.solid, targets.wall]) t.geometry.setAttribute("uv1", t.geometry.getAttribute("uv").clone());
  casters.forEach((c) => inner.scene.add(c));
  const cam = new PerspectiveCamera();

  const read = () => {
    const rt = inner.buffer1Active ? inner.progressiveLightMap2 : inner.progressiveLightMap1; // the one just written
    const px = new Float32Array(res * res * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, res, res, px);
    const out = new Float32Array(res * res);
    for (let i = 0; i < out.length; i++) out[i] = px[i * 4] * Math.PI; // white surface radiance → irradiance
    return out;
  };
  /** One component: `lights` are in the bake's scene for this pass only; `jitter(s)` moves them for sample s. */
  const pass = async (lights: Object3D[], jitter: () => void, wallsCast: boolean) => {
    const t0 = performance.now();
    lights.forEach((l) => inner.scene.add(l));
    targets.wall.castShadow = wallsCast;
    for (let s = 0; s < samples; s++) {
      jitter();
      plm.update(cam, s + 1, true); // a window of s + 1 is an exact running mean, and restarts at s = 0
      targets.wall.castShadow = wallsCast; // the library switches casting back on every update
      if (s % 16 === 15) await nextFrame();
    }
    const data = read();
    lights.forEach((l) => inner.scene.remove(l));
    return { data, ms: performance.now() - t0 };
  };
  const shadow = (l: PointLight | SpotLight | DirectionalLight, size: number, near: number, far: number, bias: number, normalBias: number) => {
    l.castShadow = true;
    l.shadow.mapSize.set(size, size);
    l.shadow.camera.near = near;
    l.shadow.camera.far = far;
    l.shadow.bias = bias;
    l.shadow.normalBias = normalBias;
  };
  const ball = (rnd: () => number): [number, number, number] => {
    let x, y, z;
    do {
      x = rnd() * 2 - 1;
      y = rnd() * 2 - 1;
      z = rnd() * 2 - 1;
    } while (x * x + y * y + z * z > 1);
    return [x, y, z];
  };

  const out = {} as Record<BakeComponent, Float32Array>;
  const ms = {} as Record<BakeComponent, number>;

  // 1. work lights
  {
    const rnd = mulberry32(1001);
    const lights = WORK_LIGHTS.map(() => {
      const l = new PointLight(0xffffff, WORK.intensity, WORK.distance, WORK.decay);
      shadow(l, 1024, 0.1, 11, -0.002, 0.02);
      return l;
    });
    const r = await pass(lights, () => lights.forEach((l, i) => {
      const [x, y, z] = ball(rnd);
      l.position.set(WORK_LIGHTS[i][0] + x * WORK.radius, WORK_LIGHTS[i][1] + y * WORK.radius, WORK_LIGHTS[i][2] + z * WORK.radius);
    }), true);
    out.work = r.data;
    ms.work = r.ms;
  }

  // 2. windows: each pane is a soft source shining into the room (brightest straight ahead)
  {
    const rnd = mulberry32(2002);
    const lights = WINDOWS.zs.map(() => {
      const l = new SpotLight(0xffffff, WINDOWS.candela, 0, 1.25, 1, 2);
      shadow(l, 2048, 0.2, 30, -0.0015, 0.03);
      return l;
    });
    const parts: Object3D[] = lights.flatMap((l) => [l, l.target]);
    const r = await pass(parts, () => lights.forEach((l, i) => {
      const y = WINDOWS.y + (rnd() - 0.5) * WINDOWS.h, z = WINDOWS.zs[i] + (rnd() - 0.5) * WINDOWS.w;
      l.position.set(WINDOWS.x, y, z);
      l.target.position.set(WINDOWS.x + 1, y, z);
      l.target.updateMatrixWorld();
    }), true);
    out.windows = r.data;
    ms.windows = r.ms;
  }

  // 3. dome: one direction per sample, even over the sky; the walls let it through
  {
    const rnd = mulberry32(3003);
    const sun = new DirectionalLight(0xffffff, 1);
    shadow(sun, 4096, 1, 90, -0.0008, 0.03);
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17 });
    sun.shadow.camera.updateProjectionMatrix();
    const centre = new Vector3(0, 2, (ROOM.z0 + ROOM.z1) / 2);
    sun.target.position.copy(centre);
    sun.target.updateMatrixWorld();
    const r = await pass([sun, sun.target], () => {
      const up = 0.08 + rnd() * 0.92; // even in solid angle; never quite level, where shadows smear
      const phi = rnd() * Math.PI * 2, flat = Math.sqrt(1 - up * up);
      sun.position.set(centre.x + flat * Math.cos(phi) * 40, centre.y + up * 40, centre.z + flat * Math.sin(phi) * 40);
    }, false);
    out.dome = r.data;
    ms.dome = r.ms;
  }

  // 4. picture lights: a source along each flag's bar, thrown down the cloth
  {
    const rnd = mulberry32(4004);
    const flags = [
      { centre: FLAG_CENTRE, yaw: 0, w: FLAG_W },
      { centre: US_FLAG_CENTRE, yaw: US_FLAG_YAW, w: US_FLAG_W },
    ];
    const lights = flags.map(() => {
      const l = new SpotLight(0xffffff, 1, 0, 0.8, 1, 2);
      shadow(l, 1024, 0.05, 6, -0.001, 0.01);
      return l;
    });
    const world = (f: (typeof flags)[number], x: number, y: number, z: number, into: Vector3) =>
      into.set(x, y, z).applyAxisAngle(new Vector3(0, 1, 0), f.yaw).add(new Vector3(...f.centre));
    const parts: Object3D[] = lights.flatMap((l) => [l, l.target]);
    const r = await pass(parts, () => lights.forEach((l, i) => {
      const f = flags[i];
      const x = (rnd() * 2 - 1) * (PICTURE_LIGHT.halfPerWidth * f.w - 0.04);
      world(f, x, PICTURE_LIGHT.y - 0.05, PICTURE_LIGHT.z, l.position);
      world(f, x * 0.6, -0.55, 0.02, l.target.position);
      l.target.updateMatrixWorld();
    }), true);
    out.picture = r.data;
    ms.picture = r.ms;
  }

  // per-chart means and coverage, for tuning and the record
  const charts = {} as ComponentsReport["charts"];
  const ids = Object.keys(CHARTS) as ChartId[];
  const sums = Object.fromEntries(ids.map((id) => [id, { n: 0, work: 0, windows: 0, dome: 0, picture: 0 }])) as Record<ChartId, { n: number } & Record<BakeComponent, number>>;
  let covered = 0;
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const id = chartAt((x + 0.5) / res, (y + 0.5) / res);
      if (!id) continue;
      covered++;
      const s = sums[id], i = y * res + x;
      s.n++;
      for (const k of BAKE_COMPONENTS) s[k] += out[k][i];
    }
  }
  for (const id of ids) charts[id] = Object.fromEntries(BAKE_COMPONENTS.map((k) => [k, sums[id][k] / Math.max(1, sums[id].n)])) as Record<BakeComponent, number>;

  plm.dispose();
  targets.solid.geometry.dispose();
  targets.wall.geometry.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return {
    comps: { res, samples, data: out },
    report: { res, samples, ms, totalMs: performance.now() - t00, casters: casters.length, triangles: targets.triangles, coverage: covered / (res * res), charts },
  };
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

/** Mix the components into one mood's lightmap and encode it. */
async function compose(c: BakeComponents, mood: Mood, mix: BakeMix, type: string, quality?: number): Promise<ComposeResult> {
  const { res, data } = c;
  const N = res * res;
  const rgb = new Float32Array(N * 3);
  for (const k of BAKE_COMPONENTS) {
    const w = mix[k].k, col = mix[k].color, src = data[k];
    if (!w) continue;
    for (let i = 0; i < N; i++) {
      const v = src[i] * w;
      rgb[i * 3] += v * col[0];
      rgb[i * 3 + 1] += v * col[1];
      rgb[i * 3 + 2] += v * col[2];
    }
  }
  // Highlights. A surface within about 2.5 m of a work light or a window is many times brighter than
  // the rest of the room, and an 8-bit picture scaled to hold it leaves too few levels for the floor
  // and the cyc. So light above KNEE is compressed smoothly toward KNEE + SPAN, colour kept. Those
  // patches end near white after tone mapping either way.
  let squeezed = 0;
  for (let i = 0; i < N; i++) {
    const m = Math.max(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
    if (m <= HIGHLIGHT.knee) continue;
    const k = (HIGHLIGHT.knee + (m - HIGHLIGHT.knee) / (1 + (m - HIGHLIGHT.knee) / HIGHLIGHT.span)) / m;
    rgb[i * 3] *= k;
    rgb[i * 3 + 1] *= k;
    rgb[i * 3 + 2] *= k;
    squeezed++;
  }
  // the scale: the brightest texel. Stored value = radiance of a white surface / max.
  let top = 1e-6;
  for (let i = 0; i < rgb.length; i++) if (rgb[i] > top) top = rgb[i];
  const max = top / Math.PI;

  // sRGB-encoded 8 bits, dithered by up to half a level (seeded), so the remaining steps never
  // line up into visible bands on a smooth surface.
  const rnd = mulberry32(mood === "noir" ? 5005 : 6006);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = res;
  const g = canvas.getContext("2d")!;
  const img = g.createImageData(res, res);
  for (let r = 0; r < res; r++) {
    for (let x = 0; x < res; x++) {
      const s = (r * res + x) * 3; // the bake's rows run bottom-up
      const d = ((res - 1 - r) * res + x) * 4;
      for (let k = 0; k < 3; k++) {
        const v = srgb(Math.min(1, rgb[s + k] / Math.PI / max)) * 255;
        img.data[d + k] = v > 0 ? Math.max(0, Math.min(255, Math.round(v + rnd() - 0.5))) : 0;
      }
      img.data[d + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), type, quality));
  if (blob.type !== type) throw new Error(`this browser cannot write ${type}`);

  let error: ComposeResult["error"];
  if (type !== "image/png") {
    const bmp = await createImageBitmap(blob);
    const c2 = document.createElement("canvas");
    c2.width = c2.height = res;
    const g2 = c2.getContext("2d")!;
    g2.drawImage(bmp, 0, 0);
    const back = g2.getImageData(0, 0, res, res).data;
    let worst = 0, sum = 0;
    for (let i = 0; i < back.length; i += 4) {
      for (let k = 0; k < 3; k++) {
        const e = Math.abs(back[i + k] - img.data[i + k]);
        if (e > worst) worst = e;
        sum += e;
      }
    }
    error = { max: worst, mean: sum / (N * 3) };
  }

  const charts = {} as ComposeResult["charts"];
  const ids = Object.keys(CHARTS) as ChartId[];
  const acc = Object.fromEntries(ids.map((id) => [id, [0, 0, 0, 0]])) as Record<ChartId, number[]>;
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const id = chartAt((x + 0.5) / res, (y + 0.5) / res);
      if (!id) continue;
      const i = (y * res + x) * 3, a = acc[id];
      a[0] += rgb[i];
      a[1] += rgb[i + 1];
      a[2] += rgb[i + 2];
      a[3]++;
    }
  }
  for (const id of ids) charts[id] = [acc[id][0] / acc[id][3], acc[id][1] / acc[id][3], acc[id][2] / acc[id][3]];
  return { mood, res, max, type, bytes: blob.size, dataUrl: await blobToDataUrl(blob), error, charts, squeezed: squeezed / N };
}

export default function BakeProbe() {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    let cached: BakeComponents | null = null;
    window.__bake = {
      components: async (o) => {
        const r = await bakeComponents(scene, o.res, o.samples);
        cached = r.comps;
        return r.report;
      },
      compose: (o) => {
        if (!cached) throw new Error("__bake: bake the components first");
        return compose(cached, o.mood, o.mix ?? MOOD_SPECS[o.mood].bake, o.type ?? "image/png", o.quality);
      },
    };
    return () => {
      delete window.__bake;
    };
  }, [scene]);
  return null;
}
