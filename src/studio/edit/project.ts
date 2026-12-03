/**
 * The video editor's document (PRD-008, ADR-015): which recordings, cut where, in what order, at
 * what speed, with which look, effects and transitions; the music and its volume and fades; the
 * titles; the frame's shape. Plain data and pure functions, no DOM, three.js or encoder, so they are
 * unit-tested (`edit.test.ts`).
 *
 * It is not the scene document (RULES 27): it describes a video made from recordings, not the set.
 * It has its own commands and its own undo history, and it is validated whenever it is read back
 * (RULES 28): from this browser's storage or from a project file.
 *
 * Times are in seconds. A clip's `in` and `out` are times in its recording; on the timeline it lasts
 * `(out - in) / speed`. Clips follow one another; a transition into a clip overlaps it with the one
 * before for the transition's length. Titles are placed on the timeline; the music runs from the
 * timeline's start to its end, starting `offset` seconds into the song.
 *
 * Version 2 (2026-12-03, stage B) added speed, fit, looks, adjustments, effects, motion, fades and
 * transitions to clips, colour and a box to titles, and the frame's shape. Version 3 (2026-12-03,
 * stage C) added overlays (the user's own pictures, such as logos, and stickers drawn in code), and
 * a transform with keyframes on every clip, title and overlay. Version 4 added seven effects.
 * Version 5 (2026-12-03, stage D) added, to clips: reverse, a freeze frame (`hold`), a speed ramp and
 * a crop; to titles: how they come in and go out; to overlays: a recording as a second video layer;
 * and to the project: markers, and sounds beside the music (a voice-over, another song).
 * Older projects are read and upgraded.
 */
import { PICTURE_LIMITS } from "../products/picture/files";

export const EDIT_LIMITS = {
  clips: 60,
  titles: 20,
  titleChars: 80,
  /** The longest edit, seconds. */
  totalSeconds: 600,
  /** The shortest clip on the timeline after a trim, a split or a speed change, seconds. */
  minClip: 0.2,
  /** Distinct recordings and songs in one project. */
  media: 40,
  /** A recording's file, bytes (a 16 s 4K 60 fps recording is about 75 MB). */
  videoBytes: 400_000_000,
  videoSeconds: 600,
  videoSide: 4096,
  /** A song the user brings, bytes and seconds (a 10-minute stereo song decodes to about 230 MB). */
  musicBytes: 60_000_000,
  musicSeconds: 600,
  fadeMax: 10,
  nameChars: 120,
  speedMin: 0.25,
  speedMax: 4,
  transitionMin: 0.2,
  transitionMax: 2,
  /** A clip's own fade from or to black, seconds. */
  clipFadeMax: 2,
  /** Logos and stickers in one project. */
  overlays: 30,
  /** Keyframes on one clip, title or overlay. */
  keys: 40,
  /** A freeze frame's longest hold, seconds. */
  holdMax: 30,
  /** The most that may be cropped off a picture along one axis (both sides together), as a share. */
  cropMax: 0.9,
  markers: 60,
  /** Sounds beside the music (voice-overs, other songs), and recordings laid over the picture. */
  sounds: 8,
  videoOverlays: 3,
  /** The longest voice-over recorded in one go, seconds. */
  voiceSeconds: 120,
  /** A picture (a logo): the same limits as a picture made into a product (RULES 28). */
  imageBytes: PICTURE_LIMITS.maxBytes,
  imageSide: PICTURE_LIMITS.maxSide,
  imageMinSide: PICTURE_LIMITS.minSide,
} as const;

export interface VideoMedia {
  kind: "video";
  name: string;
  bytes: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
}
export interface AudioMedia {
  kind: "audio";
  name: string;
  bytes: number;
  duration: number;
}
/** A picture the user brought, such as a logo (PNG, JPEG or WebP, checked by `checkPicture`). */
export interface ImageMedia {
  kind: "image";
  name: string;
  bytes: number;
  width: number;
  height: number;
}
export type MediaInfo = VideoMedia | AudioMedia | ImageMedia;

export const FITS = ["contain", "cover"] as const;
export type Fit = (typeof FITS)[number];
export const LOOKS = ["none", "vivid", "punch", "neon", "warm", "golden", "ember", "rose", "cool", "frost", "teal", "dusk", "mono", "noir", "sepia", "vintage", "fade", "matte", "pastel"] as const;
export type Look = (typeof LOOKS)[number];
export const MOTIONS = ["none", "zoomIn", "zoomOut", "panLeft", "panRight", "panUp", "panDown", "sway", "pulse", "shake"] as const;
export type Motion = (typeof MOTIONS)[number];
/** "wipe" uncovers from the left and "slide" pushes to the left (their first names, kept so older projects read the same). */
export const TRANSITIONS = [
  "cross", "blur", "black", "white",
  "wipe", "wipeLeft", "wipeUp", "wipeDown", "wipeDiagonal", "clock", "barn", "blinds", "bands",
  "slide", "slideRight", "slideUp", "slideDown", "cover",
  "iris", "irisClose", "diamond", "star", "heart",
  "zoom", "spin", "pixel", "blocks", "glitch",
] as const;
export type TransitionKind = (typeof TRANSITIONS)[number];
export interface Transition {
  kind: TransitionKind;
  duration: number;
}

/**
 * How a clip's speed changes over its length (stage D). Its average stays `speed`, so its length on
 * the timeline does not change: "hero" is fast, slow in the middle, fast again; "surge" the opposite.
 */
