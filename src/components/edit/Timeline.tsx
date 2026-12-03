"use client";

/**
 * The editor's timeline (PRD-008): labelled tracks (text, overlay, video, music) under a ruler, with
 * the playhead across them. Clips carry pictures from their recordings and small badges for what
 * has been done to them (speed, filter, effects); each cut has a marker that opens its transition;
 * every item shows its keyframes as diamonds (click one to go to it).
 *
 * Click to select; Shift- or ⌘-click to add to the selection (for Copy, Cut and Delete). Drag a clip
 * to move it, drag the edges of the selected clip to trim it, drag a title or an overlay or their
 * edges, click or drag the ruler to move the playhead. A drag shows its result as it goes and
 * becomes one undo step when it is let go.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { clipDuration, clipStarts, EDIT_LIMITS, keyOnTimeline, snap, timelineFps, titleRows, totalLength, transitionInto, type Clip, type EditProject, type ItemRef, type Keyframe } from "@/studio/edit/project";
import { LOOK_NAME } from "@/studio/edit/compose";
import { STICKER_DEFS } from "@/studio/edit/stickers";
import { tileAt, type Thumbs } from "@/studio/edit/media";
import { useClock, type Clock } from "./clock";

export type Selection = { kind: "clip"; id: number } | { kind: "title"; id: number } | { kind: "overlay"; id: number } | { kind: "music" } | null;
/** A recording's pictures, `"failed"` when they could not be made, or absent while they are. */
export type ClipPictures = Thumbs | "failed" | undefined;

export const sameSel = (a: Selection, b: Selection) => !!a && !!b && a.kind === b.kind && (a.kind === "music" || (b.kind !== "music" && a.id === b.id));

export const formatTime = (t: number) => {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
};

type Drag =
  | { kind: "trim"; id: number; edge: "in" | "out"; x0: number; a: number; b: number }
  | { kind: "move"; id: number; x0: number; dx: number }
  | { kind: "span"; item: "title" | "overlay"; id: number; mode: "move" | "start" | "end"; x0: number; s: number; e: number }
  | { kind: "seek" };

interface Props {
  project: EditProject;
  clock: Clock;
  /** Everything selected; the last is the one the properties show. */
  selected: readonly Selection[];
  /** Pixels a second. */
  pps: number;
  thumbs: Record<string, ClipPictures>;
  onSeek: (t: number) => void;
  /** `additive`: Shift or ⌘ was held, so it is added to (or taken from) the selection. */
  onSelect: (s: Selection, additive: boolean) => void;
  onTrim: (id: number, a: number, b: number) => void;
  onMove: (id: number, to: number) => void;
  onSpanTimes: (item: "title" | "overlay", id: number, start: number, end: number) => void;
  onAddMusic: () => void;
  /** A cut's marker was clicked: the clip after the cut. */
  onCut: (id: number) => void;
}

const ROW = { ruler: 24, video: 64, title: 26, overlay: 26, music: 30, gap: 6 } as const;
const HANDLE = 9;
/** The track labels' column, pixels. */
export const HEADER_W = 76;
const additive = (e: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => e.shiftKey || e.metaKey || e.ctrlKey;

/** An item's keyframes, as diamonds along its block (click one to go to it). */
function Diamonds({ project, item, keys, start, pps, onSeek, height }: { project: EditProject; item: ItemRef; keys: readonly Keyframe[]; start: number; pps: number; onSeek: (t: number) => void; height: number }) {
  return (
    <>
      {keys.map((k) => {
        const at = keyOnTimeline(project, item, k.t);
        if (at === null) return null;
        return (
          <button
            key={k.t}
            type="button"
            aria-label={`Keyframe at ${formatTime(at)}`}
            title={`Keyframe at ${formatTime(at)}`}
            data-key-at={at.toFixed(3)}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSeek(at);
            }}
            className="absolute z-10 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border border-black/70 bg-amber-200 hover:bg-white"
            style={{ left: (at - start) * pps, top: height - 9 }}
          />
        );
      })}
    </>
  );
}

