"use client";

/**
 * The Video dialog (PRD-007, ADR-014): stage 1, a turntable video. Choose the length, the frame
 * rate and the size; Record renders it frame by frame at Cinema quality and writes an MP4 on this
 * computer. This file loads when "Video…" is pressed; the encoder and the file writer
 * (`studio/video/recorder.ts`, Mediabunny) only when Record is pressed.
 */
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/play/PlayUI";
import type { Aspect } from "@/studio/doc";
import {
  DEFAULT_TURNTABLE,
  estimateBytes,
  FRAME_RATES,
  SIZE_LABEL,
  TURN_SECONDS,
  turntableFrames,
  VIDEO_SIZES,
  videoDims,
  videoFileName,
  type FrameRate,
  type TurnSeconds,
  type TurntableOptions,
  type VideoSize,
} from "@/studio/video/plan";
import { chooseCodec, hasVideoEncoder, type VideoCodecChoice } from "@/studio/video/support";
import type { RecordResult } from "@/studio/video/recorder";

const pill = "rounded-lg px-2.5 py-1.5 text-xs transition border border-white/10 text-white/75 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed";
const on = "rounded-lg px-2.5 py-1.5 text-xs transition border border-white/60 bg-white/15 text-white";
const primary = "rounded-lg px-3 py-1.5 text-xs font-medium transition bg-white text-black hover:bg-white/90 disabled:opacity-40";
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;
const secs = (ms: number) => `${Math.max(0, Math.round(ms / 1000))} s`;

/** What the studio does when Record is pressed: takes the canvas over and makes the video (`StudioScene`). */
export type RunVideo = (o: {
  options: TurntableOptions;
  codec: VideoCodecChoice;
  file: FileSystemFileHandle | null;
  signal: AbortSignal;
  onFrame: (done: number, elapsedMs: number, canvas: HTMLCanvasElement) => void;
}) => Promise<RecordResult>;

export interface VideoDialogProps {
  aspect: Aspect;
  /** The product's name, for the file name. */
  product: string;
  run: RunVideo;
  onDownload: (blob: Blob, name: string) => void;
  /** Open the editor (PRD-008), with this recording added to the project when one is given. */
  onEdit: (clip: { blob: Blob; name: string } | null) => void;
  onClose: () => void;
}

type Phase =
  | { kind: "setup" }
  | { kind: "recording"; done: number; total: number; elapsedMs: number }
  | { kind: "done"; result: RecordResult; name: string; saved: boolean }
  | { kind: "cancelled" }
  | { kind: "failed"; reason: string };

