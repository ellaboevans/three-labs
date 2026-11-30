/**
 * One path-traced Render, from start to finished picture (PHASES "Phase 8b", ADR-011).
 *
 * - **WebGPU first, the WebGL tracer where WebGPU is missing or will not start.** Both are real
 *   path traces of the same traced set; the result says which one made the picture. If neither
 *   starts, it fails with the reasons: there is no other fallback.
 * - **It stops when the least-sampled pixel reaches the target.** The WebGPU tracer is told to
 *   stop sampling a pixel once it has the target, so every pixel ends with the same count; the
 *   WebGL tracer samples every pixel equally anyway. The cap (rules.ts) is a second, unconditional
 *   stop, and a stall guard ends a Render that has stopped advancing. So it always ends.
 * - **Stop keeps the picture so far.** The picture is copied into an ordinary canvas as it
 *   forms; when the Render ends, for any reason, the tracer and everything it allocated on the GPU
 *   are freed at once, and the copy is what is shown, downloaded or kept.
 *
 * The tracer draws into its own canvas with its own renderer. The studio's live canvas is never
 * touched. Every step waits for the GPU to finish, so times are of work done, and the page stays
 * responsive to the Stop button.
 *
 * Part of the Render's own chunk: loaded only when Render is pressed.
 */
import { ACESFilmicToneMapping, RectAreaLight, SRGBColorSpace, WebGLRenderer } from "three";
import type { RenderPlan } from "./plan";
import { isSoftwareGL, stopReason, TRACER_NAME, type RenderInfo, type SampleCounts, type TracerKind } from "./rules";
import { loadArms } from "../products/arms";
import { buildTracedSet, type SetReport, type TracedCamera, type TracedSet, type TracerParts } from "./tracedSet";

export interface RenderProgress {
  stage: "starting" | "rendering";
  /** The tracer making the picture, once one has started. */
  tracer: TracerKind | null;
  counts: SampleCounts;
  target: number;
  /** Milliseconds since Render was pressed. */
  elapsedMs: number;
}

export interface RenderResult {
  info: RenderInfo;
  counts: SampleCounts;
  /** Why it ended: the target was reached, the cap, the Stop button, or it stopped advancing. */
  ended: "target" | "cap" | "stop" | "stalled";
  elapsedMs: number;
  /** From pressing Render to the first whole sample on screen (building the set, starting the tracer, compiling). */
  firstPictureMs: number;
  /** Tracing time alone, after the first picture. */
  traceMs: number;
  /** Why an earlier choice of tracer was passed over, if one was. */
  passedOver: string[];
  gpu: string;
  report: SetReport;
}

export interface RenderSession {
  /** End now and keep the picture so far. */
  stop: () => void;
  result: Promise<RenderResult>;
}

/** A tracer, started on the traced set. */
interface Tracer {
  kind: TracerKind;
  canvas: HTMLCanvasElement;
  gpu: string;
  /** Trace a little more and draw the picture so far into the tracer's canvas. */
  step: () => void;
  /** Draw the picture so far without tracing more. */
  present: () => void;
  /** Resolves when the GPU has finished everything asked of it. */
  settled: () => Promise<void>;
  counts: () => Promise<SampleCounts>;
  /**
   * The counts read at once, where that costs nothing (the WebGL tracer). Checked after every
   * step, so the Render stops exactly on the target and no pixel gets a sample more.
   */
  countsNow: (() => SampleCounts) | null;
  /** Rejects if the GPU is lost while tracing. */
  lost: Promise<never> | null;
  dispose: () => void;
}

const now = () => performance.now();
const channel = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;
/** A macrotask sooner than a timer allows, so the page can take input between steps. */
const soon = () =>
  new Promise<void>((resolve) => {
    if (!channel) return void setTimeout(resolve, 0);
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  });

const makeCanvas = (plan: RenderPlan) => {
  const c = document.createElement("canvas");
  c.width = plan.width;
  c.height = plan.height;
  return c;
};

