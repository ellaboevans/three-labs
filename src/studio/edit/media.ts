/**
 * Reading media for the editor (ADR-015 §2): checking a recording or a song before it is used
 * (RULES 28: sizes first, then the format, then the content), thumbnails for the timeline, frames
 * at a time, and songs decoded for mixing. Mediabunny reads the recordings; the browser's Web Audio
 * decoder reads songs. Nothing here touches the network.
 */
import { CanvasSink, EncodedPacketSink, Input, BlobSource, MP4, VideoSampleSink, type InputVideoTrack, type VideoSample, type WrappedCanvas } from "mediabunny";
import { checkPicture } from "../products/picture/files";
import { cleanName, EDIT_LIMITS, type AudioMedia, type ImageMedia, type VideoMedia } from "./project";

/** Check a recording (MP4, H.264, a sensible size and length) and describe it. Throws with a reason. */
export async function probeRecording(blob: Blob, name: string): Promise<VideoMedia> {
  if (blob.size <= 0 || blob.size > EDIT_LIMITS.videoBytes) throw new Error("This recording is too large to edit here (over 400 MB).");
  const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
  try {
    let track: InputVideoTrack | null;
    try {
      track = await input.getPrimaryVideoTrack();
    } catch {
      throw new Error("This is not a studio recording (it is not an MP4 video).");
    }
    if (!track) throw new Error("This file has no video in it.");
    if ((await track.getCodec()) !== "avc") throw new Error("This video is not H.264, which is what the studio records.");
    const width = track.displayWidth, height = track.displayHeight;
    if (!(width >= 16 && height >= 16 && width <= EDIT_LIMITS.videoSide && height <= EDIT_LIMITS.videoSide)) throw new Error("This video's size is outside what the editor takes (up to 4096 pixels a side).");
    const duration = await track.computeDuration();
    if (!(duration >= EDIT_LIMITS.minClip && duration <= EDIT_LIMITS.videoSeconds)) throw new Error("This video is too short or too long to edit here.");
    const stats = await track.computePacketStats(120);
    const fps = Math.round(stats.averagePacketRate * 1000) / 1000;
    if (!(fps >= 1 && fps <= 120)) throw new Error("This video's frame rate cannot be read.");
    return { kind: "video", name: cleanName(name), bytes: blob.size, duration: Math.round(duration * 1e6) / 1e6, width, height, fps };
  } finally {
    input.dispose();
  }
}

/** How much of a file `checkPicture` reads: plenty for any picture's header. */
const HEAD = 64 * 1024;

/**
 * Check a picture before it is decoded (RULES 28): its size, then what its first bytes say it is
 * and how large it is. Throws with the checker's reason.
 */
async function checked(blob: Blob): Promise<{ width: number; height: number }> {
  const head = new Uint8Array(await blob.slice(0, HEAD).arrayBuffer());
  const c = checkPicture(head, blob.size, "overlay");
  if (!c.ok) throw new Error(c.error);
  return { width: c.width, height: c.height };
}

/** The longest side a logo is decoded at: enough for a corner of a 4K frame, and far less memory than the original. */
export const PICTURE_DECODE_SIDE = 2048;

/** Decode a picture (checked first, every time: also when it is read back from storage), no longer than `maxSide`. */
export async function decodePicture(blob: Blob, maxSide = PICTURE_DECODE_SIDE): Promise<ImageBitmap> {
  const { width, height } = await checked(blob);
  const k = Math.min(1, maxSide / Math.max(width, height));
  try {
    return await createImageBitmap(blob, k < 1 ? { resizeWidth: Math.max(1, Math.round(width * k)), resizeHeight: Math.max(1, Math.round(height * k)), resizeQuality: "high" } : {});
  } catch {
    throw new Error("The picture is damaged: it could not be opened.");
  }
}

/** Check a picture the user brought for a logo, and describe it (it is decoded once, to be sure it opens). */
export async function probePicture(file: Blob, name: string): Promise<ImageMedia> {
  const { width, height } = await checked(file);
  (await decodePicture(file, 64)).close();
  return { kind: "image", name: cleanName(name), bytes: file.size, width, height };
}

