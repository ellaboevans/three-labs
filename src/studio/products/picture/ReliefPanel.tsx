"use client";

/**
 * The Relief part of "Your product" (Phase 8a): ask before downloading, show progress with a
 * Cancel button, run the depth estimate on this device, and set how deep the relief is. Relief is
 * only ever offered as a choice; it is never suggested (the analysis cannot see its limits).
 */
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { clearDepthCache, depthAssetsCached, depthDownloadMB, DepthError } from "../../relief/assets";
import type { DepthMap } from "../../relief/depthMap";
import { estimateDepth, type EstimateResult, type EstimateStage } from "../../relief/estimate";
import type { Raster } from "./raster";

type State =
  | { s: "idle" }
  | { s: "ask" }
  | { s: "working"; stage: EstimateStage; done: number; total: number }
  | { s: "error"; msg: string };

const STAGE: Record<EstimateStage, string> = {
  downloading: "Downloading (once)",
  checking: "Checking the files",
  preparing: "Starting the depth model",
  estimating: "Estimating depth",
};
const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;

export function ReliefPanel({
  original,
  depth,
  onDepth,
  strength,
  onStrength,
  triangles,
}: {
  original: Raster;
  depth: DepthMap | null;
  onDepth: (d: DepthMap, r: EstimateResult) => void;
  strength: number;
  onStrength: (v: number) => void;
  /** The mesh's triangle count now, for display. */
  triangles: number | null;
}) {
  const strengthId = useId();
  const [st, setSt] = useState<State>({ s: "idle" });
  const [cached, setCached] = useState<boolean | null>(null);
  const [last, setLast] = useState<EstimateResult | null>(null);
  const ctl = useRef<AbortController | null>(null);

  useEffect(() => {
    let live = true;
    void depthAssetsCached().then((c) => live && setCached(c));
    return () => {
      live = false;
      ctl.current?.abort(); // closing the editor stops an estimate in progress
    };
  }, []);

  const run = async () => {
    const c = new AbortController();
    ctl.current = c;
    setSt({ s: "working", stage: "downloading", done: 0, total: 1 });
    try {
      const r = await estimateDepth(original, {
        signal: c.signal,
        onStage: (stage) => setSt((p) => (p.s === "working" ? { ...p, stage } : p)),
        onProgress: (done, total) => setSt((p) => (p.s === "working" ? { ...p, done, total } : p)),
      });
      if (c.signal.aborted) return;
      setLast(r);
      setCached(true);
      onDepth(r.depth, r);
      setSt({ s: "idle" });
    } catch (e) {
      setSt(e instanceof DepthError && e.kind === "cancelled" ? { s: "idle" } : { s: "error", msg: e instanceof Error ? e.message : "The depth could not be estimated." });
    } finally {
      ctl.current = null;
    }
  };
  const start = () => (cached ? void run() : setSt({ s: "ask" }));

  return (
    <div className="space-y-2 rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11px] leading-snug text-white/70">
      <p>
        <strong className="font-medium text-white/90">Relief: estimated depth, front only.</strong> The depth is a guess made on this device from your picture, so treat it as an effect, not a measurement. Look at it from the front: it stops holding up past about 25° to the side, and glass and mirror-like things are where the guess is weakest.
      </p>

      {st.s === "ask" && (
        <div role="group" aria-label="Download for Relief" className="space-y-1.5 rounded-md border border-amber-200/30 bg-amber-200/10 p-2 text-amber-50/90">
          <p>
            The first time, Relief downloads <strong>{mb(depthDownloadMB() * 1e6)}</strong> (a depth model and the program that runs it) from this studio&apos;s own server and keeps it on this device. Your picture is not sent anywhere.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" onClick={() => void run()}>
              Download {mb(depthDownloadMB() * 1e6)} and estimate
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setSt({ s: "idle" })}>
              Not now
            </Button>
          </div>
        </div>
      )}

      {st.s === "working" && (
        <div className="space-y-1.5" aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            <span>
              {STAGE[st.stage]}
              {st.stage === "downloading" ? ` · ${mb(st.done)} of ${mb(st.total)}` : "…"}
            </span>
            <Button type="button" size="xs" variant="outline" onClick={() => ctl.current?.abort()}>
              Cancel
            </Button>
          </div>
          <Progress
            aria-label={STAGE[st.stage]}
            value={st.stage === "downloading" ? (100 * st.done) / Math.max(1, st.total) : 100}
            className={`h-1.5 bg-white/15 ${st.stage === "downloading" ? "" : "animate-pulse"}`}
          />
        </div>
      )}

      {st.s === "error" && (
        <p role="alert" className="rounded-md border border-red-300/30 bg-red-400/10 p-2 text-red-100">
          {st.msg}
        </p>
      )}

      {st.s !== "working" && st.s !== "ask" && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" onClick={start}>
            {depth ? "Estimate depth again" : "Estimate depth…"}
          </Button>
          {depth && last && (
            <span className="text-white/55">
              Done on {last.engine === "webgpu" ? "the GPU (WebGPU)" : "the processor (WASM)"} in {(last.ms.run / 1000).toFixed(1)} s
            </span>
          )}
          {depth && !last && <span className="text-white/55">Depth estimated earlier on this device.</span>}
          {!depth && <span className="text-white/55">Needed before it can be placed.</span>}
        </div>
      )}

      <div className="space-y-1.5 text-white/60">
        <span className="flex justify-between">
          <span id={strengthId}>Depth strength</span> <span className="font-mono tabular-nums text-white/80" aria-hidden="true">{Math.round(strength * 100)}%</span>
        </span>
        <Slider min={0} max={1} step={0.01} value={[strength]} onValueChange={(v) => onStrength(v[0])} aria-labelledby={strengthId} aria-valuetext={`${Math.round(strength * 100)}%`} disabled={!depth} />
        <span className="block text-white/40">
          {depth ? `100% pushes the front out by half the object's width.${triangles ? ` ${triangles.toLocaleString()} triangles.` : ""}` : "Estimate the depth first."}
        </span>
      </div>

      {cached && st.s !== "working" && (
        <Button
          type="button"
          variant="link"
          size="xs"
          onClick={() => {
            void clearDepthCache().then(() => setCached(false));
          }}
          className="h-auto whitespace-normal p-0 text-left text-white/45 hover:text-white/75"
        >
          Remove the downloaded depth files from this device ({mb(depthDownloadMB() * 1e6)})
        </Button>
      )}
    </div>
  );
}
