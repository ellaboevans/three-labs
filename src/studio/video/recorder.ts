/**
 * The encoder and the file (ADR-014 §3): WebCodecs H.264 through Mediabunny's MP4 writer. Loaded
 * only when Record is pressed (`import()` from the Video dialog); `video.test.ts` fails if the
 * studio's main path imports this file or Mediabunny statically.
 *
 * Frame by frame: `draw(i)` puts frame i into the canvas, the source copies it to the encoder, and
 * the next frame waits until the encoder and the file are ready for it. Nothing is uploaded: the
 * file is written to a place the user picked, or built in memory and handed back.
 */
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, StreamTarget } from "mediabunny";
import { fileStream } from "./save";
import { frameTime, KEYFRAME_SECONDS } from "./plan";

/** The recording was cancelled: nothing was saved. */
export class VideoCancelled extends Error {
  constructor() {
    super("cancelled");
  }
}

export interface RecordJob {
  /** The canvas each frame is drawn into, at the video's size. */
  canvas: HTMLCanvasElement;
  fps: number;
  frames: number;
  /** The full H.264 codec string and bitrate (`support.ts`). */
  codec: string;
  bitrate: number;
  /** Draw frame `i` into the canvas (a camera move waits for the camera to be in place first). */
  draw: (i: number) => void | Promise<void>;
  /** Throws if the GPU gave up (the WebGL context was lost). */
  check: () => void;
  /** After each frame: how many are done, and the time since the recording started, ms. */
  onFrame: (done: number, elapsedMs: number) => void;
  signal: AbortSignal;
  /** A file picked with the browser's save dialog, written as it is made; or null: built in memory. */
  file: FileSystemFileHandle | null;
}

export interface RecordResult {
  bytes: number;
  /** How long it took, ms. */
  ms: number;
  /** The video: built in memory, or read back from the file that was picked. */
  blob: Blob;
  /** Whether it was written to a file the user picked (so it needs no download). */
  savedToFile: boolean;
}

export async function recordVideo(job: RecordJob): Promise<RecordResult> {
  const t0 = performance.now();
  const file = job.file ? await fileStream(job.file) : null;
  const target = file ? new StreamTarget(file.stream, { chunked: true }) : new BufferTarget();
  // with a file, the index is reserved at the front (the frame count is known); in memory, it is put there at the end
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: file ? "reserve" : "in-memory" }), target });
  const source = new CanvasSource(job.canvas, {
    codec: "avc",
    fullCodecString: job.codec,
    bitrate: job.bitrate,
    keyFrameInterval: KEYFRAME_SECONDS,
    latencyMode: "quality",
    alpha: "discard",
    sizeChangeBehavior: "deny",
  });
  output.addVideoTrack(source, { frameRate: job.fps, maximumPacketCount: job.frames });

  let done = false;
  try {
    await output.start();
    for (let i = 0; i < job.frames; i++) {
      if (job.signal.aborted) throw new VideoCancelled();
      await job.draw(i);
      job.check();
      // resolves once the encoder and the file can take the next frame
      await source.add(frameTime(i, job.fps), 1 / job.fps);
      job.onFrame(i + 1, performance.now() - t0);
    }
    if (job.signal.aborted) throw new VideoCancelled();
    file?.commit();
    await output.finalize();
    done = true;
  } finally {
    if (!done) {
      try {
        await output.cancel();
      } catch {
        /* already released */
      }
      await file?.discard();
    }
  }
  const ms = performance.now() - t0;
  if (job.file) {
    const saved = await job.file.getFile();
    return { bytes: saved.size, ms, blob: saved, savedToFile: true };
  }
  const buffer = (target as BufferTarget).buffer;
  if (!buffer) throw new Error("The video was not written.");
  return { bytes: buffer.byteLength, ms, blob: new Blob([buffer], { type: "video/mp4" }), savedToFile: false };
}