export const RAMPS = ["none", "speedUp", "slowDown", "hero", "surge"] as const;
export type Ramp = (typeof RAMPS)[number];
const RAMP_BEND = 0.6, RAMP_WAVE = 0.7;
const unit = (v: number) => Math.min(1, Math.max(0, v));
/** How far through its recording a clip is (0 to 1) at `tau` of its time on the timeline (0 to 1). Always rising. */
export function rampAt(ramp: Ramp, tau: number): number {
  const x = unit(tau);
  switch (ramp) {
    case "speedUp":
      return (1 - RAMP_BEND) * x + RAMP_BEND * x * x;
    case "slowDown":
      return (1 + RAMP_BEND) * x - RAMP_BEND * x * x;
    case "hero":
      return x + (RAMP_WAVE * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);
    case "surge":
      return x - (RAMP_WAVE * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);
    default:
      return x;
  }
}
/** How fast the clip is going there, as a multiple of its `speed`. */
export function rampSpeed(ramp: Ramp, tau: number): number {
  const x = unit(tau);
  switch (ramp) {
    case "speedUp":
      return 1 - RAMP_BEND + 2 * RAMP_BEND * x;
    case "slowDown":
      return 1 + RAMP_BEND - 2 * RAMP_BEND * x;
    case "hero":
      return 1 + RAMP_WAVE * Math.cos(2 * Math.PI * x);
    case "surge":
      return 1 - RAMP_WAVE * Math.cos(2 * Math.PI * x);
    default:
      return 1;
  }
}
/** The fastest a ramp ever goes, as a multiple of the clip's `speed`. */
export const RAMP_PEAK = 1 + Math.max(RAMP_BEND, RAMP_WAVE);
/** The time (0 to 1) at which a ramp has got `u` of the way through its recording. */
export function rampInverse(ramp: Ramp, u: number): number {
  const want = unit(u);
  if (ramp === "none") return want;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (rampAt(ramp, mid) < want) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Where an item is and how it looks, on top of its place: its centre moved by `x` and `y` (shares of
 * the frame's width and height), its size times `scale`, turned `rotation` degrees clockwise, at
 * `opacity`. The identity changes nothing.
 */
export interface Transform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}
export const TRANSFORM_RANGE = { x: [-1, 1], y: [-1, 1], scale: [0.05, 5], rotation: [-360, 360], opacity: [0, 1] } as const;
export type TransformField = keyof typeof TRANSFORM_RANGE;
export const TRANSFORM_FIELDS = ["x", "y", "scale", "rotation", "opacity"] as const satisfies readonly TransformField[];
/** A transform, its fields always in the same order (so a project writes and reads back byte for byte). */
export const tf = (t: Transform): Transform => ({ x: t.x, y: t.y, scale: t.scale, rotation: t.rotation, opacity: t.opacity });
export const IDENTITY: Transform = Object.freeze({ x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 });

export const KEY_EASES = ["smooth", "linear"] as const;
export type KeyEase = (typeof KEY_EASES)[number];
/**
 * A keyframe: the transform at time `t`, and how it moves on to the next keyframe. For a clip, `t` is
 * a time in its recording, so a keyframe stays on its picture when the clip is trimmed, split or
 * sped up; for a title or an overlay, `t` is seconds from its start.
 */
export interface Keyframe extends Transform {
  t: number;
  ease: KeyEase;
}
const key = (t: number, ease: KeyEase, v: Transform): Keyframe => ({ t, ease, x: v.x, y: v.y, scale: v.scale, rotation: v.rotation, opacity: v.opacity });

/** A clip's effects that are an amount, 0 (off) to 1. */
export const CLIP_AMOUNTS = ["vignette", "blur", "grain", "glow", "leak", "bars", "scan", "split", "dust", "focus"] as const;
export type ClipAmount = (typeof CLIP_AMOUNTS)[number];
/** The amounts added in version 4, each off. */
const AMOUNTS_V4 = { glow: 0, leak: 0, bars: 0, scan: 0, split: 0, dust: 0, focus: 0 };
/** What version 5 added to a clip, each at "unchanged". */
const CLIP_V5 = { reverse: false, hold: 0, ramp: "none" as Ramp, cropL: 0, cropT: 0, cropR: 0, cropB: 0 };
export const CROPS = ["cropL", "cropT", "cropR", "cropB"] as const;
export type CropSide = (typeof CROPS)[number];
const CROP_ACROSS: Record<CropSide, CropSide> = { cropL: "cropR", cropR: "cropL", cropT: "cropB", cropB: "cropT" };

export interface Clip {
  id: number;
  /** The recording's key: the SHA-256 of its bytes, in hex. */
  media: string;
  in: number;
  out: number;
  /** 0.25 to 4: how fast the recording plays. */
  speed: number;
  /** A recording of another shape than the frame: whole with black around it, or filling it (cropped). */
  fit: Fit;
  look: Look;
  /** -1 to 1 each; 0 is unchanged. */
  brightness: number;
  contrast: number;
  saturation: number;
  /** 0 to 1 each; 0 is off. */
  vignette: number;
  blur: number;
  grain: number;
  /** Since version 4: a soft glow, a light leak, cinema bars, scan lines, a colour split, dust and scratches, blurred edges. */
  glow: number;
  leak: number;
  bars: number;
  scan: number;
  split: number;
  dust: number;
  focus: number;
  /** Since version 5: played backwards. */
  reverse: boolean;
  /** A freeze frame: above 0, the clip is the one picture at `in`, held for this many seconds (`out` equals `in`). */
  hold: number;
  ramp: Ramp;
  /** Cut off each side of the recording's picture, as shares of its width and height. */
  cropL: number;
  cropT: number;
  cropR: number;
  cropB: number;
  motion: Motion;
  /** From black at the clip's start, and to black at its end, seconds. */
  fadeIn: number;
  fadeOut: number;
  /** How the clip before turns into this one (never on the first clip). */
  transition: Transition | null;
  /** Its picture moved, sized, turned and faded within the frame; with keyframes, over time. */
  transform: Transform;
  keys: Keyframe[];
}

/** What a "clip" command may change. */
export type ClipPatch = Partial<Pick<Clip, "speed" | "fit" | "look" | "brightness" | "contrast" | "saturation" | ClipAmount | "motion" | "fadeIn" | "fadeOut" | "reverse" | "hold" | "ramp" | CropSide>>;

export const TITLE_STYLES = ["sans", "serif"] as const;
export type TitleStyle = (typeof TITLE_STYLES)[number];
export const TITLE_SIZES = ["s", "m", "l"] as const;
export type TitleSize = (typeof TITLE_SIZES)[number];
export const TITLE_PLACES = ["top", "middle", "bottom"] as const;
export type TitlePlace = (typeof TITLE_PLACES)[number];
export const TITLE_COLORS = ["white", "black", "amber", "rose", "sky"] as const;
export type TitleColor = (typeof TITLE_COLORS)[number];

/** How a title comes in and goes out (stage D). "fade" is what every title did before. */
export const TITLE_ANIMS = ["none", "fade", "slideUp", "slideDown", "slideLeft", "slideRight", "pop", "zoom", "blur", "type"] as const;
export type TitleAnim = (typeof TITLE_ANIMS)[number];

export interface Title {
  id: number;
  text: string;
  start: number;
  end: number;
  style: TitleStyle;
  size: TitleSize;
  place: TitlePlace;
  color: TitleColor;
  /** A soft dark box behind the text, for busy pictures. */
  box: boolean;
  animIn: TitleAnim;
  animOut: TitleAnim;
  transform: Transform;
  keys: Keyframe[];
}

/** Stickers, drawn in code (`stickers.ts`): no picture files, nothing from anyone else (RULES 3, 39). */
export const STICKERS = [
  // shapes
  "star", "heart", "sparkle", "bolt", "flame", "crown", "gem", "sun", "moon", "cloud", "drop", "flower", "smile", "note", "pin", "bell", "gift", "bag", "camera", "clock", "play",
  // pointers and marks
  "arrow", "arrow-curve", "chevrons", "ring", "scribble", "corners", "underline", "check", "cross", "bang", "question",
  // badges
  "burst-new", "tag-sale", "pill-limited", "seal-premium", "pill-hot", "ribbon-best", "stamp-soldout", "roundel-free", "button-shop", "banner-arrival", "seal-handmade", "rosette-top", "rating", "leaf-eco", "pill-link",
  // speech
  "bubble", "bubble-thanks", "bubble-hello",
] as const;
export type StickerId = (typeof STICKERS)[number];

/** Something laid over the picture for a while: a picture the user brought (a logo), a sticker, or a recording (a second video layer). */
export const OVERLAY_KINDS = ["image", "sticker", "video"] as const;
export interface Overlay {
  id: number;
  kind: (typeof OVERLAY_KINDS)[number];
  /** The picture's or the recording's key; null for a sticker. */
  media: string | null;
  /** The sticker, for a sticker; null for an image. */
  sticker: StickerId | null;
  /** A sticker's colour (an image keeps its own). */
  color: TitleColor;
  start: number;
  end: number;
  /** A recording: where in it the overlay begins, seconds (0 for a picture or a sticker). */
  in: number;
  transform: Transform;
  keys: Keyframe[];
}
/** Where a recording laid over the picture goes: the bottom right corner. */
export const PIP_PLACE: Transform = Object.freeze({ x: 0.27, y: 0.27, scale: 1, rotation: 0, opacity: 1 });
/** Where a new logo goes: near the top right corner, whatever the frame's shape. */
export const LOGO_PLACE: Transform = Object.freeze({ x: 0.34, y: -0.34, scale: 1, rotation: 0, opacity: 1 });

export interface Music {
  media: string;
  /** Where in the song the edit's sound starts, seconds. */
  offset: number;
  /** 0 to 1. */
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

/**
 * A sound beside the music (stage D): a voice-over recorded here, or another song or sound the user
 * brought. It plays from `start` to `end` on the timeline, beginning `offset` seconds into its file.
 */
export interface Sound {
  id: number;
  kind: "voice" | "sound";
  media: string;
  start: number;
  end: number;
  offset: number;
  /** 0 to 1. */
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

/** The video's shape: the first clip's, or a fixed one for where it will be posted. */
export const FRAMES = ["auto", "16:9", "9:16", "1:1", "4:5"] as const;
export type FrameShape = (typeof FRAMES)[number];
const FRAME_RATIO: Record<Exclude<FrameShape, "auto">, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1, "4:5": 4 / 5 };

export interface EditProject {
  v: 5;
  /** The next clip or title id: counted, never random, so the same steps give the same project. */
  nextId: number;
  frame: FrameShape;
  media: Record<string, MediaInfo>;
  clips: Clip[];
  titles: Title[];
  /** Logos and stickers, drawn over the clips and under the titles, in this order. */
  overlays: Overlay[];
  music: Music | null;
  /** Sounds beside the music, mixed with it. */
  sounds: Sound[];
  /** The user's marks on the timeline, in time order: places to snap to and jump between. */
  markers: number[];
}

export const emptyProject = (): EditProject => ({ v: 5, nextId: 1, frame: "auto", media: {}, clips: [], titles: [], overlays: [], music: null, sounds: [], markers: [] });

/** A clip as it is first put on the timeline. Fields in the order a project is written (and read back). */
export const newClip = (id: number, media: string, inn: number, out: number): Clip => ({
  id, media, in: inn, out, speed: 1, fit: "contain", look: "none", brightness: 0, contrast: 0, saturation: 0, vignette: 0, blur: 0, grain: 0, ...AMOUNTS_V4, ...CLIP_V5, motion: "none", fadeIn: 0, fadeOut: 0, transition: null, transform: tf(IDENTITY), keys: [],
});

/** Whether a clip has any effect on (for its mark on the timeline). */
export const hasEffects = (c: Clip) => CLIP_AMOUNTS.some((k) => c[k] > 0) || c.motion !== "none" || c.fadeIn > 0 || c.fadeOut > 0;

/* ---------- the timeline ---------- */

/** How long a clip lasts on the timeline: a freeze frame, its hold; otherwise its slice of the recording at its speed. */
export const clipDuration = (c: Pick<Clip, "in" | "out" | "speed" | "hold">) => (c.hold > 0 ? c.hold : (c.out - c.in) / c.speed);

/** What a clip's time is worked out from. */
export type ClipTiming = Pick<Clip, "in" | "out" | "speed" | "hold" | "reverse" | "ramp">;
/**
 * A reversed clip shows the frame that ends where the forward one would begin: a hair before the
 * boundary, so the same frames play, in the opposite order.
 */
const BACK = 1e-4;
/** The time in its recording a clip shows, `local` seconds into it on the timeline. */
export function clipSrc(c: ClipTiming, local: number): number {
  if (c.hold > 0) return c.in;
  const d = clipDuration(c);
  const span = c.out - c.in;
  const u = d > 0 ? rampAt(c.ramp, local / d) : 0;
  return c.reverse ? Math.max(c.in, c.out - u * span - BACK) : Math.min(c.out, c.in + u * span);
}
/** How many seconds into a clip the recording's time `src` shows, or null when it never does. */
export function clipLocal(c: ClipTiming, src: number): number | null {
  if (c.hold > 0) return Math.abs(src - c.in) < 1e-6 ? 0 : null;
  const span = c.out - c.in;
  if (!(span > 0)) return null;
  const u = c.reverse ? (c.out - src) / span : (src - c.in) / span;
  if (u < -1e-9 || u > 1 + 1e-9) return null;
  return rampInverse(c.ramp, u) * clipDuration(c);
}

/** How long the transition into clip `i` really is: never more than half of either clip beside it. */
export function transitionInto(p: Pick<EditProject, "clips">, i: number): number {
  const c = p.clips[i], prev = p.clips[i - 1];
  if (!c || !prev || !c.transition) return 0;
  return Math.max(0, Math.min(c.transition.duration, clipDuration(prev) / 2, clipDuration(c) / 2));
}

/** Where each clip starts on the timeline (a transition makes a clip start before the last one ends). */
export function clipStarts(p: Pick<EditProject, "clips">): number[] {
  const out: number[] = [];
  let at = 0;
  for (let i = 0; i < p.clips.length; i++) {
    at -= transitionInto(p, i);
    out.push(at);
    at += clipDuration(p.clips[i]);
  }
  return out;
}

/**
 * Where each clip is drawn on the timeline, in seconds: from the seam before it to the seam after
 * it. Clips joined by a transition overlap in time by its length; on the screen they meet halfway
 * through it, where its marker is.
 */
export function clipSeams(p: Pick<EditProject, "clips">): { from: number; to: number }[] {
  const starts = clipStarts(p);
  const n = p.clips.length;
  return p.clips.map((c, i) => ({
    from: starts[i] + (i > 0 ? transitionInto(p, i) / 2 : 0),
    to: starts[i] + clipDuration(c) - (i < n - 1 ? transitionInto(p, i + 1) / 2 : 0),
  }));
}

export function totalLength(p: Pick<EditProject, "clips">): number {
  const s = clipStarts(p);
  const n = p.clips.length;
  return n ? s[n - 1] + clipDuration(p.clips[n - 1]) : 0;
}

export interface Layer {
  index: number;
  clip: Clip;
  /** The time in the clip's recording. */
  src: number;
  /** Seconds since the clip began on the timeline, and how long it lasts there. */
  local: number;
  duration: number;
  start: number;
}

/**
 * What is on screen at timeline time `t`: one clip, or two during a transition (the outgoing one
 * first), with how far the transition has got (0 to 1). Empty past the end.
 */
export function layersAt(p: Pick<EditProject, "clips">, t: number): { layers: Layer[]; mix: { kind: TransitionKind; progress: number } | null } {
  const starts = clipStarts(p);
  const layers: Layer[] = [];
  for (let i = 0; i < p.clips.length; i++) {
    const c = p.clips[i];
    const d = clipDuration(c);
    if (t >= starts[i] - 1e-9 && t < starts[i] + d - 1e-9) {
      const local = Math.max(0, t - starts[i]);
      layers.push({ index: i, clip: c, src: clipSrc(c, local), local, duration: d, start: starts[i] });
    }
  }
  if (layers.length < 2) return { layers, mix: null };
  // at most two overlap (a transition is never more than half a clip)
  const b = layers[layers.length - 1];
  const a = layers[layers.length - 2];
  const len = transitionInto(p, b.index);
  return { layers: [a, b], mix: b.clip.transition && len > 0 ? { kind: b.clip.transition.kind, progress: Math.min(1, Math.max(0, b.local / len)) } : null };
}

/** The clip that counts at `t` (for a split, or what a panel acts on): during a transition, the one more on screen. */
export function locate(p: Pick<EditProject, "clips">, t: number): Layer | null {
  const { layers, mix } = layersAt(p, t);
  if (!layers.length) return null;
  return layers.length === 2 && mix && mix.progress < 0.5 ? layers[0] : layers[layers.length - 1];
}

const even = (v: number) => Math.max(2, 2 * Math.round(v / 2));

/** The video's frame: the first clip's recording sets its size and rate; a fixed shape keeps that recording's short side. */
export function outputFrame(p: Pick<EditProject, "clips" | "media" | "frame">): { width: number; height: number; fps: number } | null {
  const first = p.clips[0] && p.media[p.clips[0].media];
  if (!first || first.kind !== "video") return null;
  if (p.frame === "auto") return { width: first.width, height: first.height, fps: first.fps };
  const r = FRAME_RATIO[p.frame];
  const s = Math.min(first.width, first.height);
  return r >= 1 ? { width: even(s * r), height: even(s), fps: first.fps } : { width: even(s), height: even(s / r), fps: first.fps };
}

/** Export sizes, by the picture's short side; 0 is the edit's own size. Never larger than the edit. */
export const EXPORT_SIDES = [0, 2160, 1440, 1080, 720] as const;
export function exportSize(frame: { width: number; height: number }, shortSide: number): { width: number; height: number } {
  const s = Math.min(frame.width, frame.height);
  if (!(shortSide > 0) || shortSide >= s) return { width: even(frame.width), height: even(frame.height) };
  const k = shortSide / s;
  return { width: even(frame.width * k), height: even(frame.height * k) };
}

/** The timeline's frame rate, or 30 before there is a clip. */
export const timelineFps = (p: Pick<EditProject, "clips" | "media" | "frame">) => outputFrame(p)?.fps ?? 30;
/** A time snapped to a whole frame at `fps`. */
export const snap = (t: number, fps: number) => Math.round(t * fps) / fps;

/* ---------- music: one gain curve, shared by the preview and the export ---------- */

/** The music's volume over the edit: up from silence over `fadeIn`, down to silence over the last `fadeOut`. */
export function musicGain(m: Pick<Music, "volume" | "fadeIn" | "fadeOut">, total: number): { t: number; v: number }[] {
  if (total <= 0) return [];
  let fi = Math.max(0, Math.min(m.fadeIn, total));
  let fo = Math.max(0, Math.min(m.fadeOut, total));
  // fades that would overlap share the length between them
  if (fi + fo > total) {
    const k = total / (fi + fo);
    fi *= k;
    fo *= k;
  }
  const v = m.volume;
  return [
    { t: 0, v: fi > 0 ? 0 : v },
    { t: fi, v },
    { t: total - fo, v },
    { t: total, v: fo > 0 ? 0 : v },
  ];
}

/** The gain at time `t` on a curve from `musicGain`. */
export function gainAt(points: { t: number; v: number }[], t: number): number {
  if (!points.length) return 0;
  if (t <= points[0].t) return points[0].v;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (t <= b.t) return b.t - a.t < 1e-9 ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
  }
  return points[points.length - 1].v;
}

/** How visible a title is at `t`: it fades in and out over a quarter of a second (shorter titles fade faster). */
export const TITLE_FADE = 0.25;
export function titleAlpha(title: Pick<Title, "start" | "end">, t: number): number {
  if (t < title.start || t >= title.end) return 0;
  const f = Math.min(TITLE_FADE, (title.end - title.start) / 2);
  if (f <= 0) return 1;
  return Math.min(1, (t - title.start) / f, (title.end - t) / f);
}

/** How a title is drawn at one moment, on top of its place: fainter, moved, sized, blurred, or part typed. */
export interface TitlePose {
  alpha: number;
  /** Shares of the frame's width and height. */
  dx: number;
  dy: number;
  scale: number;
  /** A share of the frame's height. */
  blur: number;
  /** How much of the text is there yet, 0 to 1 (the typewriter). */
  chars: number;
}
/** How long a title takes to come in or go out (a fade is quicker: `TITLE_FADE`). */
export const TITLE_ANIM_SECONDS = 0.5;
const easeOut = (u: number) => 1 - (1 - u) ** 3;
const backOut = (u: number) => 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2;
/** One side of a title's animation at `u` (0 not there, 1 fully in); `out` mirrors the direction for leaving. */
function animPose(kind: TitleAnim, u: number, out: boolean): TitlePose {
  const e = easeOut(u), away = 1 - e, dir = out ? -1 : 1;
  const pose: TitlePose = { alpha: 1, dx: 0, dy: 0, scale: 1, blur: 0, chars: 1 };
  switch (kind) {
    case "fade":
      pose.alpha = u;
      break;
    case "slideUp":
      pose.dy = dir * away * 0.08;
      pose.alpha = Math.min(1, u * 2);
      break;
    case "slideDown":
      pose.dy = -dir * away * 0.08;
      pose.alpha = Math.min(1, u * 2);
      break;
    case "slideLeft":
      pose.dx = dir * away * 0.1;
      pose.alpha = Math.min(1, u * 2);
      break;
    case "slideRight":
      pose.dx = -dir * away * 0.1;
      pose.alpha = Math.min(1, u * 2);
      break;
    case "pop":
      pose.scale = out ? 0.6 + 0.4 * e : 0.6 + 0.4 * backOut(u);
      pose.alpha = Math.min(1, u * 3);
      break;
    case "zoom":
      pose.scale = 1 + away * 0.6;
      pose.alpha = u;
      break;
    case "blur":
      pose.blur = away * 0.02;
      pose.alpha = u;
      break;
    case "type":
      pose.chars = u;
      break;
  }
  return pose;
}
/** How a title is drawn at `t`: its way in over its first moments, its way out over its last. */
export function titlePose(title: Pick<Title, "start" | "end" | "animIn" | "animOut">, t: number): TitlePose {
  if (t < title.start || t >= title.end) return { alpha: 0, dx: 0, dy: 0, scale: 1, blur: 0, chars: 0 };
  const len = title.end - title.start;
  const side = (kind: TitleAnim, since: number, out: boolean) => {
    const d = Math.min(kind === "none" ? 0 : kind === "fade" ? TITLE_FADE : kind === "type" ? Math.min(1.2, len * 0.4) : TITLE_ANIM_SECONDS, len / 2);
    return animPose(kind, d > 0 ? unit(since / d) : 1, out);
  };
  const a = side(title.animIn, t - title.start, false), b = side(title.animOut, title.end - t, true);
  return { alpha: Math.min(a.alpha, b.alpha), dx: a.dx + b.dx, dy: a.dy + b.dy, scale: a.scale * b.scale, blur: a.blur + b.blur, chars: Math.min(a.chars, b.chars) };
}

/**
 * Every sound in the edit, as the preview and the export both mix it: which file, when it starts
 * on the timeline, where in the file, for how long, and its volume over that time (from its start).
 * Nothing sounds past the end of the picture.
 */
export interface SoundPart {
  media: string;
  at: number;
  offset: number;
  length: number;
  curve: { t: number; v: number }[];
}
export function soundParts(p: Pick<EditProject, "music" | "sounds">, total: number): SoundPart[] {
  const out: SoundPart[] = [];
  if (!(total > 0)) return out;
  if (p.music) out.push({ media: p.music.media, at: 0, offset: p.music.offset, length: total, curve: musicGain(p.music, total) });
  for (const s of p.sounds) {
    const length = Math.min(s.end, total) - s.start;
    if (length > 0) out.push({ media: s.media, at: s.start, offset: s.offset, length, curve: musicGain(s, length) });
  }
  return out;
}

/** How much of a clip's picture shows through its own fades, at `local` seconds into it: 0 black, 1 full. */
export function clipFade(c: Pick<Clip, "fadeIn" | "fadeOut">, local: number, duration: number): number {
  let k = 1;
  if (c.fadeIn > 0) k = Math.min(k, local / Math.min(c.fadeIn, duration / 2));
  if (c.fadeOut > 0) k = Math.min(k, (duration - local) / Math.min(c.fadeOut, duration / 2));
  return Math.min(1, Math.max(0, k));
}

/** Titles packed into rows so that none overlap in a row: each title's row, in the titles' order. */
export function titleRows(titles: readonly Pick<Title, "start" | "end">[]): number[] {
  const ends: number[] = [];
  const order = titles.map((t, i) => i).sort((a, b) => titles[a].start - titles[b].start || a - b);
  const rows = new Array<number>(titles.length).fill(0);
  for (const i of order) {
    let r = ends.findIndex((e) => e <= titles[i].start + 1e-9);
    if (r < 0) r = ends.length;
    ends[r] = titles[i].end;
    rows[i] = r;
  }
  return rows;
}

/* ---------- transforms and keyframes ---------- */

const smoothstep = (u: number) => u * u * (3 - 2 * u);
const mix = (a: number, b: number, u: number) => a + (b - a) * u;

/** The transform at key time `kt`: the base one without keyframes; otherwise between the keyframes either side (held before the first and after the last). */
export function transformAt(base: Transform, keys: readonly Keyframe[], kt: number): Transform {
  if (!keys.length) return base;
  if (!(kt > keys[0].t)) return tf(keys[0]);
  const last = keys[keys.length - 1];
  if (kt >= last.t) return tf(last);
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].t <= kt) i++;
  const a = keys[i], b = keys[i + 1];
  let u = (kt - a.t) / (b.t - a.t);
  if (a.ease === "smooth") u = smoothstep(u);
  return { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), scale: mix(a.scale, b.scale, u), rotation: mix(a.rotation, b.rotation, u), opacity: mix(a.opacity, b.opacity, u) };
}

