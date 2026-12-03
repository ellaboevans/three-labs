"use client";

/**
 * The Video dialog (PRD-007, ADR-014). Three kinds of video, each rendered frame by frame at Cinema
 * quality and written as an MP4 on this computer:
 * - **Turntable** (stage 1): one whole turn of the product.
 * - **Camera move** (stage 2): the camera glides through shots chosen in order, resting on each.
 * - **My moves** (stage 3): what the user did with the camera and the turntable, recorded live
 *   (the moves, not the screen) and then drawn again, every frame, at full resolution. This file loads when "Video…" is pressed; the encoder and the file writer
 * (`studio/video/recorder.ts`, Mediabunny) only when Record is pressed.
 */
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/play/PlayUI";
import type { Aspect } from "@/studio/doc";
import type { CamPose } from "@/studio/shots";
import {
  DEFAULT_MOVE,
  DEFAULT_TURNTABLE,
  estimateBytes,
  FRAME_RATES,
  MOVE_GLIDES,
  MOVE_HOLDS,
  MOVE_SHOTS_MAX,
  moveFileName,
  movePose,
  movesAt,
  moveSeconds,
  movesFrames,
  MOVES_MAX_SECONDS,
  SIZE_LABEL,
  TURN_SECONDS,
  turntableAngle,
  turntableFrames,
  VIDEO_KINDS,
  VIDEO_SIZES,
  videoDims,
  videoFileName,
  type FrameRate,
  type MoveOptions,
  type MoveSample,
  type TurnSeconds,
  type TurntableOptions,
  type VideoKind,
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
  size: VideoSize;
  fps: number;
  frames: number;
  /** What frame `i` shows: how far the turntable has turned (radians, from where it is now), and where the camera is when it moves. */
  at: (i: number) => { turn: number; pose?: CamPose };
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
  /** Which kind of video is shown, and choosing another (kept by the studio: the dialog closes while moves are recorded). */
  kind: VideoKind;
  onKind: (k: VideoKind) => void;
  /** The shots a camera move can go through, as they frame this product. */
  shots: { key: string; label: string; pose: CamPose }[];
  /** The user's moves, when some have been recorded. */
  moves: MoveSample[] | null;
  /** Close the dialog and record what the user does next. */
  onPerform: () => void;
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

const KIND_NAME: Record<VideoKind, string> = { turntable: "Turntable", move: "Camera move", moves: "My moves" };

export default function VideoDialog({ aspect, product, run, kind, onKind, shots, moves, onPerform, onDownload, onEdit, onClose }: VideoDialogProps) {
  const [chosen, setOpts] = useState<TurntableOptions>(DEFAULT_TURNTABLE);
  const [move, setMove] = useState<Pick<MoveOptions, "shots" | "hold" | "glide" | "turn">>(() => ({ ...DEFAULT_MOVE, shots: DEFAULT_MOVE.shots.filter((k) => shots.some((x) => x.key === k)) }));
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
  // what each kind of video is: how many frames, how long, and what each frame shows
  const stops = move.shots.flatMap((k) => shots.filter((x) => x.key === k).map((x) => x.pose));
  const moveLen = moveSeconds(stops.length, move.hold, move.glide);
  const frames = kind === "turntable" ? turntableFrames(opts) : kind === "move" ? Math.max(1, Math.round(moveLen * opts.fps)) : moves ? movesFrames(moves, opts.fps) : 0;
  const seconds = kind === "turntable" ? opts.seconds : frames / opts.fps;
  const ready = kind === "turntable" || (kind === "move" ? stops.length >= 2 : !!moves && frames > 0);
  const name = kind === "turntable" ? videoFileName({ ...opts, product, aspect }) : moveFileName({ kind, size: opts.size, fps: opts.fps, seconds, product, aspect });
  const at = (i: number): { turn: number; pose?: CamPose } => {
    if (kind === "turntable") return { turn: turntableAngle(0, i, frames) };
    if (kind === "move") return { pose: movePose(stops, move.hold, move.glide, i / opts.fps), turn: move.turn ? turntableAngle(0, i, frames) : 0 };
    // the user's moves: the turntable ends where it is now, so it starts as far back as it turned
    const m = movesAt(moves!, moves![0].t + i / opts.fps);
    return { pose: m.pose, turn: m.turn - moves![moves!.length - 1].turn };
  };
  const recording = phase.kind === "recording";

  const record = async () => {
    if (!choice || !ready) return;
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
        size: opts.size,
        fps: opts.fps,
        frames,
        at,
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

        <fieldset disabled={recording} className="flex flex-wrap gap-1.5" aria-label="The kind of video" data-video-kinds>
          {VIDEO_KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} className={kind === k ? on : pill} onClick={() => onKind(k)} data-video-kind={k}>
              {KIND_NAME[k]}
            </button>
          ))}
        </fieldset>

        {kind === "turntable" ? (
          <div>
            <p className="text-[13px] font-medium text-white">Turntable: one full turn</p>
            <p className="mt-1 text-white/55">
              The product makes one whole turn on the turntable, starting where it is now, framed as the viewfinder frames it. The last frame leads straight back into the first, so it loops.
            </p>
          </div>
        ) : kind === "move" ? (
          <div>
            <p className="text-[13px] font-medium text-white">Camera move: the camera glides through shots</p>
            <p className="mt-1 text-white/55">Choose the shots in the order the camera should visit them. It rests on each, then glides to the next with the studio&apos;s own glide. Your setup&apos;s camera is not changed.</p>
            <fieldset disabled={recording || !encoder} className="mt-3 grid gap-3" data-move>
              <div>
                <legend className="mb-1.5 text-[11px] uppercase tracking-[0.15em] text-white/45">
                  Shots, in order ({move.shots.length} of {MOVE_SHOTS_MAX})
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {shots.map((x) => (
                    <button key={x.key} type="button" className={pill} disabled={move.shots.length >= MOVE_SHOTS_MAX} onClick={() => setMove((m) => ({ ...m, shots: [...m.shots, x.key] }))} title="Add to the end of the move" data-move-add={x.key}>
                      + {x.label}
                    </button>
                  ))}
                </div>
                <ol className="mt-2 flex flex-wrap items-center gap-1.5" data-move-order>
                  {move.shots.map((k, i) => (
                    <li key={`${i}-${k}`} className="flex items-center gap-1.5">
                      {i > 0 ? <span className="text-white/35">to</span> : null}
                      <button type="button" className={on} onClick={() => setMove((m) => ({ ...m, shots: m.shots.filter((_, j) => j !== i) }))} title="Take this shot out of the move">
                        {i + 1}. {shots.find((x) => x.key === k)?.label ?? k}
                      </button>
                    </li>
                  ))}
                  {move.shots.length < 2 ? <li className="text-amber-100/90">Choose at least two shots.</li> : null}
                </ol>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <legend className="mb-1.5 text-[11px] uppercase tracking-[0.15em] text-white/45">Rest on each shot</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {MOVE_HOLDS.map((h) => (
                      <button key={h} type="button" aria-pressed={move.hold === h} className={move.hold === h ? on : pill} onClick={() => setMove((m) => ({ ...m, hold: h }))} title={h === 0 ? "The camera glides straight through" : undefined}>
                        {h === 0 ? "None" : `${h} s`}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <legend className="mb-1.5 text-[11px] uppercase tracking-[0.15em] text-white/45">Each glide</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {MOVE_GLIDES.map((g) => (
                      <button key={g} type="button" aria-pressed={move.glide === g} className={move.glide === g ? on : pill} onClick={() => setMove((m) => ({ ...m, glide: g }))}>
                        {g} s
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <legend className="mb-1.5 text-[11px] uppercase tracking-[0.15em] text-white/45">Turntable</legend>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" aria-pressed={!move.turn} className={!move.turn ? on : pill} onClick={() => setMove((m) => ({ ...m, turn: false }))}>
                      Rests
                    </button>
                    <button type="button" aria-pressed={move.turn} className={move.turn ? on : pill} onClick={() => setMove((m) => ({ ...m, turn: true }))} title="One whole turn over the video">
                      Turns once
                    </button>
                  </div>
                </div>
              </div>
            </fieldset>
          </div>
        ) : (
          <div data-moves>
            <p className="text-[13px] font-medium text-white">My moves: what you do with the camera, played back</p>
            <p className="mt-1 text-white/55">
              Press the button, then work in Camera view: choose shots, move the sliders, start or stop the turntable. The studio records your moves (not the screen) for up to {MOVES_MAX_SECONDS} seconds, then draws them again here, every frame, at full
              resolution.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" className={moves ? pill : primary} disabled={recording} onClick={onPerform} data-perform>
                {moves ? "Record my moves again" : "Record my moves"}
              </button>
              {moves ? (
                <span className="font-mono text-[11px] tabular-nums text-white/80" data-moves-kept>
                  Your moves: {(moves[moves.length - 1].t - moves[0].t).toFixed(1)} s
                </span>
              ) : (
                <span className="text-white/45">Nothing recorded yet.</span>
              )}
            </div>
          </div>
        )}

        <fieldset disabled={recording || !encoder} className="grid gap-3 sm:grid-cols-3">
          {kind === "turntable" ? (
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
          ) : null}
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
          {dims.width} × {dims.height} · {opts.fps} fps · {Math.round(seconds * 10) / 10} s · {frames} frames · about {choice ? mb(estimateBytes(choice.bitrate, seconds)) : "…"} · MP4 (H.264{choice ? ` level ${choice.level}` : ""}), no sound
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
                disabled={!choice || !ready}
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
