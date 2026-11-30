/**
 * The watch preset is an unofficial fan tribute to one watch (RULES 6 as amended 2026-11-30, PRD-005).
 *
 * This file is the ONLY place in the code that names the brand or draws its mark (a test checks that
 * no other source file contains the name). The owner asked on 2026-11-30 for the dial to carry the
 * maker's name and the Ghana coat of arms, as the real watch's does, and for the privacy and
 * credits note on the entry screen to say so. To take the brand down, edit `WATCH_BRAND`, empty
 * `drawWatchBrandMark` and the credit; the watch keeps its own face without it.
 *
 * The mark is drawn by hand from product pictures, not copied from the maker's artwork.
 */
export const WATCH_TRIBUTE_CREDIT =
  "Unofficial fan tribute to a watch from Caveman Watches, with the maker's name and the Ghana coat of arms on the dial. Not affiliated with or endorsed by the brand.";

/** What is printed on the dial under the logo, in capitals. */
export const WATCH_BRAND = { name: "CAVEMAN", place: "ACCRA" } as const;

/** The dial's logo: a shield with a letter C inside it, centred at (cx, cy), `size` wide (it is a little taller than wide). */
export function drawWatchBrandMark(g: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string | CanvasGradient): void {
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineJoin = "round";
  g.lineCap = "round";
  const w = size / 2, h = size * 0.6;
  // the shield: a flat top with eased shoulders, straight sides, and a point at the bottom
  g.lineWidth = size * 0.1;
  g.beginPath();
  g.moveTo(-w, -h * 0.72);
  g.lineTo(-w * 0.45, -h);
  g.lineTo(w * 0.45, -h);
  g.lineTo(w, -h * 0.72);
  g.lineTo(w, h * 0.25);
  g.quadraticCurveTo(w * 0.78, h * 0.78, 0, h);
  g.quadraticCurveTo(-w * 0.78, h * 0.78, -w, h * 0.25);
  g.closePath();
  g.stroke();
  // the C, heavy, with open terminals
  g.lineWidth = size * 0.16;
  g.beginPath();
  g.arc(0.02 * size, -h * 0.02, w * 0.46, Math.PI * 0.3, Math.PI * 1.7, false);
  g.stroke();
  g.restore();
}
