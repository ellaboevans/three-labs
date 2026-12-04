"use client";

/**
 * The editor's timeline (PRD-008; ADR-015 "A modern editor"): a ruler in timecode over the tracks
 * (text, overlay, video, music), with the playhead across them.
 *
 * - Clips carry pictures from their recordings and small badges for what has been done to them.
 *   Clips joined by a transition meet at a seam halfway through it, with the transition's marker
 *   on the seam: it overlaps them in time, not on the screen.
 * - The music shows its waveform, shaped by its volume and fades. Other sounds (a voice-over,
 *   another song) have a row of their own under it when there are any.
 * - Every item shows its keyframes as diamonds (click one to go to it).
 * - The user's markers are flags on the ruler (click one to go to it, double-click to take it away).
 * - With snapping on (the magnet), the playhead, a title, an overlay, a sound or a clip's end stops
 *   at the edges of clips and items, at markers and at the playhead when dragged near one; a line
 *   shows where. Holding Alt lets it go freely.
 *
 * Click to select; Shift- or ⌘-click to add to the selection; right-click for a menu. Drag a clip
 * to move it, drag the edges of the selected clip to trim it, drag a title or an overlay or their
 * edges, click or drag the ruler to move the playhead. ⌘ or Ctrl with the wheel zooms. A drag shows
 * its result as it goes and becomes one undo step when it is let go. While playing, the view follows.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { clipDuration, clipSeams, clipSrc, clipStarts, EDIT_LIMITS, gainAt, hasEffects, keyOnTimeline, musicGain, snap, timelineFps, titleRows, totalLength, transitionInto, type Clip, type EditProject, type ItemRef, type Keyframe } from "@/studio/edit/project";
import { LOOK_NAME } from "@/studio/edit/compose";
import { STICKER_DEFS } from "@/studio/edit/stickers";
import { tileAt, type Peaks, type Thumbs } from "@/studio/edit/media";
import { formatTime, rulerSteps, timecode } from "@/studio/edit/timecode";
import { CornersOutIcon, CropIcon, FilmStripIcon, FlagIcon, GaugeIcon, ImageSquareIcon, IntersectIcon, LightningIcon, MicrophoneIcon, MusicNotesIcon, PaletteIcon, PictureInPictureIcon, PlusIcon, RewindIcon, SlidersHorizontalIcon, SnowflakeIcon, SparkleIcon, StickerIcon, TextTIcon, WaveformIcon, type Icon } from "@/components/ui/icons";
import { useClock, type Clock } from "./clock";
import { T } from "./theme";
import { cx, mono, Tip } from "./ui";

export { formatTime, timecode } from "@/studio/edit/timecode";

export type Selection = { kind: "clip"; id: number } | { kind: "title"; id: number } | { kind: "overlay"; id: number } | { kind: "sound"; id: number } | { kind: "music" } | null;
/** A recording's pictures, `"failed"` when they could not be made, or absent while they are. */
export type ClipPictures = Thumbs | "failed" | undefined;

export const sameSel = (a: Selection, b: Selection) => !!a && !!b && a.kind === b.kind && (a.kind === "music" || (b.kind !== "music" && a.id === b.id));

/** What sits on the timeline for a span of time and is dragged the same way. */
type SpanItem = "title" | "overlay" | "sound";
type Drag =
  /** `edge` is the side of the block on the timeline: "in" its left, "out" its right. `hold`: a freeze frame's length. */
  | { kind: "trim"; id: number; edge: "in" | "out"; x0: number; a: number; b: number; hold: number }
  | { kind: "move"; id: number; x0: number; dx: number }
  | { kind: "span"; item: SpanItem; id: number; mode: "move" | "start" | "end"; x0: number; s: number; e: number }
  /** Moving the playhead: `dx` is where it was taken hold of, from its line (0 for a click on the ruler). */
  | { kind: "seek"; dx: number };

interface Props {
  project: EditProject;
  clock: Clock;
  playing: boolean;
  /** Everything selected; the last is the one the properties show. */
  selected: readonly Selection[];
  /** Pixels a second. */
  pps: number;
  thumbs: Record<string, ClipPictures>;
  /** The song's waveform, when it has been worked out. */
  peaks: Peaks | null;
  onSeek: (t: number) => void;
  /** `additive`: Shift or ⌘ was held, so it is added to (or taken from) the selection. */
  onSelect: (s: Selection, additive: boolean) => void;
  onTrim: (id: number, a: number, b: number) => void;
  /** A freeze frame's length, dragged. */
  onHold: (id: number, seconds: number) => void;
  onMove: (id: number, to: number) => void;
  onSpanTimes: (item: SpanItem, id: number, start: number, end: number) => void;
  /** Whether dragged things stop at edges, markers and the playhead (the magnet). */
  snapping: boolean;
  /** A marker double-clicked: take it away. */
  onMarker: (at: number) => void;
  onAddMusic: () => void;
  /** A cut's marker was clicked: the clip after the cut. */
  onCut: (id: number) => void;
  /** ⌘ or Ctrl and the wheel: zoom by this factor. */
  onZoom: (factor: number) => void;
  /** A right-click on an item: the page's context menu (which opens by itself) is for this one. */
  onMenu: (s: NonNullable<Selection>) => void;
}

