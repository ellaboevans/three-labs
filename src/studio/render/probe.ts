/**
 * Finds out whether a Render can be made here, without loading any tracer code (PHASES "Phase 8b",
 * ADR-011). It asks the browser two things once, when Camera view is first opened: the name of
 * the GPU the live canvas already draws with, and whether WebGPU has a real adapter. Nothing is
 * drawn and no context is created, so the live view pays nothing for it.
 */
import { chooseTracer, type Availability, type RenderEnv } from "./rules";

/** What the live canvas's own WebGL context says about itself (read by the studio, inside the canvas). */
export interface LiveGl {
  renderer: string | null;
  /** WebGL 2 with floating-point render targets. */
  floatTargets: boolean;
}

export async function probeRender(live: LiveGl | null): Promise<Availability> {
  let webgpu: RenderEnv["webgpu"] = "none";
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: (o?: object) => Promise<{ isFallbackAdapter?: boolean } | null> } }).gpu;
    const adapter = await gpu?.requestAdapter({ powerPreference: "high-performance" });
    if (adapter) webgpu = adapter.isFallbackAdapter ? "software" : "ok";
  } catch {
    webgpu = "none"; // asking was refused: the same as having none
  }
  return chooseTracer({ glRenderer: live?.renderer ?? null, webgpu, webglFloat: !!live?.floatTargets });
}
