/**
 * One frame of the edit, drawn with Canvas 2D (ADR-015 §3): the clip on screen (or two, mixed by a
 * transition), each with its fit, motion, transform, look, adjustments and effects; then the
 * overlays (logos and stickers); then the titles. The preview and the export call the same
 * function, so what plays in the editor is what the file shows. No shaders (RULES 26): looks,
 * adjustments, effects and transitions are the canvas's own filters, gradients, blend modes and clip
 * paths, and anything random is seeded (RULES 29). Everything is sized as a share of the frame, so a
 * 4K export shows what the preview showed.
 *
 * It also says where each item was drawn (`Box`), so the preview can put handles on the selected
 * one and find what was clicked.
 */
import { mulberry32 } from "../../dataviz/rng";
import { clipFade, titleAlpha, titlePose, transformAt, type Clip, type ClipAmount, type CropSide, type Fit, type ItemKind, type Look, type Motion, type Overlay, type Title, type TitleColor, type TitlePlace, type TitlePose, type TitleSize, type TitleStyle, type TransitionKind } from "./project";
import { drawSticker, STICKER_DEFS } from "./stickers";

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a picture `sw × sh` goes to fit whole inside `W × H`, centred (the rest is black). */
export function fitContain(sw: number, sh: number, W: number, H: number): Rect {
  if (sw <= 0 || sh <= 0) return { x: 0, y: 0, w: W, h: H };
  const k = Math.min(W / sw, H / sh);
  const w = sw * k, h = sh * k;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}
/** Where it goes to fill `W × H`, centred (its edges are cut off). */
export function fitCover(sw: number, sh: number, W: number, H: number): Rect {
  if (sw <= 0 || sh <= 0) return { x: 0, y: 0, w: W, h: H };
  const k = Math.max(W / sw, H / sh);
  const w = sw * k, h = sh * k;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}
export const fitRect = (fit: Fit, sw: number, sh: number, W: number, H: number) => (fit === "cover" ? fitCover(sw, sh, W, H) : fitContain(sw, sh, W, H));

/** The most a motion enlarges the picture (so the preview decodes frames large enough). */
export const MOTION_SCALE = 1.15;
export interface MotionAt {
  scale: number;
  /** Sideways and down, as shares of the frame's width and height. */
  dx: number;
  dy: number;
  /** Degrees, clockwise. */
  rot: number;
}
/**
 * A clip's move at `u` (0 at its start, 1 at its end) and `local` seconds into it. The slow moves
 * (zooms and pans) span the clip; the rhythmic ones (sway, pulse, shake) go by the seconds. Never
 * larger than `MOTION_SCALE`, and never so far that the picture's edge shows.
 */
export function motionAt(motion: Motion, u: number, local = 0): MotionAt {
  const k = Math.min(1, Math.max(0, u));
  const at = (scale: number, dx = 0, dy = 0, rot = 0): MotionAt => ({
    scale,
    dx,
    dy,
    rot,
  });
  switch (motion) {
    case "zoomIn":
      return at(1 + (MOTION_SCALE - 1) * k);
    case "zoomOut":
      return at(MOTION_SCALE - (MOTION_SCALE - 1) * k);
    case "panLeft":
      return at(1.12, (0.5 - k) * 0.12);
    case "panRight":
      return at(1.12, (k - 0.5) * 0.12);
    case "panUp":
      return at(1.12, 0, (0.5 - k) * 0.12);
    case "panDown":
      return at(1.12, 0, (k - 0.5) * 0.12);
    case "sway":
      // a slow rock, like a camera held by hand
      return at(1.1, 0.012 * Math.sin(local * 0.7), 0, 1.4 * Math.sin(local * 0.9));
    case "pulse": {
      // a beat every 0.75 s: in at once, easing back
      const ph = (((local % 0.75) + 0.75) % 0.75) / 0.75;
      return at(1 + 0.08 * (1 - ph) ** 3);
    }
    case "shake":
      // sines that never line up, so it does not look like a loop (no random numbers: the same at any frame rate)
      return at(1.07, 0.0075 * (Math.sin(local * 31) + 0.6 * Math.sin(local * 47 + 1.3)), 0.0075 * (Math.sin(local * 37 + 0.7) + 0.6 * Math.sin(local * 53 + 2.1)), 0.3 * Math.sin(local * 29 + 0.4));
    default:
      return at(1);
  }
}

