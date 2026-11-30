/**
 * When the studio camera passes through the camera on its tripod (PHASES "Phase 9").
 *
 * The camera and its tripod stand on the line between the studio's viewpoint and the product, so
 * zooming in toward the product carries the viewpoint through the lens, and a slice of the lens fills
 * the view instead of what you were looking at. While the viewpoint is that close to the camera
 * and is looking at something else (the orbit's target is not the camera), the camera and its tripod
 * step out of the way; if the orbit's target is the camera itself, it is being inspected and stays.
 * Plain numbers, so it is tested.
 */
export const PASS_THROUGH_M = 0.6;
/** The orbit's target is this close to the camera or closer: it is being looked at, not passed through. */
export const INSPECT_TARGET_M = 1.2;

type V3 = readonly [number, number, number];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Should the camera and its tripod be hidden from a viewpoint at `viewer` that orbits `target`? `model` is the camera's position. */
export function hideWhilePassingThrough(viewer: V3, target: V3, model: V3): boolean {
  return dist(viewer, model) < PASS_THROUGH_M && dist(target, model) > INSPECT_TARGET_M;
}
