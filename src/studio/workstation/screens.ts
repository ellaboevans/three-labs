/**
 * What the two screens show (PHASES "Phase 9", ADR-012): a photo-editing window on the monitor and
 * a tethered-capture library window on the laptop, drawn by hand in a canvas in the dark style of
 * the real programs. The picture in them is our own fictional bottle. The programs' names and
 * icon squares come from `brands.ts`, the only file that has them; with `MARKS.screens` off the
 * windows are the same without a name or an icon.
 *
 * These are lookalikes drawn from memory of how such programs are laid out, not copies of their
 * interfaces, and not their code.
 */
import { CanvasTexture, SRGBColorSpace } from "three";
import { mulberry32 } from "@/dataviz/rng";
import { MARKS, PHOTO_APPS } from "./brands";

type G = CanvasRenderingContext2D;
const FONT = '"Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif';

function make(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}
const rr = (g: G, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};
function text(g: G, s: string, x: number, y: number, px: number, color: string, weight = 400, align: CanvasTextAlign = "left") {
  g.font = `${weight} ${px}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(s, x, y);
}

/** The app's square icon: a dark tile with two letters. Nothing when marks are off. */
function appTile(g: G, kind: "monitor" | "laptop", x: number, y: number, s: number) {
  if (!MARKS.screens) return;
  const a = PHOTO_APPS[kind];
  g.fillStyle = a.tileBg;
  rr(g, x, y, s, s, s * 0.18);
  g.fill();
  g.strokeStyle = a.tileFg;
  g.lineWidth = Math.max(1, s * 0.05);
  rr(g, x + 0.5, y + 0.5, s - 1, s - 1, s * 0.18);
  g.stroke();
  text(g, a.tile, x + s / 2, y + s * 0.53, s * 0.55, a.tileFg, 700, "center");
}

/** Our bottle photographed against a dark backdrop, in the box (x, y, w, h); `ev` brightens or darkens it. */
function bottlePhoto(g: G, x: number, y: number, w: number, h: number, ev = 0, crop = 1) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const bg = g.createRadialGradient(x + w / 2, y + h * 0.45, 0, x + w / 2, y + h * 0.45, Math.max(w, h) * 0.75);
  bg.addColorStop(0, `rgb(${70 + ev * 25},${72 + ev * 25},${80 + ev * 25})`);
  bg.addColorStop(1, `rgb(${14 + ev * 6},${14 + ev * 6},${18 + ev * 6})`);
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);
  // the turntable
  g.fillStyle = "#0b0b0d";
  g.beginPath();
  g.ellipse(x + w / 2, y + h * 0.9, w * 0.42, h * 0.05, 0, 0, Math.PI * 2);
  g.fill();
  g.translate(x + w / 2, y + h * 0.5);
  g.scale(crop, crop);
  const bw = w * 0.34, bh = h * 0.62;
  const top = -bh / 2 - h * 0.04, bot = bh / 2;
  // the bottle: shoulders, neck, body
  const glass = g.createLinearGradient(-bw / 2, 0, bw / 2, 0);
  glass.addColorStop(0, "#40180a");
  glass.addColorStop(0.2, "#a9461a");
  glass.addColorStop(0.5, "#8b3412");
  glass.addColorStop(1, "#2a0f06");
  g.fillStyle = glass;
  g.beginPath();
  g.moveTo(-bw / 2, bot);
  g.lineTo(-bw / 2, top + bh * 0.4);
  g.quadraticCurveTo(-bw / 2, top + bh * 0.24, -bw * 0.16, top + bh * 0.2);
  g.lineTo(-bw * 0.16, top + bh * 0.1);
  g.lineTo(bw * 0.16, top + bh * 0.1);
  g.lineTo(bw * 0.16, top + bh * 0.2);
  g.quadraticCurveTo(bw / 2, top + bh * 0.24, bw / 2, top + bh * 0.4);
  g.lineTo(bw / 2, bot);
  g.closePath();
  g.fill();
  // a highlight down each side: the soft boxes
  g.fillStyle = `rgba(255,236,210,${0.55 + ev * 0.1})`;
  g.fillRect(-bw / 2 + bw * 0.06, top + bh * 0.42, bw * 0.045, bh * 0.5);
  g.fillRect(bw / 2 - bw * 0.11, top + bh * 0.42, bw * 0.045, bh * 0.5);
  // the label
  g.fillStyle = "#efe6d3";
  g.fillRect(-bw / 2 + 1, top + bh * 0.5, bw - 2, bh * 0.3);
  g.fillStyle = "#2a2118";
  g.font = `700 ${Math.max(4, bh * 0.07)}px Georgia, serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("AURÉ", 0, top + bh * 0.62);
  g.fillStyle = "rgba(42,33,24,0.6)";
  g.fillRect(-bw * 0.28, top + bh * 0.7, bw * 0.56, Math.max(1, bh * 0.008));
  // the cap
  const cap = g.createLinearGradient(-bw * 0.16, 0, bw * 0.16, 0);
  cap.addColorStop(0, "#9b7424");
  cap.addColorStop(0.45, "#f2d279");
  cap.addColorStop(1, "#7d5a18");
  g.fillStyle = cap;
  g.fillRect(-bw * 0.17, top, bw * 0.34, bh * 0.1);
  g.restore();
}

