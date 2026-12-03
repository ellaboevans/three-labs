"use client";

/**
 * The editor's two side panels (PRD-008 stages B and C): the library on the left (media and logos,
 * audio, text, stickers, transitions, effects, filters, adjust: things to add or apply with one
 * click) and the properties of whatever is selected on the right (exact values, and keyframes).
 * Both only send commands; the edit document and its undo live in `EditorDialog`.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { Blend, ChevronLeft, ChevronRight, Diamond, Film, ImagePlus, Music as MusicIcon, Palette, SlidersHorizontal, Sparkles, Sticker, Type } from "lucide-react";
import { LOOK_FILTER, LOOK_NAME, TITLE_HEX } from "@/studio/edit/compose";
import {
  clipDuration,
  EDIT_LIMITS,
  IDENTITY,
  itemOf,
  keyIndexAt,
  keyOnTimeline,
  spanOf,
  STICKERS,
  transformOf,
  type ImageMedia,
  type ItemRef,
  type StickerId,
  type TitleColor,
  type TransformField,
  FRAMES,
  LOOKS,
  outputFrame,
  TITLE_COLORS,
  TITLE_PLACES,
  TITLE_SIZES,
  totalLength,
  transitionInto,
  type Clip,
  type ClipPatch,
  type EditCommand,
  type EditProject,
  type FrameShape,
  type Motion,
  type TitlePreset,
  type TitleStyle,
  type TransitionKind,
} from "@/studio/edit/project";
import { drawSticker, STICKER_DEFS, STICKER_HEX } from "@/studio/edit/stickers";
import { useClock, type Clock } from "./clock";
import { formatTime, type ClipPictures, type Selection } from "./Timeline";

export const pill = "rounded-lg px-2.5 py-1.5 text-xs transition border border-white/10 text-white/75 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed";
export const on = "rounded-lg px-2.5 py-1.5 text-xs transition border border-amber-200/70 bg-amber-200/15 text-white";
export const primary = "rounded-lg px-3 py-1.5 text-xs font-medium transition bg-white text-black hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed";
export const label = "text-[10px] uppercase tracking-[0.15em] text-white/45";
const input = "w-full rounded-md border border-white/15 bg-black/40 px-2 py-1 font-mono text-white";

/** Apply a command; quick changes with the same `mergeKey` are one undo step (`sticky`: however slow, as in a drag). */
export type Apply = (cmd: EditCommand, mergeKey?: string, sticky?: boolean) => void;

export const LIBRARY_TABS = [
  { id: "media", name: "Media", Icon: Film },
  { id: "audio", name: "Audio", Icon: MusicIcon },
  { id: "text", name: "Text", Icon: Type },
  { id: "stickers", name: "Stickers", Icon: Sticker },
  { id: "transitions", name: "Transitions", Icon: Blend },
  { id: "effects", name: "Effects", Icon: Sparkles },
  { id: "filters", name: "Filters", Icon: Palette },
  { id: "adjust", name: "Adjust", Icon: SlidersHorizontal },
] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number]["id"];

export const TRANSITION_NAME: Record<TransitionKind, string> = { cross: "Cross-dissolve", black: "Dip to black", white: "Dip to white", wipe: "Wipe", slide: "Slide" };
const MOTION_NAME: Record<Motion, string> = { none: "None", zoomIn: "Zoom in", zoomOut: "Zoom out", panLeft: "Pan left", panRight: "Pan right" };
export const FRAME_NAME: Record<FrameShape, string> = { auto: "Original", "16:9": "16:9", "9:16": "9:16", "1:1": "1:1", "4:5": "4:5" };

export const TITLE_PRESETS: { name: string; hint: string; preset: TitlePreset }[] = [
  { name: "Title", hint: "Large serif, centred", preset: { text: "Your title", style: "serif", size: "l", place: "middle", box: false } },
  { name: "Subtitle", hint: "Medium sans, at the bottom", preset: { text: "A line about it", style: "sans", size: "m", place: "bottom", box: false } },
  { name: "Lower third", hint: "Small sans in a box", preset: { text: "Name · detail", style: "sans", size: "s", place: "bottom", box: true } },
  { name: "Headline", hint: "Medium serif, at the top", preset: { text: "Now available", style: "serif", size: "m", place: "top", box: false } },
];

/** One picture from a recording's sheet, optionally through a filter (for the filter tiles). */
function SheetThumb({ thumbs, at = 0.5, filter, className }: { thumbs: ClipPictures; at?: number; filter?: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const t = thumbs && thumbs !== "failed" ? thumbs : null;
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g || !t) return;
    c.width = t.tileW * 2;
    c.height = t.tileH * 2;
    const i = Math.min(t.times.length - 1, Math.floor(at * t.times.length));
    g.drawImage(t.sheet, i * t.tileW, 0, t.tileW, t.tileH, 0, 0, c.width, c.height);
  }, [t, at]);
  return <canvas ref={ref} className={className} style={{ filter: filter || undefined }} aria-hidden="true" />;
}

