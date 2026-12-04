/**
 * "Clear data on this device": removes everything the studio and the video editor keep in this browser. Nothing is ever
 * sent anywhere (RULES 2), so this is the whole of the user's data and it cannot be brought back.
 *
 * What is kept, and where:
 *  - settings, the saved setup, the mood choice, progress and hints: `localStorage` / `sessionStorage` keys that start
 *    with one of `OWN_PREFIXES` (never another site's, never keys that only look similar);
 *  - products the user brought (pictures, models) and the Journal: the IndexedDB database `DB_NAME`;
 *  - the editor's clips, songs, pictures: the origin-private folder `studio-edit` (OPFS);
 *  - the Relief depth model, if the user downloaded it: one Cache Storage cache.
 * It reports what it could not remove, by name, and never claims more than it did.
 */
import { DB_NAME } from "./products/localStore";
import { clearDepthCache } from "./relief/assets";

/** A key belongs to the studio when it starts with one of these. */
export const OWN_PREFIXES = ["three-lab.studio.", "studio.hint.", "studio-edit-v1"] as const;
export const isOwnKey = (key: string): boolean => OWN_PREFIXES.some((p) => key.startsWith(p));

/** What the confirmation lists, in the user's words. One list, so the dialog and the code say the same thing. */
export const CLEARED_THINGS = [
  "Your saved setup, your mood choice, your settings and your progress",
  "Pictures and 3D models you brought, and your Journal",
  "The video editor's clips, songs, pictures and its saved project",
  "The depth model, if you downloaded it for Relief",
] as const;

export interface ClearReport {
  /** Parts that were emptied. */
  cleared: string[];
  /** Parts the browser would not let go of (named, so the message can say so). */
  failed: string[];
}

function clearKeys(s: Storage | null): void {
  if (!s) return;
  const keys: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k !== null && isOwnKey(k)) keys.push(k);
  }
  for (const k of keys) s.removeItem(k);
}

function deleteDb(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    // an open connection (this page's own) holds the delete until the page reloads, which the caller does next
    req.onblocked = () => resolve();
  });
}

/** Remove everything the studio keeps in this browser. Call `location.reload()` afterwards: running state still holds the old data. */
export async function clearDeviceData(): Promise<ClearReport> {
  const cleared: string[] = [];
  const failed: string[] = [];
  const part = async (name: string, run: () => Promise<void> | void) => {
    try {
      await run();
      cleared.push(name);
    } catch {
      failed.push(name);
    }
  };
  await part("settings and saved setup", () => {
    clearKeys(typeof localStorage === "undefined" ? null : localStorage);
    clearKeys(typeof sessionStorage === "undefined" ? null : sessionStorage);
  });
  await part("brought products and the Journal", async () => {
    if (typeof indexedDB !== "undefined") await deleteDb(DB_NAME);
  });
  await part("editor clips, songs and pictures", async () => {
    if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return;
    const root = await navigator.storage.getDirectory();
    try {
      await root.removeEntry("studio-edit", { recursive: true });
    } catch (e) {
      if ((e as DOMException).name !== "NotFoundError") throw e;
    }
  });
  await part("the depth model", async () => {
    await clearDepthCache();
  });
  return { cleared, failed };
}
