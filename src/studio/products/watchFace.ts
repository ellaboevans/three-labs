/**
 * The watch's printed dial (PHASES "Phase 9", PRD-005), drawn into a canvas texture and put on the
 * dial disc, laid out from a close photograph of the real dial: a brushed sunburst face in the
 * chosen colour; gold numerals in a squared face of their own drawing (12, 3 and 9 larger and
 * upright, the others smaller and turned so their tops point out from the centre; 5, 6 and 7 left
 * off); the maker's mark above its name, with the place small and widely spaced beneath; and the
 * Ghana coat of arms in gold engraving on the lower dial. The layout is plain numbers in
 * millimetres from the dial's centre, so it is tested; the drawing is the browser-only part.
 *
 * The maker's name and mark come from `credit.ts`, the one file that names the brand; the arms
 * come from `arms.ts`.
 */
import { CanvasTexture, SRGBColorSpace } from "three";
import { mulberry32 } from "../../dataviz/rng";
import { ARMS_H, ARMS_W, COAT_ASPECT } from "./arms";
import { drawWatchBrandMark, WATCH_BRAND } from "./credit";
import { WATCH_MM as W } from "./shapes";

/** The dial disc's radius in millimetres (the geometry's own). */
export const DIAL_R = W.bezelInnerR + 0.05;

/** Which numerals are printed, how tall (capital height, mm), and whether they stand upright or are turned to follow the circle. */
export const NUMERALS: { n: number; capH: number; upright: boolean }[] = [12, 1, 2, 3, 4, 8, 9, 10, 11].map((n) => ({ n, capH: n % 3 === 0 ? 2.8 : 1.9, upright: n % 3 === 0 }));
export const NUMERAL_R = 13.4;
/** Centre of a numeral from the dial's centre: x to the right, y up, millimetres. */
export function numeralAt(n: number): [number, number] {
  const a = ((n % 12) * Math.PI) / 6;
  return [Math.sin(a) * NUMERAL_R, Math.cos(a) * NUMERAL_R];
}
/** How far a numeral is turned, clockwise, in degrees: 0 for the upright ones, the hour's own angle for the rest. */
export const numeralTurn = (n: number) => (NUMERALS.find((x) => x.n === n)?.upright ? 0 : (n % 12) * 30);

/**
 * The mark, the name and the place: where each is centred (from the dial's centre, y up), how big, and for the
 * two words the width the lettering is fitted to, all in millimetres, as measured on the photograph.
 */
export const BRAND_AT = {
  mark: [0, 10.0] as [number, number],
  markSize: 2.3,
  name: [0, 7.4] as [number, number],
  nameCap: 1.25,
  nameWidth: 8.1,
  place: [0, 6.0] as [number, number],
  placeCap: 0.6,
  placeWidth: 4.2,
};
/** The arms: the top edge of the drawing (the wing tips) and its width. Its height follows (never stretched). */
export const ARMS_AT = { top: -3.3, width: 13.6 };
/** The arms' bottom edge, in the same units (below the dial's centre, so negative). */
export const armsBottom = () => ARMS_AT.top - ARMS_AT.width * COAT_ASPECT;

/* ------------------------------------------------------------------ */
/* The numerals' own squared face                                       */
/* ------------------------------------------------------------------ */

type Pt = [number, number];
/** Strokes on a grid 4 wide and 7 tall (y down): polylines, and rounded boxes as [x, y, w, h, r]. */
const GLYPHS: Record<string, { lines?: Pt[][]; boxes?: [number, number, number, number, number][] }> = {
  "0": { boxes: [[0, 0, 4, 7, 1.7]] },
  "1": { lines: [[[0.9, 1.9], [2.2, 0], [2.2, 7]]] },
  "2": { lines: [[[0, 1.6], [0.4, 0.5], [1.3, 0], [2.7, 0], [3.6, 0.5], [4, 1.6], [3.7, 3.1], [0, 7], [4, 7]]] },
  "3": { lines: [[[0, 0], [4, 0], [4, 3.3], [1.5, 3.3]], [[4, 3.3], [4, 7], [0, 7]]] },
  "4": { lines: [[[3.2, 7], [3.2, 0], [0, 4.8], [4.4, 4.8]]] },
  "8": { boxes: [[0.4, 0, 3.2, 3.3, 1.0], [0, 3.3, 4, 3.7, 1.3]] },
  "9": { boxes: [[0, 0, 4, 4.3, 1.5]], lines: [[[4, 3], [4, 5.5], [3, 6.8], [0.6, 7]]] },
};
const GLYPH_W = 4;
const GLYPH_H = 7;
const GLYPH_GAP = 1.5;

/** Draw a number centred at (cx, cy), `capH` tall, turned by `turnDeg` clockwise, in the current fill and stroke colours. */
function drawNumber(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, capH: number, turnDeg: number): void {
  const u = capH / GLYPH_H;
  const total = text.length * GLYPH_W + (text.length - 1) * GLYPH_GAP;
  g.save();
  g.translate(cx, cy);
  g.rotate((turnDeg * Math.PI) / 180);
  g.scale(u, u);
  g.lineWidth = 1.45;
  g.lineJoin = "round";
  g.lineCap = "round";
  [...text].forEach((ch, i) => {
    const gl = GLYPHS[ch];
    if (!gl) return;
    const ox = -total / 2 + i * (GLYPH_W + GLYPH_GAP);
    g.save();
    g.translate(ox, -GLYPH_H / 2);
    for (const [x, y, w, h, r] of gl.boxes ?? []) {
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.stroke();
    }
    for (const line of gl.lines ?? []) {
      g.beginPath();
      line.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    }
    g.restore();
  });
  g.restore();
}