const ROW = { ruler: 28, title: 28, overlay: 28, video: 60, music: 44, sound: 28, gap: 4 } as const;
const HANDLE = 8;
/** How near (in pixels) a dragged thing must come to an edge to stop at it. */
const SNAP_PX = 8;
/** The track names' column, pixels. */
export const HEADER_W = 112;
const additive = (e: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => e.shiftKey || e.metaKey || e.ctrlKey;

/** The family a CSS variable names, for drawing on a canvas (which cannot read the variable). */
const cssFont = (v: string, fallback: string) => (typeof window === "undefined" ? fallback : getComputedStyle(document.documentElement).getPropertyValue(v).trim() || fallback);

/** The ruler: marks and timecodes, drawn once for each zoom (never per frame). */
function Ruler({ width, pps, fps }: { width: number; pps: number; fps: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1, 16384 / Math.max(1, width));
    c.width = Math.max(1, Math.round(width * dpr));
    c.height = Math.round(ROW.ruler * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, ROW.ruler);
    const { major, minor, frames } = rulerSteps(pps, fps);
    const px = (x: number) => Math.round(x * dpr) / dpr + 0.5 / dpr;
    g.lineWidth = 1 / dpr;
    g.strokeStyle = "rgba(255,255,255,0.10)";
    g.beginPath();
    const n = Math.ceil(width / pps / minor);
    for (let i = 0; i <= n; i++) {
      const t = i * minor;
      if (Math.abs(t / major - Math.round(t / major)) < 1e-6) continue;
      const x = px(t * pps);
      g.moveTo(x, ROW.ruler - 4);
      g.lineTo(x, ROW.ruler);
    }
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.22)";
    g.fillStyle = T.text3;
    g.font = `10.5px ${cssFont("--font-geist-mono", "ui-monospace, monospace")}`;
    g.textBaseline = "middle";
    g.beginPath();
    for (let i = 0; i * major * pps <= width; i++) {
      const t = i * major;
      const x = px(t * pps);
      g.moveTo(x, ROW.ruler - 8);
      g.lineTo(x, ROW.ruler);
      const tc = timecode(t, fps);
      g.fillText(frames ? tc.slice(3) : tc.slice(3, 8), x + 5, ROW.ruler / 2 - 2);
    }
    g.stroke();
  }, [width, pps, fps]);
  return <canvas ref={ref} className="pointer-events-none absolute left-0 top-0" style={{ width, height: ROW.ruler }} aria-hidden="true" />;
}

/** An item's keyframes, as diamonds along its block (click one to go to it). */
function Diamonds({ project, item, keys, start, pps, onSeek, height }: { project: EditProject; item: ItemRef; keys: readonly Keyframe[]; start: number; pps: number; onSeek: (t: number) => void; height: number }) {
  return (
    <>
      {keys.map((k) => {
        const at = keyOnTimeline(project, item, k.t);
        if (at === null) return null;
        return (
          <Tip key={k.t} text={`Keyframe at ${formatTime(at)}`}>
            <button
              type="button"
              aria-label={`Keyframe at ${formatTime(at)}`}
              data-key-at={at.toFixed(3)}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSeek(at);
              }}
              className="absolute z-10 size-[9px] -translate-x-1/2 rotate-45 rounded-[2px] bg-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.75)] transition-transform hover:scale-125 hover:bg-[var(--ed-accent-hi)]"
              style={{ left: Math.round((at - start) * pps), top: height - 10 }}
            />
          </Tip>
        );
      })}
    </>
  );
}

/** One clip's pictures, drawn across its block from its in point to its out point. */
function ClipStrip({ clip, width, pps, thumbs }: { clip: Pick<Clip, "in" | "out" | "speed" | "hold" | "reverse" | "ramp">; width: number; pps: number; thumbs: ClipPictures }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    // never wider than a canvas may be: a long clip zoomed in is drawn at a lower pixel ratio
    const dpr = Math.min(2, window.devicePixelRatio || 1, 8192 / Math.max(1, width));
    c.width = Math.max(1, Math.round(width * dpr));
    c.height = Math.max(1, Math.round(ROW.video * dpr));
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = T.video;
    g.fillRect(0, 0, width, ROW.video);
    if (!thumbs) return;
    if (thumbs === "failed") {
      // say so, not a blank block
      g.fillStyle = "#20232b";
      for (let x = -ROW.video; x < width; x += 14) {
        g.beginPath();
        g.moveTo(x, ROW.video);
        g.lineTo(x + ROW.video, 0);
        g.lineTo(x + ROW.video + 5, 0);
        g.lineTo(x + 5, ROW.video);
        g.fill();
      }
      g.fillStyle = "rgba(255,255,255,0.6)";
      g.font = `11px ${cssFont("--font-geist-sans", "system-ui, sans-serif")}`;
      g.fillText("Pictures unavailable (the clip still plays)", 10, 40);
      return;
    }
    const tw = (thumbs.tileW / thumbs.tileH) * ROW.video;
    for (let x = 0; x < width; x += tw) {
      // the picture the clip shows there: backwards for a reversed clip, the one picture for a freeze frame
      const i = tileAt(thumbs.times, clipSrc(clip, x / pps));
      g.drawImage(thumbs.sheet, i * thumbs.tileW, 0, thumbs.tileW, thumbs.tileH, Math.round(x), 0, Math.ceil(tw), ROW.video);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the clip's timing, field by field (the clip object is new on every edit)
  }, [clip.in, clip.out, clip.speed, clip.hold, clip.reverse, clip.ramp, width, pps, thumbs]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-y-0" style={{ width, height: ROW.video }} aria-hidden="true" />;
}