async function startWebGPU(plan: RenderPlan): Promise<{ tracer: Tracer; set: TracedSet }> {
  await loadArms(); // the watch's dial carries the engraved arms: have them before the set is built
  const nav = navigator as Navigator & { gpu?: { requestAdapter: (o?: object) => Promise<{ info?: { vendor?: string; architecture?: string; device?: string; description?: string }; isFallbackAdapter?: boolean } | null> } };
  const adapter = await nav.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("this browser offers no WebGPU graphics adapter");
  const gpu = `WebGPU ${adapter.info?.vendor ?? ""} ${adapter.info?.architecture ?? ""} ${adapter.info?.device ?? ""} ${adapter.info?.description ?? ""}`.replace(/\s+/g, " ").trim();
  if (adapter.isFallbackAdapter || isSoftwareGL(gpu)) throw new Error(`WebGPU is only offered in software here (${gpu})`);
  const [{ WebGPURenderer }, { WebGPUPathTracer }, { PhysicalCamera }, { ShapedAreaLight }] = await Promise.all([
    import("three/webgpu"),
    import("three-gpu-pathtracer/webgpu"),
    import("three-gpu-pathtracer/src/objects/PhysicalCamera.js"),
    import("three-gpu-pathtracer/src/objects/ShapedAreaLight.js"),
  ]);
  const canvas = makeCanvas(plan);
  const renderer = new WebGPURenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  let set: TracedSet | null = null;
  let pt: InstanceType<typeof WebGPUPathTracer> | null = null;
  try {
    await renderer.init();
    const backend = renderer.backend as { isWebGPUBackend?: boolean; device?: { queue: { onSubmittedWorkDone: () => Promise<void> }; lost: Promise<{ message: string }> } };
    if (!backend.isWebGPUBackend || !backend.device) throw new Error("the WebGPU renderer could not use WebGPU on this device");
    const device = backend.device;
    renderer.setPixelRatio(1);
    renderer.setSize(plan.width, plan.height, false);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = plan.exposure;
    renderer.outputColorSpace = SRGBColorSpace;
    const parts: TracerParts = {
      camera: () => new PhysicalCamera() as TracedCamera,
      areaLight: (circular) => {
        const l = new ShapedAreaLight();
        l.isCircular = circular;
        return l;
      },
    };
    set = buildTracedSet(plan, parts);
    const tracer = new WebGPUPathTracer(renderer);
    pt = tracer;
    // only the traced picture is ever shown: no preview, no fade
    tracer.renderDelay = 0;
    tracer.fadeDuration = 0;
    tracer.minSamples = 0;
    tracer.dynamicLowRes = false;
    tracer.adaptiveFrameBudget = false;
    tracer.maxBounces = plan.bounces;
    // every pixel stops at the target, so the slow pixels catch up and none is given more
    tracer.maxSamples = plan.samples.target;
    tracer.stableNoise = true;
    tracer.setScene(set.scene, set.camera);
    const lost = device.lost.then((info) => {
      throw new Error(`the graphics device was lost while rendering (${info.message || "no reason given"})`);
    });
    lost.catch(() => {});
    return {
      set,
      tracer: {
        kind: "webgpu",
        canvas,
        gpu,
        step: () => {
          tracer.pause = false;
          tracer.renderSample();
        },
        present: () => {
          tracer.pause = true;
          tracer.renderSample();
        },
        settled: () => device.queue.onSubmittedWorkDone(),
        counts: async () => {
          const c = await tracer.getSampleCountsAsync();
          return { min: c.min, avg: c.avg, max: c.max };
        },
        // counting is a read-back from the GPU: asked a few times a second. The tracer itself stops each pixel at the target.
        countsNow: null,
        lost,
        dispose: () => {
          tracer.dispose();
          renderer.dispose();
        },
      },
    };
  } catch (e) {
    pt?.dispose();
    set?.dispose();
    renderer.dispose();
    throw e;
  }
}

