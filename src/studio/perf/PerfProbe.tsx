"use client";

import { useEffect } from "react";
import { addAfterEffect, addEffect, useFrame, useThree } from "@react-three/fiber";
import { REVISION, Vector3, type WebGLRenderer } from "three";
import { getDriver, perfCounters, setAblations, type AblationKey } from "./bridge";
import { jsHeapMB, live, percentile, pushFrame } from "./monitor";
import { ABLATION_KEYS, DEFAULT_RUN_TIER, dragKeyLight, PERF_SCENES, type PerfScene, type PerfSceneKey } from "./scenes";
import { rungName, type QualitySetting } from "../quality";
import { qualityRuntime } from "../qualityRuntime";
import { batchStats } from "../batch";
import { reduce, type StudioDoc } from "../doc";
import { PRESET_IDS, type PictureRef, type PresetId } from "../products/catalog";
import type { CamPose } from "../shots";

/**
 * Development only. Lives inside the canvas and does two jobs:
 *
 * 1. samples every frame (interval, main-thread time, renderer counters) for the overlay;
 * 2. installs `window.__perf`, which pins a fixed scene state, flies a fixed camera
 *    path and returns frame-time percentiles. `npm run perf` drives it.
 *
 * It draws nothing and changes nothing about the picture.
 */

export interface PerfRunOptions {
  scene: PerfSceneKey;
  /** Costs to remove for this run. */
  ablate?: AblationKey[];
  /** Move the key light every frame, as a floor drag does (forces reflection rebuilds). */
  lightDrag?: boolean;
  durationMs?: number;
  warmupMs?: number;
  /** Quality for the run. Default High (the Phase 0 "High" look). */
  tier?: QualitySetting;
  /** "max" pins the tier's top resolution (comparable runs); "adaptive" lets it adapt. Auto is always adaptive. */
  resolution?: "max" | "adaptive";
  /** The preset on the turntable. Default: the bottle. The shooting camera is framed for it. */
  product?: PresetId;
  /** Instead of a preset: a product made from a picture already open in this session (its settings, as in the saved setup). */
  picture?: PictureRef;
}

/** A scene's fixed state with a product, a shot and a lighting preset applied through the reducer. */
function stateFor(base: StudioDoc, o: { product?: string; shot?: string; preset?: string; picture?: PictureRef }): StudioDoc {
  let d = base;
  if (o.picture) d = reduce(d, { type: "setPicture", ref: o.picture });
  if (o.product && (PRESET_IDS as readonly string[]).includes(o.product)) d = reduce(d, { type: "setProduct", id: o.product as PresetId });
  if (o.preset) d = reduce(d, { type: "applyPreset", key: o.preset });
  if (o.shot) d = reduce(d, { type: "goShot", shot: o.shot });
  return d;
}

interface Spread {
  p50: number;
  p95: number;
  p99: number;
  mean: number;
  min: number;
  max: number;
}

export interface PerfRunResult {
  scene: PerfSceneKey;
  /** The product on the turntable during the run. */
  product: string;
  ablate: AblationKey[];
  lightDrag: boolean;
  durationMs: number;
  frames: number;
  /** Interval between frames, ms. */
  frameMs: Spread;
  /** Main-thread time inside each frame, ms. GPU time is not in this number. */
  cpuMs: Spread;
  fps: number;
  /** Per frame, summed over every pass. They vary along the path with culling. */
  drawCalls: { min: number; median: number; max: number };
  triangles: { min: number; median: number; max: number };
  textures: number;
  geometries: number;
  programs: number;
  jsHeapMB: number | null;
  /** Reflection-map rebuilds during the measured window. */
  envRebuilds: number;
  /** The same, by cube size: during a drag only the small size should appear. */
  envRebuildsBySize: Record<number, number>;
  /** Quality rung at the end of the run, for example "medium@1.5". */
  tier: string;
  pixelRatio: number;
  /** GPU time per frame from timer queries, when the browser has them. */
  gpuMs: Spread | null;
  /** Meshes before batching and draw calls after, per static batch. */
  batches: Record<string, { before: number; after: number }>;
  /** True if the page was hidden at any point: the browser throttles hidden pages, so discard the run. */
  pageWasHidden: boolean;
}

export interface PerfInfo {
  renderer: string;
  vendor: string;
  webgl: string;
  three: string;
  devicePixelRatio: number;
  rendererPixelRatio: number;
  drawingBuffer: [number, number];
  cssSize: [number, number];
  userAgent: string;
}