/** The song's waveform over the length of the edit, shaped by its volume and fades, with the volume line on top. */
function Waveform({ width, pps, offset, peaks, curve }: { width: number; pps: number; offset: number; peaks: Peaks | null; curve: { t: number; v: number }[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const h = ROW.music;
    const dpr = Math.min(2, window.devicePixelRatio || 1, 8192 / Math.max(1, width));
    c.width = Math.max(1, Math.round(width * dpr));
    c.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, h);
    const mid = h / 2 + 6;
    if (peaks) {
      g.fillStyle = "rgba(52, 211, 153, 0.62)";
      const per = peaks.perSecond;
      for (let x = 0; x < width; x += 2) {
        const t0 = x / pps, t1 = (x + 2) / pps;
        const a = Math.floor((offset + t0) * per), b = Math.max(a + 1, Math.floor((offset + t1) * per));
        let m = 0;
        for (let i = a; i < b && i < peaks.data.length; i++) if (peaks.data[i] > m) m = peaks.data[i];
        // loudness as editors draw it: on a decibel scale (−48 dB to 0 dB), so a quiet song still shows its shape
        const db = m > 0 ? Math.max(0, Math.min(1, (20 * Math.log10(m) + 48) / 48)) : 0;
        const v = db * gainAt(curve, t0) * (h / 2 - 9);
        if (v > 0.4) g.fillRect(x, mid - v, 1.25, v * 2);
      }
    }
    // the volume, as a line: flat at its level, ramps where it fades
    g.strokeStyle = "rgba(236, 253, 245, 0.7)";
    g.lineWidth = 1;
    g.beginPath();
    curve.forEach((p, i) => {
      const x = p.t * pps, y = 6 + (1 - p.v) * (h - 12);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.stroke();
  }, [width, pps, offset, peaks, curve]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0" style={{ width, height: ROW.music }} aria-hidden="true" />;
}

/**
 * The playhead: the only part of the timeline that redraws as time passes. With `head`, its handle on
 * the ruler. Its head and its line can be taken hold of and dragged (a hand over them, a closed hand
 * while dragging); the hold zone is wider than the line, so it is easy to catch.
 */
function Playhead({ clock, pps, head, onGrab }: { clock: Clock; pps: number; head?: boolean; onGrab: (e: ReactPointerEvent) => void }) {
  const time = useClock(clock);
  return (
    <div className="group/ph pointer-events-none absolute left-0 top-0 z-30 h-full w-0 will-change-transform" style={{ transform: `translateX(${Math.round(time * pps)}px)` }} data-playhead={head ? undefined : true}>
      <span className="absolute inset-y-0 left-0 w-[1.5px] bg-white shadow-[0_0_0_0.5px_rgba(0,0,0,0.4)] transition-[width] group-hover/ph:w-[2px]" aria-hidden="true" />
      <span className="pointer-events-auto absolute inset-y-0 -left-[3.5px] w-2 cursor-grab active:cursor-grabbing" onPointerDown={onGrab} data-playhead-line />
      {head ? (
        <span
          className="pointer-events-auto absolute -left-[5.25px] bottom-0 h-[14px] w-3 cursor-grab rounded-[3px] rounded-b-[6px] bg-white shadow-[0_1px_4px_rgba(0,0,0,0.6)] transition-transform after:absolute after:-inset-x-1.5 after:-inset-y-1 after:content-[''] hover:scale-110 active:cursor-grabbing"
          onPointerDown={onGrab}
          aria-hidden="true"
          data-playhead-head
        />
      ) : null}
    </div>
  );
}

/** What has been done to a clip, as small icons with a word. */
function badges(c: Clip): { icon: Icon; text: string }[] {
  const out: { icon: Icon; text: string }[] = [];
  if (c.hold > 0) out.push({ icon: SnowflakeIcon, text: "Freeze" });
  if (c.reverse) out.push({ icon: RewindIcon, text: "Reverse" });
  if (c.ramp !== "none") out.push({ icon: LightningIcon, text: "Ramp" });
  if (c.cropL || c.cropR || c.cropT || c.cropB) out.push({ icon: CropIcon, text: "Crop" });
  if (c.speed !== 1) out.push({ icon: GaugeIcon, text: `${c.speed.toFixed(2).replace(/0$/, "")}×` });
  if (c.look !== "none") out.push({ icon: PaletteIcon, text: LOOK_NAME[c.look] });
  if (c.brightness || c.contrast || c.saturation) out.push({ icon: SlidersHorizontalIcon, text: "Adjust" });
  if (hasEffects(c)) out.push({ icon: SparkleIcon, text: "Effects" });
  if (c.fit === "cover") out.push({ icon: CornersOutIcon, text: "Fill" });
  return out;
}

export function Timeline({ project, clock, playing, selected, pps, thumbs, peaks, onSeek, onSelect, onTrim, onHold, onMove, onSpanTimes, snapping, onMarker, onAddMusic, onCut, onZoom, onMenu }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  /** Where a drag has stopped at an edge: a line is drawn there. */
  const [guide, setGuide] = useState<number | null>(null);
  const tracks = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const heads = useRef<HTMLDivElement>(null);
  const fps = timelineFps(project);
  const total = totalLength(project);
  const span = Math.max(total, 8) + 2;
  const width = Math.ceil(span * pps);
  const isSel = (s: Selection) => selected.some((x) => sameSel(x, s));
  // x within the track, from the event itself (the track is the nearest [data-track] around it)
  const xOf = (e: { clientX: number; currentTarget: EventTarget }) => e.clientX - ((e.currentTarget as HTMLElement).closest("[data-track]")?.getBoundingClientRect().left ?? 0);
  const timeOf = (e: { clientX: number; currentTarget: EventTarget }) => Math.max(0, Math.min(total, snap(xOf(e) / pps, fps)));

  // ⌘ or Ctrl and the wheel zooms (a listener of our own: React's wheel listener cannot stop the page zooming)
  const zoom = useRef(onZoom);
  useEffect(() => {
    zoom.current = onZoom;
  });
  useEffect(() => {
    const el = tracks.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom.current(Math.exp(-e.deltaY * 0.004));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // while playing, the view follows the playhead a page at a time
  useEffect(() => {
    if (!playing) return;
    return clock.subscribe(() => {
      const el = tracks.current;
      if (!el) return;
      const x = clock.get() * pps;
      if (x > el.scrollLeft + el.clientWidth - 24 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 24);
    });
  }, [playing, clock, pps]);

  // the clips as they are drawn: a trim in progress changes one clip's length
  const shown = project.clips.map((c) => (drag?.kind === "trim" && drag.id === c.id ? (c.hold > 0 ? { ...c, hold: drag.hold } : { ...c, in: drag.a, out: drag.b }) : c));
  const starts = clipStarts({ clips: shown });
  const seams = clipSeams({ clips: shown });

  // what a dragged thing may stop at: the edges of clips (where they start, end and meet), of titles,
  // overlays and sounds, the markers, the start; and the playhead
  const edges = useMemo(() => {
    const out: number[] = [0];
    const st = clipStarts(project);
    project.clips.forEach((c, i) => out.push(st[i], st[i] + clipDuration(c)));
    for (const sm of clipSeams(project)) out.push(sm.from, sm.to);
    for (const x of [...project.titles, ...project.overlays, ...project.sounds]) out.push(x.start, x.end);
    out.push(...project.markers);
    return out;
  }, [project]);
  /** The edge within reach of `t`, or null: none near, snapping off, or Alt held. `own`: edges that are the dragged thing's own. */
  const near = (e: { altKey: boolean }, t: number, own: readonly number[] = [], playhead = true): number | null => {
    if (!snapping || e.altKey) return null;
    let best: number | null = null;
    let reach = SNAP_PX / pps;
    for (const x of playhead ? [...edges, clock.get()] : edges) {
      if (own.some((o) => Math.abs(o - x) < 1e-6)) continue;
      const d = Math.abs(x - t);
      if (d < reach) {
        reach = d;
        best = x;
      }
    }
    return best;
  };

  const capture = (e: ReactPointerEvent, d: Drag) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag(d);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!drag) return;
    if (drag.kind === "seek") {
      const t = snap((xOf(e) - drag.dx) / pps, fps);
      const at = near(e, t, [], false);
      setGuide(at);
      onSeek(Math.max(0, Math.min(total, at ?? t)));
    } else if (drag.kind === "move") setDrag({ ...drag, dx: xOf(e) - drag.x0 });
    else if (drag.kind === "trim") {
      const i = project.clips.findIndex((x) => x.id === drag.id);
      const c = project.clips[i];
      const info = c && project.media[c.media];
      if (!c || !info || info.kind !== "video") return;
      const dt = (xOf(e) - drag.x0) / pps;
      // the right edge of a block is where the clip ends on the timeline: it may stop at an edge near it
      const begin = clipStarts(project)[i];
      const end = drag.edge === "out" ? near(e, begin + clipDuration(c) + dt, [begin + clipDuration(c)]) : null;
      setGuide(end);
      const grow = end !== null ? end - begin - clipDuration(c) : drag.edge === "out" ? dt : -dt;
      if (c.hold > 0) {
        // a freeze frame: either edge makes it longer or shorter
        setDrag({ ...drag, hold: Math.max(EDIT_LIMITS.minClip, Math.min(EDIT_LIMITS.holdMax, snap(c.hold + grow, fps))) });
        return;
      }
      // a drag is in timeline seconds; the recording moves `speed` times as far
      const d = grow * c.speed;
      const min = EDIT_LIMITS.minClip * c.speed;
      // a reversed clip begins at its out point: its left edge is the end of its slice of the recording
      const tail = (drag.edge === "out") !== c.reverse;
      if (tail) setDrag({ ...drag, b: Math.min(info.duration, Math.max(c.in + min, snap(c.out + d, info.fps))) });
      else setDrag({ ...drag, a: Math.max(0, Math.min(c.out - min, snap(c.in - d, info.fps))) });
    } else if (drag.kind === "span") {
      const list = drag.item === "title" ? project.titles : drag.item === "overlay" ? project.overlays : project.sounds;
      const t = list.find((x) => x.id === drag.id);
      if (!t) return;
      const d = snap((xOf(e) - drag.x0) / pps, fps);
      const len = t.end - t.start;
      const own = [t.start, t.end];
      if (drag.mode === "move") {
        // whichever end comes nearer an edge stops at it
        let s0 = t.start + d;
        const a = near(e, s0, own), b = near(e, s0 + len, own);
        const at = a !== null && (b === null || Math.abs(a - s0) <= Math.abs(b - s0 - len)) ? a : b;
        if (at !== null) s0 = at === a ? at : at - len;
        setGuide(at);
        const s = Math.max(0, Math.min(EDIT_LIMITS.totalSeconds - len, s0));
        setDrag({ ...drag, s, e: s + len });
      } else if (drag.mode === "start") {
        const at = near(e, t.start + d, own);
        setGuide(at);
        setDrag({ ...drag, s: Math.max(0, Math.min(t.end - EDIT_LIMITS.minClip, at ?? t.start + d)) });
      } else {
        const at = near(e, t.end + d, own);
        setGuide(at);
        setDrag({ ...drag, e: Math.max(t.start + EDIT_LIMITS.minClip, at ?? t.end + d) });
      }
    }
  };

  const onPointerUp = () => {
    const d = drag;
    setDrag(null);
    setGuide(null);
    if (!d) return;
    if (d.kind === "trim") {
      if ((project.clips.find((c) => c.id === d.id)?.hold ?? 0) > 0) onHold(d.id, d.hold);
      else onTrim(d.id, d.a, d.b);
    }
    else if (d.kind === "span") onSpanTimes(d.item, d.id, d.s, d.e);
    else if (d.kind === "move" && Math.abs(d.dx) > 3) {
      const i = project.clips.findIndex((c) => c.id === d.id);
      if (i < 0) return;
      const centre = starts[i] + clipDuration(project.clips[i]) / 2 + d.dx / pps;
      let to = 0;
      project.clips.forEach((c, j) => {
        if (j !== i && starts[j] + clipDuration(c) / 2 < centre) to++;
      });
      onMove(d.id, to);
    }
  };

  /** A right-click: select it (unless it is already in the selection); the event goes on up to the page's context menu. */
  const menu = (s: NonNullable<Selection>) => () => {
    if (!isSel(s)) onSelect(s, false);
    onMenu(s);
  };

  const moved = <U extends { id: number; start: number; end: number }>(item: SpanItem, x: U): U => (drag?.kind === "span" && drag.item === item && drag.id === x.id ? { ...x, start: drag.s, end: drag.e } : x);
  const soundsShown = project.sounds.map((x) => moved("sound", x));
  const sRows = titleRows(soundsShown);
  // the sounds' row is there only when there is a sound
  const soundLanes = soundsShown.length ? Math.max(1, ...sRows.map((r) => r + 1)) : 0;
  const titlesShown = project.titles.map((t) => moved("title", t));
  const overlaysShown = project.overlays.map((o) => moved("overlay", o));
  const tRows = titleRows(titlesShown);
  const oRows = titleRows(overlaysShown);
  const titleLanes = Math.max(1, ...tRows.map((r) => r + 1));
  const overlayLanes = Math.max(1, ...oRows.map((r) => r + 1));
  const music = project.music;
  const musicInfo = music ? project.media[music.media] : null;
  const curve = useMemo(() => (music ? musicGain(music, total) : []), [music, total]);

  const top = { titles: ROW.gap } as { titles: number; overlays: number; video: number; music: number; sounds: number };
  top.overlays = top.titles + titleLanes * ROW.title + ROW.gap;
  top.video = top.overlays + overlayLanes * ROW.overlay + ROW.gap;
  top.music = top.video + ROW.video + ROW.gap;
  top.sounds = top.music + ROW.music + ROW.gap;
  const height = top.sounds + (soundLanes ? soundLanes * ROW.sound + ROW.gap : 0) + 6;

  // the two scrolling parts follow the tracks: the ruler sideways, the names up and down
  const onScroll = () => {
    const t = tracks.current;
    if (!t) return;
    if (ruler.current) ruler.current.scrollLeft = t.scrollLeft;
    if (heads.current) heads.current.scrollTop = t.scrollTop;
  };

  /** A title's or an overlay's block: select (or add to the selection), drag to move, drag its edges. */
  const spanBlock = (item: SpanItem, x: { id: number; start: number; end: number; keys?: Keyframe[] }, orig: { start: number; end: number }, row: number, label: string, I: Icon, color: string) => {
    const s = { kind: item, id: x.id } as const;
    const sel = isSel(s);
    const h = ROW.title - 6;
    return (
      <div
        key={`${item}-${x.id}`}
        role="button"
        tabIndex={0}
        aria-pressed={sel}
        aria-label={label}
        data-title={item === "title" ? x.id : undefined}
        data-overlay={item === "overlay" ? x.id : undefined}
        data-sound={item === "sound" ? x.id : undefined}
        className={cx("group absolute flex cursor-grab items-center gap-1.5 overflow-visible rounded-[7px] px-2 text-[11.5px] font-medium text-white transition-[filter] hover:brightness-110", sel ? "z-10 shadow-[0_0_0_2px_var(--ed-accent),0_4px_14px_-4px_rgba(0,0,0,0.7)]" : "shadow-[inset_0_0_0_1px_rgba(255,255,255,0.10)]")}
        style={{ left: Math.round(x.start * pps), top: row * ROW.title + 3, height: h, width: Math.max(12, Math.round((x.end - x.start) * pps)), background: `color-mix(in srgb, ${color} ${sel ? 52 : 34}%, #121216)` }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (additive(e)) {
            e.stopPropagation();
            onSelect(s, true);
            return;
          }
          onSelect(s, false);
          capture(e, { kind: "span", item, id: x.id, mode: "move", x0: xOf(e), s: orig.start, e: orig.end });
        }}
        onContextMenu={menu(s)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(s, false)}
      >
        <I size={12} weight="bold" className="pointer-events-none shrink-0" style={{ color }} aria-hidden="true" />
        <span className="pointer-events-none truncate">{label}</span>
        {item !== "sound" && x.keys ? <Diamonds project={project} item={{ kind: item, id: x.id }} keys={x.keys} start={x.start} pps={pps} onSeek={onSeek} height={h} /> : null}
        {sel
          ? (["start", "end"] as const).map((mode) => (
              <span
                key={mode}
                aria-hidden="true"
                className={cx("absolute inset-y-[3px] w-[5px] cursor-ew-resize rounded-full bg-white/90", mode === "start" ? "left-[3px]" : "right-[3px]")}
                onPointerDown={(e) => capture(e, { kind: "span", item, id: x.id, mode, x0: xOf(e), s: orig.start, e: orig.end })}
              />
            ))
          : null}
      </div>
    );
  };

  const lanes: { key: string; y: number; h: number; name: string; icon: Icon; color: string; note?: string }[] = [
    { key: "text", y: top.titles, h: titleLanes * ROW.title, name: "Text", icon: TextTIcon, color: T.title },
    { key: "overlay", y: top.overlays, h: overlayLanes * ROW.overlay, name: "Overlay", icon: ImageSquareIcon, color: T.overlay },
    { key: "video", y: top.video, h: ROW.video, name: "Video", icon: FilmStripIcon, color: T.text2, note: project.clips.length ? String(project.clips.length) : undefined },
    { key: "music", y: top.music, h: ROW.music, name: "Music", icon: MusicNotesIcon, color: T.music, note: music ? `${Math.round(music.volume * 100)}%` : undefined },
    ...(soundLanes ? [{ key: "sound", y: top.sounds, h: soundLanes * ROW.sound, name: "Sound", icon: WaveformIcon, color: T.info, note: String(soundsShown.length) }] : []),
  ];
  const clearAndSeek = (e: ReactPointerEvent) => e.target === e.currentTarget && (onSelect(null, false), capture(e, { kind: "seek", dx: 0 }), onSeek(timeOf(e)));
  /** The playhead taken hold of (its head, or its line): it follows the pointer from there, without a jump. */
  const grabPlayhead = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    capture(e, { kind: "seek", dx: xOf(e) - clock.get() * pps });
  };
  const seeking = drag?.kind === "seek";

  return (
    // while the playhead is held, the hand is closed wherever the pointer goes
    <div className={cx("group/tl grid min-h-0 flex-1 grid-cols-[auto_1fr] grid-rows-[auto_1fr] overflow-hidden", seeking && "cursor-grabbing **:cursor-grabbing!")} data-timeline data-seeking={seeking || undefined}>
      {/* the corner over the names */}
      <div style={{ width: HEADER_W, height: ROW.ruler }} />

      {/* the ruler: click or drag to move the playhead */}
      <div ref={ruler} className="relative overflow-hidden" style={{ height: ROW.ruler }}>
        <div data-track className="relative cursor-pointer select-none" style={{ width, height: ROW.ruler }} onPointerDown={(e) => (capture(e, { kind: "seek", dx: 0 }), onSeek(timeOf(e)))} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} data-ruler>
          <Ruler width={width} pps={pps} fps={fps} />
          {/* the user's markers: click to go there, double-click to take one away */}
          {project.markers.map((m) => (
            <Tip key={m} text={`Marker at ${formatTime(m)} · double-click to remove`}>
              <button
                type="button"
                aria-label={`Marker at ${formatTime(m)}`}
                data-marker={m.toFixed(3)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onSeek(m)}
                onDoubleClick={() => onMarker(m)}
                // at the top of the ruler, clear of the playhead's head at its bottom: a click on a marker brings the
                // playhead to it, and the head then covered a flag at the bottom, so it could not be double-clicked
                className="absolute top-0 z-10 grid h-[14px] w-[13px] -translate-x-[1px] place-items-start text-[var(--ed-warn)] transition-transform hover:scale-125"
                style={{ left: Math.round(m * pps) }}
              >
                <FlagIcon size={13} weight="fill" aria-hidden="true" />
              </button>
            </Tip>
          ))}
          <Playhead clock={clock} pps={pps} head onGrab={grabPlayhead} />
        </div>
      </div>

      {/* the tracks' names */}
      <div ref={heads} className="relative min-h-0 overflow-hidden" style={{ width: HEADER_W }}>
        <div className="relative" style={{ height }}>
          {lanes.map((l) => (
            <div key={l.key} className="absolute inset-x-0 flex items-center gap-2 pl-4 pr-3" style={{ top: l.y, height: l.h }} data-lane-head={l.key}>
              <l.icon size={14} weight="bold" className="shrink-0" style={{ color: l.color }} aria-hidden="true" />
              <span className="text-[12px] font-medium text-[var(--ed-text-2)]">{l.name}</span>
              {l.note ? <span className={cx(mono, "ml-auto text-[10.5px] text-[var(--ed-text-3)]")}>{l.note}</span> : null}
            </div>
          ))}
        </div>
      </div>

      {/* the tracks */}
      <div ref={tracks} className="relative min-h-0 min-w-0 overflow-auto overscroll-contain [scrollbar-color:rgba(255,255,255,0.14)_transparent] [scrollbar-width:thin]" onScroll={onScroll}>
        <div data-track className="relative select-none" style={{ width, height }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          {/* lanes: clicking an empty part of one clears the selection and moves the playhead */}
          {lanes.map((l) => (
            <div key={l.key} className="absolute inset-x-0 rounded-[8px] bg-white/[0.018]" style={{ top: l.y, height: l.h }} onPointerDown={clearAndSeek} />
          ))}

          {/* titles and overlays, packed into rows so that none hide another */}
          <div className="pointer-events-none absolute inset-x-0 [&>*]:pointer-events-auto" style={{ top: top.titles, height: titleLanes * ROW.title }}>
            {titlesShown.map((t, i) => spanBlock("title", t, project.titles[i], tRows[i], t.text || "(empty)", TextTIcon, T.title))}
          </div>
          <div className="pointer-events-none absolute inset-x-0 [&>*]:pointer-events-auto" style={{ top: top.overlays, height: overlayLanes * ROW.overlay }}>
            {overlaysShown.map((o, i) =>
              spanBlock(
                "overlay",
                o,
                project.overlays[i],
                oRows[i],
                o.kind === "sticker" ? `${o.sticker ? STICKER_DEFS[o.sticker].name : ""} sticker` : (o.media && project.media[o.media]?.name) || (o.kind === "video" ? "Video" : "Picture"),
                o.kind === "sticker" ? StickerIcon : o.kind === "video" ? PictureInPictureIcon : ImageSquareIcon,
                T.overlay,
              ),
            )}
          </div>

          {/* clips */}
          <div className="absolute inset-x-0" style={{ top: top.video, height: ROW.video }} onPointerDown={clearAndSeek}>
            {shown.length === 0 ? (
              <div className="pointer-events-none absolute inset-y-0 left-0 flex w-[min(100%,560px)] items-center gap-2 rounded-[8px] border border-dashed border-[var(--ed-line-3)] px-4 text-[12px] text-[var(--ed-text-3)]">
                <FilmStripIcon size={16} aria-hidden="true" />
                Your clips appear here. Record a turntable video in the studio, then choose &ldquo;Edit video…&rdquo;.
              </div>
            ) : null}
            {shown.map((c, i) => {
              const s = { kind: "clip", id: c.id } as const;
              const sel = isSel(s);
              const moving = drag?.kind === "move" && drag.id === c.id;
              const dur = clipDuration(c);
              // drawn from the seam before it to the seam after it (each halfway through a transition)
              const full = Math.max(4, dur * pps);
              // on whole pixels, so its words and icons are drawn sharp
              const x0 = Math.round(seams[i].from * pps) + 1;
              const w = Math.max(4, Math.round(seams[i].to * pps) - 1 - x0);
              const info = project.media[c.media];
              const tags = badges(c);
              return (
                <div
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={sel}
                  aria-label={`Clip ${i + 1}${c.hold > 0 ? " (freeze frame)" : ""}: ${info?.name ?? ""}, ${formatTime(dur)}`}
                  data-hold={c.hold > 0 || undefined}
                  data-clip={c.id}
                  // selected, it sits above the cut markers beside it (z-20), so its trim handles can be taken hold of anywhere along them:
                  // a marker used to cover the middle of the handle next to it
                  className={cx("group absolute top-0 cursor-grab rounded-[8px] transition-[filter] hover:brightness-110", sel && "z-[25]", moving && "z-20 cursor-grabbing opacity-85 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.9)]")}
                  style={{ left: x0, width: w, height: ROW.video, transform: moving ? `translateX(${drag.dx}px)` : undefined }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    if (additive(e)) {
                      e.stopPropagation();
                      onSelect(s, true);
                      return;
                    }
                    onSelect(s, false);
                    capture(e, { kind: "move", id: c.id, x0: xOf(e), dx: 0 });
                  }}
                  onContextMenu={menu(s)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(s, false)}
                >
                  <div className="absolute inset-0 overflow-hidden rounded-[8px]">
                    <div className="absolute inset-y-0" style={{ left: Math.round(starts[i] * pps) - x0, width: full }}>
                      <ClipStrip clip={c} width={full} pps={pps} thumbs={thumbs[c.media]} />
                    </div>
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-7 bg-gradient-to-b from-black/70 to-transparent" />
                    <div className="pointer-events-none absolute inset-x-2 top-1.5 flex items-center gap-2 text-[11px]">
                      <span className="truncate font-medium text-white drop-shadow">{info?.name}</span>
                      <span className={cx(mono, "ml-auto shrink-0 text-[10.5px] text-white/75")}>{formatTime(dur)}</span>
                    </div>
                    <div className="pointer-events-none absolute bottom-1.5 left-2 flex max-w-[calc(100%-16px)] gap-1 overflow-hidden">
                      {tags.map((t) => (
                        <span key={t.text} className="inline-flex shrink-0 items-center gap-1 rounded-[5px] bg-black/65 px-1.5 text-[10px] font-medium leading-4 text-white/90 backdrop-blur-sm">
                          <t.icon size={10} weight="bold" aria-hidden="true" />
                          {t.text}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className={cx("pointer-events-none absolute inset-0 rounded-[8px]", sel ? "shadow-[inset_0_0_0_2px_var(--ed-accent)]" : "shadow-[inset_0_0_0_1px_rgba(255,255,255,0.10)]")} />
                  <Diamonds project={{ ...project, clips: shown }} item={s} keys={c.keys} start={seams[i].from} pps={pps} onSeek={onSeek} height={ROW.video} />
                  {sel
                    ? (["in", "out"] as const).map((edge) => (
                        <span
                          key={edge}
                          role="slider"
                          aria-label={edge === "in" ? "Trim the start" : "Trim the end"}
                          aria-valuenow={edge === "in" ? c.in : c.out}
                          data-trim={edge}
                          className={cx("absolute top-0 grid h-full cursor-ew-resize place-items-center bg-[var(--ed-accent)]", edge === "in" ? "left-0 rounded-l-[8px]" : "right-0 rounded-r-[8px]")}
                          style={{ width: HANDLE }}
                          onPointerDown={(e) => {
                            const orig = project.clips.find((x) => x.id === c.id)!;
                            capture(e, { kind: "trim", id: c.id, edge, x0: xOf(e), a: orig.in, b: orig.out, hold: orig.hold });
                          }}
                        >
                          <span className="h-5 w-[2px] rounded-full bg-white/80" />
                        </span>
                      ))
                    : null}
                </div>
              );
            })}
            {/* a marker on every cut: its transition, or a place to add one */}
            {shown.map((c, i) => {
              if (i === 0 || drag?.kind === "move") return null;
              const len = transitionInto({ clips: shown }, i);
              return (
                <Tip key={`cut-${c.id}`} text={c.transition ? "Change this transition" : "Add a transition here"}>
                  <button
                    type="button"
                    data-cut={c.id}
                    aria-label={c.transition ? `Transition before clip ${i + 1}: ${c.transition.kind}` : `Add a transition before clip ${i + 1}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onCut(c.id)}
                    className={cx(
                      "absolute z-20 grid size-6 -translate-x-1/2 place-items-center rounded-full transition-[transform,opacity,background-color] duration-150 hover:scale-110",
                      c.transition ? "bg-[var(--ed-accent)] text-[var(--ed-on-accent)] shadow-[0_2px_8px_rgba(0,0,0,0.7)]" : "bg-[#1d1d22] text-white/80 opacity-0 shadow-[0_0_0_1px_rgba(255,255,255,0.15),0_2px_8px_rgba(0,0,0,0.7)] focus-visible:opacity-100 group-hover/tl:opacity-100",
                    )}
                    style={{ left: Math.round((starts[i] + len / 2) * pps), top: (ROW.video - 24) / 2 }}
                  >
                    {c.transition ? <IntersectIcon size={12} weight="bold" aria-hidden="true" /> : <PlusIcon size={12} weight="bold" aria-hidden="true" />}
                  </button>
                </Tip>
              );
            })}
          </div>

          {/* music: it runs the length of the edit */}
          <div className="absolute inset-x-0" style={{ top: top.music, height: ROW.music }} onPointerDown={clearAndSeek}>
            {music && musicInfo ? (
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isSel({ kind: "music" })}
                aria-label={`Music: ${musicInfo.name}`}
                data-music
                className="absolute top-0 cursor-pointer overflow-hidden rounded-[8px] transition-[filter] hover:brightness-110"
                style={{ left: 0, width: Math.max(40, Math.round(total * pps)), height: ROW.music, background: "color-mix(in srgb, var(--ed-music) 20%, #0e1411)" }}
                onPointerDown={(e) => e.button === 0 && (e.stopPropagation(), onSelect({ kind: "music" }, additive(e)))}
                onContextMenu={menu({ kind: "music" })}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect({ kind: "music" }, false)}
              >
                <Waveform width={Math.max(40, total * pps)} pps={pps} offset={music.offset} peaks={peaks} curve={curve} />
                <span className="pointer-events-none absolute left-2 top-1.5 flex max-w-[calc(100%-16px)] items-center gap-1.5 truncate text-[11px] font-medium text-white/90">
                  <MusicNotesIcon size={12} weight="bold" aria-hidden="true" />
                  {musicInfo.name}
                </span>
                <span className={cx("pointer-events-none absolute inset-0 rounded-[8px]", isSel({ kind: "music" }) ? "shadow-[inset_0_0_0_2px_var(--ed-accent)]" : "shadow-[inset_0_0_0_1px_rgba(52,211,153,0.22)]")} />
              </div>
            ) : (
              <button type="button" onClick={onAddMusic} className="absolute inset-y-0 left-0 inline-flex items-center gap-2 rounded-[8px] border border-dashed border-[color-mix(in_srgb,var(--ed-music)_45%,transparent)] px-4 text-[12px] font-medium text-[#6ee7b7] transition-colors hover:bg-[color-mix(in_srgb,var(--ed-music)_10%,transparent)]">
                <PlusIcon size={14} weight="bold" aria-hidden="true" />
                Add music
              </button>
            )}
          </div>

          {/* other sounds: a voice-over, another song. They are packed into rows like titles */}
          {soundLanes ? (
            <div className="pointer-events-none absolute inset-x-0 [&>*]:pointer-events-auto" style={{ top: top.sounds, height: soundLanes * ROW.sound }}>
              {soundsShown.map((x, i) => spanBlock("sound", x, project.sounds[i], sRows[i], `${project.media[x.media]?.name ?? "Sound"} · ${Math.round(x.volume * 100)}%`, x.kind === "voice" ? MicrophoneIcon : WaveformIcon, T.info))}
            </div>
          ) : null}

          {/* the markers, as faint lines down the tracks; and where a drag has stopped at an edge */}
          {project.markers.map((m) => (
            <span key={m} className="pointer-events-none absolute inset-y-0 w-px bg-[color-mix(in_srgb,var(--ed-warn)_35%,transparent)]" style={{ left: Math.round(m * pps) }} aria-hidden="true" />
          ))}
          {guide !== null ? <span className="pointer-events-none absolute inset-y-0 z-20 w-px bg-[var(--ed-accent-hi)] shadow-[0_0_6px_var(--ed-accent)]" style={{ left: Math.round(guide * pps) }} aria-hidden="true" data-snap-guide /> : null}

          <Playhead clock={clock} pps={pps} onGrab={grabPlayhead} />
        </div>
      </div>
    </div>
  );
}