async function startWebGL(plan: RenderPlan): Promise<{ tracer: Tracer; set: TracedSet }> {
  await loadArms();
  const [{ WebGLPathTracer }, { PhysicalCamera }, { ShapedAreaLight }] = await Promise.all([
    import("three-gpu-pathtracer/src/core/WebGLPathTracer.js"),
    import("three-gpu-pathtracer/src/objects/PhysicalCamera.js"),
    import("three-gpu-pathtracer/src/objects/ShapedAreaLight.js"),
  ]);
  const canvas = makeCanvas(plan);
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  let set: TracedSet | null = null;
  let pt: InstanceType<typeof WebGLPathTracer> | null = null;
  const free = () => {
    pt?.dispose();
    set?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  try {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (isSoftwareGL(gpu)) throw new Error(`WebGL is drawing in software here (${gpu})`);
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("this browser's WebGL cannot draw into floating-point pictures");
    renderer.setPixelRatio(1);
    renderer.setSize(plan.width, plan.height, false);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = plan.exposure;
    renderer.outputColorSpace = SRGBColorSpace;
    const parts: TracerParts = {
      camera: () => new PhysicalCamera() as TracedCamera,
      areaLight: (circular) => {
        const l = new ShapedAreaLight();
        l.isCircular = circular;
        return l as RectAreaLight;
      },
    };
    set = buildTracedSet(plan, parts);
    const tracer = new WebGLPathTracer(renderer);
    pt = tracer;
    // only the traced picture is ever shown: no preview, no fade, no rasterised stand-in
    tracer.renderDelay = 0;
    tracer.fadeDuration = 0;
    tracer.minSamples = 0;
    tracer.rasterizeScene = false;
    tracer.dynamicLowRes = false;
    tracer.tiles.set(3, 3); // each GPU job is a ninth of the picture, so the page stays responsive
    tracer.bounces = plan.bounces;
    tracer.transmissiveBounces = plan.bounces;
    // restart the random sequence each time (the package's types omit this setter). It is not enough to make two
    // WebGL Renders identical: they differ at the level of their noise (measured: ADR-011). The WebGPU tracer's are identical.
    Reflect.set(tracer, "stableNoise", true);
    tracer.textureSize.set(2048, 1024); // the label's own size, so its print stays sharp
    tracer.setScene(set.scene, set.camera);
    return {
      set,
      tracer: {
        kind: "webgl",
        canvas,
        gpu,
        step: () => {
          tracer.pausePathTracing = false;
          tracer.renderSample();
        },
        present: () => {
          tracer.pausePathTracing = true;
          tracer.renderSample();
        },
        settled: () => {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          return new Promise<void>((resolve) => {
            const poll = () => {
              const r = sync ? gl.clientWaitSync(sync, 0, 0) : gl.WAIT_FAILED;
              if (r === gl.TIMEOUT_EXPIRED) return void soon().then(poll);
              if (sync) gl.deleteSync(sync);
              resolve();
            };
            void soon().then(poll);
          });
        },
        // every pixel has the same count: whole samples finished (a sample is drawn a tile at a time)
        counts: async () => whole(tracer.samples),
        countsNow: () => whole(tracer.samples),
        lost: null,
        dispose: free,
      },
    };
  } catch (e) {
    free();
    throw e;
  }
}

/** The WebGL tracer's count as whole samples: the least-sampled tile has the floor, the most-sampled the ceiling. */
const whole = (samples: number): SampleCounts => {
  const s = Math.round(samples * 1e6) / 1e6;
  return { min: Math.floor(s), avg: s, max: Math.ceil(s) };
};

const STARTERS: Record<TracerKind, (plan: RenderPlan) => Promise<{ tracer: Tracer; set: TracedSet }>> = { webgpu: startWebGPU, webgl: startWebGL };
/** How often the picture on screen and the sample counts are refreshed, milliseconds. */
const REFRESH_MS = 300;
/** A Render whose least-sampled pixel has not advanced for this long is ended with what it has. */
const STALL_MS = 45_000;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The Render was left before its tracer had started: nothing was made, and there is nothing to show. */
export class RenderCancelled extends Error {
  constructor() {
    super("The Render was closed before it started.");
    this.name = "RenderCancelled";
  }
}

/**
 * Start a Render of `plan`, trying the tracers in `order`. The picture forms in `view` (an ordinary
 * 2D canvas the caller shows). `onProgress` is called a few times a second.
 */
export function startRender(plan: RenderPlan, order: TracerKind[], view: HTMLCanvasElement, onProgress: (p: RenderProgress) => void): RenderSession {
  let stopped = false;
  const t0 = now();
  const target = plan.samples.target;
  const zero: SampleCounts = { min: 0, avg: 0, max: 0 };

  const run = async (): Promise<RenderResult> => {
    onProgress({ stage: "starting", tracer: null, counts: zero, target, elapsedMs: 0 });
    // let the dialog paint before the (blocking) set-up
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    let started: { tracer: Tracer; set: TracedSet } | null = null;
    const passedOver: string[] = [];
    for (const kind of order) {
      // left already (the dialog was closed at once): start nothing
      if (stopped) throw new RenderCancelled();
      try {
        started = await STARTERS[kind](plan);
        break;
      } catch (e) {
        passedOver.push(`The ${TRACER_NAME[kind]} path tracer could not start: ${message(e)}.`);
      }
    }
    if (!started) throw new Error(`Render could not start. ${passedOver.join(" ")}`);
    const { tracer, set } = started;
    view.width = plan.width;
    view.height = plan.height;
    const ctx = view.getContext("2d");
    if (!ctx) {
      tracer.dispose();
      set.dispose();
      throw new Error("Render could not start: this browser would not give the page a canvas to show the picture in.");
    }
    /** Copy the tracer's picture to the screen. Must follow a draw in the same task (a WebGPU canvas is only readable then). */
    const show = () => ctx.drawImage(tracer.canvas, 0, 0);
    const guard = <T,>(p: Promise<T>): Promise<T> => (tracer.lost ? Promise.race([p, tracer.lost]) : p);

    try {
      let counts = zero;
      let ended: RenderResult["ended"] | null = null;
      let firstPictureMs = 0;
      let lastRefresh = 0;
      let lastMin = -1;
      let lastAdvance = now();
      while (!ended) {
        tracer.step();
        const due = now() - lastRefresh >= REFRESH_MS || !firstPictureMs;
        if (due) show();
        await guard(tracer.settled());
        if (due) {
          lastRefresh = now();
          counts = await guard(tracer.counts());
          if (!firstPictureMs && counts.avg >= 1) firstPictureMs = now() - t0;
          if (counts.min > lastMin) {
            lastMin = counts.min;
            lastAdvance = now();
          }
          onProgress({ stage: "rendering", tracer: tracer.kind, counts, target, elapsedMs: now() - t0 });
          const why = stopReason(counts, target);
          if (why) ended = why;
          else if (now() - lastAdvance > STALL_MS) ended = "stalled";
        }
        // where counting is free, stop the moment the target is met: not a tile more
        if (!ended && tracer.countsNow) {
          const c = tracer.countsNow();
          const why = stopReason(c, target);
          if (why) {
            counts = c;
            ended = why;
          }
        }
        if (stopped && !ended) ended = "stop";
        // a WebGL step does not wait on anything of its own, so give input a turn
        await soon();
      }
      // the picture as it stands, without tracing more
      tracer.present();
      show();
      await guard(tracer.settled());
      counts = await guard(tracer.counts());
      const elapsedMs = now() - t0;
      const samples = Math.min(target, Math.floor(counts.min));
      return {
        info: { tracer: tracer.kind, samples, target, stopped: ended !== "target" },
        counts,
        ended,
        elapsedMs,
        firstPictureMs: firstPictureMs || elapsedMs,
        traceMs: elapsedMs - (firstPictureMs || elapsedMs),
        passedOver,
        gpu: tracer.gpu,
        report: set.report,
      };
    } finally {
      // free everything the Render put on the GPU, whatever happened; the picture lives on in `view`
      tracer.dispose();
      set.dispose();
    }
  };

  return {
    stop: () => {
      stopped = true;
    },
    result: run(),
  };
}
