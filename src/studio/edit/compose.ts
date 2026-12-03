/**
 * One frame of the edit, drawn with Canvas 2D (ADR-015 §3): the clip on screen (or two, mixed by a
 * transition), each with its fit, motion, transform, look, adjustments and effects; then the
 * overlays (logos and stickers); then the titles. The preview and the export call the same
 * function, so what plays in the editor is what the file shows. No shaders (RULES 26): looks and
 * adjustments are the canvas's own CSS-style filters, and the grain is a seeded tile (RULES 29).
 *
 * It also says where each item was drawn (`Box`), so the preview can put handles on the selected
 * one and find what was clicked.
 */
import { mulberry32 } from "../../dataviz/rng";
import { clipFade, titleAlpha, transformAt, type Clip, type Fit, type ItemKind, type Look, type Motion, type Overlay, type Title, type TitleColor, type TitlePlace, type TitleSize, type TitleStyle, type TransitionKind } from "./project";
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
/** A clip's slow move at `u` (0 at its start, 1 at its end): how much larger, and how far sideways (a share of the width). */
export function motionAt(motion: Motion, u: number): { scale: number; dx: number } {
  const k = Math.min(1, Math.max(0, u));
  switch (motion) {
    case "zoomIn":
      return { scale: 1 + (MOTION_SCALE - 1) * k, dx: 0 };
    case "zoomOut":
      return { scale: MOTION_SCALE - (MOTION_SCALE - 1) * k, dx: 0 };
    case "panLeft":
      return { scale: 1.12, dx: (0.5 - k) * 0.12 };
    case "panRight":
      return { scale: 1.12, dx: (k - 0.5) * 0.12 };
    default:
      return { scale: 1, dx: 0 };
  }
}

/** Each look as filter steps (the canvas's CSS-style filters). */
export const LOOK_FILTER: Record<Look, string> = {
  none: "",
  vivid: "saturate(1.35) contrast(1.08)",
  warm: "sepia(0.25) saturate(1.15)",
  cool: "hue-rotate(12deg) saturate(1.05) brightness(1.02)",
  mono: "grayscale(1) contrast(1.1)",
  vintage: "sepia(0.55) contrast(0.92) brightness(1.05) saturate(0.85)",
  fade: "contrast(0.82) brightness(1.08) saturate(0.8)",
};
export const LOOK_NAME: Record<Look, string> = { none: "None", vivid: "Vivid", warm: "Warm", cool: "Cool", mono: "Black & white", vintage: "Vintage", fade: "Faded" };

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
  clip: Pick<Clip, "id" | "fit" | "look" | "brightness" | "contrast" | "saturation" | "vignette" | "blur" | "grain" | "motion" | "fadeIn" | "fadeOut" | "transform" | "keys">;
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

/** How large an overlay is drawn, in the frame's pixels. */
export function overlaySize(o: Pick<Overlay, "kind" | "sticker">, picture: { width: number; height: number } | undefined, scale: number, W: number, H: number): { w: number; h: number } {
  const S = Math.min(W, H);
  if (o.kind === "image") {
    if (!picture || !(picture.width > 0) || !(picture.height > 0)) return { w: 0, h: 0 };
    const long = IMAGE_SIZE * S * scale;
    return picture.width >= picture.height ? { w: long, h: (long * picture.height) / picture.width } : { w: (long * picture.width) / picture.height, h: long };
  }
  const a = (o.sticker && STICKER_DEFS[o.sticker]?.aspect) || 1;
  const w = STICKER_SIZE * S * scale * Math.sqrt(a);
  return { w, h: w / a };
}

/** The grain: one seeded grey tile, made once, moved a little each frame. */
let grainTile: HTMLCanvasElement | OffscreenCanvas | null = null;
const GRAIN = 128;
function grain(): HTMLCanvasElement | OffscreenCanvas {
  if (grainTile) return grainTile;
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(GRAIN, GRAIN) : Object.assign(document.createElement("canvas"), { width: GRAIN, height: GRAIN });
  const g = c.getContext("2d") as Ctx2D;
  const img = g.createImageData(GRAIN, GRAIN);
  const rnd = mulberry32(4051);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.round(128 + (rnd() - 0.5) * 170);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  grainTile = c;
  return c;
}

const RAD = Math.PI / 180;

