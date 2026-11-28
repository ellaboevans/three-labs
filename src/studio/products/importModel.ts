/**
 * Local-only import of a .glb or .gltf (PRD-005 R8/R9, ADR-006 §8/§9).
 *
 * A file goes: size check → read into memory → `inspectGlb` (pure validation) → the three.js
 * loader, with every outside address blocked → measured, cleaned and normalised → stored in this
 * device's IndexedDB. Nothing is sent anywhere: there is no upload path in this file or any other.
 */
import { Box3, Group, LoadingManager, Vector3, type Material, type Mesh, type Object3D, type Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { fitImport, PRODUCT_LIMITS, type ImportRef } from "./catalog";
import { IMPORT_LIMITS, inspectGlb } from "./glbValidate";

export interface LoadedModel {
  /** The model, pivot at the centre of its base, in its own units (glTF metres). */
  object: Group;
  /** Its height in those units. */
  height: number;
  /** Widest horizontal extent divided by height. */
  aspect: number;
  triangles: number;
  notes: string[];
}
export type LoadResult = { ok: true; model: LoadedModel } | { ok: false; error: string };

const PARSE_TIMEOUT_MS = 20_000;
const TEXTURE_SLOTS = [
  "map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "alphaMap", "bumpMap",
  "clearcoatMap", "clearcoatNormalMap", "clearcoatRoughnessMap", "transmissionMap", "thicknessMap",
  "sheenColorMap", "sheenRoughnessMap", "specularColorMap", "specularIntensityMap", "iridescenceMap",
] as const;

const materialsOf = (m: Mesh): Material[] => (Array.isArray(m.material) ? m.material : [m.material]);

/** Reduce any texture larger than the cap. Returns how many were reduced. */
function capTextures(root: Object3D, cap: number): number {
  const seen = new Set<Texture>();
  let reduced = 0;
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    for (const mat of materialsOf(mesh)) {
      for (const slot of TEXTURE_SLOTS) {
        const t = (mat as unknown as Record<string, Texture | null | undefined>)[slot];
        if (!t || seen.has(t)) continue;
        seen.add(t);
        const img = t.image as (CanvasImageSource & { width: number; height: number; close?: () => void }) | undefined;
        if (!img || !(img.width > cap || img.height > cap)) continue;
        const k = cap / Math.max(img.width, img.height);
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        img.close?.();
        t.image = c;
        t.needsUpdate = true;
        reduced++;
      }
    }
  });
  return reduced;
}

export function disposeModel(m: LoadedModel) {
  const textures = new Set<Texture>();
  m.object.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const mat of materialsOf(mesh)) {
      for (const slot of TEXTURE_SLOTS) {
        const t = (mat as unknown as Record<string, Texture | null | undefined>)[slot];
        if (t) textures.add(t);
      }
      mat.dispose();
    }
  });
  textures.forEach((t) => t.dispose());
}

