/**
 * Exporting the edit (ADR-015 §5): every frame of the timeline, in order, none skipped, drawn by the
 * same `drawFrame` as the preview, encoded to H.264; the music mixed once (volume and fades) and
 * encoded to AAC, or to Opus where the browser cannot make AAC, and said so. One MP4, written to a
 * file the user picked (kept only if it finishes) or built in memory. Nothing is uploaded.
 */
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, StreamTarget, canEncodeAudio } from "mediabunny";
import { fileStream } from "../video/save";
import { KEYFRAME_SECONDS } from "../video/plan";
import { chooseCodec } from "../video/support";
import { drawFrame, dropScratch, fitRect, MOTION_SCALE, type LayerImage, type Picture, type TitleFamilies } from "./compose";
import { decodePicture, decodeSong, MIX_RATE, openFrames, type Frames } from "./media";
import { exportSize, layersAt, musicGain, outputFrame, totalLength, type EditProject } from "./project";
import type { WrappedCanvas } from "mediabunny";

export type SoundCodec = "aac" | "opus";
export const SOUND_BITRATE: Record<SoundCodec, number> = { aac: 192_000, opus: 160_000 };

/** AAC where the browser can make it (it plays everywhere), otherwise Opus (browsers; not QuickTime or some apps). */
export async function chooseSound(): Promise<SoundCodec | null> {
  for (const codec of ["aac", "opus"] as const) {
    try {
      if (await canEncodeAudio(codec, { numberOfChannels: 2, sampleRate: MIX_RATE, bitrate: SOUND_BITRATE[codec] })) return codec;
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
  /** The picture's short side in pixels, or 0 for the edit's own size (never larger than it). */
  shortSide: number;
  signal: AbortSignal;
  onProgress: (done: number, total: number, elapsedMs: number) => void;
}

export interface ExportResult {
  blob: Blob;
  bytes: number;
  ms: number;
  savedToFile: boolean;
  width: number;
  height: number;
  fps: number;
  frames: number;
  sound: SoundCodec | null;
}

/** Mix the music for the whole edit: from `offset` into the song, at its volume, with its fades. */
async function mixMusic(p: EditProject, total: number, media: ExportJob["media"]): Promise<AudioBuffer | null> {
  const m = p.music;
  if (!m) return null;
  const blob = await media(m.media);
  if (!blob) throw new Error(`The song "${p.media[m.media]?.name ?? ""}" is missing from this computer.`);
  const song = await decodeSong(m.media, blob);
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * MIX_RATE)), MIX_RATE);
  const src = ctx.createBufferSource();
  src.buffer = song;
  const gain = ctx.createGain();
  const curve = musicGain(m, total);
  gain.gain.setValueAtTime(curve[0].v, 0);
  for (const pt of curve.slice(1)) gain.gain.linearRampToValueAtTime(pt.v, pt.t);
  src.connect(gain).connect(ctx.destination);
  src.start(0, m.offset);
  return ctx.startRendering();
}

/** One second (or what is left) of a mixed buffer, as its own AudioBuffer. */
function slice(mix: AudioBuffer, from: number, to: number): AudioBuffer {
  const a = Math.round(from * mix.sampleRate), b = Math.min(mix.length, Math.round(to * mix.sampleRate));
  const out = new AudioBuffer({ length: Math.max(1, b - a), numberOfChannels: mix.numberOfChannels, sampleRate: mix.sampleRate });
  for (let c = 0; c < mix.numberOfChannels; c++) out.copyToChannel(mix.getChannelData(c).subarray(a, b), c);
  return out;
}