export type ItemKind = "clip" | "title" | "overlay";
export interface ItemRef {
  kind: ItemKind;
  id: number;
}
type Item = Clip | Title | Overlay;

export function itemOf(p: Pick<EditProject, "clips" | "titles" | "overlays">, ref: ItemRef): Item | undefined {
  if (ref.kind === "clip") return p.clips.find((c) => c.id === ref.id);
  if (ref.kind === "title") return p.titles.find((t) => t.id === ref.id);
  return p.overlays.find((o) => o.id === ref.id);
}

/** Where an item is on the timeline. */
export function spanOf(p: Pick<EditProject, "clips" | "titles" | "overlays">, ref: ItemRef): { start: number; duration: number } | null {
  if (ref.kind === "clip") {
    const i = p.clips.findIndex((c) => c.id === ref.id);
    return i < 0 ? null : { start: clipStarts(p)[i], duration: clipDuration(p.clips[i]) };
  }
  const it = itemOf(p, ref) as Title | Overlay | undefined;
  return it ? { start: it.start, duration: it.end - it.start } : null;
}

/** The item's key time at timeline time `t`, kept inside the item. */
export function keyTimeAt(p: Pick<EditProject, "clips" | "titles" | "overlays">, ref: ItemRef, t: number): number | null {
  const span = spanOf(p, ref);
  if (!span || !finite(t)) return null;
  const local = clamp(t - span.start, 0, span.duration);
  if (ref.kind !== "clip") return local;
  const c = itemOf(p, ref) as Clip;
  return clamp(clipSrc(c, local), c.in, c.out);
}

/** Where a key time falls on the timeline (null when it is outside the item). */
export function keyOnTimeline(p: Pick<EditProject, "clips" | "titles" | "overlays">, ref: ItemRef, kt: number): number | null {
  const span = spanOf(p, ref);
  if (!span) return null;
  const local = ref.kind === "clip" ? clipLocal(itemOf(p, ref) as Clip, kt) : kt;
  return local === null || local < -1e-9 || local > span.duration + 1e-9 ? null : span.start + local;
}

/** The item's transform at timeline time `t`. */
export function transformOf(p: Pick<EditProject, "clips" | "titles" | "overlays">, ref: ItemRef, t: number): Transform | null {
  const it = itemOf(p, ref);
  const kt = keyTimeAt(p, ref, t);
  return it && kt !== null ? transformAt(it.transform, it.keys, kt) : null;
}

/** How near a keyframe must be to count as "at the playhead": half a frame, in the item's key time. */
export function keyTolerance(p: Pick<EditProject, "clips" | "titles" | "overlays" | "media" | "frame">, ref: ItemRef): number {
  const half = 0.5 / timelineFps(p);
  if (ref.kind !== "clip") return half;
  const c = itemOf(p, ref) as Clip | undefined;
  // a ramped clip covers more of its recording in a frame where it is fastest
  return half * (c?.speed ?? 1) * (c && c.ramp !== "none" ? RAMP_PEAK : 1);
}

/** The index of the item's keyframe at timeline time `t`, or -1. */
export function keyIndexAt(p: Pick<EditProject, "clips" | "titles" | "overlays" | "media" | "frame">, ref: ItemRef, t: number): number {
  const it = itemOf(p, ref);
  const kt = keyTimeAt(p, ref, t);
  if (!it || kt === null) return -1;
  const tol = keyTolerance(p, ref);
  return it.keys.findIndex((k) => Math.abs(k.t - kt) <= tol + 1e-9);
}

/* ---------- the clipboard ---------- */

/** What Copy and Cut keep: the items, and what is known of the media they use (so they can be pasted into another project). */
export interface Clipboard {
  media: Record<string, MediaInfo>;
  clips: Clip[];
  titles: Title[];
  overlays: Overlay[];
}

/** Copy these items: clips in timeline order, titles and overlays as they are. Null when none of them is there. */
export function copyItems(p: EditProject, refs: readonly ItemRef[]): Clipboard | null {
  const want = (k: ItemKind) => new Set(refs.filter((r) => r.kind === k).map((r) => r.id));
  const c = want("clip"), t = want("title"), o = want("overlay");
  const clips = p.clips.filter((x) => c.has(x.id));
  const titles = p.titles.filter((x) => t.has(x.id));
  const overlays = p.overlays.filter((x) => o.has(x.id));
  if (!clips.length && !titles.length && !overlays.length) return null;
  const media: Record<string, MediaInfo> = {};
  for (const k of [...clips.map((x) => x.media), ...overlays.map((x) => x.media)]) if (k && p.media[k]) media[k] = p.media[k];
  return { media, clips, titles, overlays };
}

/** Every media key a clipboard needs (kept in this browser while it is on the clipboard). */
export const clipboardMedia = (c: Clipboard | null): string[] => (c ? Object.keys(c.media) : []);

/* ---------- commands ---------- */

