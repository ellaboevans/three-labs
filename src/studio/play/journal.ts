/**
 * The Studio Journal (PRD-003 "Tone", DoD "stores shots locally and exports them as PNG"; ADR-010).
 *
 * Shots the player chose to keep: the captured PNG, a small preview, the exact setup (the scene
 * document) and, for a brief, its review. Stored in this device's IndexedDB, never sent anywhere
 * (RULES 2). Everything read back is checked first (RULES 28): the record's shape, the setup through
 * the document's own validation, and each picture's size and file signature before it is shown.
 */
import { validateDoc, type StudioDoc } from "../doc";
import { sniff } from "../products/picture/files";
import { storeDelete, storeEntries, storePut } from "../products/localStore";
import { RENDER_SAMPLES, type RenderInfo } from "../render/rules";
import { METRIC_KEYS, type MetricKey, type Review } from "./analyse";

export const JOURNAL_LIMITS = {
  /** Shots kept at once. A full Journal asks the player to delete one; it never deletes on its own. */
  entries: 48,
  pngBytes: 24 * 1024 * 1024,
  thumbBytes: 512 * 1024,
  /** The preview's long side, pixels. */
  thumbSize: 320,
  textLength: 300,
} as const;

/** What the Journal keeps of a review: enough to show it again, not the measurements. */
export interface JournalScore {
  briefId: string;
  briefTitle: string;
  overall: number;
  stars: number;
  metrics: { key: MetricKey; label: string; score: number; headline: string }[];
}

export interface JournalEntry {
  id: string;
  /** ISO time it was saved. */
  savedAt: string;
  width: number;
  height: number;
  png: Blob;
  thumb: Blob;
  doc: StudioDoc;
  /** Null for a sandbox shot: it was never scored. */
  score: JournalScore | null;
  /**
   * Set when the picture is a path-traced Render (PHASES "Phase 8b"), not a capture of the live
   * view: which tracer made it and how far it got. A Render is never scored, so `score` is null.
   */
  render: RenderInfo | null;
}

const ID = /^[0-9a-f]{16}$/;
const text = (v: unknown, max: number = JOURNAL_LIMITS.textLength) => typeof v === "string" && v.length > 0 && v.length <= max;
const int = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

export function scoreFromReview(briefId: string, briefTitle: string, r: Review): JournalScore {
  return {
    briefId,
    briefTitle,
    overall: r.overall,
    stars: r.stars,
    metrics: r.metrics.filter((m) => m.weight > 0).map((m) => ({ key: m.key, label: m.label, score: m.score, headline: m.reasons[0].slice(0, JOURNAL_LIMITS.textLength) })),
  };
}

function validScore(v: unknown): JournalScore | null | undefined {
  if (v === null) return null;
  if (v === undefined || typeof v !== "object" || Array.isArray(v)) return undefined;
  const s = v as Record<string, unknown>;
  if (!(typeof s.briefId === "string" && /^[a-z0-9-]{2,40}$/.test(s.briefId)) || !text(s.briefTitle, 60) || !int(s.overall, 0, 100) || !int(s.stars, 1, 5) || !Array.isArray(s.metrics) || s.metrics.length > 12) return undefined;
  const metrics: JournalScore["metrics"] = [];
  for (const m of s.metrics) {
    if (m === null || typeof m !== "object") return undefined;
    const x = m as Record<string, unknown>;
    if (!(METRIC_KEYS as readonly string[]).includes(x.key as string) || !text(x.label, 40) || !int(x.score, 0, 100) || !text(x.headline)) return undefined;
    metrics.push({ key: x.key as MetricKey, label: x.label as string, score: x.score as number, headline: x.headline as string });
  }
  return { briefId: s.briefId as string, briefTitle: s.briefTitle as string, overall: s.overall as number, stars: s.stars as number, metrics };
}

/** A stored Render note, checked. Null: not a Render (records from before Phase 8b have none). Undefined: wrong. */
function validRender(v: unknown): RenderInfo | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== "object" || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  if (r.tracer !== "webgpu" && r.tracer !== "webgl") return undefined;
  if (!int(r.samples, 0, RENDER_SAMPLES.cap) || !int(r.target, 1, RENDER_SAMPLES.cap) || typeof r.stopped !== "boolean") return undefined;
  return { tracer: r.tracer, samples: r.samples as number, target: r.target as number, stopped: r.stopped };
}

/**
 * A stored record, checked. Null if anything about it is wrong; the pictures' contents are checked
 * separately (`checkPictures`), since reading a Blob is asynchronous.
 */