/** A sticker, drawn as it is in the video. */
function StickerThumb({ id, color, font }: { id: StickerId; color: TitleColor; font: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(120 * dpr);
    c.height = Math.round(80 * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, 120, 80);
    const a = STICKER_DEFS[id].aspect;
    const w = Math.min(96, 64 * a);
    g.translate(60, 40);
    drawSticker(g, id, w, color, font);
  }, [id, color, font]);
  return <canvas ref={ref} className="h-20 w-full rounded bg-[repeating-conic-gradient(#2a2a2e_0_25%,#222225_0_50%)] bg-[length:16px_16px]" aria-hidden="true" />;
}

/** A logo the user brought, shown whole on a checkerboard (so its transparency shows). */
function PictureThumb({ picture }: { picture: ImageBitmap | undefined }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    c.width = 240;
    c.height = 135;
    g.clearRect(0, 0, c.width, c.height);
    if (!picture) return;
    const k = Math.min((c.width - 16) / picture.width, (c.height - 16) / picture.height);
    const w = picture.width * k, h = picture.height * k;
    g.drawImage(picture, (c.width - w) / 2, (c.height - h) / 2, w, h);
  }, [picture]);
  return <canvas ref={ref} className="aspect-video w-full rounded bg-[repeating-conic-gradient(#2a2a2e_0_25%,#222225_0_50%)] bg-[length:16px_16px]" aria-hidden="true" />;
}

function Tile({ active, onClick, disabled, title, children }: { active?: boolean; onClick: () => void; disabled?: boolean; title?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={active}
      className={`flex flex-col items-stretch gap-1 overflow-hidden rounded-lg border p-1.5 text-left text-[11px] transition disabled:cursor-not-allowed disabled:opacity-40 ${active ? "border-amber-200/80 bg-amber-200/15 text-white" : "border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/10"}`}
    >
      {children}
    </button>
  );
}

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-white/10 py-3 first:pt-0 last:border-b-0">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[12px] font-medium text-white">{title}</h3>
        {action}
      </div>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

