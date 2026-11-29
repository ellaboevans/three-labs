/**
 * Depth of field's cost (ADR-009 "Performance pass", PRD-002 "Phase 5b results").
 *
 * The effect library blurs what is in front of the focus at half the picture's resolution, but
 * draws the last blur pass of what is behind it at the full resolution. Measured on the Apple M3
 * at Medium, that one full-size pass was the largest single part of depth of field, which was
 * itself the largest cost in Camera view. Medium and Low draw it at the blur's own (half)
 * resolution instead, as the foreground already is; High and Cinema keep the library's behaviour.
 *
 * What is in focus is untouched: the focus map and the mask that keeps sharp things out of the
 * background blur stay at full resolution, so in-focus edges are as crisp as before. The visible
 * difference is that small bright highlights in the blurred background are a little softer.
 *
 * No shader code (RULES 26): this only changes the size of one of the effect's own buffers. It
 * relies on the library keeping that buffer where it is; `dof.test.ts` fails if an update moves it,
 * and if the buffer is not found this does nothing, which is the library's own behaviour.
 */
import type { DepthOfFieldEffect } from "postprocessing";

interface Sized {
  width: number;
  height: number;
  setSize: (w: number, h: number) => void;
}
/** The parts of the effect this reads; `renderTargetFar` is not in the library's public types. */
interface Internals {
  renderTargetFar?: Sized;
  resolution?: { width: number; height: number; baseWidth: number; baseHeight: number };
  setSize: (w: number, h: number) => void;
}

const small = new WeakMap<object, boolean>();
const patched = new WeakSet<object>();

/**
 * Draw the background's final blur pass at the blur's resolution (`true`) or at the picture's, as
 * the library does (`false`). Safe to call again with the same or another value (the same value
 * does nothing), and it survives the effect being resized. Returns whether the effect has the
 * buffer this needs.
 */
export function setBackgroundBlurSmall(effect: DepthOfFieldEffect, on: boolean): boolean {
  const e = effect as unknown as Internals;
  if (!e.renderTargetFar || !e.resolution) return false;
  // already as asked: nothing to resize (this is called on every render that re-attaches the effect)
  if (patched.has(effect) && small.get(effect) === on) return true;
  small.set(effect, on);
  if (!patched.has(effect)) {
    patched.add(effect);
    const base = e.setSize.bind(effect);
    e.setSize = (w, h) => {
      base(w, h);
      if (small.get(effect) && e.renderTargetFar && e.resolution) e.renderTargetFar.setSize(e.resolution.width, e.resolution.height);
    };
  }
  e.setSize(e.resolution.baseWidth, e.resolution.baseHeight);
  return true;
}
