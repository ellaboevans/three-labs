/**
 * Looking at a change before it is made (ADR-015 "Previews"): what the viewer shows while a tile in
 * the library is under the pointer, and once when it is clicked. The edit itself is not changed by a
 * look; the player draws the edit as it would be (`Player.preview`).
 *
 * A look (a filter, the vignette, blur, grain) is seen on one frame: the playhead's, when it is on the
 * clip, so the frames already read are drawn again and nothing is decoded. A change that moves (a
 * transition, zoom or pan, a fade) is seen over the part it changes, played without sound, in a loop.
 */
import { clipDuration, clipStarts, totalLength, transitionInto, type EditCommand, type EditProject } from "./project";

/** How a change is seen. */
export type PreviewKind = "still" | "transition" | "motion" | "fadeIn" | "fadeOut" | "all";

/** A change to look at: the command that would make it, the clip it is on, and how it is seen. */
export interface PreviewAsk {
  /** For the viewer's badge: "Vignette", "Cross-dissolve". */
  label: string;
  cmd: EditCommand;
  clipId: number;
  kind: PreviewKind;
}

export interface PreviewPlan {
  /** The frame to show (a look), or where a stretch starts. */
  at: number;
  /** The part to play, or null for one frame. */
  stretch: { from: number; to: number; loop: boolean } | null;
}

/** Around a transition, this much of each clip is seen, so the change has something to change from. */
export const PREVIEW_LEAD = 0.6;
/** A movement is seen for at most this long (a whole clip can be minutes). */
export const PREVIEW_MOTION_MAX = 6;
/** After a fade, this much more is seen. */
export const PREVIEW_FADE_TAIL = 0.8;
/** A change to the whole edit (a template) is seen from the start, for at most this long. */
export const PREVIEW_ALL_MAX = 6;

/**
 * What to show to look at a change, in `p` (the edit as it would be with it), with the playhead at
 * `t`. Null when the clip is not in the edit.
 */
export function previewPlan(p: EditProject, kind: PreviewKind, clipId: number, t: number): PreviewPlan | null {
  const i = p.clips.findIndex((c) => c.id === clipId);
  if (i < 0) return null;
  const total = totalLength(p);
  const start = clipStarts(p)[i];
  const dur = clipDuration(p.clips[i]);
  const end = start + dur;
  const clamp = (x: number) => Math.max(0, Math.min(total, x));
  const loop = (from: number, to: number): PreviewPlan => ({ at: clamp(from), stretch: { from: clamp(from), to: clamp(to), loop: true } });
  switch (kind) {
    case "still":
      // the playhead's frame when it is on the clip (no decoding); else the clip's middle
      return { at: t >= start && t < end ? t : clamp(start + dur / 2), stretch: null };
    case "transition": {
      // the clip `clipId` is the one after the cut; its transition overlaps the clip before it
      const len = transitionInto(p, i);
      return loop(start - PREVIEW_LEAD, start + len + PREVIEW_LEAD);
    }
    case "motion":
      return loop(start, Math.min(end, start + PREVIEW_MOTION_MAX));
    case "fadeIn":
      return loop(start, Math.min(end, start + p.clips[i].fadeIn + PREVIEW_FADE_TAIL));
    case "fadeOut":
      return loop(Math.max(start, end - p.clips[i].fadeOut - PREVIEW_FADE_TAIL), end);
    case "all":
      // the whole edit changed (a template): from its start
      return loop(0, Math.min(total, PREVIEW_ALL_MAX));
  }
}
