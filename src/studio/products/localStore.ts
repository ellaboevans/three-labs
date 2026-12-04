/**
 * This device's store (IndexedDB), shared by imported models, picture products and the Studio Journal.
 * Nothing in it ever leaves the device (RULES 2). Every function resolves; none throws, so a
 * browser that blocks storage just has nothing stored.
 *
 * Database `three-lab.studio.products`, version 3:
 * - `imports`  (since Phase 2): key → { name, bytes } (the .glb or .gltf as imported)
 * - `pictures` (since Phase 3): key → { name, original, cutout, savedAt } (PNG blobs)
 * - `journal`  (since Phase 6): key → a Journal entry (`play/journal.ts`)
 * Upgrading only adds missing stores; what is already stored is kept.
 */
export const DB_NAME = "three-lab.studio.products";
const DB_VERSION = 3;
export const STORES = ["imports", "pictures", "journal"] as const;
export type StoreName = (typeof STORES)[number];

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null); // storage is blocked in this browser
    }
  });
}

function request<T>(db: IDBDatabase, store: StoreName, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const req = run(db.transaction(store, mode).objectStore(store));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function storePut(store: StoreName, key: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  const ok = (await request(db, store, "readwrite", (s) => s.put(value, key))) !== null;
  db.close();
  return ok;
}

export async function storeGet<T>(store: StoreName, key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  const v = await request<T | undefined>(db, store, "readonly", (s) => s.get(key));
  db.close();
  return v ?? null;
}

/** Every key and value in a store (at most `limit`). Empty if storage is blocked. */
export async function storeEntries(store: StoreName, limit = 1000): Promise<{ key: string; value: unknown }[]> {
  const db = await openDb();
  if (!db) return [];
  const keys = ((await request(db, store, "readonly", (s) => s.getAllKeys(null, limit))) ?? []) as IDBValidKey[];
  const values = ((await request(db, store, "readonly", (s) => s.getAll(null, limit))) ?? []) as unknown[];
  db.close();
  const out: { key: string; value: unknown }[] = [];
  keys.forEach((k, i) => {
    if (typeof k === "string" && i < values.length) out.push({ key: k, value: values[i] });
  });
  return out;
}

export async function storeDelete(store: StoreName, key: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  const ok = (await request(db, store, "readwrite", (s) => s.delete(key))) !== null;
  db.close();
  return ok;
}

/** Remove everything in the store whose key is not in `keep`. */
export async function storePrune(store: StoreName, keep: string[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const keys = (await request(db, store, "readonly", (s) => s.getAllKeys())) ?? [];
  for (const k of keys) if (typeof k !== "string" || !keep.includes(k)) await request(db, store, "readwrite", (s) => s.delete(k));
  db.close();
}

/** A content key: the first 16 hex digits of the bytes' SHA-256 (or of a simpler hash where that is unavailable). */
export async function contentKey(buf: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  try {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
    return Array.from(d.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < bytes.length; i++) {
      h1 = Math.imul(h1 ^ bytes[i], 0x01000193) >>> 0;
      h2 = Math.imul(h2 + bytes[i], 0x85ebca6b) >>> 0;
    }
    return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
  }
}