export interface TitlePreset {
  text: string;
  style: TitleStyle;
  size: TitleSize;
  place: TitlePlace;
  box: boolean;
  color?: TitleColor;
  animIn?: TitleAnim;
  animOut?: TitleAnim;
}

/** A title a template brings: at the start or the end of the edit, for so many seconds. */
export interface TemplateTitle extends Required<TitlePreset> {
  at: "start" | "end";
  seconds: number;
}
/**
 * A template (stage D): a whole look for an edit, applied to the clips that are there. It sets every
 * clip's filter, adjustments, effects and movement, the transition at every cut, the first clip's
 * fade in and the last one's fade out, and (if it says) the frame's shape and a speed ramp; it adds
 * its titles when the edit has none. A template with a shape of its own makes every clip fill it
 * (a recording of another shape would otherwise sit small between black bars). It never touches
 * what was cut, the speed, the crop, the overlays, the music or the sounds.
 */
export interface Template {
  /** null keeps the edit's shape. */
  frame: FrameShape | null;
  look: Look;
  adjust: { brightness: number; contrast: number; saturation: number };
  amounts: Partial<Record<ClipAmount, number>>;
  /** Clip after clip, round and round. */
  motions: readonly Motion[];
  /** Cut after cut, round and round; null is a plain cut. */
  cuts: readonly (TransitionKind | null)[];
  cutSeconds: number;
  /** null keeps each clip's own. */
  ramp: Ramp | null;
  fadeIn: number;
  fadeOut: number;
  titles: readonly TemplateTitle[];
}

export type EditCommand =
  | { type: "addClip"; media: string; info: VideoMedia }
  /** A logo (a picture the user brought) or a sticker, at the playhead. */
  | { type: "addOverlay"; at: number; overlay: { kind: "image"; media: string; info: ImageMedia } | { kind: "sticker"; sticker: StickerId } | { kind: "video"; media: string; info: VideoMedia } }
  | { type: "overlay"; id: number; patch: Partial<Pick<Overlay, "start" | "end" | "color" | "in">> }
  /** Hold the picture at the playhead for a while: the clip is cut there and a still put in the cut. */
  | { type: "freeze"; at: number; seconds?: number }
  /** A mark on the timeline at the playhead: put one there, take it away, or whichever it is not. */
  | { type: "marker"; at: number; op: "add" | "remove" | "toggle" }
  | { type: "clearMarkers" }
  /** A sound beside the music, from the playhead on: a voice-over recorded here, or a song or sound brought. */
  | { type: "addSound"; at: number; kind: Sound["kind"]; media: string; info: AudioMedia }
  | { type: "sound"; id: number; patch: Partial<Pick<Sound, "start" | "end" | "offset" | "volume" | "fadeIn" | "fadeOut">> }
  | { type: "removeSound"; id: number }
  /** Give the whole edit a template's look (one undo step). */
  | { type: "applyTemplate"; template: Template }
  | { type: "removeOverlay"; id: number }
  /** Move, size, turn or fade an item. Without keyframes, its one transform; with them, the keyframe at the playhead (made there if there is none). */
  | { type: "transform"; target: ItemRef; at: number; patch: Partial<Transform> }
  /** Add a keyframe at the playhead (with what shows there now), or remove the one there. */
  | { type: "keyframe"; target: ItemRef; at: number; op: "add" | "remove" }
  | { type: "keyEase"; target: ItemRef; at: number; ease: KeyEase }
  /** Remove every keyframe, keeping the item as it is at the playhead. */
  | { type: "clearKeys"; target: ItemRef; at: number }
  /** Delete several items at once (one undo step), and the music if asked. */
  | { type: "removeMany"; refs: ItemRef[]; music?: boolean; sounds?: number[] }
  /** Paste what was copied: clips after the clip at the playhead, titles and overlays from the playhead on. */
  | { type: "paste"; at: number; items: Clipboard }
  | { type: "trim"; id: number; in: number; out: number }
  | { type: "split"; at: number }
  | { type: "removeClip"; id: number }
  | { type: "moveClip"; id: number; to: number }
  | { type: "duplicateClip"; id: number }
  | { type: "clip"; id: number; patch: ClipPatch }
  /** The transition into clip `id` from the one before it; `kind: null` removes it. */
  | { type: "transition"; id: number; kind: TransitionKind | null; duration?: number }
  /** The same transition at every cut. */
  | { type: "transitionAll"; kind: TransitionKind | null; duration?: number }
  | { type: "frame"; frame: FrameShape }
  | { type: "setMusic"; media: string; info: AudioMedia }
  | { type: "removeMusic" }
  | { type: "music"; patch: Partial<Pick<Music, "offset" | "volume" | "fadeIn" | "fadeOut">> }
  | { type: "addTitle"; at: number; preset?: Partial<TitlePreset> }
  | { type: "title"; id: number; patch: Partial<Omit<Title, "id">> }
  | { type: "removeTitle"; id: number };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const has = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);
const CONTROL = /[\u0000-\u001f\u007f]/g;
const tooLong = (p: Pick<EditProject, "clips">) => totalLength(p) > EDIT_LIMITS.totalSeconds + 1e-9;

/** Keep only media something still uses. */
function pruneMedia(p: EditProject): EditProject {
  const used = new Set<string>(p.clips.map((c) => c.media));
  if (p.music) used.add(p.music.media);
  for (const s of p.sounds) used.add(s.media);
  for (const o of p.overlays) if (o.media) used.add(o.media);
  const keys = Object.keys(p.media);
  if (keys.every((k) => used.has(k))) return p;
  const media: Record<string, MediaInfo> = {};
  for (const k of keys) if (used.has(k)) media[k] = p.media[k];
  return { ...p, media };
}

const cleanTransform = (patch: Partial<Transform>): Partial<Transform> => {
  const out: Partial<Transform> = {};
  for (const f of TRANSFORM_FIELDS) {
    const v = patch[f];
    if (finite(v)) out[f] = clamp(v, TRANSFORM_RANGE[f][0], TRANSFORM_RANGE[f][1]);
  }
  return out;
};
const sameTf = (a: Transform, b: Transform) => TRANSFORM_FIELDS.every((f) => a[f] === b[f]);

/** The project with one item replaced (same place in its list). */
function setItem(p: EditProject, ref: ItemRef, next: Item): EditProject {
  if (ref.kind === "clip") return { ...p, clips: p.clips.map((c) => (c.id === ref.id ? (next as Clip) : c)) };
  if (ref.kind === "title") return { ...p, titles: p.titles.map((t) => (t.id === ref.id ? (next as Title) : t)) };
  return { ...p, overlays: p.overlays.map((o) => (o.id === ref.id ? (next as Overlay) : o)) };
}

/** A key time on a whole frame of what the item counts in (a clip's recording, or the timeline). */
function snapKey(p: EditProject, ref: ItemRef, kt: number): number {
  if (ref.kind !== "clip") return snap(kt, timelineFps(p));
  const c = itemOf(p, ref) as Clip;
  const info = p.media[c.media];
  return clamp(snap(kt, info?.kind === "video" ? info.fps : timelineFps(p)), c.in, c.out);
}

/** Where a new title or overlay ends: 2.5 s after its start, or the rest of the video for a logo. */
function spanFrom(p: EditProject, at: number, whole: boolean): { start: number; end: number } {
  const fps = timelineFps(p);
  const total = totalLength(p);
  const end0 = Math.max(total, 2.5);
  const start = clamp(snap(at, fps), 0, Math.max(0, end0 - EDIT_LIMITS.minClip));
  const end = whole && end0 - start >= EDIT_LIMITS.minClip ? end0 : Math.min(end0, start + 2.5);
  return { start, end: Math.max(end, start + EDIT_LIMITS.minClip) };
}

/** A clip cut in two at `cut` in its recording: a plain cut, so the first part keeps how the clip came in, the second how it goes out. */
function halves(clip: Clip, cut: number, id: number): [Clip, Clip] {
  // a reversed clip plays from its out point down: its first part on the timeline is the later part of the recording
  const first = clip.reverse ? { in: cut, out: clip.out } : { in: clip.in, out: cut };
  const second = clip.reverse ? { in: clip.in, out: cut } : { in: cut, out: clip.out };
  return [{ ...clip, ...first, fadeOut: 0 }, { ...clip, ...second, id, fadeIn: 0, transition: null }];
}

/** A span no longer than `max`: the edge that was not moved stays where it is. */
function fitSpan<T extends { start: number; end: number }>(x: T, max: number, movedStart: boolean): T {
  if (x.end - x.start <= max + 1e-9) return x;
  return movedStart ? { ...x, start: x.end - max } : { ...x, end: x.start + max };
}

/** The first clip has nothing before it to turn from. */
function settle(clips: Clip[]): Clip[] {
  if (clips[0]?.transition) clips[0] = { ...clips[0], transition: null };
  return clips;
}

const transitionOf = (kind: TransitionKind | null, duration: number | undefined, was: Transition | null): Transition | null =>
  kind === null ? null : { kind, duration: clamp(finite(duration) ? duration : (was?.duration ?? 0.5), EDIT_LIMITS.transitionMin, EDIT_LIMITS.transitionMax) };
const sameTransition = (a: Transition | null, b: Transition | null) => a === b || (!!a && !!b && a.kind === b.kind && a.duration === b.duration);

/**
 * Apply one command. Returns the same object when nothing changes (so it is not an undo step).
 * Values are clamped into range rather than refused: a drag past an edge stops at the edge.
 */