/** One clip's pictures, drawn across its block from its in point to its out point. */
function ClipStrip({ clip, width, pps, thumbs }: { clip: Pick<Clip, "in" | "out" | "speed">; width: number; pps: number; thumbs: ClipPictures }) {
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
    g.fillStyle = "#1c1c1f";
    g.fillRect(0, 0, width, ROW.video);
    if (!thumbs) return;
    if (thumbs === "failed") {
      // say so, not a blank block
      g.fillStyle = "#2a2a2e";
      for (let x = -ROW.video; x < width; x += 14) {
        g.beginPath();
        g.moveTo(x, ROW.video);
        g.lineTo(x + ROW.video, 0);
        g.lineTo(x + ROW.video + 5, 0);
        g.lineTo(x + 5, ROW.video);
        g.fill();
      }
      g.fillStyle = "rgba(255,255,255,0.6)";
      g.font = "11px system-ui, sans-serif";
      g.fillText("Pictures unavailable (the clip still plays)", 10, 40);
      return;
    }
    const tw = (thumbs.tileW / thumbs.tileH) * ROW.video;
    for (let x = 0; x < width; x += tw) {
      const i = tileAt(thumbs.times, clip.in + (x / pps) * clip.speed);
      g.drawImage(thumbs.sheet, i * thumbs.tileW, 0, thumbs.tileW, thumbs.tileH, x, 0, tw, ROW.video);
    }
  }, [clip.in, clip.out, clip.speed, width, pps, thumbs]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" style={{ width, height: ROW.video }} aria-hidden="true" />;
}

/** The playhead: the only part of the timeline that redraws as time passes. */
function Playhead({ clock, pps }: { clock: Clock; pps: number }) {
  const time = useClock(clock);
  return (
    <div className="pointer-events-none absolute left-0 top-0 z-30 h-full w-px bg-white will-change-transform" style={{ transform: `translateX(${time * pps}px)` }} data-playhead>
      <span className="absolute -left-[5px] top-0 h-3 w-[11px] rounded-b-sm bg-white" />
    </div>
  );
}

/** What has been done to a clip, as short labels. */
function badges(c: Clip): string[] {
  const out: string[] = [];
  if (c.speed !== 1) out.push(`${c.speed.toFixed(2).replace(/0$/, "")}×`);
  if (c.look !== "none") out.push(LOOK_NAME[c.look]);
  if (c.brightness || c.contrast || c.saturation) out.push("Adjust");
  if (c.vignette || c.blur || c.grain || c.motion !== "none" || c.fadeIn || c.fadeOut) out.push("Effects");
  if (c.fit === "cover") out.push("Fill");
  return out;
}