/** One clip over the whole frame: black, its picture (fitted, moved, transformed, filtered), then its vignette, grain and fades. */
function drawLayer(g: Ctx2D, W: number, H: number, L: LayerImage | null, t: number): Box | null {
  const alpha = g.globalAlpha;
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  if (!L) return null;
  const c = L.clip;
  const r = fitRect(c.fit, L.width, L.height, W, H);
  const m = motionAt(c.motion, L.duration > 0 ? L.local / L.duration : 0);
  const T = transformAt(c.transform, c.keys, L.src);
  const w = r.w * m.scale * T.scale, h = r.h * m.scale * T.scale;
  const cx = W / 2 + m.dx * W + T.x * W, cy = H / 2 + T.y * H;
  g.save();
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  const filter = clipFilter(c, H);
  g.save();
  if (filter !== "none") g.filter = filter;
  g.globalAlpha = alpha * T.opacity;
  g.translate(cx, cy);
  if (T.rotation) g.rotate(T.rotation * RAD);
  g.drawImage(L.image, -w / 2, -h / 2, w, h);
  g.restore();
  if (c.vignette > 0) {
    const d = Math.hypot(W, H) / 2;
    const v = g.createRadialGradient(W / 2, H / 2, d * 0.45, W / 2, H / 2, d * 1.05);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, `rgba(0,0,0,${r3(0.9 * c.vignette)})`);
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
  }
  if (c.grain > 0) {
    const p = g.createPattern(grain(), "repeat");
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
  const k = clipFade(c, L.local, L.duration);
  if (k < 1) {
    g.globalAlpha = alpha * (1 - k);
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    g.globalAlpha = alpha;
  }
  g.restore();
  return { kind: "clip", id: c.id, cx, cy, w, h, rotation: T.rotation * RAD };
}

const smooth = (p: number) => p * p * (3 - 2 * p);

function drawTitle(g: Ctx2D, W: number, H: number, title: Title, a: number, t: number, families: TitleFamilies): Box {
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
  g.translate(x, y);
  if (T.rotation) g.rotate(T.rotation * RAD);
  g.globalAlpha = a * T.opacity;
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
  g.fillText(title.text, 0, 0);
  g.restore();
  return { kind: "title", id: title.id, cx: x, cy: y, w: bw, h: bh, rotation: T.rotation * RAD };
}

/** A decoded picture for an image overlay. */
export interface Picture {
  image: CanvasImageSource;
  width: number;
  height: number;
}

function drawOverlay(g: Ctx2D, W: number, H: number, o: Overlay, a: number, t: number, pictures: ReadonlyMap<string, Picture>, families: TitleFamilies): Box | null {
  const T = transformAt(o.transform, o.keys, t - o.start);
  const pic = o.media ? pictures.get(o.media) : undefined;
  if (o.kind === "image" && !pic) return null;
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
  if (o.kind === "image" && pic) g.drawImage(pic.image, -w / 2, -h / 2, w, h);
  else if (o.sticker) drawSticker(g, o.sticker, w, o.color, families.sans);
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
    const p = smooth(mix.progress);
    if (mix.kind === "cross") {
      keep(drawLayer(g, W, H, a, t));
      g.globalAlpha = p;
      keep(drawLayer(g, W, H, b, t));
      g.globalAlpha = 1;
    } else if (mix.kind === "black" || mix.kind === "white") {
      keep(drawLayer(g, W, H, p < 0.5 ? a : b, t));
      g.globalAlpha = p < 0.5 ? p * 2 : 2 - p * 2;
      g.fillStyle = mix.kind === "black" ? "#000" : "#fff";
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    } else if (mix.kind === "wipe") {
      keep(drawLayer(g, W, H, a, t));
      g.save();
      g.beginPath();
      g.rect(0, 0, W * p, H);
      g.clip();
      keep(drawLayer(g, W, H, b, t));
      g.restore();
    } else {
      // slide: the new clip pushes the old one out to the left
      g.save();
      g.translate(-W * p, 0);
      drawLayer(g, W, H, a, t);
      g.restore();
      g.save();
      g.translate(W * (1 - p), 0);
      drawLayer(g, W, H, b, t);
      g.restore();
    }
  }
  // an item at its first frame is still faded out, but it is there: its box is kept so it can be grabbed
  const within = (x: { start: number; end: number }) => t >= x.start && t < x.end;
  for (const o of s.overlays) if (within(o)) keep(drawOverlay(g, W, H, o, titleAlpha(o, t), t, s.pictures, s.families));
  for (const title of s.titles) if (within(title) && title.text.trim()) keep(drawTitle(g, W, H, title, titleAlpha(title, t), t, s.families));
  g.restore();
  return boxes;
}