export interface PerfHook {
  version: 2;
  scenes: { key: PerfSceneKey; label: string; inactive: AblationKey[] }[];
  ablations: AblationKey[];
  info: () => PerfInfo;
  run: (opts: PerfRunOptions) => Promise<PerfRunResult>;
  /** Give the camera back and switch every cost back on. */
  reset: () => void;
  /**
   * Load a scene's fixed state and hold the camera exactly at the start of its path (for
   * screenshots that must line up pixel for pixel). Held until reset() or the next run.
   */
  still: (
    scene: PerfSceneKey,
    opts?: { tier?: string; ablate?: AblationKey[]; shot?: string; product?: string; preset?: string; look?: { pos: [number, number, number]; target: [number, number, number] } },
  ) => Promise<void>;
  /** Auto quality's decisions since its controller started, with times from page load. */
  autoLog: () => ReturnType<typeof qualityRuntime.log>;
  /** Event counters so far (reflection rebuilds, total and by size). */
  counters: () => { envRebuilds: number; envBySize: Record<number, number> };
  /** Start or stop first-person walking (`window.__walk` appears while it runs). */
  walk: (mode: "user" | "lap" | "lap-loop" | null) => void;
}

declare global {
  interface Window {
    __perf?: PerfHook;
  }
}

interface Active {
  scene: PerfScene;
  /** The shooting camera's pose for the run's product. */
  pose: CamPose;
  phase: "hold" | "warmup" | "measure";
  t0: number;
  spanMs: number;
  /** Progress through the current phase, 0..1. */
  u: number;
  lightDrag: boolean;
  hidden: boolean;
  finish: (() => void) | null;
}

// Preallocated: nothing below allocates per frame.
const MAX_FRAMES = 200_000;
const dtBuf = new Float64Array(MAX_FRAMES);
const cpuBuf = new Float64Array(MAX_FRAMES);
const callBuf = new Uint32Array(MAX_FRAMES);
const gpuBuf = new Float64Array(MAX_FRAMES);
const triBuf = new Uint32Array(MAX_FRAMES);
const rec = { n: 0, pending: false, gpu: 0 };
const P = new Vector3();
const T = new Vector3();
const drag = { x: 0, z: 0 };
let active: Active | null = null;
/** The scene whose start pose is being held by still(), if any. */
let held: PerfScene | null = null;
/** With still({ shot }): the shooting camera's pose to hold instead of the path start. */
let heldPose: CamPose | null = null;
/** The pose for the held scene's product (its path may sweep around it). */
let heldBase: CamPose | null = null;
/** With still({ look }): a free camera position and aim to hold (for example, straight at a flag). */
let heldLook: { pos: [number, number, number]; target: [number, number, number] } | null = null;

function spread(buf: Float64Array, n: number): Spread {
  const s = buf.slice(0, n).sort();
  let sum = 0;
  for (let i = 0; i < n; i++) sum += s[i];
  return {
    p50: percentile(s, n, 0.5),
    p95: percentile(s, n, 0.95),
    p99: percentile(s, n, 0.99),
    mean: n ? sum / n : 0,
    min: n ? s[0] : 0,
    max: n ? s[n - 1] : 0,
  };
}
function range(buf: Uint32Array, n: number) {
  const s = buf.slice(0, n).sort();
  return { min: n ? s[0] : 0, median: Math.round(percentile(s, n, 0.5)), max: n ? s[n - 1] : 0 };
}

function glStrings(gl: WebGLRenderer) {
  const ctx = gl.getContext();
  const ext = ctx.getExtension("WEBGL_debug_renderer_info");
  return {
    renderer: String(ctx.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : ctx.RENDERER)),
    vendor: String(ctx.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : ctx.VENDOR)),
    webgl: String(ctx.getParameter(ctx.VERSION)),
  };
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
function phase(a: Active, name: "warmup" | "measure", ms: number) {
  return new Promise<void>((resolve) => {
    a.phase = name;
    a.t0 = performance.now();
    a.spanMs = ms;
    a.finish = () => {
      a.phase = "hold";
      a.u = 0;
      a.finish = null;
      resolve();
    };
  });
}