export function Timeline({ project, clock, selected, pps, thumbs, onSeek, onSelect, onTrim, onMove, onSpanTimes, onAddMusic, onCut }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const fps = timelineFps(project);
  const total = totalLength(project);
  const span = Math.max(total, 8) + 2;
  const width = span * pps;
  const isSel = (s: Selection) => selected.some((x) => sameSel(x, s));
  // x within the track, from the event itself (the track is the nearest [data-track] around it)
  const xOf = (e: { clientX: number; currentTarget: EventTarget }) => e.clientX - ((e.currentTarget as HTMLElement).closest("[data-track]")?.getBoundingClientRect().left ?? 0);
  const timeOf = (e: { clientX: number; currentTarget: EventTarget }) => Math.max(0, Math.min(total, snap(xOf(e) / pps, fps)));

  // the clips as they are drawn: a trim in progress changes one clip's length
  const shown = project.clips.map((c) => (drag?.kind === "trim" && drag.id === c.id ? { ...c, in: drag.a, out: drag.b } : c));
  const starts = clipStarts({ clips: shown });

  const capture = (e: ReactPointerEvent, d: Drag) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag(d);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!drag) return;
    if (drag.kind === "seek") onSeek(timeOf(e));
    else if (drag.kind === "move") setDrag({ ...drag, dx: xOf(e) - drag.x0 });
    else if (drag.kind === "trim") {
      const c = project.clips.find((x) => x.id === drag.id);
      const info = c && project.media[c.media];
      if (!c || !info || info.kind !== "video") return;
      // a drag is in timeline seconds; the recording moves `speed` times as far
      const d = ((xOf(e) - drag.x0) / pps) * c.speed;
      const min = EDIT_LIMITS.minClip * c.speed;
      if (drag.edge === "in") setDrag({ ...drag, a: Math.max(0, Math.min(c.out - min, snap(c.in + d, info.fps))) });
      else setDrag({ ...drag, b: Math.min(info.duration, Math.max(c.in + min, snap(c.out + d, info.fps))) });
    } else if (drag.kind === "span") {
      const list = drag.item === "title" ? project.titles : project.overlays;
      const t = list.find((x) => x.id === drag.id);
      if (!t) return;
      const d = snap((xOf(e) - drag.x0) / pps, fps);
      const len = t.end - t.start;
      if (drag.mode === "move") {
        const s = Math.max(0, Math.min(EDIT_LIMITS.totalSeconds - len, t.start + d));
        setDrag({ ...drag, s, e: s + len });
      } else if (drag.mode === "start") setDrag({ ...drag, s: Math.max(0, Math.min(t.end - EDIT_LIMITS.minClip, t.start + d)) });
      else setDrag({ ...drag, e: Math.max(t.start + EDIT_LIMITS.minClip, t.end + d) });
    }
  };

  const onPointerUp = () => {
    const d = drag;
    setDrag(null);
    if (!d) return;
    if (d.kind === "trim") onTrim(d.id, d.a, d.b);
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

  // ruler marks: about every 80 px, on a round number of seconds
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60].find((s) => s * pps >= 80) ?? 120;
  const marks: number[] = [];
  for (let t = 0; t <= span; t += step) marks.push(t);

  const moved = <T extends { id: number; start: number; end: number }>(item: "title" | "overlay", x: T): T => (drag?.kind === "span" && drag.item === item && drag.id === x.id ? { ...x, start: drag.s, end: drag.e } : x);
  const titlesShown = project.titles.map((t) => moved("title", t));
  const overlaysShown = project.overlays.map((o) => moved("overlay", o));
  const tRows = titleRows(titlesShown);
  const oRows = titleRows(overlaysShown);
  const titleLanes = Math.max(1, ...tRows.map((r) => r + 1));
  const overlayLanes = Math.max(1, ...oRows.map((r) => r + 1));
  const music = project.music;
  const musicInfo = music ? project.media[music.media] : null;

  const top = { titles: ROW.ruler + ROW.gap } as { titles: number; overlays: number; video: number; music: number };
  top.overlays = top.titles + titleLanes * ROW.title + ROW.gap;
  top.video = top.overlays + overlayLanes * ROW.overlay + ROW.gap;
  top.music = top.video + ROW.video + ROW.gap;
  const height = top.music + ROW.music + ROW.gap;
  const head = "flex items-center gap-1.5 px-2 text-[10px] uppercase tracking-[0.12em] text-white/45";

  /** A title's or an overlay's block: select (or add to the selection), drag to move, drag its edges. */
  const spanBlock = (item: "title" | "overlay", x: { id: number; start: number; end: number; keys: Keyframe[] }, orig: { start: number; end: number }, row: number, rowH: number, label: string, tone: string) => {
    const sel = isSel({ kind: item, id: x.id });
    return (
      <div
        key={`${item}-${x.id}`}
        role="button"
        tabIndex={0}
        aria-pressed={sel}
        data-title={item === "title" ? x.id : undefined}
        data-overlay={item === "overlay" ? x.id : undefined}
        className={`absolute flex cursor-grab items-center overflow-visible rounded-md border px-2 text-[11px] ${sel ? `z-10 ${tone} text-white ring-1 ring-white/50` : `${tone} text-white/80 opacity-80`}`}
        style={{ left: x.start * pps, top: row * rowH + 2, height: rowH - 4, width: Math.max(10, (x.end - x.start) * pps) }}
        onPointerDown={(e) => {
          if (additive(e)) {
            e.stopPropagation();
            onSelect({ kind: item, id: x.id }, true);
            return;
          }
          onSelect({ kind: item, id: x.id }, false);
          capture(e, { kind: "span", item, id: x.id, mode: "move", x0: xOf(e), s: orig.start, e: orig.end });
        }}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect({ kind: item, id: x.id }, false)}
      >
        <span className="pointer-events-none truncate">{label}</span>
        <Diamonds project={project} item={{ kind: item, id: x.id }} keys={x.keys} start={x.start} pps={pps} onSeek={onSeek} height={rowH - 4} />
        {sel
          ? (["start", "end"] as const).map((mode) => (
              <span
                key={mode}
                aria-hidden="true"
                className={`absolute top-0 h-full cursor-ew-resize bg-white/80 ${mode === "start" ? "left-0 rounded-l" : "right-0 rounded-r"}`}
                style={{ width: 7 }}
                onPointerDown={(e) => capture(e, { kind: "span", item, id: x.id, mode, x0: xOf(e), s: orig.start, e: orig.end })}
              />
            ))
          : null}
      </div>
    );
  };

  return (
    <div className="flex overflow-hidden rounded-xl border border-white/10 bg-black/40" data-timeline>
      {/* the tracks' names */}
      <div className="relative shrink-0 border-r border-white/10 bg-white/[0.02]" style={{ width: HEADER_W, height }}>
        <div className={`absolute inset-x-0 ${head}`} style={{ top: top.titles, height: titleLanes * ROW.title }}>
          <span aria-hidden="true" className="font-serif text-[13px] normal-case text-white/60">T</span> Text
        </div>
        <div className={`absolute inset-x-0 ${head}`} style={{ top: top.overlays, height: overlayLanes * ROW.overlay }}>
          <span aria-hidden="true" className="text-white/60">✦</span> Overlay
        </div>
        <div className={`absolute inset-x-0 ${head}`} style={{ top: top.video, height: ROW.video }}>
          <span aria-hidden="true" className="text-white/60">▶</span> Video
        </div>
        <div className={`absolute inset-x-0 ${head}`} style={{ top: top.music, height: ROW.music }}>
          <span aria-hidden="true" className="text-white/60">♪</span> Music
        </div>
      </div>

      <div className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
        <div data-track className="relative select-none" style={{ width, height }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          {/* ruler: click or drag to move the playhead */}
          <div className="absolute inset-x-0 top-0 cursor-col-resize border-b border-white/10 bg-white/[0.03]" style={{ height: ROW.ruler }} onPointerDown={(e) => (capture(e, { kind: "seek" }), onSeek(timeOf(e)))} data-ruler>
            {marks.map((t) => (
              <span key={t} className="pointer-events-none absolute top-0 h-full border-l border-white/15 pl-1 font-mono text-[10px] leading-[24px] text-white/45" style={{ left: t * pps }}>
                {formatTime(t)}
              </span>
            ))}
          </div>

          {/* track lanes: clicking an empty part of one clears the selection and moves the playhead */}
          {(
            [
              [top.titles, titleLanes * ROW.title, "bg-white/[0.02]"],
              [top.overlays, overlayLanes * ROW.overlay, "bg-white/[0.025]"],
              [top.music, ROW.music, "bg-white/[0.02]"],
            ] as const
          ).map(([y, h, bg]) => (
            <div key={y} className={`absolute inset-x-0 ${bg}`} style={{ top: y, height: h }} onPointerDown={(e) => e.target === e.currentTarget && (onSelect(null, false), capture(e, { kind: "seek" }), onSeek(timeOf(e)))} />
          ))}
          <div className="pointer-events-none absolute inset-x-0 bg-white/[0.03]" style={{ top: top.video, height: ROW.video }} />

          {/* titles and overlays, packed into rows so that none hide another */}
          <div className="pointer-events-none absolute inset-x-0 [&>*]:pointer-events-auto" style={{ top: top.titles, height: titleLanes * ROW.title }}>
            {titlesShown.map((t, i) => spanBlock("title", t, project.titles[i], tRows[i], ROW.title, t.text || "(empty)", "border-sky-300/60 bg-sky-400/25"))}
          </div>
          <div className="pointer-events-none absolute inset-x-0 [&>*]:pointer-events-auto" style={{ top: top.overlays, height: overlayLanes * ROW.overlay }}>
            {overlaysShown.map((o, i) =>
              spanBlock("overlay", o, project.overlays[i], oRows[i], ROW.overlay, o.kind === "sticker" ? `${o.sticker ? STICKER_DEFS[o.sticker].name : ""} sticker` : (o.media && project.media[o.media]?.name) || "Picture", "border-fuchsia-300/60 bg-fuchsia-400/25"),
            )}
          </div>

          {/* clips */}
          <div className="absolute inset-x-0" style={{ top: top.video, height: ROW.video }} onPointerDown={(e) => e.target === e.currentTarget && (onSelect(null, false), capture(e, { kind: "seek" }), onSeek(timeOf(e)))}>
            {shown.length === 0 ? <p className="pointer-events-none px-3 text-[11px] leading-[64px] text-white/40">No clips yet. Record a turntable video and press &ldquo;Edit video…&rdquo;.</p> : null}
            {shown.map((c, i) => {
              const sel = isSel({ kind: "clip", id: c.id });
              const moving = drag?.kind === "move" && drag.id === c.id;
              const w = Math.max(4, clipDuration(c) * pps);
              const info = project.media[c.media];
              const tags = badges(c);
              return (
                <div
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={sel}
                  aria-label={`Clip ${i + 1}: ${info?.name ?? ""}, ${formatTime(clipDuration(c))}`}
                  data-clip={c.id}
                  className={`absolute top-0 cursor-grab rounded-md border ${sel ? "z-10 border-amber-300 ring-2 ring-amber-300/60" : "border-white/25"} ${moving ? "z-20 cursor-grabbing opacity-80 shadow-xl" : ""}`}
                  style={{ left: starts[i] * pps, width: w, height: ROW.video, transform: moving ? `translateX(${drag.dx}px)` : undefined }}
                  onPointerDown={(e) => {
                    if (additive(e)) {
                      e.stopPropagation();
                      onSelect({ kind: "clip", id: c.id }, true);
                      return;
                    }
                    onSelect({ kind: "clip", id: c.id }, false);
                    capture(e, { kind: "move", id: c.id, x0: xOf(e), dx: 0 });
                  }}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect({ kind: "clip", id: c.id }, false)}
                >
                  <div className="absolute inset-0 overflow-hidden rounded-md">
                    <ClipStrip clip={c} width={w} pps={pps} thumbs={thumbs[c.media]} />
                  </div>
                  <span className="pointer-events-none absolute left-1 top-1 flex max-w-[calc(100%-8px)] gap-1 overflow-hidden">
                    {tags.map((t) => (
                      <span key={t} className="shrink-0 rounded bg-black/65 px-1 text-[9px] leading-[14px] text-amber-100">
                        {t}
                      </span>
                    ))}
                  </span>
                  <span className="pointer-events-none absolute bottom-0.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded bg-black/60 px-1 font-mono text-[10px] text-white/85">{formatTime(clipDuration(c))}</span>
                  <Diamonds project={{ ...project, clips: shown }} item={{ kind: "clip", id: c.id }} keys={c.keys} start={starts[i]} pps={pps} onSeek={onSeek} height={ROW.video} />
                  {sel
                    ? (["in", "out"] as const).map((edge) => (
                        <span
                          key={edge}
                          role="slider"
                          aria-label={edge === "in" ? "Trim the start" : "Trim the end"}
                          aria-valuenow={edge === "in" ? c.in : c.out}
                          data-trim={edge}
                          className={`absolute top-0 h-full cursor-ew-resize bg-amber-300/90 ${edge === "in" ? "left-0 rounded-l" : "right-0 rounded-r"}`}
                          style={{ width: HANDLE }}
                          onPointerDown={(e) => {
                            const orig = project.clips.find((x) => x.id === c.id)!;
                            capture(e, { kind: "trim", id: c.id, edge, x0: xOf(e), a: orig.in, b: orig.out });
                          }}
                        />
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
                <button
                  key={`cut-${c.id}`}
                  type="button"
                  data-cut={c.id}
                  aria-label={c.transition ? `Transition before clip ${i + 1}: ${c.transition.kind}` : `Add a transition before clip ${i + 1}`}
                  title={c.transition ? "Change this transition" : "Add a transition here"}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onCut(c.id)}
                  className={`absolute z-20 grid h-5 w-5 -translate-x-1/2 place-items-center rounded-[5px] border text-[11px] leading-none ${c.transition ? "border-amber-200 bg-amber-300 text-black" : "border-white/40 bg-neutral-900/90 text-white/70 hover:bg-neutral-700"}`}
                  style={{ left: (starts[i] + len / 2) * pps, top: (ROW.video - 20) / 2 }}
                >
                  {c.transition ? "⧓" : "+"}
                </button>
              );
            })}
          </div>

          {/* music: it runs the length of the edit */}
          <div className="absolute inset-x-0" style={{ top: top.music, height: ROW.music }}>
            {music && musicInfo ? (
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isSel({ kind: "music" })}
                data-music
                className={`absolute top-0 flex h-full cursor-pointer items-center overflow-hidden rounded-md border px-2 text-[11px] ${isSel({ kind: "music" }) ? "border-emerald-300 bg-emerald-400/30 text-white" : "border-emerald-300/40 bg-emerald-400/15 text-white/80"}`}
                style={{ left: 0, width: Math.max(40, total * pps) }}
                onPointerDown={(e) => (e.stopPropagation(), onSelect({ kind: "music" }, additive(e)))}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect({ kind: "music" }, false)}
              >
                <span className="pointer-events-none truncate">{musicInfo.name} · {Math.round(music.volume * 100)}%</span>
              </div>
            ) : (
              <button type="button" onClick={onAddMusic} className="absolute left-1 top-0 h-full rounded-md border border-dashed border-emerald-300/40 px-3 text-[11px] text-emerald-200/80 hover:bg-emerald-400/10">
                + Add music…
              </button>
            )}
          </div>

          <Playhead clock={clock} pps={pps} />
        </div>
      </div>
    </div>
  );
}