/**
 * Small pictures of logos for the library: one per picture (by its hash), checked like any decode,
 * made once and kept for the visit. They are small (256 px), so they are never closed, and a page
 * that is hidden and shown again finds them still drawable.
 */
const logoCache = new Map<string, Promise<ImageBitmap>>();
export function logoThumb(key: string, blob: () => Promise<Blob | null>): Promise<ImageBitmap> {
  let p = logoCache.get(key);
  if (!p) {
    p = blob().then((b) => (b ? decodePicture(b, 256) : Promise.reject(new Error("the picture is not on this computer"))));
    logoCache.set(key, p);
    p.catch(() => logoCache.delete(key));
  }
  return p;
}

/** The sample rate songs are decoded and mixed at. */
export const MIX_RATE = 48_000;

/** Check a song the user brought (size, then that the browser can decode it, then its length). */
export async function probeMusic(file: Blob, name: string): Promise<AudioMedia> {
  if (file.size <= 0) throw new Error("That file is empty.");
  if (file.size > EDIT_LIMITS.musicBytes) throw new Error("That song is too large (over 60 MB).");
  let audio: AudioBuffer;
  try {
    audio = await new OfflineAudioContext(2, 1, MIX_RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("This browser cannot play that file as music. MP3, M4A (AAC), WAV and FLAC work everywhere.");
  }
  if (!(audio.duration >= 0.1 && audio.duration <= EDIT_LIMITS.musicSeconds)) throw new Error("That song is too short or longer than 10 minutes.");
  return { kind: "audio", name: cleanName(name), bytes: file.size, duration: Math.round(audio.duration * 1e6) / 1e6 };
}

/** Decoded songs, at the mixing rate: the last one only (a song can be a few hundred MB decoded). */
let song: { key: string; buffer: Promise<AudioBuffer> } | null = null;
export function decodeSong(key: string, blob: Blob): Promise<AudioBuffer> {
  if (song?.key === key) return song.buffer;
  const buffer = blob.arrayBuffer().then((b) => new OfflineAudioContext(2, 1, MIX_RATE).decodeAudioData(b));
  song = { key, buffer };
  buffer.catch(() => {
    if (song?.key === key) song = null;
  });
  return buffer;
}

/** How many waveform peaks a second of song is summed into, for the timeline. */
export const PEAKS_PER_SECOND = 100;

/** A song's waveform: the loudest sample in each 1/100 s, 0 to 1 (both channels). */
export interface Peaks {
  perSecond: number;
  data: Float32Array;
}

/** Waveforms by media key: worked out once each from the decoded song, kept for the visit (small: 60 kB for 10 minutes). */
const peakCache = new Map<string, Promise<Peaks>>();
export function songPeaks(key: string, blob: () => Promise<Blob | null>): Promise<Peaks> {
  let p = peakCache.get(key);
  if (!p) {
    p = (async () => {
      const b = await blob();
      if (!b) throw new Error("the song is not on this computer");
      const audio = await decodeSong(key, b);
      const per = Math.max(1, Math.round(audio.sampleRate / PEAKS_PER_SECOND));
      const n = Math.ceil(audio.length / per);
      const data = new Float32Array(n);
      for (let c = 0; c < audio.numberOfChannels; c++) {
        const ch = audio.getChannelData(c);
        for (let i = 0; i < n; i++) {
          let m = data[i];
          const end = Math.min(ch.length, (i + 1) * per);
          for (let j = i * per; j < end; j++) {
            const v = ch[j] < 0 ? -ch[j] : ch[j];
            if (v > m) m = v;
          }
          data[i] = m;
        }
      }
      return { perSecond: audio.sampleRate / per, data };
    })();
    peakCache.set(key, p);
    p.catch(() => peakCache.delete(key));
  }
  return p;
}

/** Frames of one recording, at one size. */
export interface Frames {
  readonly width: number;
  readonly height: number;
  /** The frame showing at `t` (seconds in the recording). */
  at(t: number): Promise<WrappedCanvas | null>;
  /**
   * Decoded frames from `start` on, in order, for playing: each is drawn straight into the preview
   * (no copy in between, which matters at 4K) and must be closed by whoever takes it.
   */
  from(start: number, end: number): AsyncGenerator<VideoSample, void, unknown>;
  /** The frames at these times, in order (for exporting). */
  atTimes(times: number[]): AsyncGenerator<WrappedCanvas | null, void, unknown>;
  dispose(): void;
}

/** Open a recording to read frames `width` pixels wide (the height keeps its shape). */
export async function openFrames(blob: Blob, width: number, pool = 3): Promise<Frames> {
  const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
  const track = await input.getPrimaryVideoTrack();
  if (!track) {
    input.dispose();
    throw new Error("This recording has no video.");
  }
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round((w * track.displayHeight) / track.displayWidth));
  const sink = new CanvasSink(track, { width: w, height: h, fit: "fill", poolSize: pool });
  const samples = new VideoSampleSink(track);
  return {
    width: w,
    height: h,
    at: (t) => sink.getCanvas(t),
    from: (start, end) => samples.samples(start, end),
    atTimes: (times) => sink.canvasesAtTimestamps(times),
    dispose: () => input.dispose(),
  };
}

