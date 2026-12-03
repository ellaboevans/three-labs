/**
 * The editor's stickers (PRD-008 stage C), drawn in code with Canvas 2D paths: no picture files and
 * nothing from anyone else (RULES 3, 39), so they are the same at any size. Each one draws centred on
 * the origin inside a box `w × h`, in its colour, with a thin white edge so it reads on dark and light
 * pictures. The words on the badges are plain English ("NEW", "SALE"); nothing on them is a mark.
 */
import type { StickerId, TitleColor } from "./project";

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const STICKER_GROUPS = ["Shapes", "Pointers", "Badges", "Speech"] as const;
export type StickerGroup = (typeof STICKER_GROUPS)[number];
export const STICKER_GROUP_NAME: Record<StickerGroup, string> = {
  Shapes: "Shapes",
  Pointers: "Pointers and marks",
  Badges: "Badges",
  Speech: "Speech",
};

export interface StickerDef {
  name: string;
  group: StickerGroup;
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

/** A path built in place. */
const path = (f: (p: Path2D) => void): Path2D => {
  const p = new Path2D();
  f(p);
  return p;
};
const poly = (pts: readonly (readonly [number, number])[], k = 1, kh = k): Path2D =>
  path((p) => {
    pts.forEach(([x, y], i) => (i ? p.lineTo(x * k, y * kh) : p.moveTo(x * k, y * kh)));
    p.closePath();
  });
const disc = (x: number, y: number, r: number): Path2D => path((p) => p.arc(x, y, r, 0, Math.PI * 2));

/** A line in the sticker's colour with the white edge under it. */
function stroke(g: Ctx2D, p: Path2D, fill: string, lw: number, edge = lw * 0.55) {
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = lw + edge;
  g.strokeStyle = EDGE;
  g.stroke(p);
  g.lineWidth = lw;
  g.strokeStyle = fill;
  g.stroke(p);
  g.restore();
}
/** A detail drawn on a sticker in its ink. */
function inked(g: Ctx2D, p: Path2D, ink: string, lw: number, alpha = 1) {
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = lw;
  g.strokeStyle = ink;
  g.globalAlpha *= alpha;
  g.stroke(p);
  g.restore();
}
function dab(g: Ctx2D, p: Path2D, color: string, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.fillStyle = color;
  g.fill(p);
  g.restore();
}
/** An arrow's head at (x, y), pointing along `ang`. */
const head = (p: Path2D, x: number, y: number, ang: number, len: number) => {
  p.moveTo(x - len * Math.cos(ang - 0.6), y - len * Math.sin(ang - 0.6));
  p.lineTo(x, y);
  p.lineTo(x - len * Math.cos(ang + 0.6), y - len * Math.sin(ang + 0.6));
};
const WHITE = "rgba(255,255,255,0.92)";

export const STICKER_DEFS: Record<StickerId, StickerDef> = {
  star: { name: "Star", group: "Shapes", aspect: 1, draw: (g, w, _h, fill) => solid(g, starPath(5, w * 0.46, w * 0.2), fill, w) },
  heart: {
    name: "Heart", group: "Shapes",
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
    name: "Sparkle", group: "Shapes",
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
    name: "Arrow", group: "Pointers",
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
    name: "Circle", group: "Pointers",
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
    name: "Check", group: "Pointers",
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
    name: "New", group: "Badges",
    aspect: 1,
    draw: (g, w, _h, fill, ink, font) => {
      solid(g, starPath(14, w * 0.48, w * 0.38), fill, w);
      word(g, "NEW", 0, w * 0.26, w * 0.6, ink, font);
    },
  },
  "tag-sale": {
    name: "Sale", group: "Badges",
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
    name: "Limited", group: "Badges",
    aspect: 2.8,
    draw: (g, w, h, fill, ink, font) => {
      solid(g, roundRect(w * 0.96, h * 0.8, h * 0.4), fill, h);
      word(g, "LIMITED", 0, h * 0.38, w * 0.78, ink, font);
    },
  },
  "seal-premium": {
    name: "Premium", group: "Badges",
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
    name: "Speech", group: "Speech",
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
    name: "Underline", group: "Pointers",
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
  bolt: {
    name: "Bolt",
    group: "Shapes",
    aspect: 0.8,
    draw: (g, _w, h, fill) =>
      solid(
        g,
        poly(
          [
            [-0.04, -0.46],
            [0.24, -0.46],
            [0.06, -0.1],
            [0.3, -0.1],
            [-0.18, 0.46],
            [-0.04, 0.06],
            [-0.28, 0.06],
          ],
          h,
        ),
        fill,
        h,
      ),
  },
  flame: {
    name: "Flame",
    group: "Shapes",
    aspect: 0.82,
    draw: (g, _w, h, fill) => {
      const s = h;
      solid(
        g,
        path((p) => {
          p.moveTo(0.02 * s, -0.46 * s);
          p.bezierCurveTo(0.1 * s, -0.24 * s, 0.36 * s, -0.1 * s, 0.34 * s, 0.16 * s);
          p.bezierCurveTo(0.33 * s, 0.36 * s, 0.16 * s, 0.46 * s, 0, 0.46 * s);
          p.bezierCurveTo(-0.18 * s, 0.46 * s, -0.34 * s, 0.34 * s, -0.34 * s, 0.14 * s);
          p.bezierCurveTo(-0.34 * s, 0, -0.27 * s, -0.1 * s, -0.2 * s, -0.2 * s);
          p.bezierCurveTo(-0.19 * s, -0.08 * s, -0.14 * s, -0.03 * s, -0.08 * s, -0.04 * s);
          p.bezierCurveTo(-0.14 * s, -0.2 * s, -0.08 * s, -0.36 * s, 0.02 * s, -0.46 * s);
          p.closePath();
        }),
        fill,
        s,
      );
      dab(
        g,
        path((p) => {
          p.moveTo(0.01 * s, 0.06 * s);
          p.bezierCurveTo(0.1 * s, 0.16 * s, 0.16 * s, 0.24 * s, 0.14 * s, 0.31 * s);
          p.bezierCurveTo(0.12 * s, 0.42 * s, -0.12 * s, 0.42 * s, -0.14 * s, 0.31 * s);
          p.bezierCurveTo(-0.15 * s, 0.24 * s, -0.07 * s, 0.17 * s, 0.01 * s, 0.06 * s);
          p.closePath();
        }),
        "#ffffff",
        0.6,
      );
    },
  },
  crown: {
    name: "Crown",
    group: "Shapes",
    aspect: 1.25,
    draw: (g, w, h, fill, ink) => {
      solid(
        g,
        poly(
          [
            [-0.42, 0.38],
            [-0.46, -0.24],
            [-0.22, 0.04],
            [0, -0.42],
            [0.22, 0.04],
            [0.46, -0.24],
            [0.42, 0.38],
          ],
          w,
          h,
        ),
        fill,
        h,
      );
      inked(
        g,
        path((p) => {
          p.moveTo(-0.36 * w, 0.22 * h);
          p.lineTo(0.36 * w, 0.22 * h);
        }),
        ink,
        h * 0.05,
        0.4,
      );
    },
  },
  gem: {
    name: "Gem",
    group: "Shapes",
    aspect: 1.1,
    draw: (g, w, h, fill, ink) => {
      solid(
        g,
        poly(
          [
            [-0.46, -0.14],
            [-0.26, -0.42],
            [0.26, -0.42],
            [0.46, -0.14],
            [0, 0.44],
          ],
          w,
          h,
        ),
        fill,
        h,
      );
      inked(
        g,
        path((p) => {
          p.moveTo(-0.46 * w, -0.14 * h);
          p.lineTo(0.46 * w, -0.14 * h);
          p.moveTo(-0.26 * w, -0.42 * h);
          p.lineTo(-0.15 * w, -0.14 * h);
          p.lineTo(0, 0.44 * h);
          p.lineTo(0.15 * w, -0.14 * h);
          p.lineTo(0.26 * w, -0.42 * h);
          p.moveTo(-0.15 * w, -0.14 * h);
          p.lineTo(0, -0.42 * h);
          p.lineTo(0.15 * w, -0.14 * h);
        }),
        ink,
        h * 0.028,
        0.42,
      );
    },
  },
  sun: {
    name: "Sun",
    group: "Shapes",
    aspect: 1,
    draw: (g, w, _h, fill) => {
      stroke(
        g,
        path((p) => {
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            p.moveTo(Math.cos(a) * w * 0.34, Math.sin(a) * w * 0.34);
            p.lineTo(Math.cos(a) * w * 0.43, Math.sin(a) * w * 0.43);
          }
        }),
        fill,
        w * 0.07,
        w * 0.05,
      );
      solid(g, disc(0, 0, w * 0.23), fill, w);
    },
  },
  moon: {
    name: "Moon",
    group: "Shapes",
    aspect: 1,
    draw: (g, w, _h, fill) => {
      // a disc with a smaller disc taken out of it, towards the upper right
      const R = 0.42 * w,
        r = 0.36 * w,
        d = 0.22 * w,
        th = -0.55;
      const a = Math.acos((d * d + R * R - r * r) / (2 * d * R)),
        b = Math.acos((d * d + r * r - R * R) / (2 * d * r));
      solid(
        g,
        path((p) => {
          p.arc(0, 0, R, th + a, th - a + Math.PI * 2);
          p.arc(Math.cos(th) * d, Math.sin(th) * d, r, th - (Math.PI - b), th + (Math.PI - b) - Math.PI * 2, true);
          p.closePath();
        }),
        fill,
        w,
      );
    },
  },
  cloud: {
    name: "Cloud",
    group: "Shapes",
    aspect: 1.5,
    draw: (g, _w, h, fill) => {
      solid(
        g,
        path((p) => {
          p.arc(-0.36 * h, 0.12 * h, 0.24 * h, 0, Math.PI * 2);
          p.moveTo(0.3 * h, -0.08 * h);
          p.arc(-0.02 * h, -0.08 * h, 0.32 * h, 0, Math.PI * 2);
          p.moveTo(0.6 * h, 0.12 * h);
          p.arc(0.36 * h, 0.12 * h, 0.24 * h, 0, Math.PI * 2);
          p.rect(-0.36 * h, 0.1 * h, 0.72 * h, 0.26 * h);
        }),
        fill,
        h,
      );
    },
  },
  drop: {
    name: "Drop",
    group: "Shapes",
    aspect: 0.8,
    draw: (g, _w, h, fill) => {
      const s = h;
      solid(
        g,
        path((p) => {
          p.moveTo(0, -0.46 * s);
          p.bezierCurveTo(0.12 * s, -0.22 * s, 0.32 * s, -0.02 * s, 0.32 * s, 0.16 * s);
          p.bezierCurveTo(0.32 * s, 0.34 * s, 0.18 * s, 0.46 * s, 0, 0.46 * s);
          p.bezierCurveTo(-0.18 * s, 0.46 * s, -0.32 * s, 0.34 * s, -0.32 * s, 0.16 * s);
          p.bezierCurveTo(-0.32 * s, -0.02 * s, -0.12 * s, -0.22 * s, 0, -0.46 * s);
          p.closePath();
        }),
        fill,
        s,
      );
      inked(
        g,
        path((p) => p.arc(0, 0.16 * s, 0.2 * s, Math.PI * 0.55, Math.PI * 0.95)),
        "#ffffff",
        s * 0.05,
        0.75,
      );
    },
  },
  flower: {
    name: "Flower",
    group: "Shapes",
    aspect: 1,
    draw: (g, w, _h, fill) => {
      solid(
        g,
        path((p) => {
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3 - Math.PI / 2,
              x = Math.cos(a) * w * 0.25,
              y = Math.sin(a) * w * 0.25;
            p.moveTo(x + w * 0.18, y);
            p.arc(x, y, w * 0.18, 0, Math.PI * 2);
          }
          p.moveTo(w * 0.2, 0);
          p.arc(0, 0, w * 0.2, 0, Math.PI * 2);
        }),
        fill,
        w,
      );
      dab(g, disc(0, 0, w * 0.12), WHITE);
    },
  },
  smile: {
    name: "Smile",
    group: "Shapes",
    aspect: 1,
    draw: (g, w, _h, fill, ink) => {
      solid(g, disc(0, 0, w * 0.44), fill, w);
      dab(g, disc(-w * 0.15, -w * 0.1, w * 0.05), ink);
      dab(g, disc(w * 0.15, -w * 0.1, w * 0.05), ink);
      inked(
        g,
        path((p) => p.arc(0, w * 0.02, w * 0.22, Math.PI * 0.14, Math.PI * 0.86)),
        ink,
        w * 0.06,
      );
    },
  },
  note: {
    name: "Music",
    group: "Shapes",
    aspect: 1,
    draw: (g, w, _h, fill) => {
      solid(
        g,
        path((p) => {
          p.ellipse(-0.21 * w, 0.29 * w, 0.14 * w, 0.105 * w, -0.35, 0, Math.PI * 2);
          p.moveTo(0.39 * w, 0.2 * w);
          p.ellipse(0.25 * w, 0.2 * w, 0.14 * w, 0.105 * w, -0.35, 0, Math.PI * 2);
          p.rect(-0.145 * w, -0.3 * w, 0.07 * w, 0.58 * w);
          p.rect(0.315 * w, -0.4 * w, 0.07 * w, 0.6 * w);
          p.moveTo(-0.145 * w, -0.32 * w);
          p.lineTo(0.385 * w, -0.44 * w);
          p.lineTo(0.385 * w, -0.27 * w);
          p.lineTo(-0.145 * w, -0.15 * w);
          p.closePath();
        }),
        fill,
        w,
      );
    },
  },
  pin: {
    name: "Pin",
    group: "Shapes",
    aspect: 0.8,
    draw: (g, _w, h, fill) => {
      solid(
        g,
        path((p) => {
          p.arc(0, -0.14 * h, 0.3 * h, Math.PI * 0.82, Math.PI * 0.18);
          p.lineTo(0, 0.46 * h);
          p.closePath();
        }),
        fill,
        h,
      );
      dab(g, disc(0, -0.14 * h, 0.11 * h), WHITE);
    },
  },
  bell: {
    name: "Bell",
    group: "Shapes",
    aspect: 1,
    draw: (g, w, _h, fill) => {
      solid(
        g,
        path((p) => {
          p.arc(0, 0.33 * w, 0.085 * w, 0, Math.PI * 2);
          p.moveTo(0.055 * w, -0.4 * w);
          p.arc(0, -0.4 * w, 0.055 * w, 0, Math.PI * 2);
          p.moveTo(-0.38 * w, 0.26 * w);
          p.bezierCurveTo(-0.22 * w, 0.1 * w, -0.3 * w, -0.38 * w, 0, -0.38 * w);
          p.bezierCurveTo(0.3 * w, -0.38 * w, 0.22 * w, 0.1 * w, 0.38 * w, 0.26 * w);
          p.closePath();
        }),
        fill,
        w,
      );
    },
  },
  gift: {
    name: "Gift",
    group: "Shapes",
    aspect: 1,
    draw: (g, w, _h, fill) => {
      stroke(
        g,
        path((p) => {
          p.ellipse(-0.12 * w, -0.33 * w, 0.11 * w, 0.07 * w, 0.5, 0, Math.PI * 2);
          p.moveTo(0.22 * w, -0.3 * w);
          p.ellipse(0.12 * w, -0.33 * w, 0.11 * w, 0.07 * w, -0.5, 0, Math.PI * 2);
        }),
        fill,
        w * 0.05,
      );
      solid(
        g,
        path((p) => {
          p.roundRect(-0.36 * w, -0.1 * w, 0.72 * w, 0.54 * w, w * 0.04);
          p.roundRect(-0.42 * w, -0.25 * w, 0.84 * w, 0.17 * w, w * 0.04);
        }),
        fill,
        w,
      );
      dab(
        g,
        path((p) => p.rect(-0.06 * w, -0.25 * w, 0.12 * w, 0.69 * w)),
        WHITE,
      );
    },
  },
  bag: {
    name: "Bag",
    group: "Shapes",
    aspect: 0.9,
    draw: (g, _w, h, fill, ink) => {
      stroke(
        g,
        path((p) => p.arc(0, -0.16 * h, 0.16 * h, Math.PI, Math.PI * 2)),
        fill,
        h * 0.055,
      );
      solid(
        g,
        poly(
          [
            [-0.3, -0.16],
            [0.3, -0.16],
            [0.36, 0.44],
            [-0.36, 0.44],
          ],
          h,
        ),
        fill,
        h,
      );
      inked(
        g,
        path((p) => p.arc(0, -0.04 * h, 0.13 * h, 0, Math.PI)),
        ink,
        h * 0.04,
        0.45,
      );
    },
  },
  camera: {
    name: "Camera",
    group: "Shapes",
    aspect: 1.25,
    draw: (g, w, h, fill, ink) => {
      solid(
        g,
        path((p) => {
          p.roundRect(-0.16 * w, -0.42 * h, 0.32 * w, 0.2 * h, h * 0.05);
          p.roundRect(-0.44 * w, -0.27 * h, 0.88 * w, 0.68 * h, h * 0.1);
        }),
        fill,
        h,
      );
      dab(g, disc(0, 0.07 * h, 0.22 * h), WHITE);
      dab(g, disc(0, 0.07 * h, 0.12 * h), ink);
    },
  },
  clock: {
    name: "Clock",
    group: "Shapes",
    aspect: 1,
    draw: (g, w, _h, fill, ink) => {
      solid(g, disc(0, 0, w * 0.44), fill, w);
      inked(
        g,
        path((p) => {
          p.moveTo(0, -w * 0.27);
          p.lineTo(0, 0);
          p.lineTo(w * 0.18, w * 0.1);
        }),
        ink,
        w * 0.07,
      );
    },
  },
  play: {
    name: "Play",
    group: "Shapes",
    aspect: 1,
    draw: (g, w, _h, fill, ink) => {
      solid(g, disc(0, 0, w * 0.44), fill, w);
      g.lineJoin = "round";
      dab(
        g,
        poly(
          [
            [-0.11, -0.2],
            [0.23, 0],
            [-0.11, 0.2],
          ],
          w,
        ),
        ink,
      );
    },
  },
  "arrow-curve": {
    name: "Curved arrow",
    group: "Pointers",
    aspect: 1.2,
    draw: (g, w, h, fill) => {
      const cx = -0.22 * w,
        cy = -0.58 * h,
        ex = 0.3 * w,
        ey = 0.12 * h;
      stroke(
        g,
        path((p) => {
          p.moveTo(-0.4 * w, 0.34 * h);
          p.quadraticCurveTo(cx, cy, ex, ey);
          head(p, ex, ey, Math.atan2(ey - cy, ex - cx), h * 0.26);
        }),
        fill,
        h * 0.09,
      );
    },
  },
  chevrons: {
    name: "Chevrons",
    group: "Pointers",
    aspect: 1.5,
    draw: (g, w, h, fill) =>
      stroke(
        g,
        path((p) => {
          for (const i of [-1, 0, 1]) {
            p.moveTo(i * 0.27 * w - 0.09 * w, -0.3 * h);
            p.lineTo(i * 0.27 * w + 0.09 * w, 0);
            p.lineTo(i * 0.27 * w - 0.09 * w, 0.3 * h);
          }
        }),
        fill,
        h * 0.12,
      ),
  },
  scribble: {
    name: "Scribble",
    group: "Pointers",
    aspect: 1.5,
    draw: (g, w, h, fill) =>
      stroke(
        g,
        path((p) => {
          // an oval drawn by hand: a little more than once round, drifting outwards
          for (let i = 0; i <= 60; i++) {
            const a = (i / 60) * Math.PI * 2.3 - 2.2,
              k = 0.86 + 0.14 * (i / 60);
            const x = Math.cos(a) * 0.43 * w * k,
              y = Math.sin(a) * 0.38 * h * k + Math.sin(a * 2) * 0.02 * h;
            if (i) p.lineTo(x, y);
            else p.moveTo(x, y);
          }
        }),
        fill,
        h * 0.07,
      ),
  },
  corners: {
    name: "Focus corners",
    group: "Pointers",
    aspect: 1.3,
    draw: (g, w, h, fill) =>
      stroke(
        g,
        path((p) => {
          for (const sx of [-1, 1])
            for (const sy of [-1, 1]) {
              p.moveTo(sx * 0.42 * w, sy * 0.16 * h);
              p.lineTo(sx * 0.42 * w, sy * 0.4 * h);
              p.lineTo(sx * 0.24 * w, sy * 0.4 * h);
            }
        }),
        fill,
        h * 0.07,
      ),
  },
  cross: {
    name: "Cross",
    group: "Pointers",
    aspect: 1,
    draw: (g, w, _h, fill, ink) => {
      solid(g, disc(0, 0, w * 0.44), fill, w);
      inked(
        g,
        path((p) => {
          p.moveTo(-w * 0.16, -w * 0.16);
          p.lineTo(w * 0.16, w * 0.16);
          p.moveTo(w * 0.16, -w * 0.16);
          p.lineTo(-w * 0.16, w * 0.16);
        }),
        ink,
        w * 0.09,
      );
    },
  },
  bang: {
    name: "Attention",
    group: "Pointers",
    aspect: 1.1,
    draw: (g, w, h, fill, ink) => {
      g.lineJoin = "round";
      solid(
        g,
        poly(
          [
            [0, -0.42],
            [0.46, 0.38],
            [-0.46, 0.38],
          ],
          w,
          h,
        ),
        fill,
        h,
      );
      inked(
        g,
        path((p) => {
          p.moveTo(0, -0.14 * h);
          p.lineTo(0, 0.1 * h);
        }),
        ink,
        h * 0.09,
      );
      dab(g, disc(0, 0.25 * h, 0.05 * h), ink);
    },
  },
  question: {
    name: "Question",
    group: "Pointers",
    aspect: 1,
    draw: (g, w, _h, fill, ink) => {
      solid(g, disc(0, 0, w * 0.44), fill, w);
      inked(
        g,
        path((p) => {
          p.arc(0, -w * 0.1, w * 0.13, Math.PI, Math.PI * 2.35);
          p.lineTo(0, w * 0.08);
        }),
        ink,
        w * 0.08,
      );
      dab(g, disc(0, w * 0.24, w * 0.05), ink);
    },
  },
  "pill-hot": {
    name: "Hot",
    group: "Badges",
    aspect: 2.1,
    draw: (g, w, h, fill, ink, font) => {
      solid(g, roundRect(w * 0.96, h * 0.8, h * 0.4), fill, h);
      word(g, "HOT", 0, h * 0.46, w * 0.62, ink, font);
    },
  },
  "ribbon-best": {
    name: "Best seller",
    group: "Badges",
    aspect: 3.4,
    draw: (g, w, h, fill, ink, font) => {
      g.lineJoin = "round";
      solid(
        g,
        poly(
          [
            [-0.48, -0.36],
            [0.48, -0.36],
            [0.43, 0],
            [0.48, 0.36],
            [-0.48, 0.36],
            [-0.43, 0],
          ],
          w,
          h,
        ),
        fill,
        h,
      );
      word(g, "BEST SELLER", 0, h * 0.36, w * 0.74, ink, font);
    },
  },
  "stamp-soldout": {
    name: "Sold out",
    group: "Badges",
    aspect: 2.3,
    draw: (g, w, h, fill, _ink, font) => {
      g.rotate(-0.12);
      stroke(g, roundRect(w * 0.84, h * 0.62, h * 0.1), fill, h * 0.07, h * 0.06);
      g.save();
      g.shadowColor = SHADE;
      g.shadowBlur = h * 0.08;
      g.lineJoin = "round";
      g.lineWidth = h * 0.07;
      g.strokeStyle = EDGE;
      g.font = `800 ${h * 0.34}px ${font}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.strokeText("SOLD OUT", 0, 0, w * 0.72);
      g.restore();
      g.font = `800 ${h * 0.34}px ${font}`;
      g.fillStyle = fill;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("SOLD OUT", 0, 0, w * 0.72);
    },
  },
  "roundel-free": {
    name: "Free",
    group: "Badges",
    aspect: 1,
    draw: (g, w, _h, fill, ink, font) => {
      solid(g, disc(0, 0, w * 0.46), fill, w);
      g.save();
      g.setLineDash([w * 0.035, w * 0.035]);
      inked(g, disc(0, 0, w * 0.37), ink, w * 0.018, 0.55);
      g.restore();
      word(g, "FREE", 0, w * 0.24, w * 0.58, ink, font);
    },
  },
  "button-shop": {
    name: "Shop now",
    group: "Badges",
    aspect: 3.1,
    draw: (g, w, h, fill, ink, font) => {
      solid(g, roundRect(w * 0.96, h * 0.76, h * 0.2), fill, h);
      g.save();
      g.translate(-w * 0.05, 0);
      word(g, "SHOP NOW", 0, h * 0.36, w * 0.62, ink, font);
      g.restore();
      inked(
        g,
        path((p) => {
          p.moveTo(w * 0.34, -h * 0.13);
          p.lineTo(w * 0.385, 0);
          p.lineTo(w * 0.34, h * 0.13);
        }),
        ink,
        h * 0.07,
      );
    },
  },
  "banner-arrival": {
    name: "New arrival",
    group: "Badges",
    aspect: 3.4,
    draw: (g, w, h, fill, ink, font) => {
      g.lineJoin = "round";
      for (const s of [-1, 1]) {
        solid(
          g,
          poly(
            [
              [s * 0.485, -0.14],
              [s * 0.36, -0.14],
              [s * 0.36, 0.42],
              [s * 0.485, 0.42],
              [s * 0.445, 0.14],
            ],
            w,
            h,
          ),
          fill,
          h,
        );
        dab(
          g,
          poly(
            [
              [s * 0.4, 0.26],
              [s * 0.36, 0.42],
              [s * 0.4, 0.42],
            ],
            w,
            h,
          ),
          "#000000",
          0.3,
        );
      }
      solid(g, roundRect(w * 0.8, h * 0.62, h * 0.06), fill, h);
      g.save();
      g.translate(0, -h * 0.0);
      word(g, "NEW ARRIVAL", 0, h * 0.32, w * 0.7, ink, font);
      g.restore();
    },
  },
  "seal-handmade": {
    name: "Handmade",
    group: "Badges",
    aspect: 1,
    draw: (g, w, _h, fill, ink, font) => {
      solid(
        g,
        path((p) => {
          for (let i = 0; i <= 96; i++) {
            const a = (i / 96) * Math.PI * 2,
              r = w * (0.45 + 0.025 * Math.cos(a * 14));
            if (i) p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            else p.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          p.closePath();
        }),
        fill,
        w,
      );
      inked(g, disc(0, 0, w * 0.35), ink, w * 0.018, 0.5);
      word(g, "HAND", -w * 0.085, w * 0.15, w * 0.5, ink, font);
      word(g, "MADE", w * 0.085, w * 0.15, w * 0.5, ink, font);
    },
  },
  "rosette-top": {
    name: "Top pick",
    group: "Badges",
    aspect: 0.86,
    draw: (g, w, h, fill, ink, font) => {
      g.lineJoin = "round";
      solid(
        g,
        poly(
          [
            [-0.3, 0.05],
            [-0.02, 0.1],
            [-0.1, 0.47],
            [-0.22, 0.36],
            [-0.36, 0.42],
          ],
          w,
          h,
        ),
        fill,
        w,
      );
      solid(
        g,
        poly(
          [
            [0.3, 0.05],
            [0.02, 0.1],
            [0.1, 0.47],
            [0.22, 0.36],
            [0.36, 0.42],
          ],
          w,
          h,
        ),
        fill,
        w,
      );
      g.save();
      g.translate(0, -h * 0.1);
      solid(g, starPath(16, w * 0.47, w * 0.41), fill, w);
      inked(g, disc(0, 0, w * 0.33), ink, w * 0.02, 0.5);
      word(g, "TOP", -w * 0.06, w * 0.2, w * 0.5, ink, font);
      word(g, "PICK", w * 0.12, w * 0.12, w * 0.44, ink, font);
      g.restore();
    },
  },
  rating: {
    name: "Five stars",
    group: "Badges",
    aspect: 4.4,
    draw: (g, w, h, fill) => {
      for (let i = -2; i <= 2; i++) {
        g.save();
        g.translate(i * w * 0.195, 0);
        solid(g, starPath(5, h * 0.42, h * 0.19), fill, h);
        g.restore();
      }
    },
  },
  "leaf-eco": {
    name: "Eco",
    group: "Badges",
    aspect: 2.3,
    draw: (g, w, h, fill, ink, font) => {
      solid(g, roundRect(w * 0.96, h * 0.8, h * 0.4), fill, h);
      dab(
        g,
        path((p) => {
          p.moveTo(-0.36 * w, 0.2 * h);
          p.quadraticCurveTo(-0.38 * w, -0.24 * h, -0.15 * w, -0.24 * h);
          p.quadraticCurveTo(-0.14 * w, 0.2 * h, -0.36 * w, 0.2 * h);
          p.closePath();
        }),
        ink,
      );
      g.save();
      g.translate(w * 0.13, 0);
      word(g, "ECO", 0, h * 0.44, w * 0.46, ink, font);
      g.restore();
    },
  },
  "pill-link": {
    name: "Link in bio",
    group: "Badges",
    aspect: 3.6,
    draw: (g, w, h, fill, ink, font) => {
      solid(g, roundRect(w * 0.97, h * 0.76, h * 0.38), fill, h);
      word(g, "LINK IN BIO", 0, h * 0.36, w * 0.76, ink, font);
    },
  },
  "bubble-thanks": {
    name: "Thank you",
    group: "Speech",
    aspect: 1.7,
    draw: (g, w, h, fill, ink, font) => {
      solid(
        g,
        path((p) => {
          p.roundRect(-w * 0.46, -h * 0.44, w * 0.92, h * 0.66, h * 0.3);
          p.moveTo(w * 0.14, h * 0.2);
          p.lineTo(w * 0.26, h * 0.46);
          p.lineTo(w * 0.0, h * 0.2);
        }),
        fill,
        h,
      );
      word(g, "THANK YOU", -h * 0.11, h * 0.26, w * 0.76, ink, font);
    },
  },
  "bubble-hello": {
    name: "Hello",
    group: "Speech",
    aspect: 1.45,
    draw: (g, w, h, fill, ink, font) => {
      solid(
        g,
        path((p) => {
          p.ellipse(0, -h * 0.08, w * 0.46, h * 0.36, 0, 0, Math.PI * 2);
          p.moveTo(-w * 0.22, h * 0.2);
          p.lineTo(-w * 0.3, h * 0.46);
          p.lineTo(-w * 0.04, h * 0.26);
        }),
        fill,
        h,
      );
      word(g, "HELLO", -h * 0.08, h * 0.3, w * 0.66, ink, font);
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