async function run(opts: PerfRunOptions): Promise<PerfRunResult> {
  if (active) throw new Error("__perf: a run is already in progress");
  const scene = PERF_SCENES.find((s) => s.key === opts.scene);
  if (!scene) throw new Error(`__perf: unknown scene "${opts.scene}"`);
  const driver = getDriver();
  if (!driver) throw new Error("__perf: the studio has not registered its driver");
  const ablate = opts.ablate ?? [];
  const durationMs = opts.durationMs ?? 8000;
  const warmupMs = opts.warmupMs ?? 2000;
  const tier = opts.tier ?? DEFAULT_RUN_TIER;

  held = null;
  const state = stateFor(scene.state, { product: opts.product, picture: opts.picture });
  const a: Active = { scene, pose: state.camera.pose, phase: "hold", t0: 0, spanMs: 0, u: 0, lightDrag: !!opts.lightDrag, hidden: false, finish: null };
  active = a;
  // The canvas renders on demand; a run needs every frame.
  let pumping = true;
  const pump = () => {
    if (!pumping) return;
    scene3().invalidate();
    requestAnimationFrame(pump);
  };
  requestAnimationFrame(pump);
  try {
    qualityRuntime.setFixedResolution(tier !== "auto" && opts.resolution !== "adaptive");
    driver.apply({ ...state, quality: tier });
    setAblations(Object.fromEntries(ablate.map((k) => [k, true])));
    if (a.lightDrag) driver.setDragging(true);
    if (scene.firstPerson) {
      if (!driver.walk) throw new Error("__perf: this studio cannot walk");
      driver.walk("lap-loop");
      // the walker loads its physics engine the first time
      for (let i = 0; i < 300 && !Number.isFinite(window.__walk?.pos().x); i++) await sleep(20);
      if (!Number.isFinite(window.__walk?.pos().x)) throw new Error("__perf: the walker did not start");
    }
    // Let the mode switch, shader recompiles and the reflection bake land before any timing.
    await sleep(600);
    for (let i = 0; i < 30; i++) await nextFrame();
    // One unrecorded pass over the whole path, so every view has been drawn once.
    await phase(a, "warmup", warmupMs);
    rec.n = 0;
    rec.pending = false;
    rec.gpu = 0;
    const rebuilds0 = perfCounters.envRebuilds;
    const bySize0 = { ...perfCounters.envBySize };
    await phase(a, "measure", durationMs);

    const n = rec.n;
    const frameMs = spread(dtBuf, n);
    const { gl } = scene3();
    const envRebuildsBySize: Record<number, number> = {};
    for (const [k, v] of Object.entries(perfCounters.envBySize)) {
      const d = v - (bySize0[Number(k)] ?? 0);
      if (d > 0) envRebuildsBySize[Number(k)] = d;
    }
    return {
      scene: scene.key,
      product: state.subject.id,
      ablate,
      lightDrag: a.lightDrag,
      durationMs,
      frames: n,
      frameMs,
      cpuMs: spread(cpuBuf, n),
      fps: frameMs.mean ? 1000 / frameMs.mean : 0,
      drawCalls: range(callBuf, n),
      triangles: range(triBuf, n),
      textures: gl.info.memory.textures,
      geometries: gl.info.memory.geometries,
      programs: gl.info.programs?.length ?? 0,
      jsHeapMB: jsHeapMB(),
      envRebuilds: perfCounters.envRebuilds - rebuilds0,
      envRebuildsBySize,
      tier: rungName(qualityRuntime.get().rung),
      pixelRatio: gl.getPixelRatio(),
      gpuMs: rec.gpu > n / 2 ? spread(gpuBuf, n) : null,
      batches: { ...batchStats },
      pageWasHidden: a.hidden,
    };
  } finally {
    if (scene.firstPerson) driver.walk?.(null);
    if (a.lightDrag) {
      driver.setDragging(false);
      driver.apply({ ...state, quality: tier });
    }
    pumping = false;
    active = null;
  }
}

/** Set by the mounted probe; the hook reads the renderer through it. */
let scene3: () => { gl: WebGLRenderer; invalidate: () => void } = () => {
  throw new Error("__perf: probe not mounted");
};

