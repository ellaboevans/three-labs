/**
 * What a video is, before anything is drawn (PRD-007, ADR-014): its size, its codec and bitrate, its
 * frames and their times, its file name, and how the effects are set so it looks like the
 * viewfinder at its own resolution. Plain functions, no three.js, DOM or encoder, so they are
 * unit-tested (`video.test.ts`).
 */
import { ASPECTS, type Aspect } from "../doc";
import type { CamPose } from "../shots";

/** Sizes, named by the picture's short side. */
export const VIDEO_SIZES = ["1080p", "1440p", "2160p"] as const;
export type VideoSize = (typeof VIDEO_SIZES)[number];
const SHORT_SIDE: Record<VideoSize, number> = { "1080p": 1080, "1440p": 1440, "2160p": 2160 };
export const SIZE_LABEL: Record<VideoSize, string> = { "1080p": "1080p", "1440p": "1440p", "2160p": "4K (2160p)" };

export const FRAME_RATES = [30, 60] as const;
export type FrameRate = (typeof FRAME_RATES)[number];

/** How long one whole turn of the turntable takes, seconds. */
export const TURN_SECONDS = [6, 8, 12, 16] as const;
export type TurnSeconds = (typeof TURN_SECONDS)[number];

export interface TurntableOptions {
  size: VideoSize;
  fps: FrameRate;
  seconds: TurnSeconds;
}
export const DEFAULT_TURNTABLE: TurntableOptions = { size: "1080p", fps: 30, seconds: 8 };

const even = (v: number) => 2 * Math.round(v / 2);

/** The picture's width and height in pixels: the short side as named, the other from the aspect, both even (4:2:0). */
export function videoDims(aspect: Aspect, size: VideoSize): { width: number; height: number } {
  const r = ASPECTS[aspect];
  const s = SHORT_SIDE[size];
  return r >= 1 ? { width: even(s * r), height: s } : { width: s, height: even(s / r) };
}

/**
 * H.264 levels (ITU-T H.264 Table A-1): most macroblocks a second, most in a frame, and the most
 * bitrate for the High profile (1.25 × the table's value), bits a second.
 */
const LEVELS = [
  { level: 0x28, name: "4.0", mbps: 245_760, fs: 8_192, br: 25_000_000 },
  { level: 0x2a, name: "4.2", mbps: 522_240, fs: 8_704, br: 62_500_000 },
  { level: 0x32, name: "5.0", mbps: 589_824, fs: 22_080, br: 168_750_000 },
  { level: 0x33, name: "5.1", mbps: 983_040, fs: 36_864, br: 300_000_000 },
  { level: 0x34, name: "5.2", mbps: 2_073_600, fs: 36_864, br: 300_000_000 },
] as const;

const macroblocks = (width: number, height: number) => Math.ceil(width / 16) * Math.ceil(height / 16);

/** The lowest H.264 levels that allow this size and rate, lowest first (the encoder may refuse one). */
export function avcLevels(width: number, height: number, fps: number): { codec: string; level: string; maxBitrate: number }[] {
  const fs = macroblocks(width, height);
  // no side may be longer than sqrt(8 × the frame limit) macroblocks (Table A-1, note)
  const side = Math.max(Math.ceil(width / 16), Math.ceil(height / 16));
  return LEVELS.filter((l) => fs <= l.fs && fs * fps <= l.mbps && side * side <= 8 * l.fs).map((l) => ({
    codec: `avc1.6400${l.level.toString(16).padStart(2, "0")}`,
    level: l.name,
    maxBitrate: l.br,
  }));
}

/** Bits per pixel per frame: 1080p30 is 9.3 Mbps and 2160p30 37 Mbps, in line with YouTube's recommended upload rates. */
export const BITS_PER_PIXEL = 0.15;

/** The bitrate for this size and rate, kept under the level's limit. */
export function videoBitrate(width: number, height: number, fps: number, levelMax = Infinity): number {
  return Math.round(Math.min(width * height * fps * BITS_PER_PIXEL, 0.9 * levelMax));
}

/** A keyframe every this many seconds (easy to seek and to cut). */
export const KEYFRAME_SECONDS = 1;

