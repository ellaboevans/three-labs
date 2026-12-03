"use client";

/**
 * Direct work on the picture (PRD-008 stage C), as in other editors: click an item in the preview to
 * select it (Shift or ⌘ to add it to the selection), drag it to move it, drag the corner to size it,
 * drag the round handle to turn it (Shift snaps to 15°). Each drag is one undo step. With keyframes,
 * a drag sets (or adds) the keyframe at the playhead, as the sliders do.
 *
 * It reads where items were drawn from the preview (`Box`, in the canvas's pixels), so what you grab
 * is exactly what you see. Hidden while playing.
 */
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { pickBox, type Box } from "@/studio/edit/compose";
import { transformOf, type EditProject, type ItemRef, type Transform } from "@/studio/edit/project";
import { useSignal, type Clock, type Signal } from "./clock";
import type { Apply } from "./panels";
import type { Selection } from "./Timeline";

/** Where items were last drawn, and how many canvas pixels make one CSS pixel. */
export interface Drawn {
  boxes: Box[];
  k: number;
}

interface Props {
  drawn: Signal<Drawn>;
  project: EditProject;
  primary: Selection;
  playing: boolean;
  disabled: boolean;
  clock: Clock;
  apply: Apply;
  onSelect: (s: Selection, additive: boolean) => void;
}

type Mode = "move" | "scale" | "rotate";
interface Drag {
  mode: Mode;
  ref: ItemRef;
  t0: Transform;
  /** Where the pointer started, and the item's centre, in the canvas's pixels. */
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  moved: boolean;
  key: string;
}

export function CanvasHandles({ drawn, project, primary, playing, disabled, clock, apply, onSelect }: Props) {
  const { boxes: all, k } = useSignal(drawn);
  const drag = useRef<Drag | null>(null);
  const drags = useRef(0);
  const [active, setActive] = useState<Mode | null>(null);
  // this layer covers the canvas exactly: a pointer's place on it, in the canvas's pixels
  const point = (e: { clientX: number; clientY: number; currentTarget: EventTarget }) => {
    const el = (e.currentTarget as HTMLElement).closest("[data-canvas-handles]") as HTMLElement | null;
    const r = el?.getBoundingClientRect();
    return r ? { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k } : { x: 0, y: 0 };
  };
  const size = (e: { currentTarget: EventTarget }) => {
    const el = (e.currentTarget as HTMLElement).closest("[data-canvas-handles]") as HTMLElement | null;
    return { W: (el?.clientWidth ?? 1) * k, H: (el?.clientHeight ?? 1) * k };
  };
  const sel = primary && primary.kind !== "music" ? all.find((b) => b.kind === primary.kind && b.id === primary.id) ?? null : null;

  const start = (e: ReactPointerEvent, mode: Mode, b: Box) => {
    const ref: ItemRef = { kind: b.kind, id: b.id };
    const t0 = transformOf(project, ref, clock.get());
    if (!t0) return;
    const p = point(e);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drags.current += 1;
    drag.current = { mode, ref, t0, x0: p.x, y0: p.y, cx: b.cx, cy: b.cy, moved: false, key: `drag-${drags.current}` };
    setActive(mode);
  };

  const onDown = (e: ReactPointerEvent) => {
    if (disabled || playing) return;
    e.stopPropagation();
    const p = point(e);
    const hit = pickBox(all, p.x, p.y);
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    if (!hit) {
      if (!add) onSelect(null, false);
      return;
    }
    onSelect({ kind: hit.kind, id: hit.id }, add);
    if (!add) start(e, "move", hit);
  };

  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = point(e);
    const { W, H } = size(e);
    if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) < 3 * k) return;
    d.moved = true;
    let patch: Partial<Transform>;
    if (d.mode === "move") patch = { x: d.t0.x + (p.x - d.x0) / W, y: d.t0.y + (p.y - d.y0) / H };
    else if (d.mode === "scale") {
      const r0 = Math.hypot(d.x0 - d.cx, d.y0 - d.cy) || 1;
      patch = { scale: (d.t0.scale * Math.hypot(p.x - d.cx, p.y - d.cy)) / r0 };
    } else {
      const a0 = Math.atan2(d.y0 - d.cy, d.x0 - d.cx), a = Math.atan2(p.y - d.cy, p.x - d.cx);
      let r = d.t0.rotation + ((a - a0) * 180) / Math.PI;
      r = ((((r + 180) % 360) + 360) % 360) - 180;
      if (e.shiftKey) r = Math.round(r / 15) * 15;
      patch = { rotation: r };
    }
    apply({ type: "transform", target: d.ref, at: clock.get(), patch }, d.key, true);
  };

  const onUp = () => {
    drag.current = null;
    setActive(null);
  };

  const css = sel ? { cx: sel.cx / k, cy: sel.cy / k, w: sel.w / k, h: sel.h / k } : null;
  return (
    <div
      className={`absolute inset-0 ${playing || disabled ? "pointer-events-none" : active === "move" ? "cursor-grabbing" : "cursor-default"}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      data-canvas-handles
    >
      {css && sel && !playing ? (
        <div
          className="pointer-events-none absolute border border-[var(--ed-accent)] shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
          style={{ left: css.cx - css.w / 2, top: css.cy - css.h / 2, width: css.w, height: css.h, transform: `rotate(${sel.rotation}rad)` }}
          data-selected-box={`${sel.kind}-${sel.id}`}
        >
          {/* a square at each corner sizes it (from the centre); the round one above turns it */}
          {(["tl", "tr", "bl", "br"] as const).map((c) => (
            <span
              key={c}
              role={c === "br" ? "slider" : undefined}
              aria-label={c === "br" ? "Size" : undefined}
              aria-valuenow={c === "br" ? Math.round(css.w) : undefined}
              aria-hidden={c === "br" ? undefined : true}
              className={`pointer-events-auto absolute h-2 w-2 border border-[var(--ed-accent)] bg-white ${c[0] === "t" ? "-top-1" : "-bottom-1"} ${c[1] === "l" ? "-left-1" : "-right-1"} ${c === "tl" || c === "br" ? "cursor-nwse-resize" : "cursor-nesw-resize"}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                start(e, "scale", sel);
              }}
              data-handle={c === "br" ? "scale" : `scale-${c}`}
            />
          ))}
          <span className="absolute -top-5 left-1/2 h-4 w-px -translate-x-1/2 bg-[var(--ed-accent)]" aria-hidden="true" />
          <span
            role="slider"
            aria-label="Rotate"
            aria-valuenow={Math.round((sel.rotation * 180) / Math.PI)}
            className="pointer-events-auto absolute -top-[26px] left-1/2 h-2.5 w-2.5 -translate-x-1/2 cursor-grab rounded-full border border-[var(--ed-accent)] bg-white"
            onPointerDown={(e) => {
              e.stopPropagation();
              start(e, "rotate", sel);
            }}
            data-handle="rotate"
          />
        </div>
      ) : null}
    </div>
  );
}