export function applyEdit(p: EditProject, cmd: EditCommand): EditProject {
  const fps = timelineFps(p);
  switch (cmd.type) {
    case "addClip": {
      if (p.clips.length >= EDIT_LIMITS.clips) return p;
      if (!p.media[cmd.media] && Object.keys(p.media).length >= EDIT_LIMITS.media) return p;
      const next = { ...p, media: { ...p.media, [cmd.media]: cmd.info }, nextId: p.nextId + 1, clips: [...p.clips, newClip(p.nextId, cmd.media, 0, cmd.info.duration)] };
      return tooLong(next) ? p : next;
    }
    case "trim": {
      const i = p.clips.findIndex((c) => c.id === cmd.id);
      if (i < 0 || !finite(cmd.in) || !finite(cmd.out)) return p;
      const c = p.clips[i];
      // a freeze frame has no slice to trim: its length is its hold (the "clip" command)
      if (c.hold > 0) return p;
      const info = p.media[c.media];
      const mfps = info?.kind === "video" ? info.fps : fps;
      const dur = info?.kind === "video" ? info.duration : c.out;
      const min = EDIT_LIMITS.minClip * c.speed;
      let a = clamp(snap(cmd.in, mfps), 0, dur);
      let b = clamp(snap(cmd.out, mfps), 0, dur);
      if (b - a < min) {
        // keep the edge that did not move
        if (a !== c.in) a = Math.max(0, b - min);
        else b = Math.min(dur, a + min);
      }
      if ((a === c.in && b === c.out) || b - a < min - 1e-9) return p;
      const clips = p.clips.slice();
      clips[i] = { ...c, in: a, out: b };
      const next = { ...p, clips };
      return tooLong(next) ? p : next;
    }
    case "split": {
      if (p.clips.length >= EDIT_LIMITS.clips || !finite(cmd.at)) return p;
      const hit = locate(p, snap(cmd.at, fps));
      if (!hit) return p;
      const { clip, index } = hit;
      const clips = p.clips.slice();
      if (clip.hold > 0) {
        // a freeze frame: two shorter ones
        const a = snap(hit.local, fps);
        if (a < EDIT_LIMITS.minClip - 1e-9 || clip.hold - a < EDIT_LIMITS.minClip - 1e-9) return p;
        clips.splice(index, 1, { ...clip, hold: a, fadeOut: 0 }, { ...clip, id: p.nextId, hold: clip.hold - a, fadeIn: 0, transition: null });
        return { ...p, nextId: p.nextId + 1, clips };
      }
      // a speed ramp runs over the whole clip: cut in two, each part would ramp on its own
      if (clip.ramp !== "none") return p;
      const info = p.media[clip.media];
      const mfps = info?.kind === "video" ? info.fps : fps;
      const cut = snap(hit.src, mfps);
      const min = EDIT_LIMITS.minClip * clip.speed;
      if (cut - clip.in < min || clip.out - cut < min) return p;
      clips.splice(index, 1, ...halves(clip, cut, p.nextId));
      return { ...p, nextId: p.nextId + 1, clips };
    }
    case "freeze": {
      if (!finite(cmd.at)) return p;
      const hit = locate(p, snap(cmd.at, fps));
      // not a freeze of a freeze; and a ramped clip cannot be cut in two (see "split")
      if (!hit || hit.clip.hold > 0 || hit.clip.ramp !== "none") return p;
      const { clip, index } = hit;
      const info = p.media[clip.media];
      const mfps = info?.kind === "video" ? info.fps : fps;
      const at = clamp(snap(hit.src, mfps), clip.in, clip.out);
      const hold = clamp(snap(finite(cmd.seconds) ? cmd.seconds : 2, fps), EDIT_LIMITS.minClip, EDIT_LIMITS.holdMax);
      // the still looks as the clip does at that moment (its filter, effects, crop and where it sits), and does not move
      const still: Clip = { ...clip, id: p.nextId, in: at, out: at, speed: 1, reverse: false, hold, ramp: "none", motion: "none", fadeIn: 0, fadeOut: 0, transition: null, transform: tf(transformAt(clip.transform, clip.keys, at)), keys: [] };
      const min = EDIT_LIMITS.minClip * clip.speed;
      const clips = p.clips.slice();
      let nextId = p.nextId + 1;
      if (at - clip.in >= min && clip.out - at >= min) {
        const [a, b] = halves(clip, at, nextId++);
        clips.splice(index, 1, a, still, b);
      } else if (hit.local < hit.duration / 2) {
        // too near its start to cut: the still goes before it, and takes the way in
        clips.splice(index, 1, { ...still, transition: clip.transition }, { ...clip, transition: null });
      } else clips.splice(index + 1, 0, still);
      if (clips.length > EDIT_LIMITS.clips) return p;
      const next = { ...p, nextId, clips };
      return tooLong(next) ? p : next;
    }
    case "removeClip": {
      if (!p.clips.some((c) => c.id === cmd.id)) return p;
      return pruneMedia({ ...p, clips: settle(p.clips.filter((c) => c.id !== cmd.id)) });
    }
    case "moveClip": {
      const i = p.clips.findIndex((c) => c.id === cmd.id);
      if (i < 0 || !finite(cmd.to)) return p;
      const to = clamp(Math.round(cmd.to), 0, p.clips.length - 1);
      if (to === i) return p;
      const clips = p.clips.slice();
      const [c] = clips.splice(i, 1);
      clips.splice(to, 0, c);
      return { ...p, clips: settle(clips) };
    }
    case "duplicateClip": {
      const i = p.clips.findIndex((c) => c.id === cmd.id);
      if (i < 0 || p.clips.length >= EDIT_LIMITS.clips) return p;
      const clips = p.clips.slice();
      clips.splice(i + 1, 0, { ...p.clips[i], id: p.nextId, transition: null });
      const next = { ...p, nextId: p.nextId + 1, clips };
      return tooLong(next) ? p : next;
    }
    case "clip": {
      const i = p.clips.findIndex((c) => c.id === cmd.id);
      if (i < 0) return p;
      const c = p.clips[i];
      const q = cmd.patch;
      const n: Clip = { ...c };
      if (c.hold > 0) {
        // a freeze frame: only how long it holds (it has no speed, direction or ramp)
        if (finite(q.hold)) n.hold = clamp(snap(q.hold, fps), EDIT_LIMITS.minClip, EDIT_LIMITS.holdMax);
      } else {
        if (finite(q.speed)) n.speed = clamp(Math.round(q.speed * 100) / 100, EDIT_LIMITS.speedMin, Math.min(EDIT_LIMITS.speedMax, (c.out - c.in) / EDIT_LIMITS.minClip));
        if (typeof q.reverse === "boolean") n.reverse = q.reverse;
        if (has(RAMPS, q.ramp)) n.ramp = q.ramp;
      }
      // a crop leaves at least a tenth of the picture along each axis
      for (const k of CROPS) if (finite(q[k])) n[k] = clamp(Math.round(q[k] * 1000) / 1000, 0, Math.max(0, EDIT_LIMITS.cropMax - n[CROP_ACROSS[k]]));
      if (has(FITS, q.fit)) n.fit = q.fit;
      if (has(LOOKS, q.look)) n.look = q.look;
      if (has(MOTIONS, q.motion)) n.motion = q.motion;
      for (const k of ["brightness", "contrast", "saturation"] as const) if (finite(q[k])) n[k] = clamp(q[k], -1, 1);
      for (const k of CLIP_AMOUNTS) if (finite(q[k])) n[k] = clamp(q[k], 0, 1);
      for (const k of ["fadeIn", "fadeOut"] as const) if (finite(q[k])) n[k] = clamp(q[k], 0, EDIT_LIMITS.clipFadeMax);
      if ((Object.keys(n) as (keyof Clip)[]).every((k) => n[k] === c[k])) return p;
      const clips = p.clips.slice();
      clips[i] = n;
      const next = { ...p, clips };
      return tooLong(next) ? p : next;
    }
    case "transition": {
      const i = p.clips.findIndex((c) => c.id === cmd.id);
      if (i <= 0 || (cmd.kind !== null && !has(TRANSITIONS, cmd.kind))) return p;
      const c = p.clips[i];
      const t = transitionOf(cmd.kind, cmd.duration, c.transition);
      if (sameTransition(t, c.transition)) return p;
      const clips = p.clips.slice();
      clips[i] = { ...c, transition: t };
      return { ...p, clips };
    }
    case "transitionAll": {
      if (cmd.kind !== null && !has(TRANSITIONS, cmd.kind)) return p;
      let changed = false;
      const clips = p.clips.map((c, i) => {
        if (i === 0) return c;
        const t = transitionOf(cmd.kind, cmd.duration, c.transition);
        if (sameTransition(t, c.transition)) return c;
        changed = true;
        return { ...c, transition: t };
      });
      return changed ? { ...p, clips } : p;
    }
    case "frame":
      return has(FRAMES, cmd.frame) && cmd.frame !== p.frame ? { ...p, frame: cmd.frame } : p;
    case "setMusic": {
      if (!p.media[cmd.media] && Object.keys(p.media).length >= EDIT_LIMITS.media) return p;
      const media = { ...p.media, [cmd.media]: cmd.info };
      const keep = p.music ?? { offset: 0, volume: 0.8, fadeIn: 1, fadeOut: 2 };
      // fields in the order validateProject reads them, so a project saves and reads back byte for byte
      const music: Music = { media: cmd.media, offset: clamp(keep.offset, 0, Math.max(0, cmd.info.duration - 0.1)), volume: keep.volume, fadeIn: keep.fadeIn, fadeOut: keep.fadeOut };
      return pruneMedia({ ...p, media, music });
    }
    case "removeMusic":
      return p.music ? pruneMedia({ ...p, music: null }) : p;
    case "music": {
      const m = p.music;
      if (!m) return p;
      const info = p.media[m.media];
      const next = { ...m };
      if (finite(cmd.patch.offset)) next.offset = clamp(cmd.patch.offset, 0, Math.max(0, (info?.kind === "audio" ? info.duration : 0) - 0.1));
      if (finite(cmd.patch.volume)) next.volume = clamp(cmd.patch.volume, 0, 1);
      if (finite(cmd.patch.fadeIn)) next.fadeIn = clamp(cmd.patch.fadeIn, 0, EDIT_LIMITS.fadeMax);
      if (finite(cmd.patch.fadeOut)) next.fadeOut = clamp(cmd.patch.fadeOut, 0, EDIT_LIMITS.fadeMax);
      if (next.offset === m.offset && next.volume === m.volume && next.fadeIn === m.fadeIn && next.fadeOut === m.fadeOut) return p;
      return { ...p, music: next };
    }
    case "addTitle": {
      if (p.titles.length >= EDIT_LIMITS.titles || !finite(cmd.at)) return p;
      const total = totalLength(p);
      const end0 = Math.max(total, 2.5);
      const start = clamp(snap(cmd.at, fps), 0, Math.max(0, end0 - EDIT_LIMITS.minClip));
      const end = Math.min(end0, start + 2.5);
      const q = cmd.preset ?? {};
      const t: Title = {
        id: p.nextId,
        text: typeof q.text === "string" ? q.text.replace(CONTROL, " ").slice(0, EDIT_LIMITS.titleChars) : "Title",
        start,
        end,
        style: has(TITLE_STYLES, q.style) ? q.style : "serif",
        size: has(TITLE_SIZES, q.size) ? q.size : "m",
        place: has(TITLE_PLACES, q.place) ? q.place : "bottom",
        color: has(TITLE_COLORS, q.color) ? q.color : "white",
        box: q.box === true,
        animIn: has(TITLE_ANIMS, q.animIn) ? q.animIn : "fade",
        animOut: has(TITLE_ANIMS, q.animOut) ? q.animOut : "fade",
        transform: tf(IDENTITY),
        keys: [],
      };
      return { ...p, nextId: p.nextId + 1, titles: [...p.titles, t] };
    }
    case "title": {
      const i = p.titles.findIndex((t) => t.id === cmd.id);
      if (i < 0) return p;
      const t = p.titles[i];
      const q = cmd.patch;
      const next: Title = { ...t };
      if (typeof q.text === "string") next.text = q.text.replace(CONTROL, " ").slice(0, EDIT_LIMITS.titleChars);
      if (has(TITLE_STYLES, q.style)) next.style = q.style;
      if (has(TITLE_SIZES, q.size)) next.size = q.size;
      if (has(TITLE_PLACES, q.place)) next.place = q.place;
      if (has(TITLE_COLORS, q.color)) next.color = q.color;
      if (typeof q.box === "boolean") next.box = q.box;
      if (has(TITLE_ANIMS, q.animIn)) next.animIn = q.animIn;
      if (has(TITLE_ANIMS, q.animOut)) next.animOut = q.animOut;
      if (finite(q.start)) next.start = clamp(snap(q.start, fps), 0, EDIT_LIMITS.totalSeconds - EDIT_LIMITS.minClip);
      if (finite(q.end)) next.end = clamp(snap(q.end, fps), EDIT_LIMITS.minClip, EDIT_LIMITS.totalSeconds);
      if (next.end - next.start < EDIT_LIMITS.minClip) {
        if (finite(q.start) && !finite(q.end)) next.end = next.start + EDIT_LIMITS.minClip;
        else next.start = Math.max(0, next.end - EDIT_LIMITS.minClip);
      }
      if ((Object.keys(next) as (keyof Title)[]).every((k) => next[k] === t[k])) return p;
      const titles = p.titles.slice();
      titles[i] = next;
      return { ...p, titles };
    }
    case "removeTitle":
      return p.titles.some((t) => t.id === cmd.id) ? { ...p, titles: p.titles.filter((t) => t.id !== cmd.id) } : p;
    case "addOverlay": {
      if (p.overlays.length >= EDIT_LIMITS.overlays || !finite(cmd.at)) return p;
      const q = cmd.overlay;
      let media = p.media;
      if (q.kind === "image") {
        const known = p.media[q.media];
        if (known && known.kind !== "image") return p;
        if (!known) {
          if (Object.keys(p.media).length >= EDIT_LIMITS.media) return p;
          media = { ...p.media, [q.media]: q.info };
        }
      } else if (q.kind === "video") {
        // a recording over the picture: a second video layer
        const known = p.media[q.media];
        if ((known && known.kind !== "video") || q.info?.kind !== "video") return p;
        if (p.overlays.filter((o) => o.kind === "video").length >= EDIT_LIMITS.videoOverlays) return p;
        if (!known) {
          if (Object.keys(p.media).length >= EDIT_LIMITS.media) return p;
          media = { ...p.media, [q.media]: q.info };
        }
      } else if (!has(STICKERS, q.sticker)) return p;
      let { start, end } = spanFrom(p, cmd.at, q.kind === "image");
      // a recording lasts as long as it is (or to the longest an edit may be)
      if (q.kind === "video") end = Math.min(EDIT_LIMITS.totalSeconds, start + Math.floor(q.info.duration * fps) / fps);
      if (end - start < EDIT_LIMITS.minClip) start = Math.max(0, end - EDIT_LIMITS.minClip);
      const o: Overlay = {
        id: p.nextId,
        kind: q.kind,
        media: q.kind === "sticker" ? null : q.media,
        sticker: q.kind === "sticker" ? q.sticker : null,
        color: q.kind === "sticker" ? "amber" : "white",
        start,
        end,
        in: 0,
        transform: tf(q.kind === "image" ? LOGO_PLACE : q.kind === "video" ? PIP_PLACE : IDENTITY),
        keys: [],
      };
      return { ...p, media, nextId: p.nextId + 1, overlays: [...p.overlays, o] };
    }
    case "overlay": {
      const i = p.overlays.findIndex((o) => o.id === cmd.id);
      if (i < 0) return p;
      const o = p.overlays[i];
      const q = cmd.patch;
      let next: Overlay = { ...o };
      const rec = o.kind === "video" && o.media ? p.media[o.media] : null;
      const recLength = rec?.kind === "video" ? rec.duration : 0;
      if (rec?.kind === "video" && finite(q.in)) next.in = clamp(snap(q.in, rec.fps), 0, Math.max(0, recLength - EDIT_LIMITS.minClip));
      if (o.kind === "sticker" && has(TITLE_COLORS, q.color)) next.color = q.color;
      if (finite(q.start)) next.start = clamp(snap(q.start, fps), 0, EDIT_LIMITS.totalSeconds - EDIT_LIMITS.minClip);
      if (finite(q.end)) next.end = clamp(snap(q.end, fps), EDIT_LIMITS.minClip, EDIT_LIMITS.totalSeconds);
      if (next.end - next.start < EDIT_LIMITS.minClip) {
        if (finite(q.start) && !finite(q.end)) next.end = next.start + EDIT_LIMITS.minClip;
        else next.start = Math.max(0, next.end - EDIT_LIMITS.minClip);
      }
      // a recording cannot show more than is left of it
      if (rec?.kind === "video") next = fitSpan(next, Math.max(EDIT_LIMITS.minClip, recLength - next.in), finite(q.start) && !finite(q.end));
      if (next.color === o.color && next.start === o.start && next.end === o.end && next.in === o.in) return p;
      const overlays = p.overlays.slice();
      overlays[i] = next;
      return { ...p, overlays };
    }
    case "removeOverlay":
      return p.overlays.some((o) => o.id === cmd.id) ? pruneMedia({ ...p, overlays: p.overlays.filter((o) => o.id !== cmd.id) }) : p;
    case "transform": {
      const it = itemOf(p, cmd.target);
      if (!it || !cmd.patch) return p;
      const patch = cleanTransform(cmd.patch);
      if (!Object.keys(patch).length) return p;
      if (!it.keys.length) {
        const next = tf({ ...it.transform, ...patch });
        return sameTf(next, it.transform) ? p : setItem(p, cmd.target, { ...it, transform: next });
      }
      const kt = keyTimeAt(p, cmd.target, cmd.at);
      if (kt === null) return p;
      const keys = it.keys.slice();
      const i = keyIndexAt(p, cmd.target, cmd.at);
      if (i >= 0) {
        const n = key(keys[i].t, keys[i].ease, { ...tf(keys[i]), ...patch });
        if (sameTf(n, keys[i])) return p;
        keys[i] = n;
      } else {
        if (keys.length >= EDIT_LIMITS.keys) return p;
        const t = snapKey(p, cmd.target, kt);
        keys.push(key(t, "smooth", { ...transformAt(it.transform, it.keys, t), ...patch }));
        keys.sort((a, b) => a.t - b.t);
      }
      return setItem(p, cmd.target, { ...it, keys });
    }
    case "keyframe": {
      const it = itemOf(p, cmd.target);
      const kt = keyTimeAt(p, cmd.target, cmd.at);
      if (!it || kt === null) return p;
      const i = keyIndexAt(p, cmd.target, cmd.at);
      if (cmd.op === "add") {
        if (i >= 0 || it.keys.length >= EDIT_LIMITS.keys) return p;
        const t = snapKey(p, cmd.target, kt);
        const keys = [...it.keys, key(t, "smooth", transformAt(it.transform, it.keys, t))].sort((a, b) => a.t - b.t);
        return setItem(p, cmd.target, { ...it, keys });
      }
      if (cmd.op !== "remove" || i < 0) return p;
      const keys = it.keys.filter((_, j) => j !== i);
      // the last keyframe gone: the item stays as that keyframe had it
      return setItem(p, cmd.target, { ...it, transform: keys.length ? it.transform : tf(it.keys[i]), keys });
    }
    case "keyEase": {
      const it = itemOf(p, cmd.target);
      const i = keyIndexAt(p, cmd.target, cmd.at);
      if (!it || i < 0 || !has(KEY_EASES, cmd.ease) || it.keys[i].ease === cmd.ease) return p;
      const keys = it.keys.slice();
      keys[i] = key(keys[i].t, cmd.ease, keys[i]);
      return setItem(p, cmd.target, { ...it, keys });
    }
    case "clearKeys": {
      const it = itemOf(p, cmd.target);
      if (!it || !it.keys.length) return p;
      const now = transformOf(p, cmd.target, finite(cmd.at) ? cmd.at : 0) ?? it.transform;
      return setItem(p, cmd.target, { ...it, transform: tf(now), keys: [] });
    }
    case "removeMany": {
      const gone = (k: ItemKind) => new Set((cmd.refs ?? []).filter((r) => r.kind === k).map((r) => r.id));
      const c = gone("clip"), t = gone("title"), o = gone("overlay");
      const clips = p.clips.filter((x) => !c.has(x.id));
      const titles = p.titles.filter((x) => !t.has(x.id));
      const overlays = p.overlays.filter((x) => !o.has(x.id));
      const music = cmd.music ? null : p.music;
      const quiet = new Set(cmd.sounds ?? []);
      const sounds = quiet.size ? p.sounds.filter((x) => !quiet.has(x.id)) : p.sounds;
      if (clips.length === p.clips.length && titles.length === p.titles.length && overlays.length === p.overlays.length && music === p.music && sounds.length === p.sounds.length) return p;
      return pruneMedia({ ...p, clips: settle(clips), titles, overlays, music, sounds });
    }
    case "paste": {
      const cb = cmd.items;
      if (!cb || !finite(cmd.at) || !Array.isArray(cb.clips) || !Array.isArray(cb.titles) || !Array.isArray(cb.overlays)) return p;
      if (!cb.clips.length && !cb.titles.length && !cb.overlays.length) return p;
      if (p.clips.length + cb.clips.length > EDIT_LIMITS.clips || p.titles.length + cb.titles.length > EDIT_LIMITS.titles || p.overlays.length + cb.overlays.length > EDIT_LIMITS.overlays) return p;
      // the media each pasted item uses: already in the project, or known from the clipboard, and of the right kind
      const media: Record<string, MediaInfo> = { ...p.media };
      const need = (k: string | null, kind: MediaInfo["kind"]) => {
        if (!k) return false;
        const info = media[k] ?? cb.media?.[k];
        if (!info || info.kind !== kind) return false;
        media[k] = info;
        return true;
      };
      if (!cb.clips.every((c) => need(c.media, "video")) || !cb.overlays.every((o) => o.kind === "sticker" || need(o.media, o.kind === "video" ? "video" : "image"))) return p;
      if (p.overlays.filter((o) => o.kind === "video").length + cb.overlays.filter((o) => o.kind === "video").length > EDIT_LIMITS.videoOverlays) return p;
      if (Object.keys(media).length > EDIT_LIMITS.media) return p;
      let id = p.nextId;
      const total = totalLength(p);
      const at = clamp(snap(cmd.at, fps), 0, EDIT_LIMITS.totalSeconds);
      const hit = p.clips.length && at < total - 1e-9 ? locate(p, at) : null;
      const where = hit ? hit.index + 1 : p.clips.length;
      const pasted = cb.clips.map((c) => ({ ...c, id: id++ }));
      const clips = settle([...p.clips.slice(0, where), ...pasted, ...p.clips.slice(where)]);
      // titles and overlays keep their spacing; the earliest starts at the playhead (or as late as fits)
      const spans = [...cb.titles, ...cb.overlays];
      let titles = p.titles, overlays = p.overlays;
      if (spans.length) {
        const first = Math.min(...spans.map((x) => x.start));
        const last = Math.max(...spans.map((x) => x.end));
        const shift = Math.min(at - first, EDIT_LIMITS.totalSeconds - last);
        titles = [...p.titles, ...cb.titles.map((x) => ({ ...x, id: id++, start: Math.max(0, x.start + shift), end: Math.max(EDIT_LIMITS.minClip, x.end + shift) }))];
        overlays = [...p.overlays, ...cb.overlays.map((x) => ({ ...x, id: id++, start: Math.max(0, x.start + shift), end: Math.max(EDIT_LIMITS.minClip, x.end + shift) }))];
      }
      const next = { ...p, nextId: id, media, clips, titles, overlays };
      return tooLong(next) ? p : next;
    }
    case "marker": {
      if (!finite(cmd.at)) return p;
      const at = clamp(snap(cmd.at, fps), 0, EDIT_LIMITS.totalSeconds);
      const i = p.markers.findIndex((m) => Math.abs(m - at) < 0.5 / fps);
      if (cmd.op === "remove" || (cmd.op === "toggle" && i >= 0)) return i < 0 ? p : { ...p, markers: p.markers.filter((_, j) => j !== i) };
      if (i >= 0 || p.markers.length >= EDIT_LIMITS.markers) return p;
      return { ...p, markers: [...p.markers, at].sort((a, b) => a - b) };
    }
    case "clearMarkers":
      return p.markers.length ? { ...p, markers: [] } : p;
    case "addSound": {
      if (p.sounds.length >= EDIT_LIMITS.sounds || !finite(cmd.at) || cmd.info?.kind !== "audio") return p;
      const known = p.media[cmd.media];
      if (known && known.kind !== "audio") return p;
      if (!known && Object.keys(p.media).length >= EDIT_LIMITS.media) return p;
      const start = clamp(snap(cmd.at, fps), 0, EDIT_LIMITS.totalSeconds - EDIT_LIMITS.minClip);
      const end = Math.min(EDIT_LIMITS.totalSeconds, start + cmd.info.duration);
      if (end - start < EDIT_LIMITS.minClip) return p;
      const voice = cmd.kind === "voice";
      // fields in the order validateProject reads them
      const sound: Sound = { id: p.nextId, kind: voice ? "voice" : "sound", media: cmd.media, start, end, offset: 0, volume: voice ? 1 : 0.8, fadeIn: 0, fadeOut: voice ? 0 : 1 };
      return { ...p, media: known ? p.media : { ...p.media, [cmd.media]: cmd.info }, nextId: p.nextId + 1, sounds: [...p.sounds, sound] };
    }
    case "sound": {
      const i = p.sounds.findIndex((x) => x.id === cmd.id);
      if (i < 0) return p;
      const was = p.sounds[i];
      const info = p.media[was.media];
      const length = info?.kind === "audio" ? info.duration : 0;
      const q = cmd.patch;
      let next: Sound = { ...was };
      if (finite(q.offset)) next.offset = clamp(q.offset, 0, Math.max(0, length - EDIT_LIMITS.minClip));
      if (finite(q.volume)) next.volume = clamp(q.volume, 0, 1);
      if (finite(q.fadeIn)) next.fadeIn = clamp(q.fadeIn, 0, EDIT_LIMITS.fadeMax);
      if (finite(q.fadeOut)) next.fadeOut = clamp(q.fadeOut, 0, EDIT_LIMITS.fadeMax);
      if (finite(q.start)) next.start = clamp(snap(q.start, fps), 0, EDIT_LIMITS.totalSeconds - EDIT_LIMITS.minClip);
      if (finite(q.end)) next.end = clamp(q.end, EDIT_LIMITS.minClip, EDIT_LIMITS.totalSeconds);
      if (next.end - next.start < EDIT_LIMITS.minClip) {
        if (finite(q.start) && !finite(q.end)) next.end = next.start + EDIT_LIMITS.minClip;
        else next.start = Math.max(0, next.end - EDIT_LIMITS.minClip);
      }
      // it cannot sound for longer than is left of its file
      next = fitSpan(next, Math.max(EDIT_LIMITS.minClip, length - next.offset), finite(q.start) && !finite(q.end));
      if ((Object.keys(next) as (keyof Sound)[]).every((k) => next[k] === was[k])) return p;
      const sounds = p.sounds.slice();
      sounds[i] = next;
      return { ...p, sounds };
    }
    case "removeSound":
      return p.sounds.some((x) => x.id === cmd.id) ? pruneMedia({ ...p, sounds: p.sounds.filter((x) => x.id !== cmd.id) }) : p;
    case "applyTemplate": {
      const t = cmd.template;
      if (!t || !p.clips.length || !has(LOOKS, t.look) || !Array.isArray(t.motions) || !Array.isArray(t.cuts) || !Array.isArray(t.titles)) return p;
      if (!t.motions.length || !t.motions.every((m) => has(MOTIONS, m)) || !t.cuts.length || !t.cuts.every((k) => k === null || has(TRANSITIONS, k))) return p;
      if ((t.frame !== null && !has(FRAMES, t.frame)) || (t.ramp !== null && !has(RAMPS, t.ramp))) return p;
      const amount = (k: ClipAmount) => (finite(t.amounts?.[k]) ? clamp(t.amounts[k] as number, 0, 1) : 0);
      const tone = (v: unknown) => (finite(v) ? clamp(v, -1, 1) : 0);
      const fade = (v: unknown) => (finite(v) ? clamp(v, 0, EDIT_LIMITS.clipFadeMax) : 0);
      const last = p.clips.length - 1;
      const clips = p.clips.map((c, i): Clip => {
        const kind = i > 0 ? t.cuts[(i - 1) % t.cuts.length] : null;
        const n: Clip = {
          ...c,
          fit: t.frame !== null ? "cover" : c.fit,
          look: t.look,
          brightness: tone(t.adjust?.brightness),
          contrast: tone(t.adjust?.contrast),
          saturation: tone(t.adjust?.saturation),
          // a freeze frame stays still
          motion: c.hold > 0 ? "none" : t.motions[i % t.motions.length],
          ramp: c.hold > 0 || t.ramp === null ? c.ramp : t.ramp,
          fadeIn: i === 0 ? fade(t.fadeIn) : 0,
          fadeOut: i === last ? fade(t.fadeOut) : 0,
          transition: i > 0 ? transitionOf(kind, t.cutSeconds, null) : null,
        };
        for (const k of CLIP_AMOUNTS) n[k] = amount(k);
        return n;
      });
      let next: EditProject = { ...p, frame: t.frame ?? p.frame, clips };
      // its titles, when the edit has none of its own (so applying another template does not pile them up)
      if (!p.titles.length) {
        const total = totalLength(next);
        for (const tt of t.titles.slice(0, EDIT_LIMITS.titles)) {
          const len = clamp(finite(tt.seconds) ? tt.seconds : 2.5, EDIT_LIMITS.minClip, Math.max(EDIT_LIMITS.minClip, total));
          const at = tt.at === "end" ? Math.max(0, total - len) : 0;
          const made = applyEdit(next, { type: "addTitle", at, preset: tt });
          const added = made.titles[made.titles.length - 1];
          next = made === next ? next : { ...made, titles: [...made.titles.slice(0, -1), { ...added, end: Math.min(Math.max(total, EDIT_LIMITS.minClip), snap(added.start + len, fps)) }] };
        }
      }
      if (tooLong(next)) return p;
      return JSON.stringify(next) === JSON.stringify(p) ? p : next;
    }
  }
}