/** Each look as filter steps (the canvas's CSS-style filters). */
export const LOOK_FILTER: Record<Look, string> = {
  none: "",
  vivid: "saturate(1.35) contrast(1.08)",
  punch: "contrast(1.22) saturate(1.5)",
  neon: "saturate(1.9) contrast(1.15) hue-rotate(-10deg)",
  warm: "sepia(0.25) saturate(1.15)",
  golden: "saturate(1.15) contrast(1.04) brightness(1.03)",
  ember: "contrast(1.12) saturate(1.1)",
  rose: "brightness(1.04) saturate(1.05)",
  cool: "hue-rotate(12deg) saturate(1.05) brightness(1.02)",
  frost: "saturate(0.8) brightness(1.07) contrast(0.96)",
  teal: "contrast(1.08) saturate(1.08)",
  dusk: "brightness(0.9) contrast(1.1) saturate(0.9)",
  mono: "grayscale(1) contrast(1.1)",
  noir: "grayscale(1) contrast(1.45) brightness(0.92)",
  sepia: "sepia(0.92) contrast(0.96)",
  vintage: "sepia(0.55) contrast(0.92) brightness(1.05) saturate(0.85)",
  fade: "contrast(0.82) brightness(1.08) saturate(0.8)",
  matte: "contrast(0.86) brightness(1.1) saturate(0.88) sepia(0.12)",
  pastel: "saturate(0.72) brightness(1.12) contrast(0.88)",
};
/**
 * A look's wash: one colour laid over the picture (and only the picture) with a blend mode, after
 * its filter. Only modes that leave black black, so the bars beside a fitted clip stay black.
 */
export const LOOK_WASH: Partial<Record<Look, readonly [color: string, mode: "soft-light" | "overlay" | "multiply", alpha: number]>> = {
  golden: ["#ffb347", "soft-light", 0.5],
  ember: ["#ff5a2a", "soft-light", 0.42],
  rose: ["#ff7f9f", "soft-light", 0.42],
  frost: ["#9fd6ff", "soft-light", 0.5],
  teal: ["#13b5b1", "soft-light", 0.45],
  dusk: ["#4338ca", "soft-light", 0.45],
};
export const LOOK_NAME: Record<Look, string> = {
  none: "None",
  vivid: "Vivid",
  punch: "Punch",
  neon: "Neon",
  warm: "Warm",
  golden: "Golden hour",
  ember: "Ember",
  rose: "Rose",
  cool: "Cool",
  frost: "Frost",
  teal: "Teal",
  dusk: "Dusk",
  mono: "Black & white",
  noir: "Noir",
  sepia: "Sepia",
  vintage: "Vintage",
  fade: "Faded",
  matte: "Matte",
  pastel: "Pastel",
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** A clip's whole filter: its look, then brightness, contrast, saturation, then blur (in pixels of a frame `H` high). "none" when nothing changes. */
export function clipFilter(c: Pick<Clip, "look" | "brightness" | "contrast" | "saturation" | "blur">, H: number): string {
  const parts: string[] = [];
  if (LOOK_FILTER[c.look]) parts.push(LOOK_FILTER[c.look]);
  if (c.brightness) parts.push(`brightness(${r3(1 + c.brightness * 0.5)})`);
  if (c.contrast) parts.push(`contrast(${r3(1 + c.contrast * 0.5)})`);
  if (c.saturation) parts.push(`saturate(${r3(1 + c.saturation)})`);
  if (c.blur) parts.push(`blur(${r3(c.blur * 0.012 * H)}px)`);
  return parts.join(" ") || "none";
}

/** Title sizes as a share of the frame's short side, and where they sit, as a share of its height. */
export const TITLE_PX: Record<TitleSize, number> = { s: 0.05, m: 0.075, l: 0.11 };
export const TITLE_Y: Record<TitlePlace, number> = { top: 0.15, middle: 0.5, bottom: 0.85 };
export const TITLE_WEIGHT: Record<TitleStyle, number> = { sans: 600, serif: 700 };
export const TITLE_HEX: Record<TitleColor, string> = { white: "#ffffff", black: "#111111", amber: "#ffd27a", rose: "#ff9aa8", sky: "#9ad4ff" };
/** The widest a title may be, as a share of the frame's width; longer text is drawn smaller. */
export const TITLE_MAX_WIDTH = 0.9;

export function titleFontPx(t: Pick<Title, "size">, W: number, H: number): number {
  return Math.round(TITLE_PX[t.size] * Math.min(W, H));
}

/** The CSS font families for the two title styles (`fonts.ts` reads them from the page). */
export type TitleFamilies = Record<TitleStyle, string>;

/** One clip's picture for this frame, and where the clip is in its own length and in its recording. */
export interface LayerImage {
  image: CanvasImageSource;
  width: number;
  height: number;
  clip: Pick<Clip, "id" | "fit" | "look" | "brightness" | "contrast" | "saturation" | ClipAmount | CropSide | "motion" | "fadeIn" | "fadeOut" | "transform" | "keys">;
  local: number;
  duration: number;
  /** The time in the clip's recording (where its keyframes are). */
  src: number;
}

/** Where an item was drawn: its centre, size and turn, in the frame's pixels. */
export interface Box {
  kind: ItemKind;
  id: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Radians, clockwise. */
  rotation: number;
}

/** The topmost item drawn under the point (x, y), from the boxes in the order they were drawn. */
export function pickBox(boxes: readonly Box[], x: number, y: number): Box | null {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    const c = Math.cos(-b.rotation), s = Math.sin(-b.rotation);
    const dx = x - b.cx, dy = y - b.cy;
    const lx = dx * c - dy * s, ly = dx * s + dy * c;
    if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return b;
  }
  return null;
}

/** A logo's longest side, and a sticker's size, as shares of the frame's short side (before its scale). */
export const IMAGE_SIZE = 0.25;
export const STICKER_SIZE = 0.22;
/** A recording laid over the picture: its longest side, as a share of the frame's short side (before its scale). */
export const VIDEO_SIZE = 0.42;

