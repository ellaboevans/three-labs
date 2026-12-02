"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { addAfterEffect, addEffect, useThree } from "@react-three/fiber";
import { AutoQuality, buildLadder, startIndex, TIERS, type AutoEvent, type QualitySetting, type Rung, type Tier, type TierSpec } from "./quality";

/**
 * The quality the studio is rendering at right now (ADR-009): the chosen setting, the rung Auto
 * or the pinned tier is on, and what the GPU timer measured. Written by <QualityDirector>,
 * read by the scene and the UI.
 */

export interface QualityState {
  setting: QualitySetting;
  rung: Rung;
  spec: TierSpec;
  /** Whether the browser has GPU timer queries (null until known). */
  gpuTimer: boolean | null;
  calibrating: boolean;
}

export const deviceDpr = () => (typeof window === "undefined" ? 1 : Math.min(3, Math.max(1, window.devicePixelRatio || 1)));

/** The rung to start on before anything is measured. */
export function initialRung(setting: QualitySetting, fixed = false): Rung {
  const ladder = buildLadder(setting, deviceDpr(), fixed);
  return ladder[setting === "auto" ? startIndex(ladder) : 0];
}

let state: QualityState = {
  setting: "auto",
  rung: { tier: "medium", dpr: 1 },
  spec: TIERS.medium,
  gpuTimer: null,
  calibrating: true,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<QualityState>) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};

/** GPU time of a recent frame, ms. Not React state: it changes every frame. */
let gpuMs: number | null = null;
const recordGpu = (ms: number) => (gpuMs = ms);
let controller: AutoQuality | null = null;
let controllerStartedAt = 0;
/** Development harness only: pin the resolution to the tier's top so runs are comparable. */
let fixedResolution = false;
let fixedVersion = 0;
const fixedListeners = new Set<() => void>();
/** A video recording holds one tier for its length (ADR-014); what to go back to afterwards. */
let held: { rung: Rung; spec: TierSpec; transmissionScale: number } | null = null;

export const qualityRuntime = {
  get: () => state,
  gpuMs: () => gpuMs,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  /** The Auto decision log since the current controller started (times from page load). */
  log: (): { startedAtMs: number; gpuTimer: boolean | null; events: (AutoEvent & { atMs: number })[] } => ({
    startedAtMs: Math.round(controllerStartedAt),
    gpuTimer: state.gpuTimer,
    events: (controller?.events ?? []).map((e) => ({ ...e, atMs: Math.round(controllerStartedAt + e.t) })),
  }),
  /**
   * Hold `tier`'s effects for a video recording, or let go (`null`) and return to the rung before
   * (ADR-014 §1). Not a change to the scene document, and the pixel ratio is not touched: the
   * recording sets the drawing buffer's size itself. Auto does not move while held.
   *
   * Two things keep the live setting, because switching them on for a recording leaves memory
   * behind that nothing can free (measured on 2026-12-02), and so the video matches the viewfinder:
   * - the turntable's mirror (on or off, and its size): drei's reflector never frees its four
   *   buffers, and three keeps a glass buffer for the reflector's own camera (RULES 23a), about
   *   100 MB a rebuild;
   * - whether glass is see-through: three keeps a glass buffer for the shooting camera once it has
   *   drawn glass, at the size it last drew it (87 MB after a 1080p recording on Low, where glass is
   *   opaque live). Its resolution does go to the held tier's.
   */
  hold(tier: Tier | null, gl: { transmissionResolutionScale: number }) {
    if (tier) {
      if (!held) held = { rung: state.rung, spec: state.spec, transmissionScale: gl.transmissionResolutionScale };
      const t = TIERS[tier];
      const live = held.spec.camera;
      const spec: TierSpec = { ...t, camera: { ...t.camera, mirror: live.mirror, mirrorSize: live.mirrorSize, transmission: live.transmission } };
      gl.transmissionResolutionScale = t.camera.transmissionScale;
      set({ rung: { tier, dpr: held.rung.dpr }, spec });
    } else if (held) {
      gl.transmissionResolutionScale = held.transmissionScale;
      set({ rung: held.rung, spec: held.spec });
      held = null;
    }
  },
  isHeld: () => held !== null,
  setFixedResolution(v: boolean) {
    if (v === fixedResolution) return;
    fixedResolution = v;
    fixedVersion++;
    fixedListeners.forEach((fn) => fn());
  },
};

export function useQuality(): QualityState {
  return useSyncExternalStore(qualityRuntime.subscribe, qualityRuntime.get, qualityRuntime.get);
}
const useFixedVersion = () =>
  useSyncExternalStore(
    (fn) => {
      fixedListeners.add(fn);
      return () => {
        fixedListeners.delete(fn);
      };
    },
    () => fixedVersion,
    () => fixedVersion,
  );

/** Start a controller for a setting; module state, so components never reassign it. */
function startController(setting: QualitySetting, context: string): AutoQuality {
  const ladder = buildLadder(setting, deviceDpr(), fixedResolution);
  const c = new AutoQuality(ladder, setting === "auto" ? startIndex(ladder) : 0);
  controller = c;
  controllerStartedAt = performance.now();
  c.setContext(controllerStartedAt, context);
  c.calibrating = ladder.length > 1;
  set({ setting, rung: c.rung, spec: TIERS[c.rung.tier], calibrating: c.calibrating });
  return c;
}