/* ---------- undo ---------- */

export const EDIT_HISTORY_LIMIT = 100;
export interface EditHistory {
  past: EditProject[];
  present: EditProject;
  future: EditProject[];
}
export const historyOf = (p: EditProject): EditHistory => ({ past: [], present: p, future: [] });

export function commit(h: EditHistory, cmd: EditCommand): EditHistory {
  const next = applyEdit(h.present, cmd);
  if (next === h.present) return h;
  return { past: [...h.past, h.present].slice(-EDIT_HISTORY_LIMIT), present: next, future: [] };
}
export const undo = (h: EditHistory): EditHistory => (h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h);
export const redo = (h: EditHistory): EditHistory => (h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h);

/* ---------- reading a project back: strict ---------- */

const KEY = /^[0-9a-f]{64}$/;

function exact(o: unknown, keys: readonly string[], what: string): Record<string, unknown> {
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error(`${what} is not an object`);
  const extra = Object.keys(o).filter((k) => !keys.includes(k));
  if (extra.length) throw new Error(`${what} has unknown fields: ${extra.join(", ")}`);
  for (const k of keys) if (!(k in o)) throw new Error(`${what} is missing ${k}`);
  return o as Record<string, unknown>;
}
const num = (v: unknown, a: number, b: number, what: string): number => {
  if (!finite(v) || v < a || v > b) throw new Error(`${what} is out of range`);
  return v;
};
const int = (v: unknown, a: number, b: number, what: string): number => {
  const n = num(v, a, b, what);
  if (!Number.isInteger(n)) throw new Error(`${what} is not a whole number`);
  return n;
};
const str = (v: unknown, max: number, what: string): string => {
  if (typeof v !== "string" || v.length > max) throw new Error(`${what} is not text of at most ${max} characters`);
  return v;
};
function oneOf<T extends string>(v: unknown, list: readonly T[], what: string): T {
  if (!has(list, v)) throw new Error(`${what} is not one of ${list.join(", ")}`);
  return v;
}