/** How many frames one turn has. */
export const turntableFrames = (o: Pick<TurntableOptions, "fps" | "seconds">) => o.fps * o.seconds;

/** The turntable's angle in frame `i` of `n`: one whole turn, the last frame one step short of the first, so it loops. */
export const turntableAngle = (start: number, i: number, n: number) => start + (2 * Math.PI * i) / n;

/** Frame `i`'s time, seconds. Exact multiples of the frame's length, so nothing drifts. */
export const frameTime = (i: number, fps: number) => i / fps;

/** About how big the file will be, bytes (the bitrate is a target: still pictures come out smaller). */
export const estimateBytes = (bitrate: number, seconds: number) => Math.round((bitrate * seconds) / 8);

/** The file's name: what it is, and nothing that is not in the setup. */
export function videoFileName(o: TurntableOptions & { product: string; aspect: Aspect }): string {
  const product = o.product.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-") || "product";
  return `video-turntable-${product}-${o.aspect.replace(":", "x")}-${o.size}-${o.fps}fps-${o.seconds}s.mp4`;
}

/* ---------- stage 2: camera moves ---------- */

/** What kind of video: the turntable's turn, the camera gliding through shots, or the user's own moves played back. */
export const VIDEO_KINDS = ["turntable", "move", "moves"] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number];

/** How long the camera rests on each shot, seconds (0: it glides straight through), and how long a glide takes. */
export const MOVE_HOLDS = [0, 0.5, 1, 2] as const;
export const MOVE_GLIDES = [1.5, 2.5, 4] as const;
/** A move goes through at least two shots, and no more than this many. */
export const MOVE_SHOTS_MAX = 6;

export interface MoveOptions {
  size: VideoSize;
  fps: FrameRate;
  /** The shots to go through, by key, in order (one may come twice). */
  shots: string[];
  hold: number;
  glide: number;
  /** The turntable makes one whole turn over the video, or rests. */
  turn: boolean;
}
export const DEFAULT_MOVE: MoveOptions = { size: "1080p", fps: 30, shots: ["hero", "front", "low"], hold: 1, glide: 2.5, turn: false };

/** How long a move through `n` shots lasts, seconds: a rest on each, a glide between each two. */
export const moveSeconds = (n: number, hold: number, glide: number) => (n < 1 ? 0 : n * hold + (n - 1) * glide);

/** The studio's own glide: slow out of one shot, slow into the next (the curve the live camera uses). */
export const glideEase = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** A pose between two, `e` of the way from `a` to `b`: round the subject the short way. */
export function mixPose(a: CamPose, b: CamPose, e: number): CamPose {
  const dAz = ((b.az - a.az + 540) % 360) - 180;
  const mix = (x: number, y: number) => x + (y - x) * e;
  return { az: a.az + dAz * e, h: mix(a.h, b.h), dist: mix(a.dist, b.dist), focal: mix(a.focal, b.focal), aperture: mix(a.aperture, b.aperture), ty: mix(a.ty, b.ty) };
}

/** Where the camera is `t` seconds into a move: resting on a shot, or gliding to the next. */
export function movePose(stops: readonly CamPose[], hold: number, glide: number, t: number): CamPose {
  const n = stops.length;
  if (n === 1 || t <= 0) return stops[0];
  const leg = hold + glide;
  const i = Math.min(n - 1, Math.floor(t / leg));
  const into = t - i * leg;
  if (i >= n - 1 || into <= hold || glide <= 0) return stops[i];
  return mixPose(stops[i], stops[i + 1], glideEase(Math.min(1, (into - hold) / glide)));
}

/* ---------- stage 3: the user's own moves ---------- */

/** The longest performance that is recorded, seconds; and the shortest worth making a video of. */
export const MOVES_MAX_SECONDS = 60;
export const MOVES_MIN_SECONDS = 1;

/** What the user did at one moment: where the camera was, and how far the turntable had turned since they began (radians). */
export interface MoveSample {
  t: number;
  pose: CamPose;
  turn: number;
}

