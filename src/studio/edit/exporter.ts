/**
 * Exporting the edit (ADR-015 §5, "Stage D"): every frame of the timeline, in order, none skipped,
 * drawn by the same `drawFrame` as the preview; the music and every other sound mixed once (volumes
 * and fades) by the same `soundParts` the preview plays. Nothing is uploaded.
 *
 * What it can make:
 * - **MP4**: H.264, with AAC sound (or Opus where the browser cannot make AAC, and said so).
 * - **WebM**: VP9 (or VP8), with Opus sound.
 * - **GIF**: looping, no sound, 256 colours a frame, written by `gif.ts`.
 * - **PNG**: the one frame at the playhead, at full quality.
 *
 * A video is written to a file the user picked (kept only if it finishes) or built in memory; a GIF
 * or a still is built in memory and then written.
 */
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, StreamTarget, WebMOutputFormat, canEncodeAudio, canEncodeVideo } from "mediabunny";
import { fileStream } from "../video/save";
import { KEYFRAME_SECONDS, videoBitrate } from "../video/plan";
import { chooseCodec } from "../video/support";
import { drawFrame, dropScratch, fitRect, MOTION_SCALE, VIDEO_SIZE, type LayerImage, type Picture, type TitleFamilies } from "./compose";
import { GifWriter, gifDelay } from "./gif";
import { decodePicture, decodeSong, MIX_RATE, openFrames, type Frames } from "./media";
import { exportSize, layersAt, outputFrame, soundParts, totalLength, type EditProject, type Overlay } from "./project";
import type { WrappedCanvas } from "mediabunny";

export type SoundCodec = "aac" | "opus";
export const SOUND_BITRATE: Record<SoundCodec, number> = { aac: 192_000, opus: 160_000 };

/** What the editor can export, and what each is called and saved as. */
export const EXPORT_FORMATS = ["mp4", "webm", "gif", "png"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export const FORMAT_INFO: Record<ExportFormat, { name: string; ext: string; mime: string; note: string }> = {
  mp4: { name: "MP4 video", ext: "mp4", mime: "video/mp4", note: "H.264. Plays everywhere." },
  webm: { name: "WebM video", ext: "webm", mime: "video/webm", note: "VP9 with Opus sound. For the web; not every phone or app plays it." },
  gif: { name: "GIF", ext: "gif", mime: "image/gif", note: "Loops, no sound, 256 colours a frame, a large file. Keep it short and small." },
  png: { name: "Still (PNG)", ext: "png", mime: "image/png", note: "The frame at the playhead, as a picture." },
};
/** A GIF's frame rates and sizes (its short side): it grows quickly with either. */
export const GIF_FPS = [10, 12, 15] as const;
export const GIF_SIDES = [480, 360, 240] as const;
/** The longest GIF the editor will make, seconds (longer ones are hundreds of MB). */
export const GIF_MAX_SECONDS = 30;

/** AAC where the browser can make it (it plays everywhere), otherwise Opus (browsers; not QuickTime or some apps). */
export async function chooseSound(only?: SoundCodec): Promise<SoundCodec | null> {
  for (const codec of only ? [only] : (["aac", "opus"] as const)) {
    try {
      if (await canEncodeAudio(codec, { numberOfChannels: 2, sampleRate: MIX_RATE, bitrate: SOUND_BITRATE[codec] })) return codec;
    } catch {
      /* try the next */
    }
  }
  return null;
}

/** The codec a WebM of this size can be made with here: VP9, else VP8, else none. */
export async function chooseWebm(width: number, height: number, fps: number): Promise<{ codec: "vp9" | "vp8"; bitrate: number } | null> {
  const bitrate = videoBitrate(width, height, fps);
  for (const codec of ["vp9", "vp8"] as const) {
    try {
      if (await canEncodeVideo(codec, { width, height, bitrate })) return { codec, bitrate };
    } catch {
      /* try the next */
    }
  }
  return null;
}

export class ExportCancelled extends Error {
  constructor() {
    super("cancelled");
  }
}

export interface ExportJob {
  project: EditProject;
  media: (key: string) => Promise<Blob | null>;
  families: TitleFamilies;
  file: FileSystemFileHandle | null;
  format: ExportFormat;
  /** The picture's short side in pixels, or 0 for the edit's own size (never larger than it). */
  shortSide: number;
  /** A GIF's frames a second (never more than the edit's). */
  gifFps?: number;
  /** A still: the time of its frame. */
  at?: number;
  signal: AbortSignal;
  onProgress: (done: number, total: number, elapsedMs: number) => void;
}

export interface ExportResult {
  blob: Blob;
  bytes: number;
  ms: number;
  savedToFile: boolean;
  format: ExportFormat;
  width: number;
  height: number;
  fps: number;
  frames: number;
  sound: SoundCodec | null;
  /** The video codec, for a video. */
  video: string | null;
}

/** Mix every sound for the whole edit, as the preview plays them: each from its place, at its volume, with its fades. */
async function mixSound(p: EditProject, total: number, media: ExportJob["media"]): Promise<AudioBuffer | null> {
  const parts = soundParts(p, total);
  if (!parts.length) return null;
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * MIX_RATE)), MIX_RATE);
  for (const s of parts) {
    const blob = await media(s.media);
    if (!blob) throw new Error(`The sound "${p.media[s.media]?.name ?? ""}" is missing from this computer.`);
    const src = ctx.createBufferSource();
    src.buffer = await decodeSong(s.media, blob);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(s.curve[0]?.v ?? 0, s.at);
    for (const pt of s.curve.slice(1)) gain.gain.linearRampToValueAtTime(pt.v, s.at + pt.t);
    src.connect(gain).connect(ctx.destination);
    src.start(s.at, s.offset, s.length);
  }
  return ctx.startRendering();
}