/** Validate, then parse. Never throws; never touches the network. */
export async function loadModel(buf: ArrayBuffer, fileName: string): Promise<LoadResult> {
  const report = inspectGlb(buf, fileName);
  if (!report.ok) return report;

  // Defence in depth: the validator has already refused files that point outside themselves.
  // If the loader still asks for anything that is not embedded data, it gets nothing.
  let blocked = 0;
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    if (/^(data:|blob:)/i.test(url)) return url;
    blocked++;
    return "data:application/octet-stream;base64,";
  });
  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);

  let scene: Group;
  try {
    const gltf = await new Promise<{ scene: Group; scenes: Group[] }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), PARSE_TIMEOUT_MS);
      loader.parse(
        buf,
        "",
        (g) => {
          clearTimeout(timer);
          resolve(g as unknown as { scene: Group; scenes: Group[] });
        },
        (e) => {
          clearTimeout(timer);
          reject(e instanceof Error ? e : new Error("parse"));
        },
      );
    });
    scene = gltf.scene ?? gltf.scenes?.[0];
  } catch (e) {
    const timedOut = e instanceof Error && e.message === "timeout";
    return { ok: false, error: timedOut ? "The model took too long to open and was stopped." : "The file is damaged: the model inside it could not be opened." };
  }
  if (blocked > 0) return { ok: false, error: "The model points to files outside itself, which are not loaded. Export it as a single .glb file." };
  if (!scene) return { ok: false, error: "The file has no scene in it to show." };

  // cameras and lights in the file are not ours to keep
  const drop: Object3D[] = [];
  let triangles = 0;
  scene.traverse((o) => {
    const any = o as Object3D & { isCamera?: boolean; isLight?: boolean };
    if (any.isCamera || any.isLight) drop.push(o);
    const mesh = o as Mesh & { isInstancedMesh?: boolean; count?: number };
    if (mesh.isMesh) {
      const g = mesh.geometry;
      const n = g.index ? g.index.count : (g.getAttribute("position")?.count ?? 0);
      triangles += Math.floor(n / 3) * (mesh.isInstancedMesh ? (mesh.count ?? 1) : 1);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
    }
  });
  drop.forEach((o) => o.removeFromParent());
  if (triangles > IMPORT_LIMITS.maxTriangles) {
    return { ok: false, error: `The model has ${triangles.toLocaleString("en-GB")} triangles once opened. The limit is ${IMPORT_LIMITS.maxTriangles.toLocaleString("en-GB")}.` };
  }

  // scale sanity: it must have a real, finite size
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene);
  const size = box.getSize(new Vector3());
  const finite = [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].every(Number.isFinite);
  const widest = Math.max(size.x, size.z);
  if (box.isEmpty() || !finite || !(size.y > 1e-9) || !(widest > 1e-9)) {
    return { ok: false, error: "The model has no measurable size (it is empty, flat to nothing, or its sizes are not numbers)." };
  }

  const notes = [...report.notes];
  if (capTextures(scene, IMPORT_LIMITS.textureSize) > 0 && !notes.some((n) => n.startsWith("Textures larger"))) {
    notes.push(`Textures larger than ${IMPORT_LIMITS.textureSize} pixels were reduced to ${IMPORT_LIMITS.textureSize}.`);
  }

  // pivot at the centre of the base
  const object = new Group();
  scene.position.x -= (box.min.x + box.max.x) / 2;
  scene.position.y -= box.min.y;
  scene.position.z -= (box.min.z + box.max.z) / 2;
  object.add(scene);
  const [lo, hi] = PRODUCT_LIMITS.import.aspect;
  return { ok: true, model: { object, height: size.y, aspect: Math.min(hi, Math.max(lo, widest / size.y)), triangles, notes } };
}

/* ------------------------------------------------------------------ */
/* This device's product store (IndexedDB)                             */
/* ------------------------------------------------------------------ */

