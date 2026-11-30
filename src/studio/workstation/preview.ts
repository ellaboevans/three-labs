/**
 * The camera's picture of the set, shared with the screens on the tether desk (PHASES "Phase 9").
 * One small canvas, replaced when the picture is redrawn; whatever shows it subscribes.
 */
export interface Preview {
  canvas: HTMLCanvasElement;
  /** Counts up with every new picture. */
  version: number;
}
let current: Preview | null = null;
const subs = new Set<() => void>();

export const getPreview = () => current;
export function setPreview(canvas: HTMLCanvasElement): void {
  current = { canvas, version: (current?.version ?? 0) + 1 };
  subs.forEach((f) => f());
}
export function subscribePreview(fn: () => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}
