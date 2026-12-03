/**
 * The editor's stickers (PRD-008 stage C), drawn in code with Canvas 2D paths: no picture files and
 * nothing from anyone else (RULES 3, 39), so they are the same at any size. Each one draws centred on
 * the origin inside a box `w × h`, in its colour, with a thin white edge so it reads on dark and light
 * pictures. The words on the badges are plain English ("NEW", "SALE"); nothing on them is a mark.
 */
import type { StickerId, TitleColor } from "./project";

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface StickerDef {
  name: string;
  /** Width over height of its box. */
  aspect: number;
  draw: (g: Ctx2D, w: number, h: number, fill: string, ink: string, font: string) => void;
}

/** The colours a sticker can take, and the ink for words on it. */
export const STICKER_HEX: Record<TitleColor, string> = { white: "#ffffff", black: "#161616", amber: "#ffc94d", rose: "#ff7a90", sky: "#6cc4ff" };
const inkOn = (c: TitleColor) => (c === "black" ? "#ffffff" : "#161616");

const EDGE = "rgba(255,255,255,0.95)";
const SHADE = "rgba(0,0,0,0.35)";

/** Fill a path with a soft shadow and a white edge under it. */
function solid(g: Ctx2D, path: Path2D, fill: string, w: number) {
  g.save();
  g.shadowColor = SHADE;
  g.shadowBlur = w * 0.06;
  g.shadowOffsetY = w * 0.02;
  g.lineJoin = "round";
  g.lineWidth = w * 0.06;
  g.strokeStyle = EDGE;
  g.stroke(path);
  g.restore();
  g.fillStyle = fill;
  g.fill(path);
}

/** Words centred at (0, y), shrunk to fit `maxW`. */
function word(g: Ctx2D, text: string, y: number, px: number, maxW: number, ink: string, font: string) {
  g.font = `800 ${px}px ${font}`;
  const m = g.measureText(text).width;
  if (m > maxW) g.font = `800 ${Math.max(4, (px * maxW) / m)}px ${font}`;
  g.fillStyle = ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 0, y);
}

function starPath(points: number, outer: number, inner: number, turn = -Math.PI / 2): Path2D {
  const p = new Path2D();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = turn + (i * Math.PI) / points;
    if (i) p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else p.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  p.closePath();
  return p;
}

function roundRect(w: number, h: number, r: number): Path2D {
  const p = new Path2D();
  p.roundRect(-w / 2, -h / 2, w, h, r);
  return p;
}

