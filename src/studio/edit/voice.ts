/**
 * Recording a voice-over (PRD-008 stage D, ADR-015 "Stage D"): the microphone, recorded by the
 * browser into a file that stays on this computer (RULES 2). It is kept like a song the user
 * brought, checked the same way before it is used (`probeMusic`), and nothing of it is sent anywhere.
 *
 * The browser asks for the microphone the first time; the editor says why before it does. The
 * microphone is let go as soon as the recording stops.
 */
import { EDIT_LIMITS } from "./project";

export interface VoiceTake {
  /** Stop and get the recording. */
  stop(): Promise<Blob>;
  /** Stop and throw it away. */
  cancel(): void;
  /** How loud it is now, 0 to 1 (for a meter). */
  level(): number;
  /** Settles when the recording ends by itself: at its longest, or when the microphone is taken away. */
  readonly ended: Promise<void>;
}

/** Whether this browser can record a microphone at all. */
export const canRecordVoice = () => typeof window !== "undefined" && typeof window.MediaRecorder === "function" && !!navigator.mediaDevices?.getUserMedia;

/** The container the recorder writes: the first of these the browser offers. */
const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];

/** Why the microphone could not be used, in plain words. */
function reason(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "The microphone was not allowed. Allow it for this site in the browser's address bar, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found on this computer.";
  if (name === "NotReadableError") return "The microphone is in use by another app, or could not be started.";
  return "The microphone could not be used.";
}

/** Start recording the microphone. Throws with a reason when it cannot. */
export async function recordVoice(maxSeconds: number = EDIT_LIMITS.voiceSeconds): Promise<VoiceTake> {
  if (!canRecordVoice()) throw new Error("This browser cannot record a microphone.");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
  } catch (e) {
    throw new Error(reason(e));
  }
  const release = () => stream.getTracks().forEach((t) => t.stop());
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  let rec: MediaRecorder;
  try {
    rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 128_000 } : undefined);
  } catch {
    release();
    throw new Error("This browser cannot record a microphone.");
  }
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
  // a meter: the loudest sample lately
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  const mic = ctx.createMediaStreamSource(stream);
  mic.connect(analyser);
  const wave = new Uint8Array(analyser.fftSize);
  let over = false;
  const done = new Promise<Blob>((resolve) => {
    rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || type || "audio/webm" }));
  });
  const finish = () => {
    if (over) return;
    over = true;
    window.clearTimeout(timer);
    try {
      if (rec.state !== "inactive") rec.stop();
    } catch {
      /* already stopped */
    }
    release();
    mic.disconnect();
    void ctx.close().catch(() => {});
  };
  let ended!: () => void;
  const endedBy = new Promise<void>((r) => (ended = r));
  const timer = window.setTimeout(() => (finish(), ended()), maxSeconds * 1000);
  stream.getAudioTracks()[0]?.addEventListener("ended", () => (finish(), ended()));
  rec.start(250);
  return {
    stop: () => (finish(), done),
    cancel: () => {
      finish();
      chunks.length = 0;
    },
    level: () => {
      if (over) return 0;
      analyser.getByteTimeDomainData(wave);
      let m = 0;
      for (let i = 0; i < wave.length; i++) m = Math.max(m, Math.abs(wave[i] - 128));
      return Math.min(1, m / 128);
    },
    ended: endedBy,
  };
}