export async function exportEdit(job: ExportJob): Promise<ExportResult> {
  const t0 = performance.now();
  const p = job.project;
  const frame = outputFrame(p);
  if (!frame) throw new Error("There is nothing on the timeline to export.");
  const { width: W, height: H } = exportSize(frame, job.shortSide);
  const fps = frame.fps;
  const total = totalLength(p);
  const n = Math.max(1, Math.round(total * fps));
  const video = await chooseCodec(W, H, fps);
  if (!video) throw new Error(`This browser cannot encode a ${W} × ${H} video at ${fps} fps.`);
  const sound = p.music ? await chooseSound() : null;
  if (p.music && !sound) throw new Error("This browser cannot encode sound (AAC or Opus). Remove the music to export the picture alone.");
  const mix = await mixMusic(p, total, job.media);
  if (job.signal.aborted) throw new ExportCancelled();
  // every logo, decoded once (checked again first), at a size fit for this frame
  const pictures = new Map<string, Picture & { image: ImageBitmap }>();
  const closePictures = () => {
    for (const pic of pictures.values()) pic.image.close();
    pictures.clear();
  };
  try {
    for (const k of new Set(p.overlays.flatMap((o) => (o.media ? [o.media] : [])))) {
      const blob = await job.media(k);
      if (!blob) throw new Error(`The picture "${p.media[k]?.name ?? ""}" is missing from this computer.`);
      const image = await decodePicture(blob, Math.max(W, H));
      pictures.set(k, { image, width: image.width, height: image.height });
    }
  } catch (e) {
    closePictures();
    throw e;
  }
  if (job.signal.aborted) {
    closePictures();
    throw new ExportCancelled();
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("A canvas could not be made.");

  const file = job.file ? await fileStream(job.file) : null;
  const target = file ? new StreamTarget(file.stream, { chunked: true }) : new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: file ? "reserve" : "in-memory" }), target });
  const vsrc = new CanvasSource(canvas, { codec: "avc", fullCodecString: video.codec, bitrate: video.bitrate, keyFrameInterval: KEYFRAME_SECONDS, latencyMode: "quality", alpha: "discard", sizeChangeBehavior: "deny" });
  output.addVideoTrack(vsrc, { frameRate: fps, maximumPacketCount: n });
  const asrc = sound ? new AudioBufferSource({ codec: sound, bitrate: SOUND_BITRATE[sound] }) : null;
  // packets of at least 960 samples (Opus's 20 ms; AAC's are 1,024), and a few for the encoder's start
  if (asrc) output.addAudioTrack(asrc, { maximumPacketCount: Math.ceil((total * MIX_RATE) / 960) + 32 });

  let done = false;
  // one decoder pass for each clip: exactly the source times its output frames need, in order
  interface Stream {
    frames: Frames;
    gen: AsyncGenerator<WrappedCanvas | null, void, unknown>;
  }
  const streams = new Map<number, Stream>();
  const at = (i: number) => {
    const here = layersAt(p, i / fps);
    return here.layers.length ? here : layersAt(p, Math.max(0, total - 1e-6));
  };
  try {
    await output.start();
    let soundUpTo = 0;
    for (let i = 0; i < n; i++) {
      if (job.signal.aborted) throw new ExportCancelled();
      const t = i / fps;
      const { layers, mix: mixing } = at(i);
      if (!layers.length) throw new Error("The timeline changed while exporting.");
      for (const [id, s] of streams) {
        if (layers.some((L) => L.clip.id === id)) continue;
        s.frames.dispose();
        streams.delete(id);
      }
      const images: (LayerImage | null)[] = [];
      for (const L of layers) {
        let s = streams.get(L.clip.id);
        if (!s) {
          const blob = await job.media(L.clip.media);
          if (!blob) throw new Error(`The recording "${p.media[L.clip.media]?.name ?? ""}" is missing from this computer.`);
          const info = p.media[L.clip.media];
          // decoded no larger than it is drawn (a clip that fills the frame or zooms is drawn larger than one that fits)
          const width = info?.kind === "video" ? Math.min(info.width, Math.round(fitRect(L.clip.fit, info.width, info.height, W, H).w * (L.clip.motion === "none" ? 1 : MOTION_SCALE))) : W;
          const frames = await openFrames(blob, width, 2);
          const times: number[] = [];
          for (let j = i; j < n; j++) {
            const mine = at(j).layers.find((o) => o.clip.id === L.clip.id);
            if (!mine) break;
            times.push(Math.min(mine.src, L.clip.out - 1e-6));
          }
          s = { frames, gen: frames.atTimes(times) };
          streams.set(L.clip.id, s);
        }
        const r = await s.gen.next();
        const f = r.done ? null : r.value;
        images.push(f ? { image: f.canvas, width: f.canvas.width, height: f.canvas.height, clip: L.clip, local: L.local, duration: L.duration, src: L.src } : null);
      }
      drawFrame(g, W, H, { layers: images, mix: mixing, titles: p.titles, overlays: p.overlays, pictures, t, families: job.families });
      await vsrc.add(t, 1 / fps);
      // the sound goes in beside the picture, a second at a time, so neither waits in memory for the other
      if (asrc && mix) {
        while (soundUpTo < Math.min(total, t + 1)) {
          const next = Math.min(total, soundUpTo + 1);
          await asrc.add(slice(mix, soundUpTo, next));
          soundUpTo = next;
        }
      }
      job.onProgress(i + 1, n, performance.now() - t0);
    }
    if (asrc && mix) while (soundUpTo < total) {
      const next = Math.min(total, soundUpTo + 1);
      await asrc.add(slice(mix, soundUpTo, next));
      soundUpTo = next;
    }
    if (job.signal.aborted) throw new ExportCancelled();
    file?.commit();
    await output.finalize();
    done = true;
  } finally {
    for (const st of streams.values()) st.frames.dispose();
    closePictures();
    // the canvases the effects and transitions drew aside on (4K ones are large)
    dropScratch();
    if (!done) {
      await output.cancel().catch(() => {});
      await file?.discard();
    }
  }
  const ms = performance.now() - t0;
  const base = { ms, width: W, height: H, fps, frames: n, sound };
  if (job.file) {
    const saved = await job.file.getFile();
    return { ...base, blob: saved, bytes: saved.size, savedToFile: true };
  }
  const buffer = (target as BufferTarget).buffer;
  if (!buffer) throw new Error("The video was not written.");
  return { ...base, blob: new Blob([buffer], { type: "video/mp4" }), bytes: buffer.byteLength, savedToFile: false };
}