/** How large an overlay is drawn, in the frame's pixels. */
export function overlaySize(o: Pick<Overlay, "kind" | "sticker">, picture: { width: number; height: number } | undefined, scale: number, W: number, H: number): { w: number; h: number } {
  const S = Math.min(W, H);
  if (o.kind !== "sticker") {
    if (!picture || !(picture.width > 0) || !(picture.height > 0)) return { w: 0, h: 0 };
    const long = (o.kind === "video" ? VIDEO_SIZE : IMAGE_SIZE) * S * scale;
    return picture.width >= picture.height ? { w: long, h: (long * picture.height) / picture.width } : { w: (long * picture.width) / picture.height, h: long };
  }
  const a = (o.sticker && STICKER_DEFS[o.sticker]?.aspect) || 1;
  const w = STICKER_SIZE * S * scale * Math.sqrt(a);
  return { w, h: w / a };
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;
function makeCanvas(w: number, h: number): Canvas | null {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  if (typeof document !== "undefined")
    return Object.assign(document.createElement("canvas"), {
      width: w,
      height: h,
    });
  return null;
}

/**
 * Scratch canvases, for the effects and transitions that need a picture drawn aside first (a glow,
 * a colour split, a blur dissolve…). Kept by use and size, so the viewer, the library's tiles and an
 * export each have their own and none is made per frame; the least recently used are let go.
 */
interface Scratch {
  c: Canvas;
  g: Ctx2D;
}
const pool = new Map<string, Scratch>();
const POOL_MAX = 18;
/** What each scratch is for. Two for a transition's clips; three for one clip's effects. */
const S_A = 0,
  S_B = 1,
  S_PIC = 2,
  S_TMP = 3,
  S_OUT = 4;
function scratch(slot: number, W: number, H: number): Scratch | null {
  const key = `${slot}:${W}x${H}`;
  let s = pool.get(key);
  if (s) pool.delete(key);
  else {
    const c = makeCanvas(W, H);
    const g = c?.getContext("2d") as Ctx2D | null | undefined;
    if (!c || !g) return null;
    s = { c, g };
  }
  pool.set(key, s);
  if (pool.size > POOL_MAX) {
    const oldest = pool.keys().next().value as string;
    const o = pool.get(oldest);
    if (o) o.c.width = o.c.height = 0;
    pool.delete(oldest);
  }
  wipe(s.g, W, H);
  return s;
}
function wipe(g: Ctx2D, W: number, H: number) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  g.filter = "none";
  g.clearRect(0, 0, W, H);
}
/** Let the scratch canvases go (when the editor closes, and after an export). */
export function dropScratch(): void {
  for (const s of pool.values()) s.c.width = s.c.height = 0;
  pool.clear();
}

/** Small seeded tiles, made once: the grain, and the scan lines. */
const tiles = new Map<string, Canvas | null>();
const GRAIN = 128;
function tile(name: "grain" | "scan"): Canvas | null {
  if (tiles.has(name)) return tiles.get(name) ?? null;
  const c = name === "grain" ? makeCanvas(GRAIN, GRAIN) : makeCanvas(1, 4);
  const g = c?.getContext("2d") as Ctx2D | null | undefined;
  if (c && g) {
    if (name === "grain") {
      const img = g.createImageData(GRAIN, GRAIN);
      const rnd = mulberry32(4051);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.round(128 + (rnd() - 0.5) * 170);
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    } else {
      // one dark line in every four
      g.fillStyle = "#000";
      g.fillRect(0, 0, 1, 1.5);
    }
  }
  tiles.set(name, c && g ? c : null);
  return tiles.get(name) ?? null;
}

const RAD = Math.PI / 180;
/** The colour split's three parts: a colour, and which way it is moved. */
const SPLIT = [
  ["#ff0000", -1],
  ["#00ff00", 0],
  ["#0000ff", 1],
] as const;

