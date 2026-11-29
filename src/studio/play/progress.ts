/**
 * Play progress on this device (PRD-003 R4): each brief's best score and how many times it was
 * tried. Local storage only; nothing leaves the device (RULES 2). Saved data is untrusted
 * (RULES 28): it is read strictly and anything wrong is dropped, never thrown.
 *
 * Progress only ever records; it never locks or unlocks anything (RULES 8). There is no currency.
 */
import type { Review } from "./analyse";

export const PLAY_KEY = "three-lab.studio.play.v1";
export const PLAY_MAX_BYTES = 16 * 1024;

export interface BriefRecord {
  best: number;
  stars: number;
  attempts: number;
}
export interface Progress {
  v: 1;
  briefs: Record<string, BriefRecord>;
  /** The tutorial was finished at least once. Shown as a tick; it gates nothing. */
  tutorialDone: boolean;
}

export const emptyProgress = (): Progress => ({ v: 1, briefs: {}, tutorialDone: false });

const ID = /^[a-z0-9-]{2,40}$/;
const int = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

/** A clean copy of saved progress; whatever is wrong is left out. */
export function validateProgress(raw: unknown): Progress {
  const out = emptyProgress();
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) return out;
  out.tutorialDone = r.tutorialDone === true;
  const b = r.briefs;
  if (b !== null && typeof b === "object" && !Array.isArray(b)) {
    for (const [id, rec] of Object.entries(b as Record<string, unknown>).slice(0, 64)) {
      if (!ID.test(id) || rec === null || typeof rec !== "object") continue;
      const x = rec as Record<string, unknown>;
      if (int(x.best, 0, 100) && int(x.stars, 1, 5) && int(x.attempts, 1, 1_000_000)) out.briefs[id] = { best: x.best as number, stars: x.stars as number, attempts: x.attempts as number };
    }
  }
  return out;
}

export function loadProgress(storage: Storage | null): Progress {
  try {
    const t = storage?.getItem(PLAY_KEY);
    if (!t || t.length > PLAY_MAX_BYTES) return emptyProgress();
    return validateProgress(JSON.parse(t));
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(storage: Storage | null, p: Progress): boolean {
  try {
    storage?.setItem(PLAY_KEY, JSON.stringify(p));
    return !!storage;
  } catch {
    return false;
  }
}

/** Progress after a reviewed capture: the best score is kept, the attempt counted. */
export function recordAttempt(p: Progress, briefId: string, review: Pick<Review, "overall" | "stars">): Progress {
  const prev = p.briefs[briefId];
  const better = !prev || review.overall > prev.best;
  return {
    ...p,
    briefs: {
      ...p.briefs,
      [briefId]: { best: better ? review.overall : prev.best, stars: better ? review.stars : prev.stars, attempts: (prev?.attempts ?? 0) + 1 },
    },
  };
}
