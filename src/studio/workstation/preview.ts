/**
 * The camera's picture of the set, shared with the screens on the tether desk and the camera's own
 * rear screen (PHASES "Phase 9"). It lives on the GPU: one small render target, drawn into by
 * `PreviewRender` and shown by the screens' picture quads as a texture, so there is no readback and
 * nothing is copied through the CPU. The target is replaced only when the frame's shape changes.
 */
import type { Texture } from "three";

export interface Preview {
  /** The picture, in linear light (the screens' materials tone-map it like everything else in the scene). */
  texture: Texture;
  /** Width over height of the picture. */
  aspect: number;
  /** Counts up with every new target. */
  version: number;
}
let current: Preview | null = null;
const subs = new Set<() => void>();

export const getPreview = () => current;
export function setPreview(texture: Texture, aspect: number): void {
  current = { texture, aspect, version: (current?.version ?? 0) + 1 };
  subs.forEach((f) => f());
}
export function clearPreview(): void {
  current = null;
  subs.forEach((f) => f());
}
export function subscribePreview(fn: () => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}