/** One clip over the whole frame: black, its picture (fitted, moved, transformed, filtered), then its effects and fades. */
function drawLayer(g: Ctx2D, W: number, H: number, L: LayerImage | null, t: number): Box | null {
  const alpha = g.globalAlpha;
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  if (!L) return null;
  const c = L.clip;
  // what is left of the picture after its crop is what is fitted to the frame
  const keepW = Math.max(0.05, 1 - c.cropL - c.cropR), keepH = Math.max(0.05, 1 - c.cropT - c.cropB);
  const cropped = keepW < 1 || keepH < 1;
  const r = fitRect(c.fit, L.width * keepW, L.height * keepH, W, H);
  const m = motionAt(c.motion, L.duration > 0 ? L.local / L.duration : 0, L.local);
  const T = transformAt(c.transform, c.keys, L.src);
  const w = r.w * m.scale * T.scale,
    h = r.h * m.scale * T.scale;
  const cx = W / 2 + m.dx * W + T.x * W,
    cy = H / 2 + m.dy * H + T.y * H;
  const turn = (T.rotation + m.rot) * RAD;
  g.save();
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  const filter = clipFilter(c, H);
  const wash = LOOK_WASH[c.look];
  /** The picture, through its look, where it sits. */
  const picture = (to: Ctx2D, a: number) => {
    to.save();
    to.imageSmoothingEnabled = true;
    to.imageSmoothingQuality = "high";
    if (filter !== "none") to.filter = filter;
    to.globalAlpha = a;
    to.translate(cx, cy);
    if (turn) to.rotate(turn);
    if (cropped) to.drawImage(L.image, L.width * c.cropL, L.height * c.cropT, L.width * keepW, L.height * keepH, -w / 2, -h / 2, w, h);
    else to.drawImage(L.image, -w / 2, -h / 2, w, h);
    if (wash) {
      to.filter = "none";
      to.globalCompositeOperation = wash[1];
      to.globalAlpha = a * wash[2];
      to.fillStyle = wash[0];
      to.fillRect(-w / 2, -h / 2, w, h);
    }
    to.restore();
  };
  // effects that work on the picture itself draw it aside first, on black (as it is in the frame)
  let P = c.glow > 0 || c.split > 0 || c.focus > 0 ? scratch(S_PIC, W, H) : null;
  const tmp = P ? scratch(S_TMP, W, H) : null;
  if (P && tmp) {
    P.g.fillStyle = "#000";
    P.g.fillRect(0, 0, W, H);
    picture(P.g, 1);
    if (c.split > 0) {
      // red, green and blue apart: each is the picture times one colour, added back a little to the side
      const out = scratch(S_OUT, W, H);
      if (out) {
        const d = c.split * 0.012 * W;
        out.g.globalCompositeOperation = "lighter";
        for (const [color, side] of SPLIT) {
          wipe(tmp.g, W, H);
          tmp.g.drawImage(P.c, 0, 0);
          // moved over a copy that is not, so the strip it leaves at the frame's edge is not bare
          if (side) tmp.g.drawImage(P.c, side * d, 0);
          tmp.g.globalCompositeOperation = "multiply";
          tmp.g.fillStyle = color;
          tmp.g.fillRect(0, 0, W, H);
          out.g.drawImage(tmp.c, 0, 0);
        }
        P = out;
      }
    }
    if (c.focus > 0) {
      // a blurred copy, kept only towards the edges
      const b = (0.004 + 0.02 * c.focus) * H;
      wipe(tmp.g, W, H);
      tmp.g.filter = `blur(${r3(b)}px)`;
      tmp.g.drawImage(P.c, -2 * b, -2 * b, W + 4 * b, H + 4 * b);
      tmp.g.filter = "none";
      tmp.g.globalCompositeOperation = "destination-in";
      const d = Math.hypot(W, H) / 2;
      const v = tmp.g.createRadialGradient(W / 2, H / 2, d * 0.22, W / 2, H / 2, d * 0.8);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(0,0,0,1)");
      tmp.g.fillStyle = v;
      tmp.g.fillRect(0, 0, W, H);
      P.g.globalCompositeOperation = "source-over";
      P.g.globalAlpha = 1;
      P.g.drawImage(tmp.c, 0, 0);
    }
    if (c.glow > 0) {
      // a blurred, brighter copy, screened over the picture: the lights bloom
      const b = 0.022 * H;
      wipe(tmp.g, W, H);
      tmp.g.filter = `blur(${r3(b)}px) brightness(1.1)`;
      tmp.g.drawImage(P.c, -2 * b, -2 * b, W + 4 * b, H + 4 * b);
      P.g.globalCompositeOperation = "screen";
      P.g.globalAlpha = 0.6 * c.glow;
      P.g.drawImage(tmp.c, 0, 0);
    }
    g.globalAlpha = alpha * T.opacity;
    g.drawImage(P.c, 0, 0);
    g.globalAlpha = alpha;
  } else picture(g, alpha * T.opacity);
  if (c.leak > 0) {
    // warm light from a corner, drifting slowly
    const ph = L.local * 0.45;
    const x = W * (0.1 + 0.12 * Math.sin(ph)),
      y = H * (0.08 + 0.1 * Math.cos(ph * 1.3));
    const v = g.createRadialGradient(x, y, 0, x, y, Math.hypot(W, H) * 0.8);
    v.addColorStop(0, `rgba(255,222,160,${r3(0.9 * c.leak)})`);
    v.addColorStop(0.3, `rgba(255,128,56,${r3(0.55 * c.leak)})`);
    v.addColorStop(0.65, `rgba(224,44,96,${r3(0.2 * c.leak)})`);
    v.addColorStop(1, "rgba(200,30,90,0)");
    g.globalCompositeOperation = "screen";
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "source-over";
  }
  if (c.vignette > 0) {
    const d = Math.hypot(W, H) / 2;
    const v = g.createRadialGradient(W / 2, H / 2, d * 0.45, W / 2, H / 2, d * 1.05);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, `rgba(0,0,0,${r3(0.9 * c.vignette)})`);
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
  }
  if (c.scan > 0) {
    const lines = tile("scan");
    const p = lines ? g.createPattern(lines, "repeat") : null;
    if (p) {
      p.setTransform(new DOMMatrix().scale(1, Math.max(0.5, H / 720)));
      g.globalAlpha = alpha * 0.36 * c.scan;
      g.fillStyle = p;
      g.fillRect(0, 0, W, H);
    }
    // a faint bright band rolling down the picture
    const y = ((((t * 0.22) % 1) + 1) % 1) * H * 1.3 - H * 0.15;
    const band = g.createLinearGradient(0, y - H * 0.08, 0, y + H * 0.08);
    band.addColorStop(0, "rgba(255,255,255,0)");
    band.addColorStop(0.5, `rgba(255,255,255,${r3(0.1 * c.scan)})`);
    band.addColorStop(1, "rgba(255,255,255,0)");
    g.globalAlpha = alpha;
    g.fillStyle = band;
    g.fillRect(0, 0, W, H);
  }
  if (c.dust > 0) {
    // specks and a scratch or two, new twelve times a second, from the frame's number alone
    const rnd = mulberry32(7919 + Math.floor(t * 12 + 1e-6) * 101);
    const n = Math.round(3 + c.dust * 16);
    for (let i = 0; i < n; i++) {
      const x = rnd() * W,
        y = rnd() * H,
        rad = (0.0012 + rnd() * 0.0034) * H;
      g.fillStyle = rnd() < 0.65 ? "rgba(250,244,232,0.75)" : "rgba(20,16,12,0.7)";
      g.beginPath();
      g.ellipse(x, y, rad * (0.6 + rnd()), rad, rnd() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    const lines = rnd() < 0.35 + 0.45 * c.dust ? (rnd() < c.dust * 0.6 ? 2 : 1) : 0;
    g.lineWidth = Math.max(1, H * 0.0014);
    g.strokeStyle = "rgba(255,250,240,0.4)";
    for (let i = 0; i < lines; i++) {
      const x = rnd() * W,
        y0 = rnd() * H * 0.35,
        y1 = H - rnd() * H * 0.35;
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x + (rnd() - 0.5) * 0.004 * W, y1);
      g.stroke();
    }
    // the lamp flickers a little
    g.globalAlpha = alpha * 0.09 * c.dust * rnd();
    g.fillStyle = rnd() < 0.5 ? "#fff" : "#000";
    g.fillRect(0, 0, W, H);
    g.globalAlpha = alpha;
  }
  if (c.grain > 0) {
    const grain = tile("grain");
    const p = grain ? g.createPattern(grain, "repeat") : null;
    if (p) {
      // the same grain at any size: scaled to the frame, moved by the frame's number
      const n = Math.round(t * 30);
      const s = Math.max(0.5, H / 720);
      p.setTransform(new DOMMatrix().translate((n * 37) % GRAIN, (n * 91) % GRAIN).scale(s));
      g.globalCompositeOperation = "overlay";
      g.globalAlpha = alpha * 0.55 * c.grain;
      g.fillStyle = p;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = alpha;
    }
  }
  if (c.bars > 0) {
    // cinema bars: up to an eighth of the height each
    const b = Math.round(c.bars * 0.125 * H);
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, b);
    g.fillRect(0, H - b, W, b);
  }
  const k = clipFade(c, L.local, L.duration);
  if (k < 1) {
    g.globalAlpha = alpha * (1 - k);
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    g.globalAlpha = alpha;
  }
  g.restore();
  return { kind: "clip", id: c.id, cx, cy, w, h, rotation: turn };
}