function Range({ text, value, min, max, step, show, onChange, field }: { text: string; value: number; min: number; max: number; step: number; show: (v: number) => string; onChange: (v: number) => void; field?: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between">
        <span className={label}>{text}</span>
        <span className="font-mono text-[11px] text-white/70">{show(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} data-field={field} className="accent-amber-200" />
    </label>
  );
}

const pct = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}`;
const pct0 = (v: number) => `${Math.round(v * 100)}%`;
const secs = (v: number) => `${v.toFixed(1)} s`;

/* ---------- the library ---------- */

export interface LibraryProps {
  tab: LibraryTab;
  onTab: (t: LibraryTab) => void;
  project: EditProject;
  thumbs: Record<string, ClipPictures>;
  /** The clip the panels show as theirs: the selected one. */
  clip: Clip | undefined;
  /** The clip a click applies to: the selected one, or the one under the playhead. */
  target: () => Clip | undefined;
  /** The clip whose incoming cut a transition goes on: shown, and resolved on click. */
  cut: Clip | undefined;
  cutTarget: () => Clip | undefined;
  apply: Apply;
  onAddMusic: () => void;
  onAddTitle: (preset: TitlePreset) => void;
  /** A logo or a sticker, at the playhead. */
  onAddOverlay: (o: { kind: "image"; media: string; info: ImageMedia } | { kind: "sticker"; sticker: StickerId }) => void;
  /** Choose a picture from this computer for a logo. */
  onImportPicture: () => void;
  /** Small decoded logos, for the Media tab. */
  pictureThumbs: Record<string, ImageBitmap>;
  /** The sans family, for the words on stickers. */
  stickerFont: string;
  onSelect: (s: Selection) => void;
  disabled: boolean;
}

export function Library(p: LibraryProps) {
  const { project, clip, cut, apply } = p;
  const onClip = (patch: ClipPatch) => {
    const c = p.target();
    if (!c) return;
    p.onSelect({ kind: "clip", id: c.id });
    apply({ type: "clip", id: c.id, patch });
  };
  const noClip = project.clips.length === 0;
  const who = clip ? null : <p className="text-[11px] text-white/45">{noClip ? "Add a clip first." : "Applies to the clip under the playhead. Click a clip to choose another."}</p>;
  const videos = Object.entries(project.media).filter(([, m]) => m.kind === "video");
  const images = Object.entries(project.media).filter((e): e is [string, ImageMedia] => e[1].kind === "image");
  const overlaysFull = project.overlays.length >= EDIT_LIMITS.overlays;
  const music = project.music;
  const songInfo = music ? project.media[music.media] : undefined;
  const musicInfo = songInfo?.kind === "audio" ? songInfo : undefined;
  const sample = clip ?? project.clips[0];
  const sampleThumbs = sample ? p.thumbs[sample.media] : undefined;

  return (
    <div className="flex h-full min-h-0 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]" data-library>
      <div role="tablist" aria-label="Library" aria-orientation="vertical" className="flex w-[68px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-white/10 p-1">
        {LIBRARY_TABS.map(({ id, name, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={p.tab === id}
            onClick={() => p.onTab(id)}
            data-tab={id}
            className={`flex flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-[10px] transition ${p.tab === id ? "bg-amber-200/15 text-amber-100" : "text-white/55 hover:bg-white/10 hover:text-white"}`}
          >
            <Icon size={16} aria-hidden="true" />
            {name}
          </button>
        ))}
      </div>
      <fieldset disabled={p.disabled} role="tabpanel" className="min-w-0 flex-1 overflow-y-auto p-3 text-[12px] text-white/75">
        {p.tab === "media" ? (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] text-white/50">Your recordings. Record a turntable video and press &ldquo;Edit video…&rdquo; to bring another in.</p>
            {videos.length === 0 ? <p className="text-white/45">Nothing here yet.</p> : null}
            <div className="grid grid-cols-2 gap-2">
              {videos.map(([key, m]) => (
                <Tile key={key} onClick={() => m.kind === "video" && apply({ type: "addClip", media: key, info: m })} title="Add to the end of the timeline">
                  <SheetThumb thumbs={p.thumbs[key]} at={0.1} className="aspect-video w-full rounded bg-black object-contain" />
                  <span className="truncate">{m.name}</span>
                  <span className="font-mono text-[10px] text-white/50">{m.kind === "video" ? formatTime(m.duration) : ""} · + add</span>
                </Tile>
              ))}
            </div>
            <div className="mt-2 border-t border-white/10 pt-3">
              <p className="mb-2 text-[12px] font-medium text-white">Logos and pictures</p>
              <button type="button" className={`${pill} inline-flex w-full items-center justify-center gap-1.5`} onClick={p.onImportPicture} disabled={overlaysFull} data-import-picture>
                <ImagePlus size={14} aria-hidden="true" />
                Import a logo or picture…
              </button>
              <p className="mt-1.5 text-[11px] text-white/45">PNG (with transparency if you can), JPEG or WebP, up to 25 MB. It stays on this computer. Use only logos and pictures you have the right to use.</p>
              {images.length ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {images.map(([key, m]) => (
                    <Tile key={key} onClick={() => p.onAddOverlay({ kind: "image", media: key, info: m })} disabled={overlaysFull} title="Add at the playhead">
                      <PictureThumb picture={p.pictureThumbs[key]} />
                      <span className="truncate">{m.name}</span>
                      <span className="font-mono text-[10px] text-white/50">
                        {m.width} × {m.height} · + add
                      </span>
                    </Tile>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {p.tab === "stickers" ? (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] text-white/50">Click one to add it at the playhead. Drag it on the picture to place it; set its colour, size and keyframes on the right.</p>
            <div className="grid grid-cols-2 gap-2">
              {STICKERS.map((id) => (
                <Tile key={id} onClick={() => p.onAddOverlay({ kind: "sticker", sticker: id })} disabled={overlaysFull} title="Add at the playhead">
                  <StickerThumb id={id} color="amber" font={p.stickerFont} />
                  <span>{STICKER_DEFS[id].name}</span>
                </Tile>
              ))}
            </div>
          </div>
        ) : null}

        {p.tab === "audio" ? (
          <div className="flex flex-col gap-2">
            {music && musicInfo ? (
              <Tile active onClick={() => p.onSelect({ kind: "music" })}>
                <span className="truncate text-[12px]">{musicInfo.name}</span>
                <span className="font-mono text-[10px] text-white/60">{formatTime(musicInfo.duration)} · {pct0(music.volume)}</span>
              </Tile>
            ) : (
              <p className="text-white/50">No music yet.</p>
            )}
            <button type="button" className={pill} onClick={p.onAddMusic}>
              {music ? "Replace music…" : "Add music from this computer…"}
            </button>
            <p className="text-[11px] text-white/45">MP3, M4A, WAV or FLAC, up to 60 MB. It must be yours to use: platforms may mute or claim a video with music you do not have the rights to.</p>
          </div>
        ) : null}

        {p.tab === "text" ? (
          <div className="grid grid-cols-2 gap-2">
            {TITLE_PRESETS.map((t) => (
              <Tile key={t.name} onClick={() => p.onAddTitle(t.preset)} title="Add at the playhead">
                <span className="grid aspect-video place-items-center rounded bg-black/60">
                  <span className={`${t.preset.style === "serif" ? "font-serif" : "font-sans"} ${t.preset.size === "l" ? "text-[17px]" : t.preset.size === "m" ? "text-[13px]" : "text-[10px]"} ${t.preset.box ? "rounded bg-black/70 px-1.5 py-0.5" : ""} font-semibold text-white`}>{t.name}</span>
                </span>
                <span>{t.name}</span>
                <span className="text-[10px] text-white/50">{t.hint}</span>
              </Tile>
            ))}
          </div>
        ) : null}

        {p.tab === "transitions" ? (
          <div className="flex flex-col gap-2">
            {project.clips.length < 2 ? (
              <p className="text-white/50">A transition goes between two clips. Add or split a clip first.</p>
            ) : (
              <p className="text-[11px] text-white/50">{cut ? `Between clip ${project.clips.indexOf(cut)} and clip ${project.clips.indexOf(cut) + 1}.` : "Applies to the cut nearest the playhead. Click a cut's marker on the timeline to choose another."}</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {([null, "cross", "black", "white", "wipe", "slide"] as const).map((k) => (
                <Tile
                  key={k ?? "none"}
                  active={!!cut && (cut.transition?.kind ?? null) === k}
                  disabled={project.clips.length < 2}
                  onClick={() => {
                    const c = p.cutTarget();
                    if (!c) return;
                    p.onSelect({ kind: "clip", id: c.id });
                    apply({ type: "transition", id: c.id, kind: k });
                  }}
                >
                  <span className="relative block aspect-video overflow-hidden rounded bg-neutral-700" aria-hidden="true">
                    {k === "cross" ? <span className="absolute inset-0 bg-gradient-to-r from-neutral-700 to-amber-200/80" /> : null}
                    {k === "black" ? <span className="absolute inset-y-0 left-1/3 w-1/3 bg-black" /> : null}
                    {k === "white" ? <span className="absolute inset-y-0 left-1/3 w-1/3 bg-white" /> : null}
                    {k === "wipe" ? <span className="absolute inset-y-0 left-0 w-1/2 border-r-2 border-white bg-amber-200/80" /> : null}
                    {k === "slide" ? <span className="absolute inset-y-0 right-0 w-1/2 bg-amber-200/80 shadow-[-6px_0_0_rgba(0,0,0,0.5)]" /> : null}
                  </span>
                  <span>{k ? TRANSITION_NAME[k] : "None (cut)"}</span>
                </Tile>
              ))}
            </div>
            <button type="button" className={pill} disabled={project.clips.length < 2 || !cut?.transition} onClick={() => cut?.transition && apply({ type: "transitionAll", kind: cut.transition.kind, duration: cut.transition.duration })}>
              Use this one at every cut
            </button>
          </div>
        ) : null}

        {p.tab === "effects" ? (
          <div className="flex flex-col gap-2">
            {who}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["Vignette", !!clip?.vignette, (c: Clip) => ({ vignette: c.vignette ? 0 : 0.6 })],
                  ["Blur", !!clip?.blur, (c: Clip) => ({ blur: c.blur ? 0 : 0.35 })],
                  ["Film grain", !!clip?.grain, (c: Clip) => ({ grain: c.grain ? 0 : 0.6 })],
                  ["Fade in", !!clip?.fadeIn, (c: Clip) => ({ fadeIn: c.fadeIn ? 0 : 0.5 })],
                  ["Fade out", !!clip?.fadeOut, (c: Clip) => ({ fadeOut: c.fadeOut ? 0 : 0.5 })],
                  ["Zoom in", clip?.motion === "zoomIn", (c: Clip) => ({ motion: c.motion === "zoomIn" ? "none" : "zoomIn" })],
                  ["Zoom out", clip?.motion === "zoomOut", (c: Clip) => ({ motion: c.motion === "zoomOut" ? "none" : "zoomOut" })],
                  ["Pan left", clip?.motion === "panLeft", (c: Clip) => ({ motion: c.motion === "panLeft" ? "none" : "panLeft" })],
                  ["Pan right", clip?.motion === "panRight", (c: Clip) => ({ motion: c.motion === "panRight" ? "none" : "panRight" })],
                ] as [string, boolean, (c: Clip) => ClipPatch][]
              ).map(([name, active, patch]) => (
                <Tile
                  key={name}
                  active={active}
                  disabled={noClip}
                  onClick={() => {
                    const c = p.target();
                    if (c) onClip(patch(c));
                  }}
                >
                  <span className="px-1 py-2 text-center">{name}</span>
                </Tile>
              ))}
            </div>
            <p className="text-[11px] text-white/45">Click to switch one on or off. Set how strong it is under Effects on the right.</p>
          </div>
        ) : null}

        {p.tab === "filters" ? (
          <div className="flex flex-col gap-2">
            {who}
            <div className="grid grid-cols-2 gap-2">
              {LOOKS.map((l) => (
                <Tile key={l} active={clip?.look === l} disabled={noClip} onClick={() => onClip({ look: l })}>
                  <SheetThumb thumbs={sampleThumbs} at={0.4} filter={LOOK_FILTER[l]} className="aspect-video w-full rounded bg-black object-cover" />
                  <span>{LOOK_NAME[l]}</span>
                </Tile>
              ))}
            </div>
          </div>
        ) : null}

        {p.tab === "adjust" ? (
          <div className="flex flex-col gap-3">
            {who}
            {clip ? <AdjustSliders clip={clip} apply={apply} /> : null}
          </div>
        ) : null}
      </fieldset>
    </div>
  );
}

function AdjustSliders({ clip, apply }: { clip: Clip; apply: Apply }) {
  const set = (k: "brightness" | "contrast" | "saturation") => (v: number) => apply({ type: "clip", id: clip.id, patch: { [k]: v } }, `clip-${k}-${clip.id}`);
  return (
    <>
      <Range text="Brightness" value={clip.brightness} min={-1} max={1} step={0.02} show={pct} onChange={set("brightness")} field="brightness" />
      <Range text="Contrast" value={clip.contrast} min={-1} max={1} step={0.02} show={pct} onChange={set("contrast")} field="contrast" />
      <Range text="Saturation" value={clip.saturation} min={-1} max={1} step={0.02} show={pct} onChange={set("saturation")} field="saturation" />
      <button type="button" className={pill} disabled={!clip.brightness && !clip.contrast && !clip.saturation} onClick={() => apply({ type: "clip", id: clip.id, patch: { brightness: 0, contrast: 0, saturation: 0 } })}>
        Reset
      </button>
    </>
  );
}

/* ---------- the properties of what is selected ---------- */

export interface InspectorProps {
  project: EditProject;
  sel: Selection;
  /** How many items are selected (Shift- or ⌘-click adds more). */
  count: number;
  clock: Clock;
  fps: number;
  apply: Apply;
  onTab: (t: LibraryTab) => void;
  seek: (t: number) => void;
}

const FIELD: Record<TransformField, { text: string; min: number; max: number; step: number; show: (v: number) => string; k: number }> = {
  x: { text: "Left – right", min: -100, max: 100, step: 0.5, show: (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`, k: 100 },
  y: { text: "Up – down", min: -100, max: 100, step: 0.5, show: (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`, k: 100 },
  scale: { text: "Size", min: 5, max: 500, step: 1, show: (v) => `${Math.round(v)}%`, k: 100 },
  rotation: { text: "Rotate", min: -180, max: 180, step: 1, show: (v) => `${Math.round(v)}°`, k: 1 },
  opacity: { text: "Opacity", min: 0, max: 100, step: 1, show: (v) => `${Math.round(v)}%`, k: 100 },
};

/**
 * Position, size, rotation and opacity, with keyframes. Without keyframes the sliders set the item
 * as a whole. With them, a slider sets the keyframe at the playhead, or makes one there: the item
 * then moves between its keyframes over time.
 */
function TransformSection({ project, target, clock, apply, seek }: { project: EditProject; target: ItemRef; clock: Clock; apply: Apply; seek: (t: number) => void }) {
  const t = useClock(clock);
  const it = itemOf(project, target);
  const span = spanOf(project, target);
  if (!it || !span) return null;
  const T = transformOf(project, target, t) ?? IDENTITY;
  const inside = t >= span.start - 1e-6 && t <= span.start + span.duration + 1e-6;
  const keyed = it.keys.length > 0;
  const ki = keyIndexAt(project, target, t);
  const at = it.keys.map((k) => keyOnTimeline(project, target, k.t)).filter((x): x is number => x !== null);
  const eps = 0.5 / 120;
  const prev = [...at].reverse().find((x) => x < t - eps);
  const next = at.find((x) => x > t + eps);
  const locked = keyed && !inside;
  const set = (f: TransformField) => (v: number) => apply({ type: "transform", target, at: clock.get(), patch: { [f]: v / FIELD[f].k } }, `tf-${target.kind}-${target.id}-${f}-${keyed ? Math.round(clock.get() * 1000) : "base"}`);
  return (
    <Section
      title="Position and size"
      action={
        <span className="flex items-center gap-1">
          <button type="button" className="rounded p-1 text-white/60 hover:bg-white/10 disabled:opacity-30" disabled={prev === undefined} onClick={() => prev !== undefined && seek(prev)} aria-label="Previous keyframe" title="Previous keyframe" data-key-prev>
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`rounded p-1 hover:bg-white/10 disabled:opacity-30 ${ki >= 0 ? "text-amber-200" : "text-white/70"}`}
            disabled={!inside}
            onClick={() => apply({ type: "keyframe", target, at: clock.get(), op: ki >= 0 ? "remove" : "add" })}
            aria-label={ki >= 0 ? "Remove the keyframe at the playhead" : "Add a keyframe at the playhead"}
            aria-pressed={ki >= 0}
            title={ki >= 0 ? "Remove the keyframe at the playhead" : "Add a keyframe at the playhead"}
            data-key-toggle
          >
            <Diamond size={14} fill={ki >= 0 ? "currentColor" : "none"} aria-hidden="true" />
          </button>
          <button type="button" className="rounded p-1 text-white/60 hover:bg-white/10 disabled:opacity-30" disabled={next === undefined} onClick={() => next !== undefined && seek(next)} aria-label="Next keyframe" title="Next keyframe" data-key-next>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </span>
      }
    >
      {(Object.keys(FIELD) as TransformField[]).map((f) => (
        <fieldset key={f} disabled={locked} className="contents">
          <Range text={FIELD[f].text} value={Math.round(T[f] * FIELD[f].k * 10) / 10} min={FIELD[f].min} max={FIELD[f].max} step={FIELD[f].step} show={FIELD[f].show} onChange={set(f)} field={`tf-${f}`} />
        </fieldset>
      ))}
      <p className="text-[11px] text-white/45">
        {locked
          ? "Move the playhead into this item to change its keyframes."
          : keyed
            ? `${it.keys.length} keyframe${it.keys.length === 1 ? "" : "s"}. ${ki >= 0 ? "Changes here set this keyframe." : "A change here adds a keyframe at the playhead."}`
            : "Drag it on the picture, or use these. Press ◆ to add a keyframe and animate it."}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {ki >= 0 ? (
          <>
            {(["smooth", "linear"] as const).map((e) => (
              <button key={e} type="button" aria-pressed={it.keys[ki].ease === e} className={it.keys[ki].ease === e ? on : pill} onClick={() => apply({ type: "keyEase", target, at: clock.get(), ease: e })} title={e === "smooth" ? "Eases in and out of this keyframe" : "Moves at an even speed to the next keyframe"}>
                {e === "smooth" ? "Smooth" : "Linear"}
              </button>
            ))}
          </>
        ) : null}
        <button type="button" className={pill} disabled={locked} onClick={() => apply({ type: "transform", target, at: clock.get(), patch: { ...IDENTITY } })}>
          Reset
        </button>
        {keyed ? (
          <button type="button" className={pill} onClick={() => apply({ type: "clearKeys", target, at: clock.get() })} data-key-clear>
            Clear keyframes
          </button>
        ) : null}
      </div>
    </Section>
  );
}

export function Inspector({ project, sel, count, clock, fps, apply, onTab, seek }: InspectorProps) {
  const clip = sel?.kind === "clip" ? project.clips.find((c) => c.id === sel.id) : undefined;
  const title = sel?.kind === "title" ? project.titles.find((t) => t.id === sel.id) : undefined;
  const overlay = sel?.kind === "overlay" ? project.overlays.find((o) => o.id === sel.id) : undefined;
  const many =
    count > 1 ? (
      <p className="mb-3 rounded-lg bg-amber-200/10 px-2.5 py-2 text-[11px] text-amber-100" data-multi>
        {count} items selected. ⌘C copies them, ⌘X cuts them, Delete removes them. The properties below are the last one&apos;s.
      </p>
    ) : null;
  const music = project.music;
  const songInfo = music ? project.media[music.media] : undefined;
  const musicInfo = songInfo?.kind === "audio" ? songInfo : undefined;
  const frame = outputFrame(project);
  const total = totalLength(project);

  if (clip) {
    const i = project.clips.findIndex((c) => c.id === clip.id);
    const info = project.media[clip.media];
    const set = (patch: ClipPatch, key?: string) => apply({ type: "clip", id: clip.id, patch }, key ? `clip-${key}-${clip.id}` : undefined);
    const len = transitionInto(project, i);
    return (
      <div data-inspector="clip">
        {many}
        <Section title="Clip">
          <p className="truncate text-white/55">{info?.name}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className={label}>Starts at (s)</span>
              <input type="number" step={1 / fps} min={0} value={Number(clip.in.toFixed(3))} onChange={(e) => apply({ type: "trim", id: clip.id, in: Number(e.target.value), out: clip.out }, `trim-in-${clip.id}`)} className={input} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>Ends at (s)</span>
              <input type="number" step={1 / fps} min={0} value={Number(clip.out.toFixed(3))} onChange={(e) => apply({ type: "trim", id: clip.id, in: clip.in, out: Number(e.target.value) }, `trim-out-${clip.id}`)} className={input} />
            </label>
          </div>
          <p className="font-mono text-[11px] text-white/60">
            {formatTime(clipDuration(clip))} on the timeline{clip.speed !== 1 ? ` (${formatTime(clip.out - clip.in)} of the recording)` : ""}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={pill} disabled={i <= 0} onClick={() => apply({ type: "moveClip", id: clip.id, to: i - 1 })}>
              ← Earlier
            </button>
            <button type="button" className={pill} disabled={i >= project.clips.length - 1} onClick={() => apply({ type: "moveClip", id: clip.id, to: i + 1 })}>
              Later →
            </button>
            <button type="button" className={pill} onClick={() => apply({ type: "duplicateClip", id: clip.id })}>
              Duplicate
            </button>
          </div>
        </Section>

        <Section title="Speed">
          <Range text="Speed" value={clip.speed} min={EDIT_LIMITS.speedMin} max={EDIT_LIMITS.speedMax} step={0.05} show={(v) => `${v.toFixed(2)}×`} onChange={(v) => set({ speed: v }, "speed")} field="speed" />
          <div className="flex gap-1.5">
            {[0.5, 1, 1.5, 2].map((v) => (
              <button key={v} type="button" aria-pressed={clip.speed === v} className={clip.speed === v ? on : pill} onClick={() => set({ speed: v })}>
                {v}×
              </button>
            ))}
          </div>
        </Section>

        <Section title="Frame">
          <div className="flex gap-1.5">
            <button type="button" aria-pressed={clip.fit === "contain"} className={clip.fit === "contain" ? on : pill} onClick={() => set({ fit: "contain" })} title="The whole picture, with black around it if its shape differs">
              Fit
            </button>
            <button type="button" aria-pressed={clip.fit === "cover"} className={clip.fit === "cover" ? on : pill} onClick={() => set({ fit: "cover" })} title="Fill the frame; the picture's edges are cut off if its shape differs">
              Fill
            </button>
          </div>
        </Section>

        <TransformSection project={project} target={{ kind: "clip", id: clip.id }} clock={clock} apply={apply} seek={seek} />

        <Section
          title="Filter and colour"
          action={
            <button type="button" className="text-[11px] text-amber-100/80 hover:underline" onClick={() => onTab("filters")}>
              {LOOK_NAME[clip.look]} ›
            </button>
          }
        >
          <AdjustSliders clip={clip} apply={apply} />
        </Section>

        <Section title="Effects">
          <Range text="Vignette" value={clip.vignette} min={0} max={1} step={0.02} show={pct0} onChange={(v) => set({ vignette: v }, "vignette")} field="vignette" />
          <Range text="Blur" value={clip.blur} min={0} max={1} step={0.02} show={pct0} onChange={(v) => set({ blur: v }, "blur")} field="blur" />
          <Range text="Film grain" value={clip.grain} min={0} max={1} step={0.02} show={pct0} onChange={(v) => set({ grain: v }, "grain")} field="grain" />
        </Section>

        <Section title="Animation">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(MOTION_NAME) as Motion[]).map((m) => (
              <button key={m} type="button" aria-pressed={clip.motion === m} className={clip.motion === m ? on : pill} onClick={() => set({ motion: m })}>
                {MOTION_NAME[m]}
              </button>
            ))}
          </div>
          <Range text="Fade in from black" value={clip.fadeIn} min={0} max={EDIT_LIMITS.clipFadeMax} step={0.1} show={secs} onChange={(v) => set({ fadeIn: v }, "fadeIn")} field="fadeIn" />
          <Range text="Fade out to black" value={clip.fadeOut} min={0} max={EDIT_LIMITS.clipFadeMax} step={0.1} show={secs} onChange={(v) => set({ fadeOut: v }, "fadeOut")} field="fadeOut" />
        </Section>

        <Section title="Transition in">
          {i === 0 ? (
            <p className="text-[11px] text-white/45">The first clip has nothing before it. Use &ldquo;Fade in from black&rdquo; above.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" aria-pressed={!clip.transition} className={!clip.transition ? on : pill} onClick={() => apply({ type: "transition", id: clip.id, kind: null })}>
                  None
                </button>
                {(Object.keys(TRANSITION_NAME) as TransitionKind[]).map((k) => (
                  <button key={k} type="button" aria-pressed={clip.transition?.kind === k} className={clip.transition?.kind === k ? on : pill} onClick={() => apply({ type: "transition", id: clip.id, kind: k })}>
                    {TRANSITION_NAME[k]}
                  </button>
                ))}
              </div>
              {clip.transition ? (
                <>
                  <Range text="Length" value={clip.transition.duration} min={EDIT_LIMITS.transitionMin} max={EDIT_LIMITS.transitionMax} step={0.1} show={secs} onChange={(v) => apply({ type: "transition", id: clip.id, kind: clip.transition!.kind, duration: v }, `transition-${clip.id}`)} field="transition" />
                  {len < clip.transition.duration - 1e-6 ? <p className="text-[11px] text-white/45">Shortened to {secs(len)}: a transition is at most half of the clips beside it.</p> : null}
                </>
              ) : null}
            </>
          )}
        </Section>
      </div>
    );
  }

  if (title) {
    const set = (patch: Partial<Omit<typeof title, "id">>, key?: string) => apply({ type: "title", id: title.id, patch }, key ? `title-${key}-${title.id}` : undefined);
    return (
      <div data-inspector="title">
        {many}
        <Section title="Text">
          <input type="text" maxLength={EDIT_LIMITS.titleChars} value={title.text} onChange={(e) => set({ text: e.target.value }, "text")} className="w-full rounded-md border border-white/15 bg-black/40 px-2 py-1 text-white" data-title-text />
          <div className="flex gap-1.5">
            {(["serif", "sans"] as TitleStyle[]).map((s) => (
              <button key={s} type="button" aria-pressed={title.style === s} className={title.style === s ? on : pill} onClick={() => set({ style: s })}>
                {s === "serif" ? "Serif" : "Sans"}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {TITLE_SIZES.map((s) => (
              <button key={s} type="button" aria-pressed={title.size === s} className={title.size === s ? on : pill} onClick={() => set({ size: s })}>
                {s === "s" ? "Small" : s === "m" ? "Medium" : "Large"}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {TITLE_PLACES.map((pl) => (
              <button key={pl} type="button" aria-pressed={title.place === pl} className={title.place === pl ? on : pill} onClick={() => set({ place: pl })}>
                {pl === "top" ? "Top" : pl === "middle" ? "Middle" : "Bottom"}
              </button>
            ))}
          </div>
        </Section>
        <Section title="Colour">
          <div className="flex items-center gap-2">
            {TITLE_COLORS.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={title.color === c} onClick={() => set({ color: c })} className={`h-6 w-6 rounded-full border ${title.color === c ? "border-amber-200 ring-2 ring-amber-200/60" : "border-white/30"}`} style={{ background: TITLE_HEX[c] }} />
            ))}
          </div>
          <label className="flex items-center gap-2 text-[12px]">
            <input type="checkbox" checked={title.box} onChange={(e) => set({ box: e.target.checked })} className="accent-amber-200" />
            A box behind the text
          </label>
        </Section>
        <Section title="Timing">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className={label}>From (s)</span>
              <input type="number" step={1 / fps} min={0} value={Number(title.start.toFixed(3))} onChange={(e) => set({ start: Number(e.target.value) }, "start")} className={input} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>To (s)</span>
              <input type="number" step={1 / fps} min={0} value={Number(title.end.toFixed(3))} onChange={(e) => set({ end: Number(e.target.value) }, "end")} className={input} />
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={pill} onClick={() => set({ start: clock.get() })}>
              Start at the playhead
            </button>
            <button type="button" className={pill} onClick={() => set({ end: clock.get() })}>
              End at the playhead
            </button>
            <button type="button" className={pill} onClick={() => set({ start: 0, end: Math.max(total, EDIT_LIMITS.minClip) })}>
              Whole video
            </button>
          </div>
        </Section>
        <TransformSection project={project} target={{ kind: "title", id: title.id }} clock={clock} apply={apply} seek={seek} />
      </div>
    );
  }

  if (overlay) {
    const set = (patch: { start?: number; end?: number; color?: TitleColor }, key?: string) => apply({ type: "overlay", id: overlay.id, patch }, key ? `overlay-${key}-${overlay.id}` : undefined);
    const info = overlay.media ? project.media[overlay.media] : undefined;
    return (
      <div data-inspector="overlay">
        {many}
        <Section title={overlay.kind === "sticker" ? "Sticker" : "Logo or picture"}>
          {overlay.kind === "sticker" && overlay.sticker ? (
            <>
              <p className="text-white/55">{STICKER_DEFS[overlay.sticker].name}</p>
              <span className={label}>Colour</span>
              <div className="flex items-center gap-2">
                {TITLE_COLORS.map((c) => (
                  <button key={c} type="button" aria-label={c} aria-pressed={overlay.color === c} onClick={() => set({ color: c })} className={`h-6 w-6 rounded-full border ${overlay.color === c ? "border-amber-200 ring-2 ring-amber-200/60" : "border-white/30"}`} style={{ background: STICKER_HEX[c] }} />
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="truncate text-white/55">{info?.name}</p>
              {info?.kind === "image" ? <p className="font-mono text-[11px] text-white/45">{info.width} × {info.height}</p> : null}
              <p className="text-[11px] text-white/45">Use only logos and pictures you have the right to use. It stays on this computer.</p>
            </>
          )}
        </Section>
        <Section title="Timing">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className={label}>From (s)</span>
              <input type="number" step={1 / fps} min={0} value={Number(overlay.start.toFixed(3))} onChange={(e) => set({ start: Number(e.target.value) }, "start")} className={input} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>To (s)</span>
              <input type="number" step={1 / fps} min={0} value={Number(overlay.end.toFixed(3))} onChange={(e) => set({ end: Number(e.target.value) }, "end")} className={input} />
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={pill} onClick={() => set({ start: clock.get() })}>
              Start at the playhead
            </button>
            <button type="button" className={pill} onClick={() => set({ end: clock.get() })}>
              End at the playhead
            </button>
            <button type="button" className={pill} onClick={() => set({ start: 0, end: Math.max(total, EDIT_LIMITS.minClip) })}>
              Whole video
            </button>
          </div>
        </Section>
        <TransformSection project={project} target={{ kind: "overlay", id: overlay.id }} clock={clock} apply={apply} seek={seek} />
      </div>
    );
  }

  if (sel?.kind === "music" && music && musicInfo) {
    const set = (field: "volume" | "offset" | "fadeIn" | "fadeOut") => (v: number) => apply({ type: "music", patch: { [field]: v } }, `music-${field}`);
    return (
      <div data-inspector="music">
        {many}
        <Section title="Music">
          <p className="truncate text-white/55">{musicInfo.name} · {formatTime(musicInfo.duration)}</p>
          <Range text="Volume" value={music.volume} min={0} max={1} step={0.01} show={pct0} onChange={set("volume")} field="volume" />
          <Range text="Start the song at" value={music.offset} min={0} max={Math.max(0, musicInfo.duration - 0.1)} step={0.1} show={formatTime} onChange={set("offset")} field="offset" />
          <Range text="Fade in" value={music.fadeIn} min={0} max={EDIT_LIMITS.fadeMax} step={0.1} show={secs} onChange={set("fadeIn")} field="fadeIn" />
          <Range text="Fade out" value={music.fadeOut} min={0} max={EDIT_LIMITS.fadeMax} step={0.1} show={secs} onChange={set("fadeOut")} field="fadeOut" />
          <p className="text-[11px] text-white/45">The music runs the length of the video, fading in at the start and out at the end.</p>
          <button type="button" className={pill} onClick={() => apply({ type: "removeMusic" })}>
            Remove music
          </button>
        </Section>
      </div>
    );
  }

  return (
    <div data-inspector="project">
      {many}
      <Section title="Video">
        {frame ? (
          <p className="font-mono text-[11px] text-white/70">
            {frame.width} × {frame.height} · {Math.round(frame.fps)} fps · {formatTime(total)} · {project.clips.length} clip{project.clips.length === 1 ? "" : "s"}
          </p>
        ) : (
          <p className="text-white/55">No clips yet.</p>
        )}
        <span className={label}>Shape</span>
        <div className="flex flex-wrap gap-1.5">
          {FRAMES.map((f) => (
            <button key={f} type="button" aria-pressed={project.frame === f} className={project.frame === f ? on : pill} onClick={() => apply({ type: "frame", frame: f })}>
              {FRAME_NAME[f]}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-white/45">Original is the first clip&apos;s shape. A clip of another shape is fitted whole, or set to Fill in its properties.</p>
      </Section>
      <Section title="How it works">
        <ul className="list-disc space-y-1 pl-4 text-[11px] text-white/50">
          <li>Click a clip, a title or the music to see its properties here.</li>
          <li>The library on the left adds things with one click: titles, transitions, effects, filters.</li>
          <li>Space plays, S splits, Delete removes, ←/→ step a frame, ⌘Z undoes.</li>
        </ul>
      </Section>
    </div>
  );
}