/* ------------------------------------------------------------------ */
/* The monitor: an image-editing window                                 */
/* ------------------------------------------------------------------ */

/** What the screens show as the photograph: the camera's own picture of the set, or none yet (then our drawn bottle). */
export type Photo = HTMLCanvasElement | null;
/** The photograph being drawn on the screen in hand; set by `createScreens` before each draw. */
let photoNow: Photo = null;

/** The photograph, fitted whole into the box (x, y, w, h) with the background showing at the sides; `ev` brightens or darkens it. */
function picture(g: G, x: number, y: number, w: number, h: number, ev = 0, crop = 1) {
  if (!photoNow) {
    bottlePhoto(g, x, y, w, h, ev, crop);
    return;
  }
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = "#101012";
  g.fillRect(x, y, w, h);
  const ar = photoNow.width / photoNow.height;
  let dw = w * crop, dh = dw / ar;
  if (dh > h * crop) {
    dh = h * crop;
    dw = dh * ar;
  }
  const dx = x + (w - dw) / 2, dy = y + (h - dh) / 2;
  g.drawImage(photoNow, dx, dy, dw, dh);
  if (ev < 0) {
    g.fillStyle = `rgba(0,0,0,${Math.min(0.7, -ev * 0.9)})`;
    g.fillRect(dx, dy, dw, dh);
  } else if (ev > 0) {
    g.fillStyle = `rgba(255,255,255,${Math.min(0.5, ev * 0.5)})`;
    g.fillRect(dx, dy, dw, dh);
  }
  g.restore();
}

