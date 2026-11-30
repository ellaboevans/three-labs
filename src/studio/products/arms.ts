/**
 * The Ghana coat of arms for the watch's dial (PHASES "Phase 9", PRD-005, ASSETS.md).
 *
 * The drawing is the Wikimedia Commons file "Coat of arms of Ghana.svg" by Sodacan, kept unchanged
 * in `public/studio/watch/`. Its page gives it as CC BY-SA 3.0 and also tags it public domain
 * under Ghana's Copyright Act, 2005 (Act 690); it carries a notice that the use of insignia is
 * restricted in many countries, independent of copyright. It is credited in the entry screen's
 * "Privacy and credits". The dial shows it as an engraving: the drawing is converted to the gold
 * of the dial's printing, dark where the drawing has outlines.
 *
 * It is the national emblem and is shown with respect: whole, upright, in proportion, with its
 * motto, and nowhere but on the dial. `loadArms` is the only thing that reads the file; a test
 * checks that nothing else does.
 */
/** The credit the drawing's licence asks for, shown in the entry screen's "Privacy and credits". */
export const ARMS_CREDIT =
  "The coat of arms drawing on the watch's dial is \"Coat of arms of Ghana\" by Sodacan on Wikimedia Commons, licensed CC BY-SA 3.0 (the same page also tags it public domain under Ghana's Copyright Act, 2005). It is shown here converted to a gold engraving.";
export const ARMS_URL = "/studio/watch/coat-of-arms-of-ghana.svg";
/** The drawing's own size, and so its proportion. */
export const ARMS_W = 720;
export const ARMS_H = 600;
/** Height over width of the whole drawing. */
export const COAT_ASPECT = ARMS_H / ARMS_W;

let cached: Promise<HTMLCanvasElement | null> | null = null;
let loaded: HTMLCanvasElement | null = null;
/** The engraving if it has loaded already, for code that cannot wait (the Render awaits `loadArms` first). */
export const armsIfReady = () => loaded;

/** The drawing as a gold engraving on a transparent canvas, `scale` times its own size. Resolves to null if it cannot be read. */
export function loadArms(scale = 1.5): Promise<HTMLCanvasElement | null> {
  if (cached) return cached;
  cached = new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = Math.round(ARMS_W * scale);
      c.height = Math.round(ARMS_H * scale);
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0, c.width, c.height);
      const px = g.getImageData(0, 0, c.width, c.height);
      const d = px.data;
      // dark and light gold: the drawing's brightness picks between them, its outlines go nearly black
      const lo = [74, 52, 14], hi = [246, 214, 126];
      for (let i = 0; i < d.length; i += 4) {
        const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
        const t = Math.max(0, Math.min(1, (lum - 0.12) / 0.7)) ** 0.75;
        d[i] = lo[0] + (hi[0] - lo[0]) * t;
        d[i + 1] = lo[1] + (hi[1] - lo[1]) * t;
        d[i + 2] = lo[2] + (hi[2] - lo[2]) * t;
      }
      g.putImageData(px, 0, 0);
      loaded = c;
      resolve(c);
    };
    img.onerror = () => resolve(null);
    img.src = ARMS_URL;
  });
  return cached;
}