export default function PerfProbe() {
  const get = useThree((s) => s.get);

  useEffect(() => {
    scene3 = get;
    const info = get().gl.info;
    const wasAutoReset = info.autoReset;
    // Count the whole frame. By default three resets its counters on every render call, so
    // with post-processing they would only ever show the last full-screen pass.
    info.autoReset = false;
    live.renderer = glStrings(get().gl).renderer;

    let lastTs = -1;
    let cpuStart = 0;

    const offBefore = addEffect((ts) => {
      if (lastTs >= 0) {
        const dt = ts - lastTs;
        pushFrame(dt);
        if (rec.pending) {
          dtBuf[rec.n++] = dt;
          rec.pending = false;
        }
      }
      lastTs = ts;
      const a = active;
      if (a) {
        if (document.visibilityState !== "visible") a.hidden = true;
        if (a.phase !== "hold") {
          const now = performance.now();
          if (now - a.t0 >= a.spanMs) a.finish?.();
          else {
            a.u = (now - a.t0) / a.spanMs;
            if (a.lightDrag) {
              dragKeyLight(a.u, drag);
              getDriver()?.preview("key", drag.x, drag.z);
            }
          }
        }
      }
      info.reset();
      cpuStart = performance.now();
    });

    const offAfter = addAfterEffect(() => {
      live.cpuMs = performance.now() - cpuStart;
      live.calls = info.render.calls;
      live.triangles = info.render.triangles;
      live.textures = info.memory.textures;
      live.geometries = info.memory.geometries;
      live.programs = info.programs?.length ?? 0;
      const g = qualityRuntime.gpuMs();
      live.gpuMs = g;
      live.tier = rungName(qualityRuntime.get().rung);
      if (active?.phase === "measure" && rec.n < MAX_FRAMES) {
        if (g !== null) {
          gpuBuf[rec.n] = g;
          rec.gpu++;
        }
        cpuBuf[rec.n] = live.cpuMs;
        callBuf[rec.n] = live.calls;
        triBuf[rec.n] = live.triangles;
        rec.pending = true;
      }
    });

    const hook: PerfHook = {
      version: 2,
      scenes: PERF_SCENES.map((s) => ({ key: s.key, label: s.label, inactive: s.inactive })),
      ablations: ABLATION_KEYS,
      info: () => {
        const { gl } = get();
        return {
          ...glStrings(gl),
          three: REVISION,
          devicePixelRatio: window.devicePixelRatio,
          rendererPixelRatio: gl.getPixelRatio(),
          drawingBuffer: [gl.domElement.width, gl.domElement.height],
          cssSize: [gl.domElement.clientWidth, gl.domElement.clientHeight],
          userAgent: navigator.userAgent,
        };
      },
      run,
      reset: () => {
        active = null;
        held = null;
        heldPose = null;
        heldLook = null;
        setAblations({});
        qualityRuntime.setFixedResolution(false);
      },
      still: async (key, o = {}) => {
        const sc = PERF_SCENES.find((x) => x.key === key);
        const d = getDriver();
        if (!sc || !d) throw new Error("__perf.still: unknown scene or no driver");
        const tier = (o.tier as QualitySetting | undefined) ?? DEFAULT_RUN_TIER;
        qualityRuntime.setFixedResolution(tier !== "auto");
        const state = stateFor(sc.state, o);
        d.apply({ ...state, quality: tier });
        setAblations(Object.fromEntries((o.ablate ?? []).map((k) => [k, true])));
        held = sc;
        heldBase = state.camera.pose;
        heldPose = o.shot ? state.camera.pose : null;
        heldLook = o.look ?? null;
        for (let i = 0; i < 90; i++) {
          get().invalidate();
          await nextFrame();
        }
        await sleep(400);
        for (let i = 0; i < 10; i++) {
          get().invalidate();
          await nextFrame();
        }
      },
      autoLog: () => qualityRuntime.log(),
      counters: () => ({ envRebuilds: perfCounters.envRebuilds, envBySize: { ...perfCounters.envBySize } }),
      walk: (mode) => {
        const d = getDriver();
        if (!d?.walk) throw new Error("__perf.walk: this studio cannot walk");
        d.walk(mode);
      },
    };
    window.__perf = hook;

    return () => {
      offBefore();
      offAfter();
      info.autoReset = wasAutoReset;
      active = null;
      setAblations({});
      if (window.__perf === hook) delete window.__perf;
    };
  }, [get]);

  // Fly the fixed path: out and back once per phase. Runs after the studio's own rigs.
  useFrame((state) => {
    const a = active;
    if (!a) {
      if (!held) return;
      if (heldLook) {
        P.set(heldLook.pos[0], heldLook.pos[1], heldLook.pos[2]);
        T.set(heldLook.target[0], heldLook.target[1], heldLook.target[2]);
      } else if (heldPose) {
        const az = (heldPose.az * Math.PI) / 180;
        P.set(Math.sin(az) * heldPose.dist, heldPose.h, Math.cos(az) * heldPose.dist);
        T.set(0, heldPose.ty, 0);
      } else held.camera(0, P, T, heldBase ?? held.state.camera.pose);
      state.camera.position.copy(P);
      state.camera.lookAt(T);
      return;
    }
    if (a.scene.firstPerson) return; // the walker has the camera
    a.scene.camera(0.5 - 0.5 * Math.cos(a.u * Math.PI * 2), P, T, a.pose);
    state.camera.position.copy(P);
    state.camera.lookAt(T);
  });

  return null;
}
