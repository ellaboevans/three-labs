/**
 * The path-traced Render's fixed rules (PHASES "Phase 8b", ADR-011): what it is called, how many
 * samples it takes, when it stops, and which tracer makes it. Plain data and functions with no
 * three.js and no tracer code, so the studio's main bundle can use them (the button, the Journal)
 * and they are unit-tested (render.test.ts). The tracer itself loads only when Render is pressed.
 */

/** The one label a Render carries: in the dialog, in the file name and in the Journal. */
export const RENDER_LABEL = "Render (path traced, set only)";
/** What is and is not in the picture, in one sentence, shown with the label. */
export const RENDER_SCOPE =
  "The set only: the product on its turntable, the backdrop, props and black cards, lit by the softboxes and the room's fill. The room, both flags and the photographer are not traced.";

/**
 * Samples per pixel. A still stops when its least-sampled pixel reaches `standard`. No pixel is
 * ever given more than `cap`, whatever is asked for, so a Render always ends.
 */
export const RENDER_SAMPLES = { standard: 128, cap: 256 } as const;
/** The picture's longer side, pixels. Fixed, so the same setup gives the same size on any window. */
export const RENDER_LONG_SIDE = 1024;

export type TracerKind = "webgpu" | "webgl";
export const TRACER_NAME: Record<TracerKind, string> = { webgpu: "WebGPU", webgl: "WebGL" };

/** The samples a Render aims for: what was asked, never above the cap, at least 1. */
export const clampTarget = (asked: number | undefined): number =>
  Math.min(RENDER_SAMPLES.cap, Math.max(1, Math.round(asked ?? RENDER_SAMPLES.standard)));

/** Sample counts over the picture. The WebGL tracer samples every pixel equally, so its three are the same. */
export interface SampleCounts {
  /** The least-sampled pixel. */
  min: number;
  avg: number;
  max: number;
}

export type StopReason = "target" | "cap" | null;
/**
 * Has the still finished? It finishes when the **least-sampled** pixel reaches the target (not the
 * average: the WebGPU tracer works unevenly, and its slowest pixels trail the average). The cap is
 * a second, unconditional stop: if the average ever reaches it first, the Render ends there and
 * says so.
 */
export function stopReason(c: SampleCounts, target: number): StopReason {
  if (c.min >= target) return "target";
  if (c.avg >= RENDER_SAMPLES.cap) return "cap";
  return null;
}

/* ------------------------------------------------------------------ */
/* Which tracer                                                         */
/* ------------------------------------------------------------------ */

/** What the browser offers, found without loading any tracer code (render/probe.ts). */
export interface RenderEnv {
  /** The live canvas's GPU as WebGL names it, or null if it could not be read. */
  glRenderer: string | null;
  /** WebGPU: a real adapter, none, or only a software (fallback) one. */
  webgpu: "ok" | "none" | "software";
  /** WebGL 2 with floating-point render targets, which the WebGL tracer accumulates into. */
  webglFloat: boolean;
}

const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
export const isSoftwareGL = (renderer: string | null) => !!renderer && SOFTWARE_GL.test(renderer);

export type Availability = { ok: true; order: TracerKind[] } | { ok: false; reason: string };

/**
 * WebGPU first, the WebGL tracer where WebGPU is missing. Both are real path traces. Refused only
 * on software rendering, or when neither can start; the reason is one plain sentence. There is no
 * other fallback: nothing else is ever shown as a Render.
 */
export function chooseTracer(env: RenderEnv): Availability {
  if (isSoftwareGL(env.glRenderer)) {
    return { ok: false, reason: `Render is not available: this browser is drawing with software rendering (${env.glRenderer}), not a graphics card. A path trace on it would take hours and its picture could not be trusted.` };
  }
  const order: TracerKind[] = [];
  if (env.webgpu === "ok") order.push("webgpu");
  if (env.webglFloat) order.push("webgl");
  if (order.length) return { ok: true, order };
  const why = [
    env.webgpu === "software" ? "WebGPU is only offered in software here" : "this browser has no WebGPU",
    "its WebGL cannot draw into floating-point pictures, which the WebGL path tracer needs",
  ];
  return { ok: false, reason: `Render is not available: neither path tracer can start. ${why[0][0].toUpperCase()}${why[0].slice(1)}, and ${why[1]}.` };
}

/* ------------------------------------------------------------------ */
/* What a finished Render is called                                    */
/* ------------------------------------------------------------------ */

/** What a kept Render records about how it was made. */
export interface RenderInfo {
  tracer: TracerKind;
  /** Samples in the least-sampled pixel when it ended. */
  samples: number;
  /** The samples it was aiming for. */
  target: number;
  /** Ended early: by the Stop button, or by the cap. */
  stopped: boolean;
}

/** "128 samples per pixel" or "stopped at 41 of 128 samples per pixel", for the label line. */
export const samplesText = (r: Pick<RenderInfo, "samples" | "target" | "stopped">) =>
  r.stopped && r.samples < r.target ? `stopped at ${r.samples} of ${r.target} samples per pixel` : `${r.samples} samples per pixel`;

/** The whole label line: what it is, which tracer made it, and how far it got. */
export const renderCaption = (r: RenderInfo) => `${RENDER_LABEL} · ${TRACER_NAME[r.tracer]} · ${samplesText(r)}`;

/**
 * A Render's file name says what it is: never mistaken for a capture of the live view.
 * For example `render-path-traced-set-only-bottle-4x5-128spp-webgpu.png`.
 */
export function renderFileName(product: string, aspect: string, r: RenderInfo): string {
  const safe = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "product";
  return `render-path-traced-set-only-${safe(product)}-${aspect.replace(":", "x")}-${r.samples}spp-${r.tracer}${r.stopped && r.samples < r.target ? "-stopped" : ""}.png`;
}