const GOLD_LIGHT = "#f1d68b";
const GOLD_MID = "#c9a24a";
const GOLD_DARK = "#7c5a1c";

/** Draw `text` centred at (x, y), fitted to `width` pixels across (squeezed or stretched to fit), letter-spaced, in the given font. */
function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, font: string, spacingPx: number): void {
  const lg = g as CanvasRenderingContext2D & { letterSpacing?: string };
  g.font = font;
  lg.letterSpacing = `${spacingPx}px`;
  const natural = g.measureText(text).width - spacingPx; // the last letter's trailing space does not count
  const sx = Math.max(0.6, Math.min(1.6, width / Math.max(1, natural)));
  g.save();
  g.translate(x, y);
  g.scale(sx, 1);
  g.textAlign = "center";
  g.fillText(text, spacingPx / 2 / sx, 0);
  g.restore();
  lg.letterSpacing = "0px";
}

/** The dial's texture for a base colour. 1024 px across the 34.5 mm disc. `arms` is the engraved coat of arms, once it is loaded. */
export function watchDialTexture(base: string, arms: HTMLCanvasElement | null, S = 1024): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const k = S / (2 * DIAL_R); // pixels per millimetre
  const X = (mm: number) => S / 2 + mm * k;
  const Y = (mm: number) => S / 2 - mm * k;
  const rnd = mulberry32(21);

  // the face: the colour, then a sunburst of fine bright and dark rays, with a soft crossing highlight
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  g.save();
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
  g.clip();
  const rays = 1100;
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2, a1 = ((i + 1.15) / rays) * Math.PI * 2;
    const spec = Math.max(0, Math.cos(a0 - 0.9)) ** 6 * 0.2 + Math.max(0, Math.cos(a0 - 4.0)) ** 6 * 0.12;
    const a = spec + (rnd() - 0.5) * 0.06;
    g.fillStyle = a >= 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${-a * 1.4})`;
    g.beginPath();
    g.moveTo(S / 2, S / 2);
    g.arc(S / 2, S / 2, S, a0, a1);
    g.closePath();
    g.fill();
  }
  const rim = g.createRadialGradient(S / 2, S / 2, S * 0.44, S / 2, S / 2, S / 2);
  rim.addColorStop(0, "rgba(0,0,0,0)");
  rim.addColorStop(1, "rgba(0,0,0,0.28)");
  g.fillStyle = rim;
  g.fillRect(0, 0, S, S);
  g.restore();

  // gold printing: a gradient across the dial
  const gold = g.createLinearGradient(S * 0.2, S * 0.1, S * 0.8, S * 0.9);
  gold.addColorStop(0, GOLD_LIGHT);
  gold.addColorStop(0.5, GOLD_MID);
  gold.addColorStop(1, GOLD_LIGHT);

  // the numerals: each drawn three times, a dark edge, then the gold, then a light edge, so they look applied and raised
  for (const { n, capH, upright } of NUMERALS) {
    const [mx, my] = numeralAt(n);
    const turn = upright ? 0 : (n % 12) * 30;
    const s = 0.1 * k * capH / 2.8;
    g.strokeStyle = GOLD_DARK;
    drawNumber(g, String(n), X(mx) + s, Y(my) + s, capH * k, turn);
    g.strokeStyle = gold;
    drawNumber(g, String(n), X(mx), Y(my), capH * k, turn);
    g.strokeStyle = "rgba(255,244,205,0.55)";
    const save = g.lineWidth;
    g.save();
    g.translate(-s * 0.5, -s * 0.5);
    drawNumber(g, String(n), X(mx), Y(my), capH * k * 0.97, turn);
    g.restore();
    g.lineWidth = save;
  }

  // the maker's mark, its name, and the place: the name in a refined humanist face, the place small and widely spaced
  g.strokeStyle = gold;
  drawWatchBrandMark(g, X(BRAND_AT.mark[0]), Y(BRAND_AT.mark[1]), BRAND_AT.markSize * k, gold);
  g.fillStyle = gold;
  g.textBaseline = "alphabetic";
  const CAP = 0.7; // capital height as a share of the font size
  const humanist = (px: number, w: number) => `${w} ${px}px Optima, Candara, "Gill Sans", "Trebuchet MS", Arial, sans-serif`;
  const namePx = (BRAND_AT.nameCap * k) / CAP;
  fitText(g, WATCH_BRAND.name, X(BRAND_AT.name[0]), Y(BRAND_AT.name[1]) + (BRAND_AT.nameCap * k) / 2, BRAND_AT.nameWidth * k, humanist(namePx, 500), namePx * 0.08);
  const placePx = (BRAND_AT.placeCap * k) / CAP;
  fitText(g, WATCH_BRAND.place, X(BRAND_AT.place[0]), Y(BRAND_AT.place[1]) + (BRAND_AT.placeCap * k) / 2, BRAND_AT.placeWidth * k, humanist(placePx, 500), placePx * 0.55);

  // the coat of arms, engraved in gold
  if (arms) {
    const w = ARMS_AT.width * k;
    g.drawImage(arms, X(0) - w / 2, Y(ARMS_AT.top), w, w * (ARMS_H / ARMS_W));
  }

  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