const smooth = (p: number) => p * p * (3 - 2 * p);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The order the "blocks" transition's squares appear in: seeded, the same every time. */
const blockOrders = new Map<number, Float32Array>();
function blockOrder(n: number): Float32Array {
  let o = blockOrders.get(n);
  if (!o) {
    const rnd = mulberry32(977);
    o = Float32Array.from({ length: n }, () => rnd());
    blockOrders.set(n, o);
  }
  return o;
}

/** A shape's outline around (cx, cy), `r` from its centre to its furthest point. */
function shapePath(g: Ctx2D, kind: "iris" | "diamond" | "star" | "heart", cx: number, cy: number, r: number) {
  if (kind === "iris") g.arc(cx, cy, r, 0, Math.PI * 2);
  else if (kind === "diamond") {
    g.moveTo(cx, cy - r);
    g.lineTo(cx + r, cy);
    g.lineTo(cx, cy + r);
    g.lineTo(cx - r, cy);
    g.closePath();
  } else if (kind === "star") {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5,
        q = i % 2 ? r * 0.5 : r;
      if (i) g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
      else g.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
    }
    g.closePath();
  } else {
    const s = r * 1.9,
      y = cy + s * 0.04;
    g.moveTo(cx, y + s * 0.38);
    g.bezierCurveTo(cx - s * 0.55, y + s * 0.02, cx - s * 0.5, y - s * 0.42, cx - s * 0.24, y - s * 0.42);
    g.bezierCurveTo(cx - s * 0.08, y - s * 0.42, cx, y - s * 0.3, cx, y - s * 0.22);
    g.bezierCurveTo(cx, y - s * 0.3, cx + s * 0.08, y - s * 0.42, cx + s * 0.24, y - s * 0.42);
    g.bezierCurveTo(cx + s * 0.5, y - s * 0.42, cx + s * 0.55, y + s * 0.02, cx, y + s * 0.38);
    g.closePath();
  }
}
/** How large each shape must be, against half the frame's diagonal, to cover the whole frame. */
const SHAPE_FULL = { iris: 1, diamond: 1.45, star: 2.6, heart: 3.4 } as const;

