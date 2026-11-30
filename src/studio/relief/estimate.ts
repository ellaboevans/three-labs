/**
 * Estimate the depth of a picture on this device (Phase 8a). The files are fetched and checked
 * (assets.ts); the model runs in a Web Worker so the page stays responsive, on WebGPU when the
 * browser has it and on single-thread WASM otherwise. The worker is ended afterwards, which
 * frees the model's memory. Cancel ends it at once. Nothing leaves the device.
 */
import type { Raster } from "../products/picture/raster";
import { DepthError, loadDepthAssets } from "./assets";
import { DEPTH_SIZE, packDepth, toModelInput, type DepthMap } from "./depthMap";

export type EstimateStage = "downloading" | "checking" | "preparing" | "estimating";
export interface EstimateResult {
  depth: DepthMap;
  /** Which engine ran it. */
  engine: "webgpu" | "wasm";
  /** Measured on this device, in milliseconds. */
  ms: { download: number; verify: number; load: number; run: number; total: number };
  downloadedBytes: number;
}

/** The picture at the model's size (a square; transparent parts shown as mid-grey), as model input. */
function prepareInput(original: Raster): Float32Array {
  const src = document.createElement("canvas");
  src.width = original.width;
  src.height = original.height;
  src.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(original.data), original.width, original.height), 0, 0);
  const c = document.createElement("canvas");
  c.width = c.height = DEPTH_SIZE;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, DEPTH_SIZE, DEPTH_SIZE);
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, DEPTH_SIZE, DEPTH_SIZE);
  return toModelInput(g.getImageData(0, 0, DEPTH_SIZE, DEPTH_SIZE).data);
}

async function hasWebGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } }).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

export async function estimateDepth(
  original: Raster,
  opts: { signal: AbortSignal; onStage: (s: EstimateStage) => void; onProgress: (done: number, total: number) => void },
): Promise<EstimateResult> {
  const t0 = performance.now();
  opts.onStage("downloading");
  const files = await loadDepthAssets(opts.signal, opts.onProgress);
  opts.onStage("checking");
  const input = prepareInput(original);
  const useGpu = await hasWebGpu();
  const urls: string[] = [];
  const blobUrl = (buf: ArrayBuffer, type: string) => {
    const u = URL.createObjectURL(new Blob([buf], { type }));
    urls.push(u);
    return u;
  };
  const worker = new Worker("/studio/depth-worker.js");
  try {
    return await new Promise<EstimateResult>((resolve, reject) => {
      const abort = () => reject(new DepthError("cancelled", "Cancelled."));
      if (opts.signal.aborted) return abort();
      opts.signal.addEventListener("abort", abort, { once: true });
      worker.onmessage = (e: MessageEvent) => {
        const m = e.data;
        if (m.type === "stage") opts.onStage(m.stage);
        else if (m.type === "error") reject(new DepthError("failed", `The depth model could not run: ${m.error}`));
        else if (m.type === "done") {
          if (!(m.depth instanceof Float32Array) || m.depth.length !== DEPTH_SIZE * DEPTH_SIZE) return reject(new DepthError("failed", "The depth model gave an answer of the wrong size."));
          resolve({
            depth: packDepth(m.depth, DEPTH_SIZE, DEPTH_SIZE),
            engine: m.ep === "webgpu" ? "webgpu" : "wasm",
            ms: { download: files.downloadMs, verify: files.verifyMs, load: m.createMs, run: m.runMs, total: performance.now() - t0 },
            downloadedBytes: files.downloaded,
          });
        }
      };
      worker.onerror = () => reject(new DepthError("failed", "The depth worker stopped unexpectedly."));
      worker.postMessage(
        { type: "estimate", ortUrl: blobUrl(files.ort, "text/javascript"), loaderUrl: blobUrl(files.loader, "text/javascript"), wasmUrl: blobUrl(files.wasm, "application/wasm"), model: files.model, input, size: DEPTH_SIZE, useGpu },
        [files.model, input.buffer],
      );
    });
  } finally {
    worker.terminate();
    urls.forEach((u) => URL.revokeObjectURL(u));
  }
}