function readTransform(v: unknown, what: string): Transform {
  const x = exact(v, TRANSFORM_FIELDS, what);
  const f = (k: TransformField) => num(x[k], TRANSFORM_RANGE[k][0], TRANSFORM_RANGE[k][1], `${what} ${k}`);
  return { x: f("x"), y: f("y"), scale: f("scale"), rotation: f("rotation"), opacity: f("opacity") };
}

function readKeys(v: unknown, min: number, max: number, what: string): Keyframe[] {
  if (!Array.isArray(v) || v.length > EDIT_LIMITS.keys) throw new Error(`${what} is not a list within the limit`);
  let last = -Infinity;
  return v.map((k0) => {
    const k = exact(k0, ["t", "ease", ...TRANSFORM_FIELDS], what);
    const t = num(k.t, min, max + 1e-6, `${what} time`);
    if (!(t > last)) throw new Error(`${what} are not in time order`);
    last = t;
    const { t: _t, ease: _e, ...rest } = k;
    void _t;
    void _e;
    return key(t, oneOf(k.ease, KEY_EASES, `${what} ease`), readTransform(rest, what));
  });
}

/** A version 4 project as version 5: clips forwards, unramped and uncropped; titles fading as they did; no sounds or markers. */
function upgradeV4(raw: unknown): unknown {
  const o = exact(raw, ["v", "nextId", "frame", "media", "clips", "titles", "overlays", "music"], "project");
  const each = (v: unknown, more: object) => (Array.isArray(v) ? v.map((x) => (x && typeof x === "object" && !Array.isArray(x) ? { ...(x as object), ...more } : x)) : v);
  return { ...o, v: 5, clips: each(o.clips, CLIP_V5), titles: each(o.titles, { animIn: "fade", animOut: "fade" }), overlays: each(o.overlays, { in: 0 }), sounds: [], markers: [] };
}

/** A version 3 project (stage C) as version 4: the new effects, each off. */
function upgradeV3(raw: unknown): unknown {
  const o = exact(raw, ["v", "nextId", "frame", "media", "clips", "titles", "overlays", "music"], "project");
  const clips = Array.isArray(o.clips) ? o.clips.map((x) => (x && typeof x === "object" && !Array.isArray(x) ? { ...(x as object), ...AMOUNTS_V4 } : x)) : o.clips;
  return { ...o, v: 4, clips };
}

/** A version 2 project (stage B) as version 3: no overlays, and every transform the identity. */
function upgradeV2(raw: unknown): unknown {
  const o = exact(raw, ["v", "nextId", "frame", "media", "clips", "titles", "music"], "project");
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => (x && typeof x === "object" && !Array.isArray(x) ? { ...(x as object), transform: tf(IDENTITY), keys: [] } : x)) : v);
  return { v: 3, nextId: o.nextId, frame: o.frame, media: o.media, clips: list(o.clips), titles: list(o.titles), overlays: [], music: o.music };
}

/** A version 1 project (stage A) as version 2: every new field at its "unchanged" value. */
function upgradeV1(raw: unknown): unknown {
  const o = exact(raw, ["v", "nextId", "media", "clips", "titles", "music"], "project");
  const list = (v: unknown, f: (x: Record<string, unknown>) => unknown) => (Array.isArray(v) ? v.map((x) => (x && typeof x === "object" && !Array.isArray(x) ? f(x as Record<string, unknown>) : x)) : v);
  return {
    v: 2,
    nextId: o.nextId,
    frame: "auto",
    media: o.media,
    clips: list(o.clips, (c) => {
      return { ...c, speed: 1, fit: "contain", look: "none", brightness: 0, contrast: 0, saturation: 0, vignette: 0, blur: 0, grain: 0, motion: "none", fadeIn: 0, fadeOut: 0, transition: null };
    }),
    titles: list(o.titles, (t) => ({ ...t, color: "white", box: false })),
    music: o.music,
  };
}

/**
 * Read a project from untrusted data (this browser's storage or a project file): the exact shape,
 * every number in range, every clip and the music pointing at media of the right kind, nothing
 * extra. Throws with a reason; never returns something half-checked. Older versions are upgraded.
 */