/**
 * Two clips, mixed by a transition at `progress` (0: all the first; 1: all the second). Returns the
 * boxes of the clips drawn where they are (a clip that is pushed, spun or zoomed has none).
 */
function drawMix(g: Ctx2D, W: number, H: number, a: LayerImage | null, b: LayerImage | null, kind: TransitionKind, progress: number, t: number, keep: (x: Box | null) => void): void {
  const p = smooth(clamp01(progress));
  const A = () => keep(drawLayer(g, W, H, a, t));
  const B = () => keep(drawLayer(g, W, H, b, t));
  /** The second clip, inside a region of the frame. */
  const reveal = (region: () => void, inside: () => void = B) => {
    g.save();
    g.beginPath();
    region();
    g.clip();
    inside();
    g.restore();
  };
  /** A clip moved, turned and sized about the frame's centre. */
  const placed = (L: LayerImage | null, dx: number, dy: number, scale = 1, turn = 0) => {
    g.save();
    g.translate(W / 2 + dx, H / 2 + dy);
    if (turn) g.rotate(turn);
    if (scale !== 1) g.scale(scale, scale);
    g.translate(-W / 2, -H / 2);
    drawLayer(g, W, H, L, t);
    g.restore();
  };
  const black = () => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
  };
  /** Both clips drawn aside (for the mixes that cut them up or blur them). */
  const aside = (): [Scratch, Scratch] | null => {
    const sa = scratch(S_A, W, H),
      sb = scratch(S_B, W, H);
    if (!sa || !sb) return null;
    keep(drawLayer(sa.g, W, H, a, t));
    keep(drawLayer(sb.g, W, H, b, t));
    return [sa, sb];
  };
  const cross = () => {
    A();
    g.globalAlpha = p;
    B();
    g.globalAlpha = 1;
  };
  switch (kind) {
    case "cross":
      return cross();
    case "black":
    case "white":
      keep(drawLayer(g, W, H, p < 0.5 ? a : b, t));
      g.globalAlpha = p < 0.5 ? p * 2 : 2 - p * 2;
      g.fillStyle = kind === "black" ? "#000" : "#fff";
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
      return;
    case "blur": {
      const s = aside();
      if (!s) return cross();
      // both out of focus in the middle; drawn a little larger, so the blur has no dark edge
      const r = 0.04 * H * Math.sin(Math.PI * p);
      const draw = (c: Canvas) => g.drawImage(c, -2 * r, -2 * r, W + 4 * r, H + 4 * r);
      if (r > 0.25) g.filter = `blur(${r3(r)}px)`;
      draw(s[0].c);
      g.globalAlpha = p;
      draw(s[1].c);
      g.globalAlpha = 1;
      g.filter = "none";
      return;
    }
    case "wipe":
      A();
      return reveal(() => g.rect(0, 0, W * p, H));
    case "wipeLeft":
      A();
      return reveal(() => g.rect(W * (1 - p), 0, W * p, H));
    case "wipeDown":
      A();
      return reveal(() => g.rect(0, 0, W, H * p));
    case "wipeUp":
      A();
      return reveal(() => g.rect(0, H * (1 - p), W, H * p));
    case "wipeDiagonal":
      A();
      return reveal(() => {
        const d = (W + H) * p;
        g.moveTo(0, 0);
        g.lineTo(d, 0);
        g.lineTo(0, d);
        g.closePath();
      });
    case "clock":
      A();
      return reveal(() => {
        g.moveTo(W / 2, H / 2);
        g.arc(W / 2, H / 2, Math.hypot(W, H), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
        g.closePath();
      });
    case "barn":
      A();
      return reveal(() => g.rect((W * (1 - p)) / 2, 0, W * p, H));
    case "blinds":
      A();
      return reveal(() => {
        const n = 8,
          s = H / n;
        for (let i = 0; i < n; i++) g.rect(0, i * s, W, s * p + 0.5);
      });
    case "bands":
      A();
      return reveal(() => {
        const n = 6,
          s = H / n;
        for (let i = 0; i < n; i++) g.rect(i % 2 ? W * (1 - p) : 0, i * s, W * p, s + 0.5);
      });
    case "slide":
      placed(a, -W * p, 0);
      return placed(b, W * (1 - p), 0);
    case "slideRight":
      placed(a, W * p, 0);
      return placed(b, -W * (1 - p), 0);
    case "slideUp":
      placed(a, 0, -H * p);
      return placed(b, 0, H * (1 - p));
    case "slideDown":
      placed(a, 0, H * p);
      return placed(b, 0, -H * (1 - p));
    case "cover":
      A();
      return placed(b, W * (1 - p), 0);
    case "iris":
    case "diamond":
    case "star":
    case "heart": {
      A();
      // the pointed shapes grow slowly at first: most of the frame is uncovered while they are still small
      const q = kind === "iris" || kind === "diamond" ? p : p ** 1.7;
      return reveal(() => shapePath(g, kind, W / 2, H / 2, (Math.hypot(W, H) / 2) * SHAPE_FULL[kind] * q));
    }
    case "irisClose":
      B();
      return reveal(() => shapePath(g, "iris", W / 2, H / 2, (Math.hypot(W, H) / 2) * (1 - p)), A);
    case "zoom":
      // into the first clip, and the second settles out of it
      black();
      placed(a, 0, 0, 1 + 1.4 * p * p);
      g.globalAlpha = smooth(clamp01(p * 1.5 - 0.25));
      placed(b, 0, 0, 1.35 - 0.35 * p);
      g.globalAlpha = 1;
      return;
    case "spin":
      black();
      placed(a, 0, 0, 1 + 0.9 * p, p * p * Math.PI * 0.6);
      g.globalAlpha = p;
      placed(b, 0, 0, 1 + 0.9 * (1 - p), -((1 - p) ** 2) * Math.PI * 0.6);
      g.globalAlpha = 1;
      return;
    case "pixel": {
      // squares that grow to a sixteenth of the width and shrink again, the clips changing over in the middle
      const size = 1 + Math.sin(Math.PI * p) ** 2 * (W / 16 - 1);
      const s = size >= 1.5 ? aside() : null;
      if (!s) return cross();
      const [sa, sb] = s;
      sa.g.globalAlpha = smooth(clamp01((p - 0.35) / 0.3));
      sa.g.drawImage(sb.c, 0, 0);
      sa.g.globalAlpha = 1;
      const sw = Math.max(2, Math.round(W / size)),
        sh = Math.max(2, Math.round(H / size));
      wipe(sb.g, W, H);
      sb.g.imageSmoothingEnabled = true;
      sb.g.drawImage(sa.c, 0, 0, W, H, 0, 0, sw, sh);
      g.imageSmoothingEnabled = false;
      g.drawImage(sb.c, 0, 0, sw, sh, 0, 0, W, H);
      g.imageSmoothingEnabled = true;
      return;
    }
    case "blocks":
      A();
      return reveal(() => {
        const cols = 14,
          rows = Math.max(2, Math.round((cols * H) / W));
        const order = blockOrder(cols * rows);
        const cw = W / cols,
          ch = H / rows;
        for (let i = 0; i < order.length; i++) if (order[i] < p) g.rect(Math.floor((i % cols) * cw), Math.floor(Math.floor(i / cols) * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
      });
    case "glitch": {
      const s = aside();
      if (!s) return cross();
      const k = Math.sin(Math.PI * clamp01(progress));
      const base = p < 0.5 ? s[0] : s[1],
        other = p < 0.5 ? s[1] : s[0];
      g.drawImage(base.c, 0, 0);
      // torn strips, new fourteen times over the transition, from its progress alone
      const rnd = mulberry32(3301 + Math.floor(clamp01(progress) * 14) * 7);
      const n = Math.round(k * 12);
      for (let i = 0; i < n; i++) {
        const y = Math.floor(rnd() * H * 0.94),
          h = Math.max(1, Math.floor((0.015 + rnd() * 0.09) * H));
        const hh = Math.min(h, H - y);
        const dx = (rnd() - 0.5) * 0.3 * W * k;
        g.drawImage((rnd() < 0.3 + 0.4 * k ? other : base).c, 0, y, W, hh, dx, y, W, hh);
        if (rnd() < 0.55) {
          g.globalCompositeOperation = "screen";
          g.fillStyle = rnd() < 0.5 ? `rgba(255,0,90,${r3(0.4 * k)})` : `rgba(0,230,255,${r3(0.4 * k)})`;
          g.fillRect(0, y, W, Math.max(1, hh * 0.35));
          g.globalCompositeOperation = "source-over";
        }
      }
      return;
    }
  }
}

function drawTitle(g: Ctx2D, W: number, H: number, title: Title, pose: TitlePose, t: number, families: TitleFamilies): Box {
  const T = transformAt(title.transform, title.keys, t - title.start);
  let px = titleFontPx(title, W, H);
  const font = (size: number) => `${TITLE_WEIGHT[title.style]} ${size}px ${families[title.style]}`;
  g.font = font(px);
  let w = g.measureText(title.text).width;
  if (w > W * TITLE_MAX_WIDTH) {
    px = Math.max(8, Math.floor((px * W * TITLE_MAX_WIDTH) / w));
    g.font = font(px);
    w = g.measureText(title.text).width;
  }
  // its own size first (fitted to the frame), then its scale
  if (T.scale !== 1) {
    px = Math.max(4, px * T.scale);
    g.font = font(px);
    w = g.measureText(title.text).width;
  }
  const x = W / 2 + T.x * W, y = H * TITLE_Y[title.place] + T.y * H;
  const padX = px * 0.5, bh = px * 1.5, bw = w + padX * 2;
  g.save();
  // its way in or out moves, sizes and blurs it about its own place (the box it reports stays put, so its handles do not jump)
  g.translate(x + pose.dx * W, y + pose.dy * H);
  if (T.rotation) g.rotate(T.rotation * RAD);
  if (pose.scale !== 1) g.scale(pose.scale, pose.scale);
  if (pose.blur > 0) g.filter = `blur(${r3(pose.blur * H)}px)`;
  g.globalAlpha = pose.alpha * T.opacity;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (title.box) {
    g.shadowColor = "transparent";
    g.fillStyle = title.color === "black" ? "rgba(255,255,255,0.72)" : "rgba(0,0,0,0.6)";
    g.beginPath();
    g.roundRect(-bw / 2, -bh / 2, bw, bh, px * 0.22);
    g.fill();
  } else {
    g.shadowColor = title.color === "black" ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.55)";
    g.shadowBlur = Math.max(2, px * 0.18);
    g.shadowOffsetY = Math.max(1, px * 0.04);
  }
  g.fillStyle = TITLE_HEX[title.color];
  if (pose.chars < 1) {
    // typed out: the letters there so far, from where the whole line will begin (so they do not slide as more arrive)
    const letters = Array.from(title.text);
    g.textAlign = "left";
    g.fillText(letters.slice(0, Math.ceil(pose.chars * letters.length)).join(""), -w / 2, 0);
  } else g.fillText(title.text, 0, 0);
  g.restore();
  return { kind: "title", id: title.id, cx: x, cy: y, w: bw, h: bh, rotation: T.rotation * RAD };
}

/** A decoded picture for an image overlay. */
export interface Picture {
  image: CanvasImageSource;
  width: number;
  height: number;
}

function drawOverlay(g: Ctx2D, W: number, H: number, o: Overlay, a: number, t: number, pictures: ReadonlyMap<string, Picture>, videos: ReadonlyMap<number, Picture> | undefined, families: TitleFamilies): Box | null {
  const T = transformAt(o.transform, o.keys, t - o.start);
  // a logo's picture by its file; a recording's frame for this moment by the overlay it is for
  const pic = o.kind === "video" ? videos?.get(o.id) : o.media ? pictures.get(o.media) : undefined;
  if (o.kind !== "sticker" && !pic) return null;
  const { w, h } = overlaySize(o, pic, T.scale, W, H);
  if (!(w > 0) || !(h > 0)) return null;
  const cx = W / 2 + T.x * W, cy = H / 2 + T.y * H;
  const box: Box = { kind: "overlay", id: o.id, cx, cy, w, h, rotation: T.rotation * RAD };
  if (!(a * T.opacity > 0)) return box;
  g.save();
  g.translate(cx, cy);
  if (T.rotation) g.rotate(T.rotation * RAD);
  g.globalAlpha = a * T.opacity;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  if (o.kind !== "sticker" && pic) {
    if (o.kind === "video") {
      // a recording over the picture: a soft shadow under it, so it reads as a layer of its own
      g.shadowColor = "rgba(0,0,0,0.45)";
      g.shadowBlur = Math.min(W, H) * 0.02;
      g.shadowOffsetY = Math.min(W, H) * 0.006;
    }
    g.drawImage(pic.image, -w / 2, -h / 2, w, h);
  } else if (o.sticker) drawSticker(g, o.sticker, w, o.color, families.sans);
  g.restore();
  return box;
}

/** Everything one frame needs. */
export interface Scene {
  /** The clips on screen: one, or the outgoing then the incoming one during a transition. */
  layers: readonly (LayerImage | null)[];
  /** How two clips are mixed, and how far it has got. */
  mix: { kind: TransitionKind; progress: number } | null;
  titles: readonly Title[];
  overlays: readonly Overlay[];
  /** Decoded pictures for the image overlays, by media key; one not decoded yet is left out. */
  pictures: ReadonlyMap<string, Picture>;
  /** This moment's frame of each recording laid over the picture, by the overlay's id; one not read yet is left out. */
  videos?: ReadonlyMap<number, Picture>;
  t: number;
  families: TitleFamilies;
}

/** Draw the edit at time `t`, and say where each item was drawn (in drawing order: the last is on top). */
export function drawFrame(g: Ctx2D, W: number, H: number, s: Scene): Box[] {
  const { layers, mix, t } = s;
  const boxes: Box[] = [];
  g.save();
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  g.filter = "none";
  g.shadowColor = "transparent";
  const a = layers[0] ?? null;
  const b = layers.length > 1 ? layers[1] : null;
  const keep = (x: Box | null) => x && boxes.push(x);
  if (!mix || layers.length < 2) keep(drawLayer(g, W, H, layers[layers.length - 1] ?? null, t));
  else {
    drawMix(g, W, H, a, b, mix.kind, mix.progress, t, keep);
  }
  // an item at its first frame is still faded out, but it is there: its box is kept so it can be grabbed
  const within = (x: { start: number; end: number }) => t >= x.start && t < x.end;
  for (const o of s.overlays) if (within(o)) keep(drawOverlay(g, W, H, o, titleAlpha(o, t), t, s.pictures, s.videos, s.families));
  for (const title of s.titles) if (within(title) && title.text.trim()) keep(drawTitle(g, W, H, title, titlePose(title, t), t, s.families));
  g.restore();
  return boxes;
}
