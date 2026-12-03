"use client";

/**
 * Library tiles that show a change on the user's own clip (ADR-015 "Previews"): drawn by the same
 * `drawFrame` as the viewer and the export, from the clip's timeline pictures. A filter, the vignette,
 * blur or grain shows as it will look. A movement, a fade or a transition plays while the tile is
 * under the pointer (and holds still with "reduce motion"). Nothing is decoded: the pictures are the
 * timeline's, already made.
 */
import { useEffect, useMemo, useRef } from "react";
import { drawFrame, type LayerImage } from "@/studio/edit/compose";
import type { Clip, TransitionKind } from "@/studio/edit/project";
import { Skeleton } from "@/components/ui/skeleton";
import type { ClipPictures } from "./Timeline";
import { cx } from "./ui";

const FAMILIES = { serif: "serif", sans: "sans-serif" };
/** One round of a moving tile, in seconds. */
const ROUND = 2.2;

/** One picture from a recording's sheet, as its own small canvas (made once for each sheet and place). */
function useTile(thumbs: ClipPictures, at: number): HTMLCanvasElement | null {
  const t = thumbs && thumbs !== "failed" ? thumbs : null;
  return useMemo(() => {
    if (!t || typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = t.tileW;
    c.height = t.tileH;
    const i = Math.min(t.times.length - 1, Math.max(0, Math.floor(at * t.times.length)));
    c.getContext("2d")?.drawImage(t.sheet, i * t.tileW, 0, t.tileW, t.tileH, 0, 0, t.tileW, t.tileH);
    return c;
  }, [t, at]);
}

const layer = (img: HTMLCanvasElement, clip: LayerImage["clip"], local: number, duration: number): LayerImage => ({ image: img, width: img.width, height: img.height, clip, local, duration, src: 0 });

/**
 * A canvas that draws `paint(g, W, H, phase)` at its own size and the screen's pixel ratio: once at
 * `rest`, and every frame while `moving` (phase 0 to 1, round after round).
 */
function Painted({ paint, moving, rest, className }: { paint: (g: CanvasRenderingContext2D, W: number, H: number, phase: number) => void; moving: boolean; rest: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const draw = useRef(paint);
  useEffect(() => {
    draw.current = paint;
  });
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.max(2, Math.round(c.clientWidth * dpr)), H = Math.max(2, Math.round(c.clientHeight * dpr));
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
      }
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || !!c.closest("[data-reduce-motion=on]");
    let raf = 0;
    if (moving && !still) {
      const t0 = performance.now();
      const tick = (now: number) => {
        fit();
        draw.current(g, c.width, c.height, (((now - t0) / 1000) % ROUND) / ROUND);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } else {
      fit();
      draw.current(g, c.width, c.height, rest);
    }
    // the panel can be resized: draw again at the new size
    const ro = new ResizeObserver(() => {
      if (raf) return;
      fit();
      draw.current(g, c.width, c.height, rest);
    });
    ro.observe(c);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [moving, rest, paint]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

/** How long a tile's clip lasts, for its motion and fades (the tile plays it faster). */
const TILE_DURATION = 3;

/**
 * A clip with a change, drawn as the editor draws it: its picture through its look and effects, and
 * (while `moving`) its motion and fades over a round. `rest` is where it stands still (0 to 1).
 */
export function ClipLook({ thumbs, clip, moving, rest = 0.5, className }: { thumbs: ClipPictures; clip: Clip; moving: boolean; rest?: number; className?: string }) {
  const img = useTile(thumbs, 0.4);
  const paint = useMemo(
    () => (g: CanvasRenderingContext2D, W: number, H: number, phase: number) => {
      if (!img) return;
      // the clip is drawn as a 3 s clip, with its picture held still, filling the tile (the tile is not the video's shape)
      const c = { ...clip, fit: "cover" as const, fadeIn: Math.min(clip.fadeIn, 1.2), fadeOut: Math.min(clip.fadeOut, 1.2) };
      drawFrame(g, W, H, { layers: [layer(img, c, phase * TILE_DURATION, TILE_DURATION)], mix: null, titles: [], overlays: [], pictures: new Map(), t: 0, families: FAMILIES });
    },
    [img, clip],
  );
  if (!thumbs) return <Skeleton className={cx("block rounded-none", className)} aria-hidden="true" />;
  return <Painted paint={paint} moving={moving} rest={rest} className={className} />;
}

/**
 * A transition between two clips, drawn as the editor draws it: the clip before the cut into the clip
 * after it. While `moving` it plays: the first clip, the change, the second clip.
 */
export function TransitionLook({ kind, a, b, thumbsA, thumbsB, moving, className }: { kind: TransitionKind | null; a: Clip; b: Clip; thumbsA: ClipPictures; thumbsB: ClipPictures; moving: boolean; className?: string }) {
  const imgA = useTile(thumbsA, 0.85);
  const imgB = useTile(thumbsB, 0.15);
  const paint = useMemo(
    () => (g: CanvasRenderingContext2D, W: number, H: number, phase: number) => {
      if (!imgA || !imgB) return;
      // a round: hold the first clip, change over the middle half, hold the second
      const p = Math.max(0, Math.min(1, (phase - 0.25) / 0.5));
      const plain = (c: Clip) => ({ ...c, fit: "cover" as const, motion: "none" as const, fadeIn: 0, fadeOut: 0 });
      const la = layer(imgA, plain(a), 0, 1), lb = layer(imgB, plain(b), 0, 1);
      if (!kind) {
        // a cut: one, then the other
        drawFrame(g, W, H, { layers: [p < 0.5 ? la : lb], mix: null, titles: [], overlays: [], pictures: new Map(), t: 0, families: FAMILIES });
        return;
      }
      drawFrame(g, W, H, { layers: [la, lb], mix: { kind, progress: p }, titles: [], overlays: [], pictures: new Map(), t: 0, families: FAMILIES });
    },
    [imgA, imgB, a, b, kind],
  );
  if (!thumbsA || !thumbsB) return <Skeleton className={cx("block rounded-none", className)} aria-hidden="true" />;
  // at rest: 30% of the way through (half way, a dip is all black or all white); a cut, just before it
  return <Painted paint={paint} moving={moving} rest={kind ? 0.25 + 0.5 * 0.3 : 0.45} className={className} />;
}
