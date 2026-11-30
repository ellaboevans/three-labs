/**
 * The arithmetic that makes the camera's own picture of the set frame the scene exactly as the
 * viewfinder does (PHASES "Phase 9"). Plain numbers, so it is tested.
 */
/**
 * The share of the viewfinder's height in the canvas's, which sets how much of the full field of view the picture shows.
 * This is the same arithmetic StudioScene lays the viewfinder out with: 78% of the height, narrowed when the
 * frame would be wider than 86% of the width (a wide aspect on a narrow window).
 */
export function frameShare(canvasW: number, canvasH: number, aspect: number): number {
  let fh = canvasH * 0.78;
  let fw = fh * aspect;
  if (fw > canvasW * 0.86) {
    fw = canvasW * 0.86;
    fh = fw / aspect;
  }
  return fh / canvasH;
}

/** The picture's vertical field of view in radians: a 24 mm sensor height at `focal` mm, cut to the viewfinder's share. */
export function previewFov(focal: number, share: number): number {
  const full = 2 * Math.atan(12 / focal);
  return 2 * Math.atan(Math.tan(full / 2) * share);
}