export function validateProject(raw0: unknown): EditProject {
  const v = raw0 && typeof raw0 === "object" ? (raw0 as { v?: unknown }).v : undefined;
  const ups = [upgradeV1, upgradeV2, upgradeV3, upgradeV4];
  let raw = raw0;
  if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= ups.length) for (const up of ups.slice(v - 1)) raw = up(raw);
  const o = exact(raw, ["v", "nextId", "frame", "media", "clips", "titles", "overlays", "music", "sounds", "markers"], "project");
  if (o.v !== 5) throw new Error("project version is not one this studio reads");
  const nextId = int(o.nextId, 1, 1e9, "nextId");
  const frame = oneOf(o.frame, FRAMES, "frame");
  if (!o.media || typeof o.media !== "object" || Array.isArray(o.media)) throw new Error("media is not an object");
  const media: Record<string, MediaInfo> = {};
  const entries = Object.entries(o.media as Record<string, unknown>);
  if (entries.length > EDIT_LIMITS.media) throw new Error("too many media");
  for (const [k, v] of entries) {
    if (!KEY.test(k)) throw new Error("a media key is not a SHA-256");
    const kind = (v as { kind?: unknown })?.kind;
    if (kind === "video") {
      const m = exact(v, ["kind", "name", "bytes", "duration", "width", "height", "fps"], "video media");
      media[k] = {
        kind: "video",
        name: str(m.name, EDIT_LIMITS.nameChars, "media name"),
        bytes: int(m.bytes, 1, EDIT_LIMITS.videoBytes, "video bytes"),
        duration: num(m.duration, EDIT_LIMITS.minClip, EDIT_LIMITS.videoSeconds, "video duration"),
        width: int(m.width, 16, EDIT_LIMITS.videoSide, "video width"),
        height: int(m.height, 16, EDIT_LIMITS.videoSide, "video height"),
        fps: num(m.fps, 1, 120, "video fps"),
      };
    } else if (kind === "audio") {
      const m = exact(v, ["kind", "name", "bytes", "duration"], "audio media");
      media[k] = {
        kind: "audio",
        name: str(m.name, EDIT_LIMITS.nameChars, "media name"),
        bytes: int(m.bytes, 1, EDIT_LIMITS.musicBytes, "audio bytes"),
        duration: num(m.duration, 0.1, EDIT_LIMITS.musicSeconds, "audio duration"),
      };
    } else if (kind === "image") {
      const m = exact(v, ["kind", "name", "bytes", "width", "height"], "picture media");
      media[k] = {
        kind: "image",
        name: str(m.name, EDIT_LIMITS.nameChars, "media name"),
        bytes: int(m.bytes, 1, EDIT_LIMITS.imageBytes, "picture bytes"),
        width: int(m.width, EDIT_LIMITS.imageMinSide, EDIT_LIMITS.imageSide, "picture width"),
        height: int(m.height, EDIT_LIMITS.imageMinSide, EDIT_LIMITS.imageSide, "picture height"),
      };
    } else throw new Error("a media entry has no known kind");
  }
  if (!Array.isArray(o.clips) || o.clips.length > EDIT_LIMITS.clips) throw new Error("clips is not a list within the limit");
  const ids = new Set<number>();
  const id = (v: unknown) => {
    const n = int(v, 1, nextId - 1, "id");
    if (ids.has(n)) throw new Error("two items share an id");
    ids.add(n);
    return n;
  };
  const clips: Clip[] = o.clips.map((c, i) => {
    const x = exact(c, ["id", "media", "in", "out", "speed", "fit", "look", "brightness", "contrast", "saturation", ...CLIP_AMOUNTS, "reverse", "hold", "ramp", ...CROPS, "motion", "fadeIn", "fadeOut", "transition", "transform", "keys"], "clip");
    const key = typeof x.media === "string" ? x.media : "";
    const info = media[key];
    if (!info || info.kind !== "video") throw new Error("a clip points at no recording");
    const a = num(x.in, 0, info.duration, "clip in");
    const b = num(x.out, 0, info.duration + 1e-6, "clip out");
    const speed = num(x.speed, EDIT_LIMITS.speedMin, EDIT_LIMITS.speedMax, "clip speed");
    const hold = num(x.hold, 0, EDIT_LIMITS.holdMax, "freeze frame");
    if (typeof x.reverse !== "boolean") throw new Error("a clip's direction is not yes or no");
    const ramp = oneOf(x.ramp, RAMPS, "speed ramp");
    if (hold > 0) {
      // a freeze frame is one picture: no slice, speed, direction or ramp of its own
      if (b !== a || speed !== 1 || x.reverse || ramp !== "none" || hold < EDIT_LIMITS.minClip - 1e-6) throw new Error("a freeze frame is not one held picture");
    } else if (b < a || (b - a) / speed < EDIT_LIMITS.minClip - 1e-6) throw new Error("a clip is shorter than the shortest allowed");
    const crop = (k: CropSide) => num(x[k], 0, EDIT_LIMITS.cropMax, "crop");
    if (crop("cropL") + crop("cropR") > EDIT_LIMITS.cropMax + 1e-9 || crop("cropT") + crop("cropB") > EDIT_LIMITS.cropMax + 1e-9) throw new Error("a crop leaves nothing of the picture");
    let transition: Transition | null = null;
    if (x.transition !== null) {
      if (i === 0) throw new Error("the first clip has a transition");
      const t = exact(x.transition, ["kind", "duration"], "transition");
      transition = { kind: oneOf(t.kind, TRANSITIONS, "transition kind"), duration: num(t.duration, EDIT_LIMITS.transitionMin, EDIT_LIMITS.transitionMax, "transition duration") };
    }
    return {
      id: id(x.id), media: key, in: a, out: b, speed,
      fit: oneOf(x.fit, FITS, "clip fit"),
      look: oneOf(x.look, LOOKS, "clip look"),
      brightness: num(x.brightness, -1, 1, "brightness"),
      contrast: num(x.contrast, -1, 1, "contrast"),
      saturation: num(x.saturation, -1, 1, "saturation"),
      vignette: num(x.vignette, 0, 1, "vignette"),
      blur: num(x.blur, 0, 1, "blur"),
      grain: num(x.grain, 0, 1, "grain"),
      glow: num(x.glow, 0, 1, "glow"),
      leak: num(x.leak, 0, 1, "light leak"),
      bars: num(x.bars, 0, 1, "bars"),
      scan: num(x.scan, 0, 1, "scan lines"),
      split: num(x.split, 0, 1, "colour split"),
      dust: num(x.dust, 0, 1, "dust"),
      focus: num(x.focus, 0, 1, "edge blur"),
      reverse: x.reverse, hold, ramp,
      cropL: crop("cropL"), cropT: crop("cropT"), cropR: crop("cropR"), cropB: crop("cropB"),
      motion: oneOf(x.motion, MOTIONS, "clip motion"),
      fadeIn: num(x.fadeIn, 0, EDIT_LIMITS.clipFadeMax, "clip fade in"),
      fadeOut: num(x.fadeOut, 0, EDIT_LIMITS.clipFadeMax, "clip fade out"),
      transition,
      transform: readTransform(x.transform, "clip transform"),
      keys: readKeys(x.keys, 0, info.duration, "clip keyframes"),
    };
  });
  const p0: EditProject = { v: 5, nextId, frame, media, clips, titles: [], overlays: [], music: null, sounds: [], markers: [] };
  if (tooLong(p0)) throw new Error("the edit is longer than the longest allowed");
  if (!Array.isArray(o.titles) || o.titles.length > EDIT_LIMITS.titles) throw new Error("titles is not a list within the limit");
  const titles: Title[] = o.titles.map((t) => {
    const x = exact(t, ["id", "text", "start", "end", "style", "size", "place", "color", "box", "animIn", "animOut", "transform", "keys"], "title");
    const start = num(x.start, 0, EDIT_LIMITS.totalSeconds, "title start");
    const end = num(x.end, 0, EDIT_LIMITS.totalSeconds, "title end");
    if (end - start < EDIT_LIMITS.minClip - 1e-6) throw new Error("a title ends before it starts");
    const text = str(x.text, EDIT_LIMITS.titleChars, "title text");
    if (/[\u0000-\u001f\u007f]/.test(text)) throw new Error("a title has control characters");
    if (typeof x.box !== "boolean") throw new Error("a title's box is not yes or no");
    return {
      id: id(x.id), text, start, end,
      style: oneOf(x.style, TITLE_STYLES, "title style"),
      size: oneOf(x.size, TITLE_SIZES, "title size"),
      place: oneOf(x.place, TITLE_PLACES, "title place"),
      color: oneOf(x.color, TITLE_COLORS, "title colour"),
      box: x.box,
      animIn: oneOf(x.animIn, TITLE_ANIMS, "title animation"),
      animOut: oneOf(x.animOut, TITLE_ANIMS, "title animation"),
      transform: readTransform(x.transform, "title transform"),
      keys: readKeys(x.keys, 0, EDIT_LIMITS.totalSeconds, "title keyframes"),
    };
  });
  if (!Array.isArray(o.overlays) || o.overlays.length > EDIT_LIMITS.overlays) throw new Error("overlays is not a list within the limit");
  const overlays: Overlay[] = o.overlays.map((v0) => {
    const x = exact(v0, ["id", "kind", "media", "sticker", "color", "start", "end", "in", "transform", "keys"], "overlay");
    const kind = oneOf(x.kind, OVERLAY_KINDS, "overlay kind");
    let mediaKey: string | null = null, sticker: StickerId | null = null;
    let recLength = 0;
    if (kind === "image") {
      if (typeof x.media !== "string" || media[x.media]?.kind !== "image" || x.sticker !== null) throw new Error("a logo points at no picture");
      mediaKey = x.media;
    } else if (kind === "video") {
      const rec = typeof x.media === "string" ? media[x.media] : undefined;
      if (rec?.kind !== "video" || x.sticker !== null) throw new Error("a video overlay points at no recording");
      mediaKey = x.media as string;
      recLength = rec.duration;
    } else {
      if (x.media !== null) throw new Error("a sticker points at a picture");
      sticker = oneOf(x.sticker, STICKERS, "sticker");
    }
    const start = num(x.start, 0, EDIT_LIMITS.totalSeconds, "overlay start");
    const end = num(x.end, 0, EDIT_LIMITS.totalSeconds, "overlay end");
    if (end - start < EDIT_LIMITS.minClip - 1e-6) throw new Error("an overlay ends before it starts");
    const inn = num(x.in, 0, kind === "video" ? recLength : 0, "overlay in");
    if (kind === "video" && end - start > Math.max(EDIT_LIMITS.minClip, recLength - inn) + 1e-6) throw new Error("a video overlay lasts longer than its recording");
    return {
      id: id(x.id), kind, media: mediaKey, sticker,
      color: oneOf(x.color, TITLE_COLORS, "overlay colour"),
      start, end, in: inn,
      transform: readTransform(x.transform, "overlay transform"),
      keys: readKeys(x.keys, 0, EDIT_LIMITS.totalSeconds, "overlay keyframes"),
    };
  });
  let music: Music | null = null;
  if (o.music !== null) {
    const x = exact(o.music, ["media", "offset", "volume", "fadeIn", "fadeOut"], "music");
    const key = typeof x.media === "string" ? x.media : "";
    const info = media[key];
    if (!info || info.kind !== "audio") throw new Error("the music points at no song");
    music = {
      media: key,
      offset: num(x.offset, 0, info.duration, "music offset"),
      volume: num(x.volume, 0, 1, "music volume"),
      fadeIn: num(x.fadeIn, 0, EDIT_LIMITS.fadeMax, "music fade in"),
      fadeOut: num(x.fadeOut, 0, EDIT_LIMITS.fadeMax, "music fade out"),
    };
  }
  if (overlays.filter((x) => x.kind === "video").length > EDIT_LIMITS.videoOverlays) throw new Error("too many video overlays");
  if (!Array.isArray(o.sounds) || o.sounds.length > EDIT_LIMITS.sounds) throw new Error("sounds is not a list within the limit");
  const sounds: Sound[] = o.sounds.map((v0) => {
    const x = exact(v0, ["id", "kind", "media", "start", "end", "offset", "volume", "fadeIn", "fadeOut"], "sound");
    const key = typeof x.media === "string" ? x.media : "";
    const info = media[key];
    if (!info || info.kind !== "audio") throw new Error("a sound points at no audio");
    const start = num(x.start, 0, EDIT_LIMITS.totalSeconds, "sound start");
    const end = num(x.end, 0, EDIT_LIMITS.totalSeconds, "sound end");
    const offset = num(x.offset, 0, info.duration, "sound offset");
    if (end - start < EDIT_LIMITS.minClip - 1e-6) throw new Error("a sound ends before it starts");
    if (end - start > Math.max(EDIT_LIMITS.minClip, info.duration - offset) + 1e-6) throw new Error("a sound lasts longer than its file");
    return {
      id: id(x.id), kind: oneOf(x.kind, ["voice", "sound"] as const, "sound kind"), media: key, start, end, offset,
      volume: num(x.volume, 0, 1, "sound volume"),
      fadeIn: num(x.fadeIn, 0, EDIT_LIMITS.fadeMax, "sound fade in"),
      fadeOut: num(x.fadeOut, 0, EDIT_LIMITS.fadeMax, "sound fade out"),
    };
  });
  if (!Array.isArray(o.markers) || o.markers.length > EDIT_LIMITS.markers) throw new Error("markers is not a list within the limit");
  let lastMark = -1;
  const markers = o.markers.map((m) => {
    const t = num(m, 0, EDIT_LIMITS.totalSeconds, "marker");
    if (!(t > lastMark)) throw new Error("markers are not in time order");
    lastMark = t;
    return t;
  });
  const p: EditProject = { ...p0, titles, overlays, music, sounds, markers };
  // nothing unused rides along
  if (pruneMedia(p) !== p) throw new Error("the project carries media nothing uses");
  return p;
}

/** A name for display: the file's name without folders or control characters, shortened. */
export function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  return base.replace(CONTROL, "").trim().slice(0, EDIT_LIMITS.nameChars) || "untitled";
}

/** The exported file's name: what it is, and nothing from outside the studio but its length. */
export function editFileName(p: EditProject, size?: { width: number; height: number }, ext = "mp4", fps?: number): string {
  const f = outputFrame(p);
  const secs = Math.round(totalLength(p) * 10) / 10;
  const s = size ?? f;
  return f && s ? `studio-edit-${s.width}x${s.height}-${Math.round(fps ?? f.fps)}fps-${secs}s.${ext}` : `studio-edit.${ext}`;
}
