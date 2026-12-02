/**
 * The encoder and the file (ADR-014 §3): WebCodecs H.264 through Mediabunny's MP4 writer. Loaded
 * only when Record is pressed (`import()` from the Video dialog); `video.test.ts` fails if the
 * studio's main path imports this file or Mediabunny statically.
 *
 * Frame by frame: `draw(i)` puts frame i into the canvas, the source copies it to the encoder, and
 * the next frame waits until the encoder and the file are ready for it. Nothing is uploaded: the
 * file is written to a place the user picked, or built in memory and handed back.
 */
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, StreamTarget, type StreamTargetChunk } from "mediabunny";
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
  /** Draw frame `i` into the canvas. */
  draw: (i: number) => void;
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
  /** The video, when it was built in memory (no file was picked). */
  blob: Blob | null;
}

/**
 * The picked file as a stream Mediabunny can write to, which keeps what was written only when told
 * to. Mediabunny closes its stream when it is cancelled too, and closing a file stream commits it:
 * so a cancel would have left half a video behind. Here, a close before `commit()` throws it away.
 */
async function fileStream(handle: FileSystemFileHandle) {
  // the save dialog makes an empty file for a new name; an existing file keeps its old contents until a commit
  const wasNew = (await handle.getFile()).size === 0;
  const out = await handle.createWritable();
  let keep = false;
  const stream = new WritableStream<StreamTargetChunk>({
    write: (c) => out.write({ type: "write", position: c.position, data: c.data }),
    close: () => (keep ? out.close() : out.abort()),
    abort: (reason) => out.abort(reason),
  });
  return {
    stream,
    commit: () => {
      keep = true;
    },
    /** After a cancel: remove the empty file the dialog made (never a file that was there before). */
    discard: async () => {
      try {
        await out.abort();
      } catch {
        /* already closed */
      }
      if (!wasNew) return;
      try {
        await (handle as unknown as { remove?: () => Promise<void> }).remove?.();
      } catch {
        /* not every browser lets a page remove a file it saved; it stays, empty */
      }
    },
  };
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
      job.draw(i);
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
  if (job.file) return { bytes: (await job.file.getFile()).size, ms, blob: null };
  const buffer = (target as BufferTarget).buffer;
  if (!buffer) throw new Error("The video was not written.");
  return { bytes: buffer.byteLength, ms, blob: new Blob([buffer], { type: "video/mp4" }) };
}