/** One second (or what is left) of a mixed buffer, as its own AudioBuffer. */
function slice(mix: AudioBuffer, from: number, to: number): AudioBuffer {
  const a = Math.round(from * mix.sampleRate), b = Math.min(mix.length, Math.round(to * mix.sampleRate));
  const out = new AudioBuffer({ length: Math.max(1, b - a), numberOfChannels: mix.numberOfChannels, sampleRate: mix.sampleRate });
  for (let c = 0; c < mix.numberOfChannels; c++) out.copyToChannel(mix.getChannelData(c).subarray(a, b), c);
  return out;
}

/** The widest a recording laid over the picture is ever drawn, in this frame's pixels. */
function overlayWidth(o: Overlay, info: { width: number; height: number }, W: number, H: number): number {
  const scale = Math.max(o.transform.scale, ...o.keys.map((k) => k.scale));
  const long = VIDEO_SIZE * Math.min(W, H) * scale;
  return Math.min(info.width, Math.ceil(info.width >= info.height ? long : (long * info.width) / info.height));
}

/**
 * Draw the edit's frames at `times` (in order) into `canvas`, one after another, calling `each`
 * after every one. One decoder pass for each clip and for each recording laid over the picture:
 * exactly the source times its frames need.
 */
async function drawFrames(job: ExportJob, canvas: HTMLCanvasElement, times: readonly number[], each: (i: number, t: number) => Promise<void>): Promise<void> {
  const p = job.project;
  const W = canvas.width, H = canvas.height;
  const g = canvas.getContext("2d", { willReadFrequently: job.format === "gif" });
  if (!g) throw new Error("A canvas could not be made.");
  const total = totalLength(p);
  // every logo, decoded once (checked again first), at a size fit for this frame
  const pictures = new Map<string, Picture & { image: ImageBitmap }>();
  interface Stream {
    frames: Frames;
    gen: AsyncGenerator<WrappedCanvas | null, void, unknown>;
  }
  const streams = new Map<number, Stream>();
  const at = (t: number) => {
    const here = layersAt(p, t);
    return here.layers.length ? here : layersAt(p, Math.max(0, total - 1e-6));
  };
  const showing = (o: Overlay, t: number) => o.kind === "video" && !!o.media && t >= o.start && t < o.end;
  const overSrc = (o: Overlay, t: number) => Math.min(o.in + (t - o.start), o.in + (o.end - o.start) - 1e-6);
  const blobOf = async (key: string, what: string) => {
    const blob = await job.media(key);
    if (!blob) throw new Error(`The ${what} "${p.media[key]?.name ?? ""}" is missing from this computer.`);
    return blob;
  };
  try {
    for (const k of new Set(p.overlays.flatMap((o) => (o.kind === "image" && o.media ? [o.media] : [])))) {
      const image = await decodePicture(await blobOf(k, "picture"), Math.max(W, H));
      pictures.set(k, { image, width: image.width, height: image.height });
    }
    for (let i = 0; i < times.length; i++) {
      if (job.signal.aborted) throw new ExportCancelled();
      const t = times[i];
      const { layers, mix } = at(t);
      if (!layers.length) throw new Error("The timeline changed while exporting.");
      const overs = p.overlays.filter((o) => showing(o, t));
      // streams are keyed by the clip's id, or by minus the overlay's
      for (const [id, s] of streams) {
        if (id > 0 ? layers.some((L) => L.clip.id === id) : overs.some((o) => o.id === -id)) continue;
        s.frames.dispose();
        streams.delete(id);
      }
      const images: (LayerImage | null)[] = [];
      for (const L of layers) {
        let s = streams.get(L.clip.id);
        if (!s) {
          const info = p.media[L.clip.media];
          // decoded no larger than it is drawn: a clip that fills the frame, zooms or is cropped is drawn larger than one that fits
          const keep = Math.max(0.05, 1 - L.clip.cropL - L.clip.cropR), keepH = Math.max(0.05, 1 - L.clip.cropT - L.clip.cropB);
          const width = info?.kind === "video" ? Math.min(info.width, Math.round((fitRect(L.clip.fit, info.width * keep, info.height * keepH, W, H).w / keep) * (L.clip.motion === "none" ? 1 : MOTION_SCALE))) : W;
          const frames = await openFrames(await blobOf(L.clip.media, "recording"), width, 2);
          const need: number[] = [];
          for (let j = i; j < times.length; j++) {
            const mine = at(times[j]).layers.find((o) => o.clip.id === L.clip.id);
            if (!mine) break;
            need.push(Math.max(L.clip.in, Math.min(mine.src, L.clip.hold > 0 ? mine.src : L.clip.out - 1e-6)));
          }
          s = { frames, gen: frames.atTimes(need) };
          streams.set(L.clip.id, s);
        }
        const r = await s.gen.next();
        const f = r.done ? null : r.value;
        images.push(f ? { image: f.canvas, width: f.canvas.width, height: f.canvas.height, clip: L.clip, local: L.local, duration: L.duration, src: L.src } : null);
      }
      const videos = new Map<number, Picture>();
      for (const o of overs) {
        let s = streams.get(-o.id);
        if (!s) {
          const info = p.media[o.media as string];
          const frames = await openFrames(await blobOf(o.media as string, "recording"), info?.kind === "video" ? overlayWidth(o, info, W, H) : W, 2);
          const need: number[] = [];
          for (let j = i; j < times.length && showing(o, times[j]); j++) need.push(overSrc(o, times[j]));
          s = { frames, gen: frames.atTimes(need) };
          streams.set(-o.id, s);
        }
        const r = await s.gen.next();
        if (!r.done && r.value) videos.set(o.id, { image: r.value.canvas, width: r.value.canvas.width, height: r.value.canvas.height });
      }
      drawFrame(g, W, H, { layers: images, mix, titles: p.titles, overlays: p.overlays, pictures, videos, t, families: job.families });
      await each(i, t);
    }
  } finally {
    for (const st of streams.values()) st.frames.dispose();
    for (const pic of pictures.values()) pic.image.close();
    // the canvases the effects and transitions drew aside on (4K ones are large)
    dropScratch();
  }
}