/** 1600 × 900: menu bar, options bar, tool column, the picture in its tab, panels on the right. */
function drawMonitor(g: G) {
  const W = 1600, H = 900;
  g.fillStyle = "#323232";
  g.fillRect(0, 0, W, H);
  // menu bar
  g.fillStyle = "#2b2b2b";
  g.fillRect(0, 0, W, 34);
  appTile(g, "monitor", 8, 4, 26);
  ["File", "Edit", "Image", "Layer", "Type", "Select", "Filter", "3D", "View", "Window", "Help"].forEach((m, i) => text(g, m, 58 + i * 72, 17, 15, "#c9c9c9"));
  // options bar
  g.fillStyle = "#3a3a3a";
  g.fillRect(0, 34, W, 36);
  g.fillStyle = "#c9c9c9";
  for (let i = 0; i < 6; i++) g.fillRect(14 + i * 30, 46, 16, 12);
  text(g, "Auto-Select:", 220, 52, 13, "#b4b4b4");
  rr(g, 300, 42, 90, 20, 3);
  g.fillStyle = "#2b2b2b";
  g.fill();
  text(g, "Layer", 312, 52, 13, "#d4d4d4");
  text(g, "Show Transform Controls", 420, 52, 13, "#b4b4b4");
  // tool column
  g.fillStyle = "#2f2f2f";
  g.fillRect(0, 70, 58, H - 70 - 30);
  const tools = 16;
  for (let i = 0; i < tools; i++) {
    const y = 84 + i * 42;
    if (i === 0) {
      g.fillStyle = "#4a4a4a";
      rr(g, 8, y - 6, 42, 36, 4);
      g.fill();
    }
    g.strokeStyle = "#d0d0d0";
    g.fillStyle = "#d0d0d0";
    g.lineWidth = 2;
    const cx = 29, cy = y + 12;
    if (i % 4 === 0) {
      g.beginPath();
      g.moveTo(cx - 8, cy - 8);
      g.lineTo(cx + 9, cy + 2);
      g.lineTo(cx + 1, cy + 4);
      g.lineTo(cx + 5, cy + 12);
      g.lineTo(cx, cy + 12);
      g.lineTo(cx - 3, cy + 5);
      g.closePath();
      g.fill();
    } else if (i % 4 === 1) g.strokeRect(cx - 9, cy - 8, 18, 16);
    else if (i % 4 === 2) {
      g.beginPath();
      g.arc(cx, cy, 9, 0, Math.PI * 2);
      g.stroke();
    } else {
      g.beginPath();
      g.moveTo(cx - 9, cy + 8);
      g.lineTo(cx + 9, cy - 8);
      g.stroke();
    }
  }
  // the document tab and rulers
  g.fillStyle = "#2f2f2f";
  g.fillRect(58, 70, 1130, 32);
  g.fillStyle = "#454545";
  rr(g, 66, 74, 330, 28, 4);
  g.fill();
  text(g, "aure_hero.tif @ 66.7% (RGB/16)", 82, 88, 14, "#e3e3e3");
  g.fillStyle = "#2a2a2a";
  g.fillRect(58, 102, 1130, 20);
  g.fillRect(58, 122, 20, 718);
  g.strokeStyle = "#6c6c6c";
  g.lineWidth = 1;
  for (let x = 80; x < 1188; x += 40) {
    g.beginPath();
    g.moveTo(x, 122);
    g.lineTo(x, x % 200 === 0 ? 106 : 114);
    g.stroke();
  }
  for (let y = 142; y < 840; y += 40) {
    g.beginPath();
    g.moveTo(78, y);
    g.lineTo(y % 200 === 142 ? 62 : 70, y);
    g.stroke();
  }
  // the canvas area, the picture on it with its shadow
  g.fillStyle = "#282828";
  g.fillRect(78, 122, 1110, 718);
  g.fillStyle = "rgba(0,0,0,0.5)";
  g.fillRect(300, 150, 700, 668);
  picture(g, 292, 142, 700, 668, 0);
  // right-hand panels: colour, properties, layers
  g.fillStyle = "#2f2f2f";
  g.fillRect(1196, 70, 404, H - 70 - 30);
  const panel = (y: number, h: number, title: string) => {
    g.fillStyle = "#383838";
    g.fillRect(1200, y, 396, 26);
    text(g, title, 1214, y + 13, 13, "#cfcfcf", 600);
    g.fillStyle = "#2f2f2f";
    g.fillRect(1200, y + 26, 396, h - 26);
  };
  panel(76, 232, "Color     Swatches");
  const sq = g.createLinearGradient(1212, 0, 1424, 0);
  sq.addColorStop(0, "#fff");
  sq.addColorStop(1, "#c4742a");
  g.fillStyle = sq;
  g.fillRect(1212, 114, 212, 160);
  const dark = g.createLinearGradient(0, 114, 0, 274);
  dark.addColorStop(0, "rgba(0,0,0,0)");
  dark.addColorStop(1, "#000");
  g.fillStyle = dark;
  g.fillRect(1212, 114, 212, 160);
  const hue = g.createLinearGradient(1440, 0, 1580, 0);
  ["#f00", "#ff0", "#0f0", "#0ff", "#00f", "#f0f", "#f00"].forEach((col, i) => hue.addColorStop(i / 6, col));
  g.fillStyle = hue;
  g.fillRect(1440, 114, 140, 18);
  for (let i = 0; i < 12; i++) {
    g.fillStyle = `hsl(${i * 30}, 60%, ${30 + (i % 3) * 14}%)`;
    g.fillRect(1440 + (i % 6) * 23, 150 + Math.floor(i / 6) * 23, 20, 20);
  }
  panel(316, 190, "Properties     Adjustments");
  ["Exposure", "Contrast", "Highlights", "Shadows"].forEach((s, i) => {
    text(g, s, 1214, 364 + i * 34, 13, "#b9b9b9");
    g.fillStyle = "#555";
    g.fillRect(1320, 364 + i * 34 - 2, 230, 4);
    g.fillStyle = "#d9d9d9";
    g.beginPath();
    g.arc(1320 + 115 + (i - 1.5) * 28, 364 + i * 34, 7, 0, Math.PI * 2);
    g.fill();
  });
  panel(514, 326, "Layers     Channels     Paths");
  text(g, "Normal", 1214, 560, 13, "#d0d0d0");
  text(g, "Opacity: 100%", 1470, 560, 13, "#d0d0d0");
  ["Curves 1", "Dodge & Burn", "Retouch", "Label sharpen", "Background"].forEach((name, i) => {
    const y = 584 + i * 48;
    if (i === 1) {
      g.fillStyle = "#4b6eaf";
      g.fillRect(1204, y, 388, 44);
    }
    g.fillStyle = "#e6e6e6";
    g.beginPath();
    g.ellipse(1222, y + 22, 8, 5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#111";
    g.fillRect(1244, y + 4, 48, 36);
    if (i === 4) picture(g, 1244, y + 4, 48, 36, 0);
    else {
      g.fillStyle = i === 0 ? "#777" : "#333";
      g.fillRect(1250, y + 10, 36, 24);
    }
    text(g, name, 1306, y + 22, 14, "#e0e0e0");
  });
  // the status bar
  g.fillStyle = "#2b2b2b";
  g.fillRect(0, H - 30, W, 30);
  text(g, "66.7%", 14, H - 15, 13, "#a8a8a8");
  text(g, "Doc: 48.6M/92.1M", 90, H - 15, 13, "#a8a8a8");
}

/* ------------------------------------------------------------------ */
/* The laptop: a photo library with a tethered-capture window           */
/* ------------------------------------------------------------------ */

/** 1536 × 998: module picker, panels left and right, a grid of the shoot, a capture bar and a filmstrip. */
function drawLaptop(g: G) {
  const W = 1536, H = 998;
  const rnd = mulberry32(8);
  g.fillStyle = "#262626";
  g.fillRect(0, 0, W, H);
  // top: the program's name and the module picker
  g.fillStyle = "#1d1d1d";
  g.fillRect(0, 0, W, 64);
  appTile(g, "laptop", 14, 14, 36);
  if (MARKS.screens) text(g, PHOTO_APPS.laptop.name, 62, 32, 16, "#bdbdbd", 600);
  ["Library", "Develop", "Map", "Book", "Slideshow", "Print", "Web"].forEach((m, i) => text(g, m, 830 + i * 98, 32, 17, i === 0 ? "#f1f1f1" : "#8a8a8a", i === 0 ? 600 : 400));
  // left panels
  g.fillStyle = "#2b2b2b";
  g.fillRect(0, 64, 270, H - 64 - 190);
  const head = (x: number, y: number, w: number, t: string) => {
    g.fillStyle = "#323232";
    g.fillRect(x, y, w, 30);
    text(g, t, x + 14, y + 15, 14, "#cfcfcf", 600);
  };
  head(0, 70, 270, "Navigator");
  picture(g, 14, 108, 242, 150, 0);
  head(0, 278, 270, "Catalog");
  ["All Photographs", "Quick Collection +", "Previous Import"].forEach((s, i) => text(g, s, 18, 330 + i * 30, 14, "#b5b5b5"));
  head(0, 438, 270, "Folders");
  ["tether_session", "AURE_set", "watch_set", "ring_set", "briefs"].forEach((s, i) => text(g, s, 38, 490 + i * 30, 14, i === 0 ? "#f0f0f0" : "#b5b5b5"));
  // right panels: histogram and quick adjustments
  g.fillStyle = "#2b2b2b";
  g.fillRect(W - 300, 64, 300, H - 64 - 190);
  head(W - 300, 70, 300, "Histogram");
  g.fillStyle = "#1c1c1c";
  g.fillRect(W - 286, 108, 272, 130);
  for (let i = 0; i < 136; i++) {
    const hgt = 14 + Math.abs(Math.sin(i * 0.09) * 60 + rnd() * 24 + (i > 100 ? -20 : 0));
    g.fillStyle = "rgba(220,150,80,0.65)";
    g.fillRect(W - 286 + i * 2, 238 - hgt, 2, hgt);
  }
  head(W - 300, 256, 300, "Quick Develop");
  ["Exposure", "Contrast", "Highlights", "Shadows", "Clarity", "Vibrance"].forEach((s, i) => {
    text(g, s, W - 284, 316 + i * 42, 14, "#b5b5b5");
    g.fillStyle = "#555";
    g.fillRect(W - 180, 314 + i * 42, 150, 3);
    g.fillStyle = "#d9d9d9";
    g.beginPath();
    g.arc(W - 105 + (i - 2.5) * 18, 316 + i * 42, 6, 0, Math.PI * 2);
    g.fill();
  });
  // the grid of the shoot
  const gx = 286, gy = 78, gw = W - 300 - 286 - 16, gh = H - 64 - 190 - 24;
  g.fillStyle = "#1f1f1f";
  g.fillRect(gx - 8, gy - 8, gw + 16, gh + 16);
  const cols = 4, rows = 3, cw = gw / cols, ch = gh / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const i = r * cols + col;
      const x = gx + col * cw, y = gy + r * ch;
      const sel = i === 5;
      g.fillStyle = sel ? "#3d3d3d" : "#2e2e2e";
      g.fillRect(x + 4, y + 4, cw - 8, ch - 8);
      if (sel) {
        g.strokeStyle = "#e6e6e6";
        g.lineWidth = 2;
        g.strokeRect(x + 4, y + 4, cw - 8, ch - 8);
      }
      // the selected frame is the latest picture; the others are earlier takes, a little under or over
      picture(g, x + cw * 0.14, y + 12, cw * 0.72, ch - 52, sel ? 0 : -0.35 + (i % 5) * 0.2, 1);
      text(g, String(i + 1), x + 14, y + 20, 14, "#9a9a9a");
      text(g, `AURE_${String(i + 1).padStart(4, "0")}.jpg`, x + cw / 2, y + ch - 24, 13, "#8c8c8c", 400, "center");
      // rating stars
      g.fillStyle = i % 3 === 0 ? "#e6c14a" : "#505050";
      for (let s = 0; s < 3; s++) g.fillRect(x + cw / 2 - 20 + s * 14, y + ch - 14, 9, 3);
    }
  }
  // the tethered-capture window floating over the grid, at the top left
  g.fillStyle = "rgba(0,0,0,0.5)";
  rr(g, gx + 26, gy + 32, 560, 112, 8);
  g.fill();
  g.fillStyle = "#383838";
  rr(g, gx + 20, gy + 24, 560, 112, 8);
  g.fill();
  g.strokeStyle = "#555";
  g.lineWidth = 1;
  rr(g, gx + 20.5, gy + 24.5, 559, 111, 8);
  g.stroke();
  text(g, "Tethered Capture", gx + 38, gy + 46, 15, "#e2e2e2", 600);
  text(g, "Session: AURE_set", gx + 38, gy + 78, 14, "#b5b5b5");
  text(g, "1/125   f/5.6   ISO 100   Daylight", gx + 38, gy + 106, 14, "#b5b5b5");
  g.fillStyle = "#1d1d1d";
  g.beginPath();
  g.arc(gx + 508, gy + 80, 36, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#d9d9d9";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(gx + 508, gy + 80, 28, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#d94a3d";
  g.beginPath();
  g.arc(gx + 508, gy + 80, 18, 0, Math.PI * 2);
  g.fill();
  // the filmstrip along the bottom
  g.fillStyle = "#1d1d1d";
  g.fillRect(0, H - 190, W, 190);
  g.fillStyle = "#2b2b2b";
  g.fillRect(0, H - 190, W, 30);
  text(g, "tether_session   15 photos / 1 selected", 18, H - 175, 13, "#9a9a9a");
  for (let i = 0; i < 11; i++) {
    const x = 18 + i * 138;
    g.fillStyle = i === 5 ? "#3d3d3d" : "#2a2a2a";
    g.fillRect(x, H - 150, 126, 130);
    if (i === 5) {
      g.strokeStyle = "#e6e6e6";
      g.lineWidth = 2;
      g.strokeRect(x, H - 150, 126, 130);
    }
    picture(g, x + 10, H - 144, 106, 118, i === 5 ? 0 : -0.35 + (i % 5) * 0.2, 1);
  }
}

/** Both screens' canvases and textures, drawn with the photograph given; call `draw` again when the photograph changes. */
export function createScreens() {
  const mon = make(1600, 900), lap = make(1536, 998);
  const monitor = new CanvasTexture(mon.c), laptop = new CanvasTexture(lap.c);
  for (const t of [monitor, laptop]) {
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
  }
  const draw = (photo: Photo) => {
    photoNow = photo;
    drawMonitor(mon.g);
    drawLaptop(lap.g);
    photoNow = null;
    monitor.needsUpdate = true;
    laptop.needsUpdate = true;
  };
  draw(null);
  return { monitor, laptop, draw, dispose: () => { monitor.dispose(); laptop.dispose(); } };
}
