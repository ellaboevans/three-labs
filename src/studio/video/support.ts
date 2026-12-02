/**
 * Can this browser encode a video of this size (ADR-014 §3, §4)? Asks WebCodecs directly, without
 * loading the file writer, so the dialog can offer only the sizes that can be made. A "yes" here is
 * a promise, not proof: the recorder still stops cleanly if the encoder fails once it has started.
 */
import { avcLevels, videoBitrate } from "./plan";

export interface VideoCodecChoice {
  /** The full H.264 codec string, e.g. `avc1.640033`. */
  codec: string;
  level: string;
  bitrate: number;
}

/** Whether the browser has WebCodecs' video encoder at all. */
export const hasVideoEncoder = () => typeof window !== "undefined" && typeof window.VideoEncoder === "function" && typeof window.VideoFrame === "function";

/** The lowest H.264 High level the browser will encode this size and rate with, or null. */
export async function chooseCodec(width: number, height: number, fps: number): Promise<VideoCodecChoice | null> {
  if (!hasVideoEncoder()) return null;
  for (const l of avcLevels(width, height, fps)) {
    const bitrate = videoBitrate(width, height, fps, l.maxBitrate);
    try {
      const r = await VideoEncoder.isConfigSupported({ codec: l.codec, width, height, bitrate, framerate: fps, latencyMode: "quality", avc: { format: "avc" } });
      if (r.supported) return { codec: l.codec, level: l.level, bitrate };
    } catch {
      /* a malformed or refused configuration: try the next level */
    }
  }
  return null;
}
