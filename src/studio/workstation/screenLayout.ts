/**
 * Where the photographs go on the two screens' drawings (PHASES "Phase 9"): plain numbers shared by the
 * drawing (screens.ts), the photo quads laid over it, and the tests.
 */
/** Where the photographs go on the monitor's drawing (1600 × 900): the picture in its tab, and the bottom layer's small thumbnail. */
export const MONITOR_CANVAS = { w: 1600, h: 900 } as const;
export const MONITOR_PHOTOS: { x: number; y: number; w: number; h: number; shade?: number }[] = [
  { x: 292, y: 142, w: 700, h: 668 },
  { x: 1244, y: 780, w: 48, h: 36 },
];

/** Where they go on the laptop's drawing (1536 × 998): the navigator, the twelve frames of the grid (the selected one is the latest, the rest are earlier takes a little under or over), and eleven in the strip below. */
export const LAPTOP_CANVAS = { w: 1536, h: 998 } as const;
const earlier = (i: number) => 1 + Math.max(-0.65, Math.min(0.3, (-0.35 + (i % 5) * 0.2) * 1.1));
export const LAPTOP_PHOTOS: { x: number; y: number; w: number; h: number; shade?: number }[] = (() => {
  const { w: W, h: H } = LAPTOP_CANVAS;
  const gx = 286, gy = 78, gw = W - 300 - 286 - 16, gh = H - 64 - 190 - 24;
  const cols = 4, rows = 3, cw = gw / cols, ch = gh / rows;
  const out: { x: number; y: number; w: number; h: number; shade?: number }[] = [{ x: 14, y: 108, w: 242, h: 150 }];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      out.push({ x: gx + c * cw + cw * 0.14, y: gy + r * ch + 12, w: cw * 0.72, h: ch - 52, shade: i === 5 ? 1 : earlier(i) });
    }
  for (let i = 0; i < 11; i++) out.push({ x: 18 + i * 138 + 10, y: H - 144, w: 106, h: 118, shade: i === 5 ? 1 : earlier(i) });
  return out;
})();