const DB_NAME = "three-lab.studio.products";
const STORE = "imports";

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null); // storage is blocked in this browser
    }
  });
}
function request<T>(db: IDBDatabase, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

interface StoredImport {
  name: string;
  bytes: ArrayBuffer;
}

async function storeImport(key: string, value: StoredImport): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  const ok = (await request(db, "readwrite", (s) => s.put(value, key))) !== null;
  db.close();
  return ok;
}
async function readImport(key: string): Promise<StoredImport | null> {
  const db = await openDb();
  if (!db) return null;
  const v = await request<StoredImport | undefined>(db, "readonly", (s) => s.get(key));
  db.close();
  return v && v.bytes instanceof ArrayBuffer && typeof v.name === "string" ? v : null;
}
/** Remove stored imports the current setup no longer refers to. */
export async function pruneImports(keep: string[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const keys = (await request(db, "readonly", (s) => s.getAllKeys())) ?? [];
  for (const k of keys) if (typeof k !== "string" || !keep.includes(k)) await request(db, "readwrite", (s) => s.delete(k));
  db.close();
}

/** A content key for the file: the first 16 hex digits of its SHA-256 (or of a simpler hash where that is unavailable). */
async function contentKey(buf: ArrayBuffer): Promise<string> {
  try {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
    return Array.from(d.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    const b = new Uint8Array(buf);
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < b.length; i++) {
      h1 = Math.imul(h1 ^ b[i], 0x01000193) >>> 0;
      h2 = Math.imul(h2 + b[i], 0x85ebca6b) >>> 0;
    }
    return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
  }
}

/* ------------------------------------------------------------------ */
/* Models open in this session                                         */
/* ------------------------------------------------------------------ */

export type ModelEntry =
  | { status: "loading" }
  | { status: "ready"; model: LoadedModel }
  /** Not on this device any more (storage cleared), or stored data no longer passes validation. */
  | { status: "missing"; error: string };

const entries = new Map<string, ModelEntry>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
export const subscribeModels = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const modelEntry = (key: string | null): ModelEntry | null => (key ? (entries.get(key) ?? null) : null);

/** Make sure the model for a stored import is open, reading it back from this device if needed. */
export function ensureModel(ref: ImportRef) {
  if (entries.has(ref.key)) return;
  entries.set(ref.key, { status: "loading" });
  emit();
  void (async () => {
    const stored = await readImport(ref.key);
    if (!stored) {
      entries.set(ref.key, { status: "missing", error: `"${ref.name}" is no longer stored on this device. Import it again to use it.` });
    } else {
      // stored data is untrusted too: it goes through the same checks as a fresh file
      const r = await loadModel(stored.bytes, stored.name);
      entries.set(ref.key, r.ok ? { status: "ready", model: r.model } : { status: "missing", error: `"${ref.name}" could not be opened again. ${r.error}` });
    }
    emit();
  })();
}

export type ImportOutcome = { ok: true; ref: ImportRef; notes: string[] } | { ok: false; error: string };
const pause = () => new Promise<void>((r) => setTimeout(r, 0));
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

/** The whole import, from a file the user picked or dropped. Never throws. */
export async function importFile(file: File): Promise<ImportOutcome> {
  try {
    const name = file.name.replace(/[\u0000-\u001f]/g, "").slice(0, PRODUCT_LIMITS.import.nameLength) || "model";
    if (/\.(png|jpe?g|webp|gif)$/i.test(name)) {
      return { ok: false, error: "That is a picture. Turning pictures into products is not built yet; this version takes 3D models (.glb or .gltf)." };
    }
    if (!/\.(glb|gltf)$/i.test(name)) return { ok: false, error: "Choose a .glb or .gltf file." };
    // refused on its size alone, before a single byte is read
    if (file.size > IMPORT_LIMITS.maxBytes) return { ok: false, error: `The file is ${mb(file.size)}. The limit is ${mb(IMPORT_LIMITS.maxBytes)}.` };
    if (file.size === 0) return { ok: false, error: "The file is empty." };
    const buf = await file.arrayBuffer();
    await pause(); // let the page draw before the checks
    const r = await loadModel(buf, name);
    if (!r.ok) return r;
    const { model } = r;
    const fit = fitImport(model.height, model.aspect);
    const notes = [...model.notes];
    const real = model.height * 100;
    const says = real >= 100 ? `${(real / 100).toFixed(2)} m` : `${real.toFixed(real < 1 ? 2 : 1)} cm`;
    if (fit.fitted === "shrunk") notes.unshift(`The file says the model is ${says} tall, too large for the tabletop set, so it is shown ${fit.heightCm} cm tall. Change its height below.`);
    if (fit.fitted === "enlarged") notes.unshift(`The file says the model is ${says} tall, too small to see, so it is shown ${fit.heightCm} cm tall. Change its height below.`);
    const key = await contentKey(buf);
    const stored = await storeImport(key, { name, bytes: buf });
    if (!stored) notes.push("It could not be stored on this device, so it will be gone when the page is reloaded.");
    const old = entries.get(key);
    if (old?.status === "ready" && old.model !== model) disposeModel(old.model);
    entries.set(key, { status: "ready", model });
    emit();
    return { ok: true, ref: { key, name, heightCm: fit.heightCm, aspect: model.aspect }, notes };
  } catch {
    return { ok: false, error: "The file could not be opened." };
  }
}