/** A recording's timeline pictures: one sheet of tiles, and the time in the recording each tile shows. */
export interface Thumbs {
  times: number[];
  sheet: HTMLCanvasElement;
  tileW: number;
  tileH: number;
}

/** The most tiles a sheet holds (a 10-minute recording at one a second). */
const MAX_TILES = 600;

/**
 * Small pictures across a recording, for the timeline. Only keyframes are decoded (the studio
 * records one a second), so each picture costs one decoded frame, and one decoder serves the whole
 * recording. They are drawn into one sheet, not a canvas each.
 */
async function makeThumbnails(blob: Blob, height: number): Promise<Thumbs> {
  const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error("no video track");
    const tileH = height;
    const tileW = Math.max(2, Math.round((height * track.displayWidth) / track.displayHeight));
    // where the keyframes are: read from the file's index, nothing is decoded
    const packets = new EncodedPacketSink(track);
    const keys: number[] = [];
    for (let p = await packets.getFirstPacket({ metadataOnly: true }); p; p = await packets.getNextKeyPacket(p, { metadataOnly: true })) keys.push(p.timestamp);
    // at most one a second, and no more than a sheet holds
    const gap = Math.max(0.9, ((keys[keys.length - 1] ?? 0) - (keys[0] ?? 0)) / MAX_TILES);
    const times: number[] = [];
    for (const t of keys) if (!times.length || t - times[times.length - 1] >= gap) times.push(t);
    const sheet = document.createElement("canvas");
    sheet.width = tileW * Math.max(1, times.length);
    sheet.height = tileH;
    const g = sheet.getContext("2d");
    if (!g) throw new Error("no canvas");
    const sink = new CanvasSink(track, { width: tileW, height: tileH, fit: "fill", poolSize: 1 });
    let i = 0;
    for await (const c of sink.canvasesAtTimestamps(times)) {
      if (c) g.drawImage(c.canvas, i * tileW, 0);
      i++;
    }
    if (!times.length) throw new Error("no keyframes");
    return { times, sheet, tileW, tileH };
  } finally {
    input.dispose();
  }
}

/** Timeline pictures by media key: made once, one recording at a time, kept for the visit. */
const thumbCache = new Map<string, Promise<Thumbs>>();
let thumbQueue: Promise<unknown> = Promise.resolve();
export function thumbnailsFor(key: string, blob: () => Promise<Blob | null>, height = 54): Promise<Thumbs> {
  let t = thumbCache.get(key);
  if (!t) {
    const run = async () => {
      const b = await blob();
      if (!b) throw new Error("the recording is not on this computer");
      try {
        return await makeThumbnails(b, height);
      } catch {
        // once more: a decoder can fail when the graphics card is busy
        await new Promise((r) => setTimeout(r, 400));
        return makeThumbnails(b, height);
      }
    };
    t = thumbQueue.then(run, run);
    thumbQueue = t.catch(() => {});
    thumbCache.set(key, t);
    t.catch(() => thumbCache.delete(key));
    if (thumbCache.size > 60) thumbCache.delete(thumbCache.keys().next().value as string);
  }
  return t;
}

/** The tile showing at `src` seconds into the recording: the last one at or before it. */
export function tileAt(times: readonly number[], src: number): number {
  let lo = 0, hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= src + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, lo);
}
