/**
 * The project file (PRD-008, ADR-015 §4): one file holding an edit and every recording and song it
 * uses, so a project survives this browser forgetting its storage and can move to another computer.
 * It never leaves the computer unless the user moves it.
 *
 *   "STUDIO-EDIT\n" (12 bytes) · version (u32, little-endian) · JSON length (u32) · the project JSON ·
 *   each media file's bytes, in the order of the project's media keys, sorted
 *
 * Reading it is strict (RULES 28): the header, the sizes before anything is read, the project
 * through `validateProject`, the file's length to the byte, and every media file's SHA-256 against
 * its key. Media is sliced from the file (a `Blob`), not read into memory, until it is hashed.
 * Works in browsers and in Node (tests).
 */
import { validateProject, type EditProject } from "./project";

export const PROJECT_MAGIC = "STUDIO-EDIT\n";
export const PROJECT_VERSION = 1;
export const PROJECT_EXTENSION = ".studioedit";
const HEADER = PROJECT_MAGIC.length + 8;
/** The largest project file read, bytes. */
export const PROJECT_FILE_LIMIT = 2_000_000_000;
const JSON_LIMIT = 1_000_000;

/** The SHA-256 of a blob, in lowercase hex: a media file's key. */
export async function sha256Hex(blob: Blob): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

const mediaOrder = (p: EditProject) => Object.keys(p.media).sort();

/** Write a project and its media into one file. `media(key)` gives each file; its size must match the project's record. */
export async function writeProjectFile(p: EditProject, media: (key: string) => Promise<Blob | null>): Promise<Blob> {
  const json = new TextEncoder().encode(JSON.stringify(p));
  if (json.byteLength > JSON_LIMIT) throw new Error("The project is too large to save.");
  const head = new Uint8Array(HEADER);
  head.set(new TextEncoder().encode(PROJECT_MAGIC), 0);
  const view = new DataView(head.buffer);
  view.setUint32(PROJECT_MAGIC.length, PROJECT_VERSION, true);
  view.setUint32(PROJECT_MAGIC.length + 4, json.byteLength, true);
  const parts: BlobPart[] = [head, json];
  for (const key of mediaOrder(p)) {
    const b = await media(key);
    if (!b) throw new Error(`"${p.media[key].name}" is no longer on this computer, so the project cannot be saved whole.`);
    if (b.size !== p.media[key].bytes) throw new Error(`"${p.media[key].name}" is not the file the project recorded.`);
    parts.push(b);
  }
  return new Blob(parts, { type: "application/octet-stream" });
}

/** Read a project file. Throws with a reason the dialog can show. */
export async function readProjectFile(file: Blob): Promise<{ project: EditProject; media: Map<string, Blob> }> {
  if (file.size < HEADER || file.size > PROJECT_FILE_LIMIT) throw new Error("This is not a studio project file (wrong size).");
  const head = new Uint8Array(await file.slice(0, HEADER).arrayBuffer());
  if (new TextDecoder().decode(head.subarray(0, PROJECT_MAGIC.length)) !== PROJECT_MAGIC) throw new Error("This is not a studio project file.");
  const view = new DataView(head.buffer);
  if (view.getUint32(PROJECT_MAGIC.length, true) !== PROJECT_VERSION) throw new Error("This project file was made by another version of the studio.");
  const jsonLen = view.getUint32(PROJECT_MAGIC.length + 4, true);
  if (jsonLen < 2 || jsonLen > JSON_LIMIT || HEADER + jsonLen > file.size) throw new Error("This project file is damaged (its description is the wrong size).");
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await file.slice(HEADER, HEADER + jsonLen).arrayBuffer()));
  } catch {
    throw new Error("This project file is damaged (its description cannot be read).");
  }
  let project: EditProject;
  try {
    project = validateProject(raw);
  } catch (e) {
    throw new Error(`This project file cannot be opened: ${e instanceof Error ? e.message : String(e)}.`);
  }
  const keys = mediaOrder(project);
  const expected = HEADER + jsonLen + keys.reduce((s, k) => s + project.media[k].bytes, 0);
  if (expected !== file.size) throw new Error("This project file is damaged (it is not the length it says).");
  const media = new Map<string, Blob>();
  let at = HEADER + jsonLen;
  for (const key of keys) {
    const b = file.slice(at, at + project.media[key].bytes, project.media[key].kind === "video" ? "video/mp4" : "application/octet-stream");
    at += project.media[key].bytes;
    if ((await sha256Hex(b)) !== key) throw new Error(`This project file is damaged ("${project.media[key].name}" does not match its record).`);
    media.set(key, b);
  }
  return { project, media };
}