export const STICKER_DEFS: Record<StickerId, StickerDef> = {
  star: { name: "Star", aspect: 1, draw: (g, w, _h, fill) => solid(g, starPath(5, w * 0.46, w * 0.2), fill, w) },
  heart: {
    name: "Heart",
    aspect: 1.1,
    draw: (g, w, h, fill) => {
      const p = new Path2D();
      const s = Math.min(w / 1.1, h);
      p.moveTo(0, s * 0.38);
      p.bezierCurveTo(-s * 0.55, s * 0.02, -s * 0.5, -s * 0.42, -s * 0.24, -s * 0.42);
      p.bezierCurveTo(-s * 0.08, -s * 0.42, 0, -s * 0.3, 0, -s * 0.22);
      p.bezierCurveTo(0, -s * 0.3, s * 0.08, -s * 0.42, s * 0.24, -s * 0.42);
      p.bezierCurveTo(s * 0.5, -s * 0.42, s * 0.55, s * 0.02, 0, s * 0.38);
      p.closePath();
      solid(g, p, fill, w);
    },
  },
  sparkle: {
    name: "Sparkle",
    aspect: 1,
    draw: (g, w, _h, fill) => {
      const big = starPath(4, w * 0.36, w * 0.08, 0);
      solid(g, big, fill, w);
      g.save();
      g.translate(w * 0.3, -w * 0.3);
      solid(g, starPath(4, w * 0.14, w * 0.035, 0), fill, w);
      g.restore();
      g.save();
      g.translate(-w * 0.3, w * 0.28);
      solid(g, starPath(4, w * 0.1, w * 0.025, 0), fill, w);
      g.restore();
    },
  },
  arrow: {
    name: "Arrow",
    aspect: 2,
    draw: (g, w, h, fill) => {
      const p = new Path2D();
      const t = h * 0.22;
      p.moveTo(-w * 0.46, -t);
      p.lineTo(w * 0.12, -t);
      p.lineTo(w * 0.12, -h * 0.42);
      p.lineTo(w * 0.46, 0);
      p.lineTo(w * 0.12, h * 0.42);
      p.lineTo(w * 0.12, t);
      p.lineTo(-w * 0.46, t);
      p.closePath();
      solid(g, p, fill, h);
    },
  },
  ring: {
    name: "Circle",
    aspect: 1,
    draw: (g, w, _h, fill) => {
      g.save();
      g.lineWidth = w * 0.11;
      g.strokeStyle = EDGE;
      g.beginPath();
      g.arc(0, 0, w * 0.4, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = w * 0.07;
      g.strokeStyle = fill;
      g.stroke();
      g.restore();
    },
  },
  check: {
    name: "Check",
    aspect: 1,
    draw: (g, w, _h, fill, ink) => {
      const c = new Path2D();
      c.arc(0, 0, w * 0.44, 0, Math.PI * 2);
      solid(g, c, fill, w);
      g.save();
      g.lineCap = "round";
      g.lineJoin = "round";
      g.lineWidth = w * 0.09;
      g.strokeStyle = ink;
      g.beginPath();
      g.moveTo(-w * 0.2, w * 0.01);
      g.lineTo(-w * 0.05, w * 0.16);
      g.lineTo(w * 0.22, -w * 0.14);
      g.stroke();
      g.restore();
    },
  },
  "burst-new": {
    name: "New",
    aspect: 1,
    draw: (g, w, _h, fill, ink, font) => {
      solid(g, starPath(14, w * 0.48, w * 0.38), fill, w);
      word(g, "NEW", 0, w * 0.26, w * 0.6, ink, font);
    },
  },
  "tag-sale": {
    name: "Sale",
    aspect: 1.7,
    draw: (g, w, h, fill, ink, font) => {
      const p = new Path2D();
      const r = h * 0.12;
      p.moveTo(-w * 0.48, 0);
      p.lineTo(-w * 0.26, -h * 0.42);
      p.lineTo(w * 0.48 - r, -h * 0.42);
      p.quadraticCurveTo(w * 0.48, -h * 0.42, w * 0.48, -h * 0.42 + r);
      p.lineTo(w * 0.48, h * 0.42 - r);
      p.quadraticCurveTo(w * 0.48, h * 0.42, w * 0.48 - r, h * 0.42);
      p.lineTo(-w * 0.26, h * 0.42);
      p.closePath();
      p.moveTo(-w * 0.23 + h * 0.08, 0);
      p.arc(-w * 0.23, 0, h * 0.08, 0, Math.PI * 2, true);
      solid(g, p, fill, h);
      g.save();
      g.translate(w * 0.08, 0);
      word(g, "SALE", 0, h * 0.42, w * 0.56, ink, font);
      g.restore();
    },
  },
  "pill-limited": {
    name: "Limited",
    aspect: 2.8,
    draw: (g, w, h, fill, ink, font) => {
      solid(g, roundRect(w * 0.96, h * 0.8, h * 0.4), fill, h);
      word(g, "LIMITED", 0, h * 0.38, w * 0.78, ink, font);
    },
  },
  "seal-premium": {
    name: "Premium",
    aspect: 1,
    draw: (g, w, _h, fill, ink, font) => {
      const p = new Path2D();
      const n = 24;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = w * (i % 2 ? 0.44 : 0.48);
        if (i) p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else p.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      p.closePath();
      solid(g, p, fill, w);
      g.save();
      g.lineWidth = w * 0.02;
      g.strokeStyle = ink;
      g.globalAlpha = 0.5;
      g.beginPath();
      g.arc(0, 0, w * 0.36, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      word(g, "PREMIUM", 0, w * 0.12, w * 0.58, ink, font);
    },
  },
  bubble: {
    name: "Speech",
    aspect: 1.3,
    draw: (g, w, h, fill, ink, font) => {
      const p = new Path2D();
      p.roundRect(-w * 0.46, -h * 0.44, w * 0.92, h * 0.68, h * 0.24);
      p.moveTo(-w * 0.16, h * 0.22);
      p.lineTo(-w * 0.24, h * 0.46);
      p.lineTo(w * 0.04, h * 0.22);
      solid(g, p, fill, h);
      word(g, "WOW!", -h * 0.1, h * 0.32, w * 0.7, ink, font);
    },
  },
  underline: {
    name: "Underline",
    aspect: 3.2,
    draw: (g, w, h, fill) => {
      const p = new Path2D();
      p.moveTo(-w * 0.46, h * 0.1);
      p.bezierCurveTo(-w * 0.2, -h * 0.25, w * 0.15, h * 0.25, w * 0.46, -h * 0.2);
      g.save();
      g.lineCap = "round";
      g.lineWidth = h * 0.34;
      g.strokeStyle = EDGE;
      g.stroke(p);
      g.lineWidth = h * 0.22;
      g.strokeStyle = fill;
      g.stroke(p);
      g.restore();
    },
  },
};

/** Draw a sticker centred on the origin, `w` wide (its height follows its shape). */
export function drawSticker(g: Ctx2D, id: StickerId, w: number, color: TitleColor, font: string): void {
  const d = STICKER_DEFS[id];
  if (!d) return;
  g.save();
  d.draw(g, w, w / d.aspect, STICKER_HEX[color], inkOn(color), font);
  g.restore();
}