/** Write a finished file (a GIF or a still) to the file the user picked. */
async function writeTo(file: FileSystemFileHandle, blob: Blob): Promise<void> {
  const out = await file.createWritable();
  try {
    await out.write(blob);
    await out.close();
  } catch (e) {
    await out.abort().catch(() => {});
    throw e;
  }
}

export async function exportEdit(job: ExportJob): Promise<ExportResult> {
  const t0 = performance.now();
  const p = job.project;
  const frame = outputFrame(p);
  if (!frame) throw new Error("There is nothing on the timeline to export.");
  const { width: W, height: H } = exportSize(frame, job.shortSide);
  const total = totalLength(p);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const finish = async (blob: Blob, more: Pick<ExportResult, "fps" | "frames" | "sound" | "video">): Promise<ExportResult> => {
    if (job.file) await writeTo(job.file, blob);
    return { blob, bytes: blob.size, ms: performance.now() - t0, savedToFile: !!job.file, format: job.format, width: W, height: H, ...more };
  };

  /* ---------- a still: the one frame ---------- */
  if (job.format === "png") {
    const t = Math.max(0, Math.min(job.at ?? 0, Math.max(0, total - 1e-6)));
    await drawFrames(job, canvas, [t], async () => job.onProgress(1, 1, performance.now() - t0));
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("The picture could not be made.");
    return finish(blob, { fps: frame.fps, frames: 1, sound: null, video: null });
  }

  /* ---------- a GIF: fewer frames a second, each with its own colours ---------- */
  if (job.format === "gif") {
    if (total > GIF_MAX_SECONDS + 1e-6) throw new Error(`A GIF of more than ${GIF_MAX_SECONDS} seconds would be hundreds of megabytes. Shorten the edit, or export a video.`);
    const fps = Math.max(1, Math.min(frame.fps, job.gifFps ?? GIF_FPS[1]));
    const n = Math.max(1, Math.round(total * fps));
    const gif = new GifWriter(W, H);
    const g = canvas.getContext("2d", { willReadFrequently: true });
    if (!g) throw new Error("A canvas could not be made.");
    await drawFrames(job, canvas, Array.from({ length: n }, (_, i) => i / fps), async (i) => {
      gif.add(g.getImageData(0, 0, W, H).data, gifDelay(i, fps));
      job.onProgress(i + 1, n, performance.now() - t0);
      // let the page breathe (and a Cancel be heard): a GIF's frames are made on the main thread
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    });
    if (job.signal.aborted) throw new ExportCancelled();
    return finish(gif.finish(), { fps, frames: n, sound: null, video: null });
  }

  /* ---------- a video: MP4 or WebM ---------- */
  const fps = frame.fps;
  const n = Math.max(1, Math.round(total * fps));
  const webm = job.format === "webm";
  const h264 = webm ? null : await chooseCodec(W, H, fps);
  const vp = webm ? await chooseWebm(W, H, fps) : null;
  if (!h264 && !vp) throw new Error(`This browser cannot encode a ${W} × ${H} ${webm ? "WebM" : "MP4"} video at ${fps} fps.`);
  const hasSound = soundParts(p, total).length > 0;
  const sound = hasSound ? await chooseSound(webm ? "opus" : undefined) : null;
  if (hasSound && !sound) throw new Error(`This browser cannot encode sound (${webm ? "Opus" : "AAC or Opus"}). Remove the music and the sounds to export the picture alone.`);
  const mix = await mixSound(p, total, job.media);
  if (job.signal.aborted) throw new ExportCancelled();

  const file = job.file ? await fileStream(job.file) : null;
  const target = file ? new StreamTarget(file.stream, { chunked: true }) : new BufferTarget();
  const output = new Output({ format: webm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: file ? "reserve" : "in-memory" }), target });
  const vsrc = h264
    ? new CanvasSource(canvas, { codec: "avc", fullCodecString: h264.codec, bitrate: h264.bitrate, keyFrameInterval: KEYFRAME_SECONDS, latencyMode: "quality", alpha: "discard", sizeChangeBehavior: "deny" })
    : new CanvasSource(canvas, { codec: vp!.codec, bitrate: vp!.bitrate, keyFrameInterval: KEYFRAME_SECONDS, latencyMode: "quality", alpha: "discard", sizeChangeBehavior: "deny" });
  output.addVideoTrack(vsrc, webm ? { frameRate: fps } : { frameRate: fps, maximumPacketCount: n });
  const asrc = sound ? new AudioBufferSource({ codec: sound, bitrate: SOUND_BITRATE[sound] }) : null;
  // packets of at least 960 samples (Opus's 20 ms; AAC's are 1,024), and a few for the encoder's start
  if (asrc) output.addAudioTrack(asrc, webm ? {} : { maximumPacketCount: Math.ceil((total * MIX_RATE) / 960) + 32 });

  let done = false;
  try {
    await output.start();
    let soundUpTo = 0;
    const feed = async (upTo: number) => {
      if (!asrc || !mix) return;
      // the sound goes in beside the picture, a second at a time, so neither waits in memory for the other
      while (soundUpTo < upTo) {
        const next = Math.min(total, soundUpTo + 1);
        await asrc.add(slice(mix, soundUpTo, next));
        soundUpTo = next;
      }
    };
    await drawFrames(job, canvas, Array.from({ length: n }, (_, i) => i / fps), async (i, t) => {
      await vsrc.add(t, 1 / fps);
      await feed(Math.min(total, t + 1));
      job.onProgress(i + 1, n, performance.now() - t0);
    });
    await feed(total);
    if (job.signal.aborted) throw new ExportCancelled();
    file?.commit();
    await output.finalize();
    done = true;
  } finally {
    if (!done) {
      await output.cancel().catch(() => {});
      await file?.discard();
    }
  }
  const base = { ms: performance.now() - t0, format: job.format, width: W, height: H, fps, frames: n, sound, video: h264 ? "H.264" : vp!.codec === "vp9" ? "VP9" : "VP8" };
  if (job.file) {
    const saved = await job.file.getFile();
    return { ...base, blob: saved, bytes: saved.size, savedToFile: true };
  }
  const buffer = (target as BufferTarget).buffer;
  if (!buffer) throw new Error("The video was not written.");
  return { ...base, blob: new Blob([buffer], { type: FORMAT_INFO[job.format].mime }), bytes: buffer.byteLength, savedToFile: false };
}
