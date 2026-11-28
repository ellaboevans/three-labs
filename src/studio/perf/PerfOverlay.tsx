"use client";

import { useEffect, useRef, useState } from "react";
import { jsHeapMB, live, rendersLastSecond } from "./monitor";

/**
 * Development-only stats overlay (PRD-002 R1). Hidden until the backtick key (`) is pressed.
 * Plain DOM text refreshed four times a second; it never re-renders React per frame.
 */

const row = (label: string, value: string) => `${label.padEnd(11)}${value.padStart(12)}`;

function report() {
  const n = live.filled;
  let sum = 0;
  let worst = 0;
  let m = 0;
  for (let i = 0; i < n; i++) {
    const v = live.frameMs[i];
    if (v > 250) continue; // a gap between on-demand renders, not a frame
    sum += v;
    m++;
    if (v > worst) worst = v;
  }
  const avg = m ? sum / m : 0;
  const heap = jsHeapMB();
  const renders = rendersLastSecond(performance.now());
  return [
    // With on-demand rendering this is 0 when nothing moves; fps and frame ms below describe the
    // last frames that were rendered.
    row("renders/s", String(renders)),
    row("tier", live.tier || "-"),
    row("gpu ms", live.gpuMs === null ? "n/a" : live.gpuMs.toFixed(2)),
    row("fps", avg ? (1000 / avg).toFixed(1) : "-"),
    row("frame ms", avg.toFixed(2)),
    row("worst ms", worst.toFixed(2)),
    row("cpu ms", live.cpuMs.toFixed(2)),
    row("draw calls", String(live.calls)),
    row("triangles", live.triangles.toLocaleString("en-US")),
    row("textures", String(live.textures)),
    row("geometries", String(live.geometries)),
    row("programs", String(live.programs)),
    row("JS heap MB", heap === null ? "n/a" : heap.toFixed(0)),
    "",
    live.renderer,
  ].join("\n");
}

export default function PerfOverlay() {
  const [open, setOpen] = useState(false);
  const text = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Backquote" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement | null;
      const typing =
        el instanceof HTMLTextAreaElement ||
        (el instanceof HTMLInputElement && el.type !== "range" && el.type !== "checkbox") ||
        !!el?.isContentEditable;
      if (typing) return;
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const paint = () => {
      if (text.current) text.current.textContent = report();
    };
    paint();
    const id = setInterval(paint, 250);
    return () => clearInterval(id);
  }, [open]);

  if (!open) return null;
  return (
    <div
      data-perf-overlay
      className="pointer-events-none absolute right-4 top-4 max-w-[17rem] rounded-xl border border-white/10 bg-black/70 p-3 font-mono text-[11px] leading-[1.45] text-white/85"
    >
      <div className="mb-1.5 text-[10px] uppercase tracking-[0.18em] text-white/40">Dev stats · ` to hide</div>
      <pre ref={text} className="whitespace-pre-wrap break-words" />
    </div>
  );
}
