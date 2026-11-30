/**
 * Getting Relief's files onto this device (Phase 8a): the depth model and its runtime, about
 * 79.6 MB the first time. Only ever from the studio's own origin; every file is checked against
 * its pinned SHA-256 (files.json) before it is used, each time it is used; once checked it is
 * kept in the browser's cache, so the next use needs no download. Nothing here is sent anywhere.
 */
import { DEPTH_BASE_URL, DEPTH_FILES, DEPTH_TOTAL_BYTES, type DepthFile } from "./files";

const CACHE = "studio-depth-v1";
export class DepthError extends Error {
  constructor(
    readonly kind: "missing" | "checksum" | "network" | "unsupported" | "cancelled" | "failed",
    message: string,
  ) {
    super(message);
  }
}

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
export async function sha256(buf: ArrayBuffer | Uint8Array): Promise<string> {
  const view = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return hex(await crypto.subtle.digest("SHA-256", view as BufferSource));
}
const urlOf = (f: DepthFile) => `${DEPTH_BASE_URL}${f.name}`;

export const depthDownloadMB = () => DEPTH_TOTAL_BYTES / 1e6;

/** True when every file is already on this device (so no download is needed). */
export async function depthAssetsCached(): Promise<boolean> {
  try {
    if (typeof caches === "undefined") return false;
    const c = await caches.open(CACHE);
    for (const f of DEPTH_FILES) if (!(await c.match(urlOf(f)))) return false;
    return true;
  } catch {
    return false;
  }
}

/** Remove the downloaded files from this device. */
export async function clearDepthCache(): Promise<boolean> {
  try {
    return typeof caches !== "undefined" && (await caches.delete(CACHE));
  } catch {
    return false;
  }
}

async function download(f: DepthFile, signal: AbortSignal, onBytes: (n: number) => void): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetch(urlOf(f), { signal, cache: "no-store", credentials: "omit" });
  } catch {
    if (signal.aborted) throw new DepthError("cancelled", "Cancelled.");
    throw new DepthError("network", `Could not download ${f.name}. Check the connection and try again.`);
  }
  if (res.status === 404) throw new DepthError("missing", "The depth files are not installed on this server. Run `npm run fetch:depth` where the studio is served.");
  if (!res.ok || !res.body) throw new DepthError("network", `Could not download ${f.name} (HTTP ${res.status}).`);
  const out = new Uint8Array(f.bytes);
  let got = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (got + value.length > f.bytes) throw new DepthError("checksum", `${f.name} is larger than it should be, so it was not used.`);
      out.set(value, got);
      got += value.length;
      onBytes(value.length);
    }
  } catch (e) {
    if (e instanceof DepthError) throw e;
    if (signal.aborted) throw new DepthError("cancelled", "Cancelled.");
    throw new DepthError("network", `The download of ${f.name} was interrupted.`);
  }
  if (got !== f.bytes) throw new DepthError("checksum", `${f.name} is ${got} bytes; it should be ${f.bytes}. It was not used.`);
  return out;
}

export interface Fetched {
  model: ArrayBuffer;
  ort: ArrayBuffer;
  loader: ArrayBuffer;
  wasm: ArrayBuffer;
  /** Bytes that came over the network this time (0 when everything was already on the device). */
  downloaded: number;
  downloadMs: number;
  verifyMs: number;
}

/**
 * Get all four files, checked. `onProgress` gets the bytes received so far and the total.
 * Throws a DepthError; a file whose checksum does not match is never used, and is not kept.
 */
export async function loadDepthAssets(signal: AbortSignal, onProgress: (done: number, total: number) => void): Promise<Fetched> {
  if (typeof crypto === "undefined" || !crypto.subtle) throw new DepthError("unsupported", "This browser cannot check the files (it needs a secure page).");
  let cache: Cache | null = null;
  try {
    cache = typeof caches !== "undefined" ? await caches.open(CACHE) : null;
  } catch {
    cache = null;
  }
  let received = 0, downloaded = 0, downloadMs = 0, verifyMs = 0;
  const bytes: Record<string, ArrayBuffer> = {};
  for (const f of DEPTH_FILES) {
    let buf: Uint8Array | null = null;
    const hit = cache ? await cache.match(urlOf(f)).catch(() => undefined) : undefined;
    if (hit) {
      const cached = new Uint8Array(await hit.arrayBuffer());
      const t = performance.now();
      const ok = cached.length === f.bytes && (await sha256(cached)) === f.sha256;
      verifyMs += performance.now() - t;
      if (ok) {
        buf = cached;
        received += f.bytes;
        onProgress(received, DEPTH_TOTAL_BYTES);
      } else await cache!.delete(urlOf(f)).catch(() => undefined);
    }
    if (!buf) {
      const t = performance.now();
      buf = await download(f, signal, (n) => {
        received += n;
        onProgress(received, DEPTH_TOTAL_BYTES);
      });
      downloadMs += performance.now() - t;
      downloaded += f.bytes;
      const v = performance.now();
      const got = await sha256(buf);
      verifyMs += performance.now() - v;
      if (got !== f.sha256) throw new DepthError("checksum", `${f.name} does not match its expected checksum, so it was not used.`);
      if (cache) await cache.put(urlOf(f), new Response(buf as BufferSource, { headers: { "content-type": "application/octet-stream" } })).catch(() => undefined);
    }
    if (signal.aborted) throw new DepthError("cancelled", "Cancelled.");
    bytes[f.role] = buf.buffer as ArrayBuffer; // each buffer is exactly its file's size, so no copy is needed
  }
  return { model: bytes.model, ort: bytes.ort, loader: bytes.loader, wasm: bytes.wasm, downloaded, downloadMs, verifyMs };
}