/** The browser's save dialog, where it has one (Chrome and Edge); not in TypeScript's DOM types yet. */
type SavePicker = (o: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
const savePicker = (): SavePicker | null => {
  const w = window as unknown as { showSaveFilePicker?: SavePicker };
  return typeof w.showSaveFilePicker === "function" ? w.showSaveFilePicker.bind(window) : null;
};

/** Development only: what a browser check may read back. */
interface DevApi {
  phase: () => Phase;
  sizes: () => Partial<Record<VideoSize, VideoCodecChoice | null>>;
  /** The last video made in memory, as a blob URL. */
  url: () => string | null;
}

export default function VideoDialog({ aspect, product, run, onDownload, onEdit, onClose }: VideoDialogProps) {
  const [chosen, setOpts] = useState<TurntableOptions>(DEFAULT_TURNTABLE);
  const [support, setSupport] = useState<{ fps: FrameRate; sizes: Partial<Record<VideoSize, VideoCodecChoice | null>> } | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  const abort = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const lastPreview = useRef(0);
  const devUrl = useRef<string | null>(null);
  const encoder = hasVideoEncoder();
  const picker = typeof window !== "undefined" ? savePicker() : null;

  // which sizes this browser can encode at the chosen frame rate (asks the encoder, loads nothing)
  useEffect(() => {
    if (!encoder) return;
    let live = true;
    void (async () => {
      const sizes: Partial<Record<VideoSize, VideoCodecChoice | null>> = {};
      for (const s of VIDEO_SIZES) {
        const d = videoDims(aspect, s);
        sizes[s] = await chooseCodec(d.width, d.height, chosen.fps);
      }
      if (live) setSupport({ fps: chosen.fps, sizes });
    })();
    return () => {
      live = false;
    };
  }, [aspect, chosen.fps, encoder]);

  const checked = support?.fps === chosen.fps ? support.sizes : null;
  // a size the browser refused falls back to the largest it allows
  const size = checked && !checked[chosen.size] ? ([...VIDEO_SIZES].reverse().find((s) => checked[s]) ?? chosen.size) : chosen.size;
  const opts: TurntableOptions = { ...chosen, size };
  const choice = checked?.[size] ?? null;

  // development: let a browser check see what the dialog did
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const w = window as unknown as { __video?: DevApi };
    w.__video = { phase: () => phase, sizes: () => checked ?? {}, url: () => devUrl.current };
    return () => {
      delete w.__video;
    };
  }, [phase, checked]);
  useEffect(
    () => () => {
      if (devUrl.current) URL.revokeObjectURL(devUrl.current);
      abort.current?.abort();
    },
    [],
  );

  const dims = videoDims(aspect, opts.size);
  const frames = turntableFrames(opts);
  const name = videoFileName({ ...opts, product, aspect });
  const recording = phase.kind === "recording";

  const record = async () => {
    if (!choice) return;
    // the save dialog must open from the click itself, before anything is awaited
    let file: FileSystemFileHandle | null = null;
    const pick = picker;
    if (pick) {
      try {
        file = await pick({ suggestedName: name, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] });
      } catch {
        return; // the user closed the save dialog: nothing to do
      }
    }
    const ctl = new AbortController();
    abort.current = ctl;
    lastPreview.current = -Infinity;
    setPhase({ kind: "recording", done: 0, total: frames, elapsedMs: 0 });
    try {
      const result = await run({
        options: opts,
        codec: choice,
        file,
        signal: ctl.signal,
        onFrame: (done, elapsedMs, canvas) => {
          // the progress and a small picture of the latest frame, a few times a second
          if (elapsedMs - lastPreview.current > 250 || done === frames) {
            lastPreview.current = elapsedMs;
            setPhase({ kind: "recording", done, total: frames, elapsedMs });
            const p = preview.current;
            const ctx = p?.getContext("2d");
            if (p && ctx) ctx.drawImage(canvas, 0, 0, p.width, p.height);
          }
        },
      });
      if (!result.savedToFile && process.env.NODE_ENV === "development") {
        if (devUrl.current) URL.revokeObjectURL(devUrl.current);
        devUrl.current = URL.createObjectURL(result.blob);
      }
      setPhase({ kind: "done", result, name, saved: result.savedToFile });
    } catch (e) {
      if (ctl.signal.aborted) setPhase({ kind: "cancelled" });
      else setPhase({ kind: "failed", reason: e instanceof Error ? e.message : String(e) });
    } finally {
      abort.current = null;
    }
  };

  // while recording, Escape and a click outside do nothing: only Cancel stops a long recording
  const close = () => {
    if (!recording) onClose();
  };

  const rate = recording && phase.done > 0 ? phase.elapsedMs / phase.done : 0;
  const pw = 320;
  const ph = Math.round((pw * dims.height) / dims.width);

  return (
    <Dialog title="Video" onClose={close}>
      <div className="flex flex-col gap-4 text-[12px] leading-snug text-white/70">
        {!encoder ? (
          <p role="alert" className="rounded-lg border border-amber-200/30 bg-amber-200/10 p-2.5 text-amber-100">
            This browser cannot encode video (it has no WebCodecs video encoder). Chrome, Edge, Firefox and Safari have it in their recent versions.
          </p>
        ) : null}

        <div>
          <p className="text-[13px] font-medium text-white">Turntable: one full turn</p>
          <p className="mt-1 text-white/55">
            The product makes one whole turn on the turntable, starting where it is now, framed as the viewfinder frames it. The last frame leads straight back into the first, so it loops.
          </p>
        </div>

        <fieldset disabled={recording || !encoder} className="grid gap-3 sm:grid-cols-3">
          <div>
            <legend className="mb-1.5 text-[11px] uppercase tracking-[0.15em] text-white/45">Length</legend>
            <div className="flex flex-wrap gap-1.5">
              {TURN_SECONDS.map((s) => (
                <button key={s} type="button" aria-pressed={opts.seconds === s} className={opts.seconds === s ? on : pill} onClick={() => setOpts((o) => ({ ...o, seconds: s as TurnSeconds }))}>
                  {s} s
                </button>
              ))}
            </div>
          </div>
          <div>
            <legend className="mb-1.5 text-[11px] uppercase tracking-[0.15em] text-white/45">Frame rate</legend>
            <div className="flex flex-wrap gap-1.5">
              {FRAME_RATES.map((f) => (
                <button key={f} type="button" aria-pressed={opts.fps === f} className={opts.fps === f ? on : pill} onClick={() => setOpts((o) => ({ ...o, fps: f }))}>
                  {f} fps
                </button>
              ))}
            </div>
          </div>
          <div>
            <legend className="mb-1.5 text-[11px] uppercase tracking-[0.15em] text-white/45">Size</legend>
            <div className="flex flex-wrap gap-1.5">
              {VIDEO_SIZES.map((s) => {
                const ok = !checked || !!checked[s];
                const d = videoDims(aspect, s);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={opts.size === s}
                    disabled={!ok}
                    title={ok ? `${d.width} × ${d.height}` : "This browser cannot encode this size at this frame rate."}
                    className={opts.size === s ? on : pill}
                    onClick={() => setOpts((o) => ({ ...o, size: s }))}
                  >
                    {SIZE_LABEL[s]}
                  </button>
                );
              })}
            </div>
          </div>
        </fieldset>

        <p className="font-mono text-[11px] tabular-nums text-white/80" data-video-summary>
          {dims.width} × {dims.height} · {opts.fps} fps · {opts.seconds} s · {frames} frames · about {choice ? mb(estimateBytes(choice.bitrate, opts.seconds)) : "…"} · MP4 (H.264{choice ? ` level ${choice.level}` : ""}), no sound
        </p>

        <ul className="list-disc space-y-1 pl-4 text-[11px] text-white/50">
          <li>
            Recorded at Cinema quality, one frame at a time: it takes longer than the video lasts, and no frame is dropped. The turntable&apos;s mirror and see-through glass stay as your quality setting shows them in the viewfinder.
          </li>
          <li>It shows only what the viewfinder frames, as a still of this shot would. The photographer and the room outside the shot are never in it.</li>
          <li>{picker ? "You choose where to save it, and it is written straight to that file." : "It is made on this computer and offered as a download when it is done."} Nothing is uploaded.</li>
          {opts.size === "2160p" ? <li>4K needs a lot of graphics memory (up to about 1.7 GB at Cinema&apos;s full settings where it was measured). If it fails here, try 1440p.</li> : null}
        </ul>

        {phase.kind === "recording" ? (
          <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-3 rounded-lg bg-white/[0.06] p-2.5">
            <canvas ref={preview} width={pw} height={ph} className="max-h-40 w-auto rounded-md bg-black" aria-label="The latest frame" />
            <div className="min-w-48 flex-1">
              <p className="font-mono tabular-nums text-white/85">
                Frame {phase.done} of {phase.total} · {secs(phase.elapsedMs)} so far{rate ? ` · about ${secs(rate * (phase.total - phase.done))} left` : ""}
              </p>
              <span className="relative mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <span className="absolute inset-y-0 left-0 rounded-full bg-white/70" style={{ width: `${(phase.done / phase.total) * 100}%` }} />
              </span>
            </div>
          </div>
        ) : null}
        {phase.kind === "done" ? (
          <p role="status" className="rounded-lg bg-white/[0.06] p-2.5 text-white/85" data-video-done>
            {phase.saved ? "Saved" : "Made"} {phase.name}: {mb(phase.result.bytes)}, in {secs(phase.result.ms)}.
          </p>
        ) : null}
        {phase.kind === "cancelled" ? (
          <p role="status" className="rounded-lg bg-white/[0.06] p-2.5 text-white/85">
            Cancelled. Nothing was saved.
          </p>
        ) : null}
        {phase.kind === "failed" ? (
          <p role="alert" className="rounded-lg border border-amber-200/30 bg-amber-200/10 p-2.5 text-amber-100">
            The video could not be made: {phase.reason} {opts.size !== "1080p" ? "Try a smaller size." : ""}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-1.5">
          {recording ? (
            <button type="button" className={primary} onClick={() => abort.current?.abort()} data-autofocus>
              Cancel
            </button>
          ) : (
            <>
              {phase.kind === "done" ? (
                <>
                  {/* edit it: cut, add music and titles, then export (PRD-008) */}
                  <button type="button" className={primary} onClick={() => onEdit({ blob: phase.result.blob, name: phase.name })} data-autofocus>
                    Edit video…
                  </button>
                  {!phase.saved ? (
                    <button type="button" className={pill} onClick={() => onDownload(phase.result.blob, phase.name)}>
                      Download MP4
                    </button>
                  ) : null}
                </>
              ) : null}
              <button
                type="button"
                className={phase.kind === "done" ? pill : primary}
                disabled={!choice}
                onClick={() => void record()}
                data-autofocus={phase.kind === "done" ? undefined : true}
              >
                {phase.kind === "setup" ? "Record" : "Record again"}
              </button>
              {phase.kind !== "done" ? (
                <button type="button" className={pill} onClick={() => onEdit(null)} title="Cut recordings together, add music and titles, then export">
                  Open the editor
                </button>
              ) : null}
              <button type="button" className={pill} onClick={onClose}>
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
