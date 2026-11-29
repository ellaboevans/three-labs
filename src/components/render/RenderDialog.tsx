"use client";

/**
 * The Render dialog (PHASES "Phase 8b", ADR-011): a path-traced still of the set, forming as you
 * watch. It shows which tracer is making it, the samples so far and the time taken, with a Stop
 * button that keeps the picture so far. A finished or stopped Render can be downloaded or kept in
 * the Journal, always under its label, and is never scored.
 *
 * This file and everything it imports from `studio/render/` (the plan, the traced set, the
 * tracers) load only when Render is pressed.
 */
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/play/PlayUI";
import type { StudioDoc } from "@/studio/doc";
import type { Mood } from "@/studio/mood";
import { renderPlan, type RenderPlan } from "@/studio/render/plan";
import { RENDER_LABEL, RENDER_SCOPE, renderCaption, renderFileName, TRACER_NAME, type RenderInfo, type TracerKind } from "@/studio/render/rules";
import { RenderCancelled, startRender, type RenderProgress, type RenderResult, type RenderSession } from "@/studio/render/session";

const pill = "rounded-lg px-2.5 py-1.5 text-xs transition border border-white/10 text-white/75 hover:bg-white/10 disabled:opacity-40";
const primary = "rounded-lg px-3 py-1.5 text-xs font-medium transition bg-white text-black hover:bg-white/90 disabled:opacity-40";
const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 9950 ? 1 : 0)} s`;

export interface RenderDialogProps {
  /** The setup as it was when Render was pressed. */
  doc: StudioDoc;
  mood: Mood;
  /** The tracers to try, in order (WebGPU first where the browser has it). */
  order: TracerKind[];
  /** The viewfinder's share of the live camera's height, so the Render is framed as the viewfinder is. */
  frameShare: number;
  /** The product's name, for the file name. */
  product: string;
  onDownload: (png: Blob, name: string) => void;
  /** Keep it in the Journal; resolves to the sentence to show. */
  onKeep: (png: Blob, thumb: HTMLCanvasElement, width: number, height: number, info: RenderInfo) => Promise<string>;
  onClose: () => void;
}

/** Development only: what a browser check may ask for, and read back (see `devHook`). */
interface DevOptions {
  target?: number;
  longSide?: number;
  order?: TracerKind[];
}
interface DevApi {
  progress: () => RenderProgress | null;
  result: () => (Omit<RenderResult, "report"> & { report: RenderResult["report"] }) | null;
  error: () => string | null;
  plan: () => RenderPlan | null;
  png: () => string | null;
}

export default function RenderDialog({ doc, mood, order, frameShare, product, onDownload, onKeep, onClose }: RenderDialogProps) {
  const view = useRef<HTMLCanvasElement>(null);
  const session = useRef<RenderSession | null>(null);
  const [progress, setProgress] = useState<RenderProgress | null>(null);
  const [result, setResult] = useState<RenderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kept, setKept] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // what the dev hook reads; refs, so reading them never re-renders anything
  const dev = useRef<{ progress: RenderProgress | null; result: RenderResult | null; error: string | null; plan: RenderPlan | null }>({ progress: null, result: null, error: null, plan: null });

  useEffect(() => {
    const canvas = view.current;
    if (!canvas) return;
    let live = true;
    const opts: DevOptions = process.env.NODE_ENV === "development" ? ((window as unknown as { __renderOptions?: DevOptions }).__renderOptions ?? {}) : {};
    const plan = renderPlan(doc, mood, { frameShare, target: opts.target, longSide: opts.longSide });
    // this run's own record: a run that was left must not write into the next one's
    const mine: typeof dev.current = { progress: null, result: null, error: null, plan };
    dev.current = mine;
    const s = startRender(plan, opts.order ?? order, canvas, (p) => {
      mine.progress = p;
      if (live) setProgress(p);
    });
    session.current = s;
    s.result.then(
      (r) => {
        mine.result = r;
        if (live) setResult(r);
      },
      (e: unknown) => {
        if (e instanceof RenderCancelled) return; // left before it began: nothing to report
        const m = e instanceof Error ? e.message : String(e);
        mine.error = m;
        if (live) setError(m);
      },
    );
    return () => {
      // leaving the dialog ends the Render; the tracer frees its memory as it ends
      live = false;
      s.stop();
      session.current = null;
    };
  }, [doc, mood, order, frameShare]);

  // Development only: lets a browser check read what the dialog is doing. Not in a production build.
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const api: DevApi = {
      progress: () => dev.current.progress,
      result: () => dev.current.result,
      error: () => dev.current.error,
      plan: () => dev.current.plan,
      png: () => view.current?.toDataURL("image/png") ?? null,
    };
    const w = window as unknown as { __render?: DevApi };
    w.__render = api;
    return () => {
      delete w.__render;
    };
  }, []);

  const png = () => new Promise<Blob | null>((resolve) => (view.current ? view.current.toBlob(resolve, "image/png") : resolve(null)));
  const download = async () => {
    if (!result) return;
    const blob = await png();
    if (blob) onDownload(blob, renderFileName(product, doc.camera.aspect, result.info));
  };
  const keep = async () => {
    if (!result || !view.current) return;
    setBusy(true);
    const blob = await png();
    setKept(blob ? await onKeep(blob, view.current, view.current.width, view.current.height, result.info) : "That picture could not be kept. Render again.");
    setBusy(false);
  };

  const rendering = !result && !error;
  const p = progress;
  const target = p?.target ?? 0;
  // once it has ended, the count is the result's (the last progress report can be a moment behind it)
  const least = result ? result.info.samples : Math.min(target, Math.floor(p?.counts.min ?? 0));
  const share = target ? Math.min(1, (p?.counts.min ?? 0) / target) : 0;
  const ended = result
    ? result.ended === "target"
      ? `Finished: every pixel has ${result.info.samples} samples.`
      : result.ended === "stop"
        ? `Stopped. The picture so far is kept: its least-sampled pixel has ${result.info.samples} of ${result.info.target} samples, so it is noisier than a finished Render.`
        : result.ended === "cap"
          ? `Ended at the cap. Its least-sampled pixel has ${result.info.samples} of ${result.info.target} samples.`
          : `Ended because it stopped advancing. Its least-sampled pixel has ${result.info.samples} of ${result.info.target} samples.`
    : null;

  return (
    <Dialog title="Render" onClose={onClose} wide>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="grid place-items-center rounded-xl bg-black">
          {/* an ordinary canvas: the tracer's picture is copied into it as it forms, and stays when the tracer is freed */}
          <canvas ref={view} className="max-h-[62vh] max-w-full rounded-xl" role="img" aria-label={result ? renderCaption(result.info) : `${RENDER_LABEL}, in progress`} />
        </div>
        <div className="flex flex-col gap-3 text-[12px] leading-snug text-white/70">
          <p className="text-[13px] font-medium text-white" data-render-label>
            {result ? renderCaption(result.info) : `${RENDER_LABEL}${p?.tracer ? ` · ${TRACER_NAME[p.tracer]}` : ""}`}
          </p>
          <p className="text-white/50">{RENDER_SCOPE}</p>

          {error ? (
            <p role="alert" className="rounded-lg border border-amber-200/30 bg-amber-200/10 p-2.5 text-amber-100">
              {error}
            </p>
          ) : (
            <div role="status" aria-live="polite" className="rounded-lg bg-white/[0.06] p-2.5">
              {!p || p.stage === "starting" ? (
                <p>Starting the path tracer…</p>
              ) : (
                <>
                  <p className="font-mono tabular-nums text-white/85">
                    {least} of {target} samples · {seconds(result?.elapsedMs ?? p.elapsedMs)}
                  </p>
                  <span className="relative mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                    <span className="absolute inset-y-0 left-0 rounded-full bg-white/70" style={{ width: `${(result ? Math.min(1, result.info.samples / result.info.target) : share) * 100}%` }} />
                  </span>
                  <p className="mt-1.5 text-[11px] text-white/45">
                    Counted on the least-sampled pixel (average {(result?.counts.avg ?? p.counts.avg).toFixed(0)}). No pixel is given more than {target}.
                  </p>
                </>
              )}
              {ended ? <p className="mt-1.5 text-white/85">{ended}</p> : null}
            </div>
          )}

          {result?.passedOver.length ? <p className="text-[11px] text-white/45">{result.passedOver.join(" ")} This picture was made by the {TRACER_NAME[result.info.tracer]} path tracer instead.</p> : null}
          {doc.subject.spin ? <p className="text-[11px] text-white/45">The turntable is traced at rest.</p> : null}
          <p className="text-[11px] text-white/45">A Render is a second picture of the same setup. It will not match the live view exactly, and it is never scored: reviews use the live picture.</p>

          <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
            {rendering ? (
              <button type="button" onClick={() => session.current?.stop()} className={primary} data-autofocus>
                Stop
              </button>
            ) : (
              <>
                {result ? (
                  <>
                    <button type="button" onClick={() => void download()} className={primary} data-autofocus>
                      Download PNG
                    </button>
                    <button type="button" onClick={() => void keep()} disabled={busy || !!kept} className={pill}>
                      Save to Journal
                    </button>
                  </>
                ) : null}
                <button type="button" onClick={onClose} className={pill}>
                  Close
                </button>
              </>
            )}
          </div>
          {kept ? (
            <p role="status" className="text-[11px] text-white/70">
              {kept}
            </p>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