/** The camera and the turntable `t` seconds into a performance: between the two samples either side (held before the first and after the last). */
export function movesAt(samples: readonly MoveSample[], t: number): { pose: CamPose; turn: number } {
  const first = samples[0], last = samples[samples.length - 1];
  if (t <= first.t) return { pose: first.pose, turn: first.turn };
  if (t >= last.t) return { pose: last.pose, turn: last.turn };
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = samples[lo], b = samples[hi];
  const e = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
  return { pose: mixPose(a.pose, b.pose, e), turn: a.turn + (b.turn - a.turn) * e };
}

/** How long a performance lasts, seconds, on whole frames at `fps`. */
export const movesFrames = (samples: readonly MoveSample[], fps: number) => (samples.length ? Math.max(1, Math.round((samples[samples.length - 1].t - samples[0].t) * fps)) : 0);

/** The name of a camera move's file, or of a performance's: what it is, and nothing that is not in the setup. */
export function moveFileName(o: { kind: "move" | "moves"; size: VideoSize; fps: FrameRate; seconds: number; product: string; aspect: Aspect }): string {
  const product = o.product.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-") || "product";
  return `video-${o.kind === "move" ? "camera-move" : "my-moves"}-${product}-${o.aspect.replace(":", "x")}-${o.size}-${o.fps}fps-${Math.round(o.seconds * 10) / 10}s.mp4`;
}

/* ---------- framing and look: the viewfinder's, at the video's resolution ---------- */

/** What the viewfinder looks like on screen, in CSS pixels, and the live pixel ratio. */
export interface Viewfinder {
  canvas: { width: number; height: number };
  /** The frame's box inside the canvas. */
  frame: { left: number; top: number; width: number; height: number };
  dpr: number;
}

/** The camera's view offset that draws only the viewfinder's part of the view (three.js `setViewOffset`). */
export function viewOffset(v: Viewfinder): [fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number] {
  return [v.canvas.width, v.canvas.height, v.frame.left, v.frame.top, v.frame.width, v.frame.height];
}

/** The studio's vignette (`StudioScene`), as set live. */
export const VIGNETTE = { offset: 0.28, darkness: 0.55 } as const;
/** The effects library's default number of bloom mip levels. */
export const BLOOM_LEVELS = 8;
/** The effects library's default resolution for depth of field's blur, a share of the picture. */
export const DOF_RESOLUTION = 0.5;

export interface RecordingLook {
  /** How many of the video's pixels there are to one of the viewfinder's, along the height. */
  scale: number;
  dofResolutionScale: number;
  bloomLevels: number;
  vignetteDarkness: number;
}

/**
 * The effects' settings that make a video at `out` look like the viewfinder `v` (ADR-014 §2).
 *
 * - Depth of field blurs in its own buffer's pixels: drawn at the viewfinder's resolution, its
 *   bokeh is the same share of the picture, with the same sampling.
 * - Bloom spreads over a number of halvings: one more for each doubling of resolution.
 * - The vignette darkens by distance from the centre of what it is drawn over. Live, that is the
 *   whole canvas, and a still is cut from its middle; a video draws it over its own frame. Matched
 *   at the corners: the same darkening there, rounder elsewhere.
 */
export function recordingLook(v: Viewfinder, out: { width: number; height: number }): RecordingLook {
  const scale = out.height / (v.frame.height * v.dpr);
  const dofResolutionScale = Math.min(1, Math.max(0.05, DOF_RESOLUTION / scale));
  const bloomLevels = Math.min(10, Math.max(4, BLOOM_LEVELS + Math.round(Math.log2(scale))));
  const sx = v.frame.width / v.canvas.width, sy = v.frame.height / v.canvas.height;
  const k = Math.sqrt((sx * sx + sy * sy) / 2);
  const { offset, darkness } = VIGNETTE;
  // the product (darkness + offset) must stay positive, or the vignette's falloff turns inside out
  const vignetteDarkness = Math.max(0.01 - offset, (darkness + offset) * k - offset);
  return { scale, dofResolutionScale, bloomLevels, vignetteDarkness };
}

/** The vignette's darkening at a distance `d` from the centre (uv units), as the effects library draws it. */
export function vignetteAt(d: number, darkness: number, offset: number = VIGNETTE.offset): number {
  const e0 = 0.8, e1 = offset * 0.799;
  const x = d * (darkness + offset);
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