/** Apply a rung to the renderer: transmission buffer scale (the pixel ratio goes through r3f). */
function applyToRenderer(gl: { transmissionResolutionScale: number }, rung: Rung) {
  gl.transmissionResolutionScale = TIERS[rung.tier].camera.transmissionScale;
}

/** Seed the runtime before the first render so the scene and canvas start on the right rung. */
export function primeQuality(setting: QualitySetting) {
  const rung = initialRung(setting, fixedResolution);
  set({ setting, rung, spec: TIERS[rung.tier], calibrating: true });
}

/**
 * Inside the canvas. Owns the Auto controller for the current setting, times each frame on the
 * GPU (EXT_disjoint_timer_query_webgl2 when available), applies the pixel ratio, and keeps frames
 * coming while it calibrates (the canvas otherwise renders on demand).
 *
 * `context` is the cost profile (Studio or Camera view); a change makes Auto re-measure.
 */
export function QualityDirector({ setting, context }: { setting: QualitySetting; context: string }) {
  const get = useThree((s) => s.get);
  const setDpr = useThree((s) => s.setDpr);
  const invalidate = useThree((s) => s.invalidate);
  const fixedV = useFixedVersion();
  const ctl = useRef<AutoQuality | null>(null);

  // The canvas renders on demand (RULES 23). A new pixel ratio resizes the drawing buffer, which
  // clears it, and a new MSAA setting rebuilds the effects chain; either can land after the last
  // frame was drawn, leaving a black canvas until something else moved (found in Phase 2: picking
  // High from Medium, or Auto stepping between tiers). So whenever the applied pixel ratio or the
  // sample count changes, ask for a few frames: enough for the rebuilt effects chain to be in place.
  const appliedDpr = useThree((s) => s.viewport.dpr);
  const msaa = useQuality().spec.msaa;
  useEffect(() => {
    invalidate(3);
  }, [appliedDpr, msaa, invalidate]);

  useEffect(() => {
    const c = startController(setting, context);
    ctl.current = c;
    setDpr(c.rung.dpr);
    applyToRenderer(get().gl, c.rung);
    invalidate();
    // `context` is handled by its own effect; a new controller only for a new setting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setting, fixedV, get, setDpr, invalidate]);

  useEffect(() => {
    const c = ctl.current;
    if (!c) return;
    c.setContext(performance.now(), context);
    c.calibrating = c.ladder.length > 1;
    set({ calibrating: c.calibrating });
    invalidate();
  }, [context, invalidate]);

  useEffect(() => {
    const ctx = get().gl.getContext() as WebGL2RenderingContext;
    const ext = ctx.getExtension("EXT_disjoint_timer_query_webgl2") as {
      TIME_ELAPSED_EXT: number;
      GPU_DISJOINT_EXT: number;
    } | null;
    set({ gpuTimer: !!ext });
    const pending: WebGLQuery[] = [];
    let active: WebGLQuery | null = null;
    let last = -1;
    let gpu: number | null = null;

    const offBefore = addEffect(() => {
      if (!ext || active || pending.length > 4 || ctx.isContextLost()) return;
      active = ctx.createQuery();
      if (active) ctx.beginQuery(ext.TIME_ELAPSED_EXT, active);
    });
    const offAfter = addAfterEffect(() => {
      if (ext && active) {
        ctx.endQuery(ext.TIME_ELAPSED_EXT);
        pending.push(active);
        active = null;
      }
      while (ext && pending.length) {
        const q = pending[0];
        if (!ctx.getQueryParameter(q, ctx.QUERY_RESULT_AVAILABLE)) break;
        const disjoint = ctx.getParameter(ext.GPU_DISJOINT_EXT);
        const ns = ctx.getQueryParameter(q, ctx.QUERY_RESULT) as number;
        ctx.deleteQuery(q);
        pending.shift();
        if (!disjoint) gpu = recordGpu(ns / 1e6);
      }
      const now = performance.now();
      const interval = last >= 0 ? now - last : Infinity;
      last = now;
      const c = ctl.current;
      // a recording holds the tier: Auto neither measures nor moves meanwhile
      if (!c || held) return;
      if (c.sample(now, interval, gpu)) {
        const rung = c.rung;
        set({ rung, spec: TIERS[rung.tier] });
        setDpr(rung.dpr);
        applyToRenderer(get().gl, rung);
      }
      // Keep frames coming while calibrating, but ask after this frame, not during it. Asked from inside
      // r3f's after-frame step, invalidate() set r3f's pending-frame count to 1 just after the loop had
      // decided to stop; r3f then skipped every later change (it only asks for a frame when that count
      // is 0), so after a page settled, a lighting change did not redraw until something else moved
      // (found in Phase 6, present since Phase 1; RULES 23).
      if (c.calibrating) queueMicrotask(() => invalidate());
      if (c.calibrating !== state.calibrating) set({ calibrating: c.calibrating });
    });
    return () => {
      offBefore();
      offAfter();
      if (active) {
        try {
          ctx.endQuery(ext!.TIME_ELAPSED_EXT);
        } catch {
          /* context gone */
        }
      }
      for (const q of pending) ctx.deleteQuery(q);
    };
  }, [get, setDpr, invalidate]);

  return null;
}