export function validateEntry(key: unknown, raw: unknown): JournalEntry | null {
  if (typeof key !== "string" || !ID.test(key) || raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || typeof r.savedAt !== "string" || r.savedAt.length > 40 || Number.isNaN(Date.parse(r.savedAt))) return null;
  if (!int(r.width, 16, 8192) || !int(r.height, 16, 8192)) return null;
  if (!(r.png instanceof Blob) || r.png.size === 0 || r.png.size > JOURNAL_LIMITS.pngBytes) return null;
  if (!(r.thumb instanceof Blob) || r.thumb.size === 0 || r.thumb.size > JOURNAL_LIMITS.thumbBytes) return null;
  if (typeof r.doc !== "string" || r.doc.length > 32 * 1024) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(r.doc);
  } catch {
    return null;
  }
  const d = validateDoc(parsed);
  if (!d.ok) return null;
  const score = validScore(r.score);
  if (score === undefined) return null;
  const render = validRender(r.render);
  // a Render is never scored: a record claiming both is not one this studio wrote
  if (render === undefined || (render && score)) return null;
  return { id: key, savedAt: r.savedAt, width: r.width as number, height: r.height as number, png: r.png, thumb: r.thumb, doc: d.doc, score, render };
}

/** The stored form: the setup as JSON text, so the record holds only plain values and Blobs. */
export const toRecord = (e: JournalEntry) => ({ v: 1, savedAt: e.savedAt, width: e.width, height: e.height, png: e.png, thumb: e.thumb, doc: JSON.stringify(e.doc), score: e.score, render: e.render });

/** The pictures really are a PNG and a PNG or JPEG preview (their first bytes), before anything shows them. */
export async function checkPictures(e: Pick<JournalEntry, "png" | "thumb">): Promise<boolean> {
  try {
    const [a, b] = await Promise.all([e.png.slice(0, 16).arrayBuffer(), e.thumb.slice(0, 16).arrayBuffer()]);
    const t = sniff(new Uint8Array(b));
    return sniff(new Uint8Array(a)) === "png" && (t === "png" || t === "jpeg");
  } catch {
    return false;
  }
}

/** Every valid entry, newest first, and how many records were skipped as damaged. */
export async function listJournal(): Promise<{ entries: JournalEntry[]; skipped: number }> {
  const raw = await storeEntries("journal", JOURNAL_LIMITS.entries * 2);
  const entries: JournalEntry[] = [];
  let skipped = 0;
  for (const { key, value } of raw) {
    const e = validateEntry(key, value);
    if (e && (await checkPictures(e))) entries.push(e);
    else skipped++;
  }
  entries.sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0));
  return { entries, skipped };
}

export type AddResult = { ok: true; id: string; duplicate: boolean } | { ok: false; error: string };

/** Keep a shot. Its id is its picture's content key, so saving the same capture twice keeps one. */
export async function addToJournal(e: Omit<JournalEntry, "id">, id: string, existing: JournalEntry[]): Promise<AddResult> {
  if (existing.some((x) => x.id === id)) return { ok: true, id, duplicate: true };
  if (existing.length >= JOURNAL_LIMITS.entries) return { ok: false, error: `The Journal holds ${JOURNAL_LIMITS.entries} shots. Delete one to keep this.` };
  if (e.png.size > JOURNAL_LIMITS.pngBytes) return { ok: false, error: "This picture is too large to keep in the Journal." };
  const full = { ...e, id };
  if (!validateEntry(id, toRecord(full))) return { ok: false, error: "This shot could not be stored." };
  const ok = await storePut("journal", id, toRecord(full));
  return ok ? { ok: true, id, duplicate: false } : { ok: false, error: "This browser is not letting the studio store anything (storage is blocked or full)." };
}

export const deleteFromJournal = (id: string) => storeDelete("journal", id);

/** Products the Journal's setups use, so the studio does not tidy them away (StudioScene's prune). */
export function productKeys(entries: JournalEntry[]): { imports: string[]; pictures: string[] } {
  const imports = new Set<string>(), pictures = new Set<string>();
  for (const e of entries) {
    if (e.doc.subject.import) imports.add(e.doc.subject.import.key);
    if (e.doc.subject.picture) pictures.add(e.doc.subject.picture.key);
  }
  return { imports: [...imports], pictures: [...pictures] };
}

/** A file name for an exported shot: what it was and when, nothing personal. */
export function exportName(e: Pick<JournalEntry, "savedAt" | "score" | "render">): string {
  const stamp = e.savedAt.slice(0, 19).replace(/[:T]/g, "-");
  // a Render's file says so, like its label: it is never mistaken for a capture of the live view
  if (e.render) return `journal-render-path-traced-set-only-${e.render.samples}spp-${e.render.tracer}-${stamp}.png`;
  return `journal-${e.score ? e.score.briefId : "sandbox"}-${stamp}.png`;
}
