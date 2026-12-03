/**
 * Where the editor keeps things between visits (ADR-015 §4), on this computer only:
 *
 * - **Media** (recordings and songs) in the browser's private file storage (OPFS), one file per
 *   media, named by the SHA-256 of its bytes, so the same recording is kept once. Where the browser
 *   has no OPFS, they are kept in memory for the visit, and the dialog says so.
 * - **The project** (the edit's JSON) in `localStorage`, validated when it is read back (RULES 28).
 *
 * The browser may clear its storage (Safari after weeks without a visit, any browser when the disk
 * is full), so the dialog also offers a project file (`container.ts`).
 */
import { sha256Hex } from "./container";
import { applyEdit, validateProject, type EditHistory, type EditProject } from "./project";

const KEY = /^[0-9a-f]{64}$/;
export const PROJECT_STORAGE_KEY = "studio-edit-v1";

export interface MediaStore {
  /** Whether what is put here survives a reload (OPFS) or only this visit (memory). */
  readonly lasting: boolean;
  /** Keep a file; returns its key (the SHA-256 of its bytes). */
  put(blob: Blob): Promise<string>;
  get(key: string): Promise<Blob | null>;
  keys(): Promise<string[]>;
  remove(key: string): Promise<void>;
}

class OpfsStore implements MediaStore {
  readonly lasting = true;
  constructor(private dir: FileSystemDirectoryHandle) {}
  async put(blob: Blob) {
    const key = await sha256Hex(blob);
    if (await this.get(key)) return key;
    const h = await this.dir.getFileHandle(key, { create: true });
    const w = await h.createWritable();
    try {
      await w.write(blob);
      await w.close();
    } catch (e) {
      await w.abort().catch(() => {});
      await this.remove(key);
      throw e;
    }
    return key;
  }
  async get(key: string) {
    if (!KEY.test(key)) return null;
    try {
      return await (await this.dir.getFileHandle(key)).getFile();
    } catch {
      return null;
    }
  }
  async keys() {
    const out: string[] = [];
    for await (const name of (this.dir as unknown as { keys(): AsyncIterable<string> }).keys()) if (KEY.test(name)) out.push(name);
    return out;
  }
  async remove(key: string) {
    if (!KEY.test(key)) return;
    await this.dir.removeEntry(key).catch(() => {});
  }
}

class MemoryStore implements MediaStore {
  readonly lasting = false;
  private files = new Map<string, Blob>();
  async put(blob: Blob) {
    const key = await sha256Hex(blob);
    this.files.set(key, blob);
    return key;
  }
  async get(key: string) {
    return this.files.get(key) ?? null;
  }
  async keys() {
    return [...this.files.keys()];
  }
  async remove(key: string) {
    this.files.delete(key);
  }
}

let opened: Promise<MediaStore> | null = null;
/** The editor's media store: OPFS where the browser has it, otherwise memory. Asks once for lasting storage. */
export function openStore(): Promise<MediaStore> {
  opened ??= (async () => {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await (await root.getDirectoryHandle("studio-edit", { create: true })).getDirectoryHandle("media", { create: true });
      // ask the browser not to clear it under pressure; it may say no, which is fine
      void navigator.storage.persist?.().catch(() => false);
      return new OpfsStore(dir);
    } catch {
      return new MemoryStore();
    }
  })();
  return opened;
}

/** Every media key a history can still need: undo can bring back a clip that was deleted. */
export function keysInUse(h: EditHistory): Set<string> {
  const used = new Set<string>();
  for (const p of [...h.past, h.present, ...h.future]) for (const k of Object.keys(p.media)) used.add(k);
  return used;
}

/** Remove stored media nothing in the history uses (nor `keep`: what is on the clipboard). */
export async function collect(store: MediaStore, h: EditHistory, keep: readonly string[] = []): Promise<number> {
  const used = keysInUse(h);
  for (const k of keep) used.add(k);
  let n = 0;
  for (const k of await store.keys()) {
    if (used.has(k)) continue;
    await store.remove(k);
    n++;
  }
  return n;
}

export function saveProject(p: EditProject): void {
  try {
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked: the project file still works */
  }
}

/**
 * The project kept from the last visit, validated; clips and music whose media this browser no
 * longer has are taken out, and named so the dialog can say so. Null when there is none, or when it
 * cannot be read (it is then dropped, never half-used).
 */
export async function loadProject(store: MediaStore): Promise<{ project: EditProject; missing: string[] } | null> {
  let raw: unknown;
  try {
    const s = localStorage.getItem(PROJECT_STORAGE_KEY);
    if (!s) return null;
    raw = JSON.parse(s);
  } catch {
    return null;
  }
  let project: EditProject;
  try {
    project = validateProject(raw);
  } catch {
    localStorage.removeItem(PROJECT_STORAGE_KEY);
    return null;
  }
  const missing: string[] = [];
  for (const [key, info] of Object.entries(project.media)) {
    if (await store.get(key)) continue;
    missing.push(info.name);
    for (const c of project.clips.filter((c) => c.media === key)) project = applyEdit(project, { type: "removeClip", id: c.id });
    if (project.music?.media === key) project = applyEdit(project, { type: "removeMusic" });
    for (const o of project.overlays.filter((o) => o.media === key)) project = applyEdit(project, { type: "removeOverlay", id: o.id });
  }
  return { project, missing };
}
