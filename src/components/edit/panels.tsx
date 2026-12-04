"use client";

/**
 * The editor's side panels (PRD-008 stages B and C; ADR-015 "A modern editor").
 *
 * - **The library, on the left:** media and logos, templates, audio (music, other sounds, a
 *   voice-over), text, stickers, transitions, effects, filters and adjust; things to add or apply
 *   with one click. Its rail of icons stands apart.
 * - **The properties, on the right:** whatever is selected, in tabs and soft cards; exact values,
 *   which can be scrubbed, and keyframes.
 *
 * Made of the app's shadcn/ui components (Tabs, ScrollArea, Skeleton, and the presets in `ui.tsx`).
 *
 * Both only send commands; the edit and its undo live in `EditorPage`.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckIcon,
  CursorClickIcon,
  DiamondIcon,
  FilmStripIcon,
  ImageSquareIcon,
  InfoIcon,
  IntersectIcon,
  MagicWandIcon,
  MicrophoneIcon,
  MonitorPlayIcon,
  MusicNotesIcon,
  PaletteIcon,
  PictureInPictureIcon,
  PlusIcon,
  RecordIcon,
  StopIcon,
  WaveformIcon,
  SlidersHorizontalIcon,
  SparkleIcon,
  StackPlusIcon,
  StickerIcon,
  TextTIcon,
  TrashIcon,
  UploadSimpleIcon,
  type Icon,
} from "@/components/ui/icons";
import { LOOK_NAME, TITLE_HEX } from "@/studio/edit/compose";
import type { PreviewAsk, PreviewKind } from "@/studio/edit/preview";
import {
  CLIP_AMOUNTS,
  clipDuration,
  CROPS,
  EDIT_LIMITS,
  IDENTITY,
  RAMPS,
  TITLE_ANIMS,
  type Ramp,
  type TitleAnim,
  type VideoMedia,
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
  outputFrame,
  TITLE_COLORS,
  TITLE_PLACES,
  TITLE_SIZES,
  totalLength,
  transitionInto,
  type Clip,
  type ClipAmount,
  type ClipPatch,
  type EditCommand,
  type EditProject,
  type FrameShape,
  type Look,
  type Motion,
  type TitlePreset,
  type TitleStyle,
  type TransitionKind,
} from "@/studio/edit/project";
import { drawSticker, STICKER_DEFS, STICKER_GROUP_NAME, STICKER_GROUPS, STICKER_HEX } from "@/studio/edit/stickers";
import { TEMPLATES } from "@/studio/edit/templates";
import { useClock, useSignal, type Clock, type Signal } from "./clock";
import { formatTime, timecode, type ClipPictures, type Selection } from "./Timeline";
import { ClipLook, TransitionLook } from "./previews";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs as UITabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button, Card, cx, fadeIn, Hint, IconButton, Kbd, Label, mono, PanelHeader, PropRow, Segmented, Select, Swatches, Tabs, TextInput, Tip, ToolButton, type NumberSpec } from "./ui";

/** Apply a command; quick changes with the same `mergeKey` are one undo step (`sticky`: however slow, as in a drag). */
export type Apply = (cmd: EditCommand, mergeKey?: string, sticky?: boolean) => void;

export const LIBRARY_TABS = [
  { id: "media", name: "Media", Icon: FilmStripIcon },
  { id: "templates", name: "Templates", Icon: MagicWandIcon },
  { id: "audio", name: "Audio", Icon: MusicNotesIcon },
  { id: "text", name: "Text", Icon: TextTIcon },
  { id: "stickers", name: "Stickers", Icon: StickerIcon },
  { id: "transitions", name: "Transitions", Icon: IntersectIcon },
  { id: "effects", name: "Effects", Icon: SparkleIcon },
  { id: "filters", name: "Filters", Icon: PaletteIcon },
  { id: "adjust", name: "Adjust", Icon: SlidersHorizontalIcon },
] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number]["id"];

export const TRANSITION_NAME: Record<TransitionKind, string> = {
  cross: "Cross-dissolve",
  blur: "Blur dissolve",
  black: "Dip to black",
  white: "Dip to white",
  wipe: "Wipe right",
  wipeLeft: "Wipe left",
  wipeUp: "Wipe up",
  wipeDown: "Wipe down",
  wipeDiagonal: "Diagonal wipe",
  clock: "Clock wipe",
  barn: "Barn doors",
  blinds: "Blinds",
  bands: "Bands",
  slide: "Push left",
  slideRight: "Push right",
  slideUp: "Push up",
  slideDown: "Push down",
  cover: "Slide over",
  iris: "Iris open",
  irisClose: "Iris close",
  diamond: "Diamond",
  star: "Star",
  heart: "Heart",
  zoom: "Zoom",
  spin: "Spin",
  pixel: "Pixelate",
  blocks: "Blocks",
  glitch: "Glitch",
};
/** The transitions as the library shows them, in families. */
export const TRANSITION_GROUPS: {
  name: string;
  kinds: readonly (TransitionKind | null)[];
}[] = [
  { name: "Fades", kinds: [null, "cross", "blur", "black", "white"] },
  {
    name: "Wipes",
    kinds: ["wipe", "wipeLeft", "wipeUp", "wipeDown", "wipeDiagonal", "clock", "barn", "blinds", "bands"],
  },
  {
    name: "Pushes",
    kinds: ["slide", "slideRight", "slideUp", "slideDown", "cover"],
  },
  { name: "Shapes", kinds: ["iris", "irisClose", "diamond", "star", "heart"] },
  {
    name: "Movement and stylised",
    kinds: ["zoom", "spin", "pixel", "blocks", "glitch"],
  },
];
const MOTION_NAME: Record<Motion, string> = {
  none: "None",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  panLeft: "Pan left",
  panRight: "Pan right",
  panUp: "Pan up",
  panDown: "Pan down",
  sway: "Handheld sway",
  pulse: "Pulse",
  shake: "Shake",
};
export const RAMP_NAME: Record<Ramp, string> = { none: "None (even)", speedUp: "Speed up", slowDown: "Slow down", hero: "Hero (fast, slow, fast)", surge: "Surge (slow, fast, slow)" };
export const TITLE_ANIM_NAME: Record<TitleAnim, string> = { none: "None", fade: "Fade", slideUp: "Slide up", slideDown: "Slide down", slideLeft: "Slide left", slideRight: "Slide right", pop: "Pop", zoom: "Zoom", blur: "Focus", type: "Typewriter" };
export const FRAME_NAME: Record<FrameShape, string> = { auto: "Original", "16:9": "16:9", "9:16": "9:16", "1:1": "1:1", "4:5": "4:5" };

export const TITLE_PRESETS: { name: string; hint: string; preset: TitlePreset }[] = [
  { name: "Title", hint: "Large serif, centred", preset: { text: "Your title", style: "serif", size: "l", place: "middle", box: false } },
  { name: "Subtitle", hint: "Medium sans, at the bottom", preset: { text: "A line about it", style: "sans", size: "m", place: "bottom", box: false } },
  { name: "Lower third", hint: "Small sans in a box", preset: { text: "Name · detail", style: "sans", size: "s", place: "bottom", box: true } },
  { name: "Headline", hint: "Medium serif, at the top", preset: { text: "Now available", style: "serif", size: "m", place: "top", box: false } },
  { name: "Pop title", hint: "Large sans, pops in", preset: { text: "Big news", style: "sans", size: "l", place: "middle", box: false, animIn: "pop", animOut: "zoom" } },
  { name: "Typewriter", hint: "Typed out, letter by letter", preset: { text: "Made in the studio", style: "sans", size: "m", place: "bottom", box: false, animIn: "type", animOut: "fade" } },
  { name: "Slide-in caption", hint: "Slides up, in a box", preset: { text: "Name \u00b7 detail", style: "sans", size: "s", place: "bottom", box: true, animIn: "slideUp", animOut: "slideDown" } },
  { name: "Soft focus", hint: "Comes into focus", preset: { text: "The collection", style: "serif", size: "m", place: "middle", box: false, animIn: "blur", animOut: "blur" } },
];

/** A voice-over being recorded: what the Audio tab shows of it. */
export interface VoiceState {
  /** Not recording; asking for the microphone; recording. */
  state: "idle" | "starting" | "recording";
  /** Whether this browser can record a microphone at all. */
  can: boolean;
  /** How loud it is now (0 to 1), and how long it has run, seconds: they change many times a second, so they stay out of React state. */
  level: Signal<number>;
  seconds: Signal<number>;
}

/** The microphone's level and the time so far, while a voice-over is recorded: the only part that redraws as it goes. */
function VoiceMeter({ voice }: { voice: VoiceState }) {
  const level = useSignal(voice.level), seconds = useSignal(voice.seconds);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5" data-voice-meter>
      <span className={cx(mono, "w-10 shrink-0 text-[12px] text-[var(--ed-text)]")}>{formatTime(seconds)}</span>
      <span className="block h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--ed-line-2)]" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
        <span className="block h-full origin-left rounded-full bg-[var(--ed-danger)]" style={{ transform: `scaleX(${Math.min(1, level * 1.6)})` }} />
      </span>
    </span>
  );
}

const checker = "bg-[repeating-conic-gradient(#1c1c20_0_25%,#16161a_0_50%)] bg-[length:12px_12px]";

/** One picture from a recording's sheet, optionally through a filter (for the filter tiles). Shimmers until it is ready. */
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
  if (!thumbs) return <Skeleton className={cx("block rounded-none", className)} aria-hidden="true" />;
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
    c.height = Math.round(120 * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, 120, 120);
    const a = STICKER_DEFS[id].aspect;
    const w = Math.min(92, 62 * a);
    g.translate(60, 60);
    drawSticker(g, id, w, color, font);
  }, [id, color, font]);
  return <canvas ref={ref} className={cx("h-[84px] w-full object-contain", checker)} aria-hidden="true" />;
}

/** A logo the user brought, shown whole on a checkerboard (so its transparency shows). */
function PictureThumb({ picture }: { picture: ImageBitmap | undefined }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    c.width = 320;
    c.height = 180;
    g.clearRect(0, 0, c.width, c.height);
    if (!picture) return;
    const k = Math.min((c.width - 40) / picture.width, (c.height - 40) / picture.height);
    const w = picture.width * k, h = picture.height * k;
    g.drawImage(picture, (c.width - w) / 2, (c.height - h) / 2, w, h);
  }, [picture]);
  return <canvas ref={ref} className={cx(wide, "object-contain", checker)} aria-hidden="true" />;
}

/**
 * A library item: its picture in a rounded frame, its name under it. On hover, an add badge;
 * chosen, an accent ring and a tick.
 */
function Tile({ active, onClick, disabled, tip, name, meta, children, add = true, badge, onHover }: { active?: boolean; onClick: () => void; disabled?: boolean; tip?: string; name: ReactNode; meta?: ReactNode; children: ReactNode | ((hover: boolean) => ReactNode); add?: boolean; badge?: ReactNode; onHover?: (on: boolean) => void }) {
  // under the pointer, or reached with the keyboard: its picture moves, and the viewer can show the change
  const [hover, setHover] = useState(false);
  const hovered = useRef(false);
  const said = useRef(onHover);
  useEffect(() => {
    said.current = onHover;
  });
  // a tile that goes away while under the pointer (the tab changed) puts its preview away too
  useEffect(
    () => () => {
      if (hovered.current) said.current?.(false);
    },
    [],
  );
  const set = (on: boolean) => {
    if (disabled && on) return;
    hovered.current = on;
    setHover(on);
    onHover?.(on);
  };
  return (
    <Tip text={tip}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        onPointerEnter={() => set(true)}
        onPointerLeave={() => set(false)}
        onFocus={() => set(true)}
        onBlur={() => set(false)}
        aria-label={typeof name === "string" ? name : undefined}
        aria-pressed={active}
        className="group flex min-w-0 flex-col gap-1.5 text-left outline-none disabled:opacity-35"
      >
        <span
          className={cx(
            "relative block overflow-hidden rounded-[10px] bg-black transition-[box-shadow,transform] duration-150 group-enabled:group-active:scale-[0.98]",
            active ? "shadow-[0_0_0_2px_var(--ed-accent)]" : "shadow-[0_0_0_1px_var(--ed-line-2)] group-enabled:group-hover:shadow-[0_0_0_1px_var(--ed-line-3)] group-focus-visible:shadow-[0_0_0_2px_var(--ed-accent-ring)]",
          )}
        >
          {typeof children === "function" ? children(hover && !disabled) : children}
          {badge ? <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex">{badge}</span> : null}
          {active ? (
            <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-[var(--ed-accent)] text-[var(--ed-on-accent)] shadow" aria-hidden="true">
              <CheckIcon size={12} weight="bold" />
            </span>
          ) : add ? (
            <span className="absolute right-1.5 top-1.5 grid size-6 scale-90 place-items-center rounded-full bg-white text-black opacity-0 shadow-lg transition-[opacity,transform] duration-150 group-enabled:group-hover:scale-100 group-enabled:group-hover:opacity-100" aria-hidden="true">
              <PlusIcon size={12} weight="bold" />
            </span>
          ) : null}
        </span>
        <span className={cx("truncate px-0.5 text-[12px] leading-4", active ? "font-medium text-foreground" : "text-muted-foreground group-enabled:group-hover:text-foreground")}>{name}</span>
        {meta ? <span className={cx(mono, "-mt-1 truncate px-0.5 text-[10.5px] leading-[14px] text-[var(--ed-text-3)]")}>{meta}</span> : null}
      </button>
    </Tip>
  );
}

/** A dashed tile that asks for a file (and says it can be dropped). */
function AddTile({ icon: I, title, detail, onClick, disabled, square, ...data }: { icon: Icon; title: string; detail: string; onClick: () => void; disabled?: boolean; square?: boolean } & Record<`data-${string}`, unknown>) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      {...data}
      className={cx(
        "group flex w-full flex-col items-center justify-center gap-1.5 rounded-[12px] border border-dashed border-[var(--ed-line-3)] px-4 text-center transition-colors duration-150 enabled:hover:border-[var(--ed-accent)] enabled:hover:bg-[var(--ed-accent-soft)] disabled:opacity-35",
        square ? "aspect-square" : "py-6",
      )}
    >
      <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--ed-raised)] text-[var(--ed-text-2)] transition-colors group-enabled:group-hover:bg-[var(--ed-accent)] group-enabled:group-hover:text-[var(--ed-on-accent)]">
        <I size={18} aria-hidden="true" />
      </span>
      <span className="text-[12.5px] font-medium text-[var(--ed-text)]">{title}</span>
      <span className="text-[11px] text-[var(--ed-text-3)]">{detail}</span>
    </button>
  );
}

/** One effect tile: it switches one effect on or off. `show` is the effect on, for the tile's picture. */
interface EffectTile {
  name: string;
  on: (c: Clip) => boolean;
  toggle: (c: Clip) => ClipPatch;
  show: ClipPatch;
  kind: PreviewKind;
  rest: number;
}
/** An effect that is an amount: on at `v`, shown a little stronger on its tile. */
const amount = (name: string, k: ClipAmount, v: number, show = v): EffectTile => ({
  name,
  on: (c) => c[k] > 0,
  toggle: (c) => ({ [k]: c[k] ? 0 : v }),
  show: { [k]: show },
  kind: "still",
  rest: 0.5,
});
const move = (name: string, m: Motion, rest: number): EffectTile => ({
  name,
  on: (c) => c.motion === m,
  toggle: (c) => ({ motion: c.motion === m ? "none" : m }),
  show: { motion: m },
  kind: "motion",
  rest,
});
/** The effects as the library shows them, in families. */
const EFFECT_GROUPS: { name: string; tiles: EffectTile[] }[] = [
  {
    name: "Light and lens",
    tiles: [
      amount("Vignette", "vignette", 0.6),
      amount("Soft glow", "glow", 0.6, 0.8),
      amount("Light leak", "leak", 0.6, 0.75),
      amount("Blur", "blur", 0.35),
      amount("Edge blur", "focus", 0.7, 0.9),
      amount("Cinema bars", "bars", 0.8),
    ],
  },
  {
    name: "Film and retro",
    tiles: [amount("Film grain", "grain", 0.6), amount("Dust and scratches", "dust", 0.6, 0.9), amount("Scan lines", "scan", 0.6, 0.9), amount("Colour split", "split", 0.5, 0.8)],
  },
  {
    name: "Movement",
    tiles: [
      move("Zoom in", "zoomIn", 0.9),
      move("Zoom out", "zoomOut", 0.1),
      move("Pan left", "panLeft", 0.85),
      move("Pan right", "panRight", 0.85),
      move("Pan up", "panUp", 0.85),
      move("Pan down", "panDown", 0.85),
      move("Handheld sway", "sway", 0.4),
      move("Pulse", "pulse", 0.02),
      move("Shake", "shake", 0.3),
    ],
  },
  {
    name: "Fades",
    tiles: [
      {
        name: "Fade in",
        on: (c) => !!c.fadeIn,
        toggle: (c) => ({ fadeIn: c.fadeIn ? 0 : 0.5 }),
        show: { fadeIn: 1.2 },
        kind: "fadeIn",
        rest: 0.15,
      },
      {
        name: "Fade out",
        on: (c) => !!c.fadeOut,
        toggle: (c) => ({ fadeOut: c.fadeOut ? 0 : 0.5 }),
        show: { fadeOut: 1.2 },
        kind: "fadeOut",
        rest: 0.85,
      },
    ],
  },
];
/** The filters as the library shows them, in families. */
const LOOK_GROUPS: { name: string; looks: readonly Look[] }[] = [
  { name: "Clean", looks: ["none", "vivid", "punch", "neon"] },
  { name: "Warm", looks: ["warm", "golden", "ember", "rose"] },
  { name: "Cool", looks: ["cool", "frost", "teal", "dusk"] },
  { name: "Black and white", looks: ["mono", "noir", "sepia"] },
  { name: "Soft and film", looks: ["vintage", "fade", "matte", "pastel"] },
];

/** A family of tiles in the library: its name, how many, then the tiles. */
function Group({ name, count, children }: { name: string; count: number; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5" data-group={name}>
      <h3 className="flex items-baseline gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--ed-text-3)]">
        {name}
        <span className={cx(mono, "text-[10.5px] tracking-normal text-[var(--ed-text-3)] opacity-70")}>{count}</span>
      </h3>
      {children}
    </section>
  );
}

const grid2 = "grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-x-3 gap-y-4";
/** A tile's picture: about 16:9, and always a whole number of pixels high (an aspect ratio gave heights like 77.6 px). */
const wide = "h-20 w-full";
const grid3 = "grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-x-2.5 gap-y-3";

/** A small pill over a picture: a duration, a size. */
const Chip = ({ children }: { children: ReactNode }) => <span className={cx(mono, "rounded-[5px] bg-black/70 px-1.5 py-px text-[10px] text-white/90 backdrop-blur-sm")}>{children}</span>;

/* ---------- the library's rail ---------- */

export function LibraryRail({ tab, onTab }: { tab: LibraryTab; onTab: (t: LibraryTab) => void }) {
  return (
    <UITabs orientation="vertical" value={tab} onValueChange={(v) => onTab(v as LibraryTab)} className="w-[60px] shrink-0 gap-0" data-rail>
      <TabsList variant="line" aria-label="Library" className="h-full w-full flex-col justify-start gap-1 overflow-y-auto p-0 py-1">
        {LIBRARY_TABS.map(({ id, name, Icon: I }) => {
          const on = tab === id;
          return (
            <TabsTrigger
              key={id}
              value={id}
              data-tab={id}
              className="group/rail h-auto w-[54px] flex-none flex-col justify-center gap-1 rounded-[10px] border-0 px-0 py-2 text-[10.5px] leading-3 font-medium text-[var(--ed-text-3)] after:hidden hover:bg-transparent hover:text-foreground data-active:font-medium data-active:text-foreground data-active:shadow-none data-active:hover:bg-transparent data-active:hover:text-foreground dark:text-[var(--ed-text-3)] group-data-vertical/tabs:w-[54px] group-data-vertical/tabs:justify-center"
            >
              <span className={cx("grid h-8 w-10 place-items-center rounded-[9px] transition-colors duration-150", on ? "bg-[var(--ed-accent-soft)] text-[var(--ed-accent-hi)]" : "group-hover/rail:bg-accent")}>
                <I className="size-5" weight={on ? "fill" : "regular"} aria-hidden="true" />
              </span>
              {name}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </UITabs>
  );
}

/* ---------- the library ---------- */

export interface LibraryProps {
  /** A change under the pointer, to look at in the viewer (null: no longer). */
  onPreview: (ask: PreviewAsk | null) => void;
  /** A change clicked: make it (one undo step), then show it. */
  onCommit: (ask: PreviewAsk) => void;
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
  onAddOverlay: (o: { kind: "image"; media: string; info: ImageMedia } | { kind: "sticker"; sticker: StickerId } | { kind: "video"; media: string; info: VideoMedia }) => void;
  /** Choose another song or sound from this computer, to add beside the music at the playhead. */
  onAddSound: () => void;
  /** A voice-over: its state, and starting, stopping (keeping it) or cancelling it. */
  voice: VoiceState;
  onVoice: (what: "start" | "stop" | "cancel") => void;
  /** Choose a picture from this computer for a logo. */
  onImportPicture: () => void;
  /** Small decoded logos, for the Media tab. */
  pictureThumbs: Record<string, ImageBitmap>;
  /** The sans family, for the words on stickers. */
  stickerFont: string;
  onSelect: (s: Selection) => void;
  disabled: boolean;
}

const overlaysFullOf = (p: EditProject) => p.overlays.length >= EDIT_LIMITS.overlays;
/** Every effect amount, off: a template's picture starts from a clean clip. */
const NO_AMOUNTS = Object.fromEntries(CLIP_AMOUNTS.map((k) => [k, 0])) as Record<ClipAmount, number>;

/** Which clip a one-click tile applies to, said in one line. */
function Target({ clip, project }: { clip: Clip | undefined; project: EditProject }) {
  if (project.clips.length === 0) return <Hint>Add a clip first.</Hint>;
  const i = clip ? project.clips.indexOf(clip) : -1;
  return (
    <p className="flex items-center gap-1.5 rounded-[9px] bg-[var(--ed-panel-2)] px-2.5 py-2 text-[11.5px] text-[var(--ed-text-2)]">
      <InfoIcon size={14} className="shrink-0 text-[var(--ed-text-3)]" aria-hidden="true" />
      {clip ? (
        <span>
          Applies to <span className="font-medium text-[var(--ed-text)]">Clip {i + 1}</span>
        </span>
      ) : (
        <span>Applies to the clip under the playhead</span>
      )}
    </p>
  );
}

export function Library(p: LibraryProps) {
  const { project, clip, cut, apply } = p;
  const noClip = project.clips.length === 0;
  const videos = Object.entries(project.media).filter((e): e is [string, VideoMedia] => e[1].kind === "video");
  const videoLayersFull = overlaysFullOf(project) || project.overlays.filter((o) => o.kind === "video").length >= EDIT_LIMITS.videoOverlays;
  const soundsFull = project.sounds.length >= EDIT_LIMITS.sounds;
  const images = Object.entries(project.media).filter((e): e is [string, ImageMedia] => e[1].kind === "image");
  const overlaysFull = project.overlays.length >= EDIT_LIMITS.overlays;
  const music = project.music;
  const songInfo = music ? project.media[music.media] : undefined;
  const musicInfo = songInfo?.kind === "audio" ? songInfo : undefined;
  const sample = clip ?? project.clips[0];
  const sampleThumbs = sample ? p.thumbs[sample.media] : undefined;
  const tab = LIBRARY_TABS.find((t) => t.id === p.tab) ?? LIBRARY_TABS[0];

  return (
    <div className="flex h-full min-h-0 flex-col" data-library>
      <PanelHeader title={tab.name}>
        {p.tab === "media" ? (
          <ToolButton icon={UploadSimpleIcon} onClick={p.onImportPicture} disabled={overlaysFull || p.disabled} tip="A logo or picture from this computer (PNG, JPEG or WebP)" data-import-picture>
            Import
          </ToolButton>
        ) : p.tab === "audio" ? (
          <ToolButton icon={PlusIcon} onClick={p.onAddMusic} disabled={p.disabled} tip="A song from this computer">
            {music ? "Replace" : "Add"}
          </ToolButton>
        ) : null}
      </PanelHeader>
      <ScrollArea className="min-h-0 flex-1">
      <fieldset key={p.tab} disabled={p.disabled} role="tabpanel" className={cx(fadeIn, "min-w-0 px-3 pb-4")}>
        {p.tab === "media" ? (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3">
              <Label>Recordings</Label>
              {videos.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-[12px] border border-dashed border-[var(--ed-line-3)] px-4 py-6 text-center">
                  <FilmStripIcon size={20} className="text-[var(--ed-text-3)]" aria-hidden="true" />
                  <Hint className="text-center">Record a turntable video in the studio, then choose &ldquo;Edit video…&rdquo;.</Hint>
                </div>
              ) : (
                <div className={grid2}>
                  {videos.map(([key, m]) => (
                    <Tile key={key} onClick={() => apply({ type: "addClip", media: key, info: m })} tip="Add to the end of the timeline" name={m.name} meta={`${m.width}×${m.height} · ${Math.round(m.fps)} fps`} badge={<Chip>{formatTime(m.duration)}</Chip>}>
                      <SheetThumb thumbs={p.thumbs[key]} at={0.1} className={cx(wide, "object-contain")} />
                    </Tile>
                  ))}
                </div>
              )}
            </div>
            {videos.length ? (
              <div className="flex flex-col gap-3" data-video-layers>
                <Label>Second video layer</Label>
                <div className={grid2}>
                  {videos.map(([key, m]) => (
                    <Tile key={key} onClick={() => p.onAddOverlay({ kind: "video", media: key, info: m })} disabled={videoLayersFull} tip="Lay it over the picture, from the playhead" name={m.name} meta="Picture in picture" badge={<Chip>{formatTime(m.duration)}</Chip>}>
                      <span className={cx("relative block bg-[radial-gradient(ellipse_at_30%_20%,#26262e,#0d0d10)]", wide)}>
                        <SheetThumb thumbs={p.thumbs[key]} at={0.1} className="absolute bottom-2 right-2 h-11 w-auto rounded-[4px] object-contain shadow-[0_4px_12px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.18)]" />
                      </span>
                    </Tile>
                  ))}
                </div>
                <Hint>A recording over the picture, small, in a corner: drag it, size it, or animate it like a logo. Up to {EDIT_LIMITS.videoOverlays} in a video.</Hint>
              </div>
            ) : null}
            <div className="flex flex-col gap-3">
              <Label>Logos</Label>
              <div className={grid2}>
                {images.map(([key, m]) => (
                  <Tile key={key} onClick={() => p.onAddOverlay({ kind: "image", media: key, info: m })} disabled={overlaysFull} tip="Add at the playhead" name={m.name} meta={`${m.width}×${m.height}`}>
                    <PictureThumb picture={p.pictureThumbs[key]} />
                  </Tile>
                ))}
              </div>
              <AddTile icon={UploadSimpleIcon} title="Import a logo" detail="PNG, JPEG or WebP, up to 25 MB · or drop it here" onClick={p.onImportPicture} disabled={overlaysFull} data-import-tile />
              <Hint>Use only logos and pictures you have the right to use. They stay on this computer.</Hint>
            </div>
          </div>
        ) : null}

        {p.tab === "templates" ? (
          <div className="flex flex-col gap-3" data-templates>
            {noClip ? <Hint>Add a clip first: a template dresses the clips that are there.</Hint> : <Hint>A whole look in one step. Hold the pointer over one to see it on your video; click to apply it. Your cuts, speed, overlays and sound are kept, and its titles are added only if you have none. Undo takes it all back.</Hint>}
            <div className={grid2}>
              {TEMPLATES.map((t) => {
                const ask = (): PreviewAsk | null => (project.clips.length ? { label: t.name, cmd: { type: "applyTemplate", template: t }, clipId: project.clips[0].id, kind: "all" } : null);
                return (
                  <Tile
                    key={t.id}
                    add={false}
                    disabled={noClip}
                    name={t.name}
                    meta={t.hint}
                    onHover={(on) => p.onPreview(on ? ask() : null)}
                    onClick={() => {
                      const a = ask();
                      if (a) p.onCommit(a);
                    }}
                  >
                    {(hover) => (sample ? <ClipLook thumbs={sampleThumbs} clip={{ ...sample, ...NO_AMOUNTS, ...t.amounts, ...t.adjust, look: t.look, motion: t.motions[0] }} moving={hover && t.motions[0] !== "none"} rest={0.5} className={wide} /> : <span className={cx("block bg-black", wide)} />)}
                  </Tile>
                );
              })}
            </div>
          </div>
        ) : null}

        {p.tab === "stickers" ? (
            <div className="flex flex-col gap-3">
              <Hint>Click one to add it at the playhead, then drag it on the picture.</Hint>
              {STICKER_GROUPS.map((group) => (
                <Group key={group} name={STICKER_GROUP_NAME[group]} count={STICKERS.filter((id) => STICKER_DEFS[id].group === group).length}>
                  <div className={grid3}>
                    {STICKERS.filter((id) => STICKER_DEFS[id].group === group).map((id) => (
                      <Tile key={id} onClick={() => p.onAddOverlay({ kind: "sticker", sticker: id })} disabled={overlaysFull} tip="Add at the playhead" name={STICKER_DEFS[id].name}>
                        <StickerThumb id={id} color="amber" font={p.stickerFont} />
                      </Tile>
                    ))}
                  </div>
                </Group>
              ))}
            </div>
          ) : null}

          {p.tab === "audio" ? (
          <div className="flex flex-col gap-3">
            {music && musicInfo ? (
              <button type="button" onClick={() => p.onSelect({ kind: "music" })} className="flex items-center gap-3 rounded-[12px] bg-[var(--ed-panel-2)] p-3 text-left transition-colors hover:bg-[var(--ed-raised)]">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-[color-mix(in_srgb,var(--ed-music)_22%,#101411)] text-[#6ee7b7]">
                  <MusicNotesIcon size={20} weight="fill" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium text-[var(--ed-text)]">{musicInfo.name}</span>
                  <span className={cx(mono, "block text-[11px] leading-4 text-[var(--ed-text-3)]")}>
                    {formatTime(musicInfo.duration)} · {Math.round(music.volume * 100)}%
                  </span>
                </span>
                <CaretRightIcon size={14} className="text-[var(--ed-text-3)]" aria-hidden="true" />
              </button>
            ) : null}
            <AddTile icon={MusicNotesIcon} title={music ? "Replace the music" : "Add music"} detail="MP3, M4A, WAV or FLAC, up to 60 MB · or drop it here" onClick={p.onAddMusic} />
            <Hint>It must be yours to use: platforms may mute or claim a video with music you do not have the rights to.</Hint>

            <Label className="mt-2">Voice-over</Label>
            {p.voice.state === "recording" ? (
              <div className="flex items-center gap-2.5 rounded-[12px] bg-[color-mix(in_srgb,var(--ed-danger)_12%,var(--ed-panel-2))] p-3" role="status" data-voice-recording>
                <RecordIcon size={16} weight="fill" className="shrink-0 animate-pulse text-[var(--ed-danger)] motion-reduce:animate-none" aria-hidden="true" />
                <VoiceMeter voice={p.voice} />
                <IconButton small icon={StopIcon} onClick={() => p.onVoice("stop")} tip="Stop and keep it" data-voice-stop />
                <IconButton small icon={TrashIcon} onClick={() => p.onVoice("cancel")} tip="Stop and throw it away" data-voice-cancel />
              </div>
            ) : (
              <AddTile icon={MicrophoneIcon} title={p.voice.state === "starting" ? "Waiting for the microphone…" : "Record a voice-over"} detail={`From the playhead, up to ${Math.round(EDIT_LIMITS.voiceSeconds / 60)} minutes · the video plays silently while you speak`} onClick={() => p.onVoice("start")} disabled={!p.voice.can || soundsFull || noClip || p.voice.state === "starting"} data-voice-start />
            )}
            <Hint>{p.voice.can ? "Your browser asks to use the microphone. What you record stays on this computer: it is never uploaded." : "This browser cannot record a microphone. You can still add a recording of your voice as a sound, below."}</Hint>

            <Label className="mt-2">Other sounds</Label>
            {project.sounds.map((x) => {
              const info = project.media[x.media];
              return (
                <button key={x.id} type="button" onClick={() => p.onSelect({ kind: "sound", id: x.id })} className="flex items-center gap-3 rounded-[12px] bg-[var(--ed-panel-2)] p-2.5 text-left transition-colors hover:bg-[var(--ed-raised)]" data-sound-row={x.id}>
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[color-mix(in_srgb,var(--ed-info)_20%,#101418)] text-[var(--ed-info)]">
                    {x.kind === "voice" ? <MicrophoneIcon size={16} weight="fill" aria-hidden="true" /> : <WaveformIcon size={16} weight="bold" aria-hidden="true" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium text-[var(--ed-text)]">{info?.name ?? "Sound"}</span>
                    <span className={cx(mono, "block text-[11px] leading-4 text-[var(--ed-text-3)]")}>
                      {formatTime(x.start)} to {formatTime(x.end)} · {Math.round(x.volume * 100)}%
                    </span>
                  </span>
                  <CaretRightIcon size={14} className="text-[var(--ed-text-3)]" aria-hidden="true" />
                </button>
              );
            })}
            <AddTile icon={WaveformIcon} title="Add a sound" detail="Another song, a sound or a recorded voice · placed at the playhead" onClick={p.onAddSound} disabled={soundsFull} data-add-sound />
            <Hint>Up to {EDIT_LIMITS.sounds} sounds play with the music, each from where you put it. The same rule holds: only what is yours to use.</Hint>
          </div>
        ) : null}

        {p.tab === "text" ? (
          <div className={grid2}>
            {TITLE_PRESETS.map((t) => (
              <Tile key={t.name} onClick={() => p.onAddTitle(t.preset)} tip="Add at the playhead" name={t.name} meta={t.hint}>
                <span className={cx("grid", wide, "bg-[radial-gradient(ellipse_at_30%_20%,#26262e,#0d0d10)]", t.preset.place === "top" ? "items-start pt-3" : t.preset.place === "bottom" ? "items-end pb-3" : "items-center", "justify-items-center")}>
                  <span className={cx(t.preset.style === "serif" ? "font-[family-name:var(--font-title-serif)]" : "font-[family-name:var(--font-geist-sans)]", t.preset.size === "l" ? "text-[19px]" : t.preset.size === "m" ? "text-[14px]" : "text-[11px]", t.preset.box && "rounded-[3px] bg-black/80 px-2 py-0.5", "font-semibold text-white")}>{t.name}</span>
                </span>
              </Tile>
            ))}
          </div>
        ) : null}

        {p.tab === "transitions" ? (
            <div className="flex flex-col gap-3">
              {project.clips.length < 2 ? (
                <Hint>A transition goes between two clips. Add or split a clip first.</Hint>
              ) : (
                <p className="flex items-center gap-1.5 rounded-[9px] bg-[var(--ed-panel-2)] px-2.5 py-2 text-[11.5px] text-[var(--ed-text-2)]">
                  <InfoIcon size={14} className="shrink-0 text-[var(--ed-text-3)]" aria-hidden="true" />
                  {cut ? (
                    <span>
                      Between{" "}
                      <span className="font-medium text-[var(--ed-text)]">
                        clips {project.clips.indexOf(cut)} and {project.clips.indexOf(cut) + 1}
                      </span>
                    </span>
                  ) : (
                    <span>The cut nearest the playhead. Click a cut on the timeline to choose another.</span>
                  )}
                </p>
              )}
              {TRANSITION_GROUPS.map((group) => (
                <Group key={group.name} name={group.name} count={group.kinds.length}>
                  <div className={grid2}>
                    {group.kinds.map((k) => {
                      const name = k ? TRANSITION_NAME[k] : "None (cut)";
                      // the cut it goes on: the clip after it, and the one before (for the tile's picture)
                      const after = cut ?? (project.clips.length >= 2 ? p.cutTarget() : undefined);
                      const before = after ? project.clips[project.clips.indexOf(after) - 1] : undefined;
                      const ask = (): PreviewAsk | null => {
                        const c = p.cutTarget();
                        return c
                          ? {
                              label: name,
                              cmd: { type: "transition", id: c.id, kind: k },
                              clipId: c.id,
                              kind: "transition",
                            }
                          : null;
                      };
                      return (
                        <Tile
                          key={k ?? "none"}
                          add={false}
                          active={!!cut && (cut.transition?.kind ?? null) === k}
                          disabled={project.clips.length < 2}
                          name={name}
                          onHover={(on) => p.onPreview(on ? ask() : null)}
                          onClick={() => {
                            const a = ask();
                            if (!a) return;
                            p.onSelect({ kind: "clip", id: a.clipId });
                            p.onCommit(a);
                          }}
                        >
                          {(hover) =>
                            after && before ? (
                              <TransitionLook kind={k} a={before} b={after} thumbsA={p.thumbs[before.media]} thumbsB={p.thumbs[after.media]} moving={hover} className={wide} />
                            ) : (
                              <span className={cx("block bg-black", wide)} aria-hidden="true" />
                            )
                          }
                        </Tile>
                      );
                    })}
                  </div>
                </Group>
              ))}
              <Button
                disabled={project.clips.length < 2 || !cut?.transition}
                onClick={() =>
                  cut?.transition &&
                  apply({
                    type: "transitionAll",
                    kind: cut.transition.kind,
                    duration: cut.transition.duration,
                  })
                }
              >
                Use this one at every cut
              </Button>
            </div>
          ) : null}

          {p.tab === "effects" ? (
            <div className="flex flex-col gap-3">
              <Target clip={clip} project={project} />
              <Hint>Hold the pointer over one to see it in the viewer. Click to apply it.</Hint>
              {EFFECT_GROUPS.map((group) => (
                <Group key={group.name} name={group.name} count={group.tiles.length}>
                  <div className={grid2}>
                    {group.tiles.map((fx) => {
                      const active = !!clip && fx.on(clip);
                      // what clicking would do to the clip it applies to: switch the effect on, or off
                      const ask = (): PreviewAsk | null => {
                        const c = p.target();
                        return c
                          ? {
                              label: fx.on(c) ? `${fx.name} off` : fx.name,
                              cmd: {
                                type: "clip",
                                id: c.id,
                                patch: fx.toggle(c),
                              },
                              clipId: c.id,
                              kind: fx.kind,
                            }
                          : null;
                      };
                      return (
                        <Tile
                          key={fx.name}
                          add={false}
                          active={active}
                          disabled={noClip}
                          name={fx.name}
                          tip={active ? "On: click to switch it off" : "Click to switch it on"}
                          onHover={(on) => p.onPreview(on ? ask() : null)}
                          onClick={() => {
                            const a = ask();
                            if (!a) return;
                            p.onSelect({ kind: "clip", id: a.clipId });
                            p.onCommit(a);
                          }}
                        >
                          {(hover) =>
                            sample ? (
                              <ClipLook thumbs={sampleThumbs} clip={{ ...sample, ...fx.show }} moving={hover && fx.kind !== "still"} rest={fx.rest} className={wide} />
                            ) : (
                              <span className={cx("block bg-black", wide)} />
                            )
                          }
                        </Tile>
                      );
                    })}
                  </div>
                </Group>
              ))}
            </div>
          ) : null}

          {p.tab === "filters" ? (
            <div className="flex flex-col gap-3">
              <Target clip={clip} project={project} />
              {LOOK_GROUPS.map((group) => (
                <Group key={group.name} name={group.name} count={group.looks.length}>
                  <div className={grid2}>
                    {group.looks.map((l) => (
                      <Tile
                        key={l}
                        add={false}
                        active={clip?.look === l}
                        disabled={noClip}
                        name={LOOK_NAME[l]}
                        onHover={(on) => {
                          const c = on ? p.target() : undefined;
                          p.onPreview(
                            c
                              ? {
                                  label: LOOK_NAME[l],
                                  cmd: {
                                    type: "clip",
                                    id: c.id,
                                    patch: { look: l },
                                  },
                                  clipId: c.id,
                                  kind: "still",
                                }
                              : null,
                          );
                        }}
                        onClick={() => {
                          const c = p.target();
                          if (!c) return;
                          p.onSelect({ kind: "clip", id: c.id });
                          p.onCommit({
                            label: LOOK_NAME[l],
                            cmd: { type: "clip", id: c.id, patch: { look: l } },
                            clipId: c.id,
                            kind: "still",
                          });
                        }}
                      >
                        {sample ? <ClipLook thumbs={sampleThumbs} clip={{ ...sample, look: l }} moving={false} className={wide} /> : <span className={cx("block bg-black", wide)} />}
                      </Tile>
                    ))}
                  </div>
                </Group>
              ))}
            </div>
          ) : null}

          {p.tab === "adjust" ? (
          <div className="flex flex-col gap-3">
            <Target clip={clip} project={project} />
            {clip ? (
              <Card title="Colour">
                <AdjustRows clip={clip} apply={apply} />
              </Card>
            ) : null}
          </div>
        ) : null}
      </fieldset>
      </ScrollArea>
    </div>
  );
}

const PCT: NumberSpec = { min: -100, max: 100, step: 1, unit: "" };
const PCT0: NumberSpec = { min: 0, max: 100, step: 1, unit: "%" };
const SECS = (max: number): NumberSpec => ({ min: 0, max, step: 0.1, decimals: 1, unit: " s" });

function AdjustRows({ clip, apply }: { clip: Clip; apply: Apply }) {
  const set = (k: "brightness" | "contrast" | "saturation") => (v: number) => apply({ type: "clip", id: clip.id, patch: { [k]: v / 100 } }, `clip-${k}-${clip.id}`);
  return (
    <>
      <PropRow label="Brightness" value={Math.round(clip.brightness * 100)} spec={PCT} onChange={set("brightness")} field="brightness" />
      <PropRow label="Contrast" value={Math.round(clip.contrast * 100)} spec={PCT} onChange={set("contrast")} field="contrast" />
      <PropRow label="Saturation" value={Math.round(clip.saturation * 100)} spec={PCT} onChange={set("saturation")} field="saturation" />
      <div className="mt-1 flex justify-end">
        <Button icon={ArrowCounterClockwiseIcon} disabled={!clip.brightness && !clip.contrast && !clip.saturation} onClick={() => apply({ type: "clip", id: clip.id, patch: { brightness: 0, contrast: 0, saturation: 0 } })}>
          Reset
        </Button>
      </div>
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

/** The transform's fields as they are shown: names as in motion-graphics tools, in percent and degrees. */
const FIELD: Record<TransformField, { text: string; spec: NumberSpec; k: number }> = {
  x: { text: "Position X", spec: { min: -100, max: 100, step: 0.5, decimals: 1, unit: "%" }, k: 100 },
  y: { text: "Position Y", spec: { min: -100, max: 100, step: 0.5, decimals: 1, unit: "%" }, k: 100 },
  scale: { text: "Scale", spec: { min: 5, max: 500, step: 1, unit: "%" }, k: 100 },
  rotation: { text: "Rotation", spec: { min: -180, max: 180, step: 1, unit: "°" }, k: 1 },
  opacity: { text: "Opacity", spec: { min: 0, max: 100, step: 1, unit: "%" }, k: 100 },
};

/**
 * Position, scale, rotation and opacity, with keyframes. Without keyframes the fields set the item
 * as a whole. With them, a change sets the keyframe at the playhead, or makes one there: the item
 * then moves between its keyframes over time.
 */
function TransformCard({ project, target, clock, apply, seek }: { project: EditProject; target: ItemRef; clock: Clock; apply: Apply; seek: (t: number) => void }) {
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
    <Card
      title="Transform"
      action={
        <span className="flex items-center gap-0.5 rounded-[8px] bg-[var(--ed-bg)] p-0.5">
          <IconButton small icon={CaretLeftIcon} disabled={prev === undefined} onClick={() => prev !== undefined && seek(prev)} tip="Previous keyframe" data-key-prev />
          <IconButton
            small
            icon={DiamondIcon}
            active={ki >= 0}
            disabled={!inside}
            onClick={() => apply({ type: "keyframe", target, at: clock.get(), op: ki >= 0 ? "remove" : "add" })}
            tip={ki >= 0 ? "Remove the keyframe at the playhead" : "Add a keyframe at the playhead"}
            data-key-toggle
          />
          <IconButton small icon={CaretRightIcon} disabled={next === undefined} onClick={() => next !== undefined && seek(next)} tip="Next keyframe" data-key-next />
        </span>
      }
    >
      {(Object.keys(FIELD) as TransformField[]).map((f) => (
        <PropRow key={f} label={FIELD[f].text} value={Math.round(T[f] * FIELD[f].k * 10) / 10} spec={FIELD[f].spec} onChange={set(f)} disabled={locked} field={`tf-${f}`} />
      ))}
      <Hint className="mt-1">
        {locked
          ? "Move the playhead into this item to change its keyframes."
          : keyed
            ? `${it.keys.length} keyframe${it.keys.length === 1 ? "" : "s"}. ${ki >= 0 ? "Changes here set this keyframe." : "A change here adds a keyframe at the playhead."}`
            : "Drag it on the picture, or set it here. Add a keyframe (the diamond) to animate it."}
      </Hint>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {ki >= 0 ? (
          <Segmented
            label="Ease"
            className="w-[150px]"
            value={it.keys[ki].ease}
            options={[
              { value: "smooth", label: "Smooth", tip: "Eases in and out of this keyframe" },
              { value: "linear", label: "Linear", tip: "Moves at an even speed to the next keyframe" },
            ]}
            onChange={(e) => apply({ type: "keyEase", target, at: clock.get(), ease: e })}
          />
        ) : null}
        <span className="flex-1" />
        {keyed ? (
          <Button onClick={() => apply({ type: "clearKeys", target, at: clock.get() })} data-key-clear>
            Clear keyframes
          </Button>
        ) : null}
        <IconButton icon={ArrowCounterClockwiseIcon} disabled={locked} onClick={() => apply({ type: "transform", target, at: clock.get(), patch: { ...IDENTITY } })} tip="Reset the transform" />
      </div>
    </Card>
  );
}

/** From and to, for a title or an overlay. */
function TimingCard({ start, end, fps, total, clock, set }: { start: number; end: number; fps: number; total: number; clock: Clock; set: (patch: { start?: number; end?: number }, key?: string) => void }) {
  const spec: NumberSpec = { min: 0, max: EDIT_LIMITS.totalSeconds, step: 1 / fps, decimals: 2, unit: " s" };
  return (
    <Card title="Timing">
      <PropRow label="Starts at" value={start} spec={spec} slider={false} onChange={(v) => set({ start: v }, "start")} field="start" />
      <PropRow label="Ends at" value={end} spec={spec} slider={false} onChange={(v) => set({ end: v }, "end")} field="end" />
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <Button onClick={() => set({ start: clock.get() })} tip="Start at the playhead">
          From here
        </Button>
        <Button onClick={() => set({ end: clock.get() })} tip="End at the playhead">
          To here
        </Button>
        <Button onClick={() => set({ start: 0, end: Math.max(total, EDIT_LIMITS.minClip) })} tip="The whole video">
          Whole
        </Button>
      </div>
    </Card>
  );
}

/** A label on the left and a control on the right, in a card. */
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid min-h-8 grid-cols-[84px_1fr] items-center gap-3">
    <span className="text-[12.5px] text-[var(--ed-text-2)]">{label}</span>
    {children}
  </div>
);

type ClipTab = "basic" | "colour" | "effects" | "transition";
const CROP_NAME: Record<(typeof CROPS)[number], string> = { cropL: "Left", cropR: "Right", cropT: "Top", cropB: "Bottom" };
type ItemTab = "style" | "animate";

export function Inspector({ project, sel, count, clock, fps, apply, onTab, seek }: InspectorProps) {
  // each kind of item keeps the tab it was last on
  const [tabs, setTabs] = useState<{ clip: ClipTab; title: ItemTab; overlay: ItemTab }>({ clip: "basic", title: "style", overlay: "style" });
  const clip = sel?.kind === "clip" ? project.clips.find((c) => c.id === sel.id) : undefined;
  const title = sel?.kind === "title" ? project.titles.find((t) => t.id === sel.id) : undefined;
  const overlay = sel?.kind === "overlay" ? project.overlays.find((o) => o.id === sel.id) : undefined;
  const many =
    count > 1 ? (
      <div className="mx-3 mb-3 flex items-start gap-2 rounded-[10px] bg-[var(--ed-accent-soft)] px-3 py-2.5 text-[11.5px] leading-relaxed text-[var(--ed-text)]" data-multi>
        <InfoIcon size={14} className="mt-px shrink-0 text-[var(--ed-accent-hi)]" aria-hidden="true" />
        <span>
          {count} items selected. <Kbd>⌘C</Kbd> copies, <Kbd>⌘X</Kbd> cuts, <Kbd>⌫</Kbd> deletes them all. Below: the last one.
        </span>
      </div>
    ) : null;
  const music = project.music;
  const songInfo = music ? project.media[music.media] : undefined;
  const musicInfo = songInfo?.kind === "audio" ? songInfo : undefined;
  const frame = outputFrame(project);
  const total = totalLength(project);
  const body = (key: string, children: ReactNode) => (
    <div key={key} className={cx(fadeIn, "flex flex-col gap-2.5 px-3 pb-4 pt-3")}>
      {children}
    </div>
  );

  if (clip) {
    const i = project.clips.findIndex((c) => c.id === clip.id);
    const info = project.media[clip.media];
    const set = (patch: ClipPatch, key?: string) => apply({ type: "clip", id: clip.id, patch }, key ? `clip-${key}-${clip.id}` : undefined);
    const len = transitionInto(project, i);
    const dur = info?.kind === "video" ? info.duration : clip.out;
    const pointSpec: NumberSpec = { min: 0, max: dur, step: 1 / (info?.kind === "video" ? info.fps : fps), decimals: 3, unit: " s" };
    const tab = tabs.clip;
    return (
      <div data-inspector="clip">
        <PanelHeader icon={FilmStripIcon} title={`Clip ${i + 1}`} sub={info?.name} />
        {many}
        <Tabs
          label="Clip properties"
          value={tab}
          options={[
            { value: "basic", label: "Basic" },
            { value: "colour", label: "Colour" },
            { value: "effects", label: "Effects" },
            { value: "transition", label: "Transition" },
          ]}
          onChange={(v) => setTabs((t) => ({ ...t, clip: v }))}
        />
        {tab === "basic"
          ? body(
              "basic",
              <>
                <Card title={clip.hold > 0 ? "Freeze frame" : "Trim"}>
                  <p className={cx(mono, "mb-1 text-[11px] leading-4 text-[var(--ed-text-3)]")}>
                    {info?.kind === "video" ? `${info.width}×${info.height} · ${Math.round(info.fps)} fps · ` : ""}
                    {formatTime(clipDuration(clip))}
                    {clip.hold > 0 ? ` (the picture at ${formatTime(clip.in)})` : clip.speed !== 1 ? ` (${formatTime(clip.out - clip.in)} of the recording)` : ""}
                  </p>
                  {clip.hold > 0 ? (
                    <>
                      <PropRow label="Hold for" value={clip.hold} spec={{ min: EDIT_LIMITS.minClip, max: EDIT_LIMITS.holdMax, step: 0.1, decimals: 1, unit: " s" }} onChange={(v) => set({ hold: v }, "hold")} field="hold" />
                      <Hint>One picture of the recording, held still. Drag its edges on the timeline, or set its length here.</Hint>
                    </>
                  ) : (
                    <>
                      <PropRow label="In point" value={clip.in} spec={pointSpec} slider={false} onChange={(v) => apply({ type: "trim", id: clip.id, in: v, out: clip.out }, `trim-in-${clip.id}`)} field="trim-in" hint="Where the clip starts in its recording" />
                      <PropRow label="Out point" value={clip.out} spec={pointSpec} slider={false} onChange={(v) => apply({ type: "trim", id: clip.id, in: clip.in, out: v }, `trim-out-${clip.id}`)} field="trim-out" hint="Where it ends in its recording" />
                    </>
                  )}
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    <Button icon={ArrowLeftIcon} disabled={i <= 0} onClick={() => apply({ type: "moveClip", id: clip.id, to: i - 1 })} tip="Move one place earlier">
                      Earlier
                    </Button>
                    <Button icon={ArrowRightIcon} disabled={i >= project.clips.length - 1} onClick={() => apply({ type: "moveClip", id: clip.id, to: i + 1 })} tip="Move one place later">
                      Later
                    </Button>
                    <Button icon={StackPlusIcon} onClick={() => apply({ type: "duplicateClip", id: clip.id })} tip="A copy right after it">
                      Copy
                    </Button>
                  </div>
                </Card>
                {clip.hold > 0 ? null : (
                  <Card title="Speed">
                    <PropRow label="Speed" value={clip.speed} spec={{ min: EDIT_LIMITS.speedMin, max: EDIT_LIMITS.speedMax, step: 0.05, decimals: 2, unit: "×" }} onChange={(v) => set({ speed: v }, "speed")} field="speed" />
                    <Segmented className="mt-1" label="Speed presets" value={[0.5, 1, 1.5, 2].includes(clip.speed) ? clip.speed : null} options={[0.5, 1, 1.5, 2].map((v) => ({ value: v, label: `${v}×` }))} onChange={(v) => set({ speed: v })} />
                    <Row label="Ramp">
                      <Select label="Speed ramp" value={clip.ramp} options={RAMPS.map((r) => ({ value: r, label: RAMP_NAME[r] }))} onChange={(r) => set({ ramp: r })} data-ramp />
                    </Row>
                    <Row label="Direction">
                      <Segmented
                        label="Direction"
                        value={clip.reverse ? "back" : "on"}
                        options={[
                          { value: "on", label: "Forwards" },
                          { value: "back", label: "Reverse", tip: "Play the clip backwards" },
                        ]}
                        onChange={(v) => set({ reverse: v === "back" })}
                        data-direction
                      />
                    </Row>
                    {clip.ramp !== "none" ? <Hint>A ramp changes the speed along the clip; its length stays the same. A ramped clip cannot be split: set the ramp to None first.</Hint> : null}
                  </Card>
                )}
                <Card title="Frame">
                  <Segmented
                    label="Fit or fill"
                    value={clip.fit}
                    options={[
                      { value: "contain", label: "Fit", tip: "The whole picture, with black around it if its shape differs" },
                      { value: "cover", label: "Fill", tip: "Fill the frame; the picture's edges are cut off if its shape differs" },
                    ]}
                    onChange={(v) => set({ fit: v })}
                  />
                </Card>
                <Card
                  title="Crop"
                  action={
                    clip.cropL || clip.cropR || clip.cropT || clip.cropB ? (
                      <IconButton small icon={ArrowCounterClockwiseIcon} onClick={() => set({ cropL: 0, cropR: 0, cropT: 0, cropB: 0 })} tip="Show the whole picture again" data-crop-reset />
                    ) : undefined
                  }
                >
                  {CROPS.map((k) => (
                    <PropRow key={k} label={CROP_NAME[k]} value={Math.round(clip[k] * 1000) / 10} spec={{ min: 0, max: EDIT_LIMITS.cropMax * 100, step: 0.5, decimals: 1, unit: "%" }} onChange={(v) => set({ [k]: v / 100 }, k)} field={k} />
                  ))}
                  <Hint>Cuts the edges off the recording&apos;s picture. What is left is fitted to the frame (or fills it).</Hint>
                </Card>
                <TransformCard project={project} target={{ kind: "clip", id: clip.id }} clock={clock} apply={apply} seek={seek} />
              </>,
            )
          : null}
        {tab === "colour"
          ? body(
              "colour",
              <>
                <Card title="Filter">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 text-[13px] leading-[18px] font-medium text-foreground">{LOOK_NAME[clip.look]}</span>
                    <Button icon={PaletteIcon} onClick={() => onTab("filters")} tip="Choose a filter in the library">
                      Browse
                    </Button>
                  </div>
                </Card>
                <Card title="Adjust">
                  <AdjustRows clip={clip} apply={apply} />
                </Card>
              </>,
            )
          : null}
        {tab === "effects"
          ? body(
              "effects",
              <>
                <Card title="Look">
                  <PropRow label="Vignette" value={Math.round(clip.vignette * 100)} spec={PCT0} onChange={(v) => set({ vignette: v / 100 }, "vignette")} field="vignette" />
                  <PropRow label="Blur" value={Math.round(clip.blur * 100)} spec={PCT0} onChange={(v) => set({ blur: v / 100 }, "blur")} field="blur" />
                  <PropRow label="Film grain" value={Math.round(clip.grain * 100)} spec={PCT0} onChange={(v) => set({ grain: v / 100 }, "grain")} field="grain" />
                </Card>
                <Card title="Light and lens">
                  <PropRow label="Soft glow" value={Math.round(clip.glow * 100)} spec={PCT0} onChange={(v) => set({ glow: v / 100 }, "glow")} field="glow" />
                  <PropRow label="Light leak" value={Math.round(clip.leak * 100)} spec={PCT0} onChange={(v) => set({ leak: v / 100 }, "leak")} field="leak" />
                  <PropRow label="Edge blur" value={Math.round(clip.focus * 100)} spec={PCT0} onChange={(v) => set({ focus: v / 100 }, "focus")} field="focus" />
                  <PropRow label="Cinema bars" value={Math.round(clip.bars * 100)} spec={PCT0} onChange={(v) => set({ bars: v / 100 }, "bars")} field="bars" />
                </Card>
                <Card title="Film and retro">
                  <PropRow label="Dust" value={Math.round(clip.dust * 100)} spec={PCT0} onChange={(v) => set({ dust: v / 100 }, "dust")} field="dust" />
                  <PropRow label="Scan lines" value={Math.round(clip.scan * 100)} spec={PCT0} onChange={(v) => set({ scan: v / 100 }, "scan")} field="scan" />
                  <PropRow label="Colour split" value={Math.round(clip.split * 100)} spec={PCT0} onChange={(v) => set({ split: v / 100 }, "split")} field="split" />
                </Card>
                <Card title="Motion">
                  <Row label="Movement">
                    <Select label="Motion" value={clip.motion} options={(Object.keys(MOTION_NAME) as Motion[]).map((m) => ({ value: m, label: MOTION_NAME[m] }))} onChange={(m) => set({ motion: m })} data-motion />
                  </Row>
                  <PropRow label="Fade in" value={clip.fadeIn} spec={SECS(EDIT_LIMITS.clipFadeMax)} onChange={(v) => set({ fadeIn: v }, "fadeIn")} field="fadeIn" hint="From black, at the clip's start" />
                  <PropRow label="Fade out" value={clip.fadeOut} spec={SECS(EDIT_LIMITS.clipFadeMax)} onChange={(v) => set({ fadeOut: v }, "fadeOut")} field="fadeOut" hint="To black, at the clip's end" />
                </Card>
              </>,
            )
          : null}
        {tab === "transition"
          ? body(
              "transition",
              <Card title="Transition in">
                {i === 0 ? (
                  <Hint>The first clip has nothing before it. Use Fade in, under Effects.</Hint>
                ) : (
                  <>
                    <Row label="Kind">
                      <Select
                        label="Transition"
                        value={clip.transition?.kind ?? "none"}
                        options={[{ value: "none", label: "None (cut)" }, ...(Object.keys(TRANSITION_NAME) as TransitionKind[]).map((k) => ({ value: k, label: TRANSITION_NAME[k] }))]}
                        onChange={(k) => apply({ type: "transition", id: clip.id, kind: k === "none" ? null : (k as TransitionKind) })}
                        data-transition-kind
                      />
                    </Row>
                    {clip.transition ? (
                      <>
                        <PropRow label="Length" value={clip.transition.duration} spec={{ min: EDIT_LIMITS.transitionMin, max: EDIT_LIMITS.transitionMax, step: 0.1, decimals: 1, unit: " s" }} onChange={(v) => apply({ type: "transition", id: clip.id, kind: clip.transition!.kind, duration: v }, `transition-${clip.id}`)} field="transition" />
                        {len < clip.transition.duration - 1e-6 ? <Hint>Shortened to {len.toFixed(1)} s: a transition is at most half of the clips beside it.</Hint> : null}
                      </>
                    ) : null}
                    <Button icon={IntersectIcon} className="mt-1" onClick={() => onTab("transitions")}>
                      Browse transitions
                    </Button>
                  </>
                )}
              </Card>,
            )
          : null}
      </div>
    );
  }

  if (title) {
    const set = (patch: Partial<Omit<typeof title, "id">>, key?: string) => apply({ type: "title", id: title.id, patch }, key ? `title-${key}-${title.id}` : undefined);
    const tab = tabs.title;
    return (
      <div data-inspector="title">
        <PanelHeader icon={TextTIcon} title="Title" sub={title.text || "(empty)"} />
        {many}
        <Tabs
          label="Title properties"
          value={tab}
          options={[
            { value: "style", label: "Text" },
            { value: "animate", label: "Animate" },
          ]}
          onChange={(v) => setTabs((t) => ({ ...t, title: v }))}
        />
        {tab === "style"
          ? body(
              "style",
              <>
                <Card title="Text">
                  <TextInput type="text" maxLength={EDIT_LIMITS.titleChars} value={title.text} onChange={(e) => set({ text: e.target.value }, "text")} aria-label="Text" data-title-text />
                  <div className="mt-1.5 flex flex-col gap-1.5">
                    <Segmented label="Typeface" value={title.style} options={(["serif", "sans"] as TitleStyle[]).map((s) => ({ value: s, label: s === "serif" ? "Serif" : "Sans" }))} onChange={(s) => set({ style: s })} />
                    <Segmented label="Size" value={title.size} options={TITLE_SIZES.map((s) => ({ value: s, label: s === "s" ? "Small" : s === "m" ? "Medium" : "Large" }))} onChange={(s) => set({ size: s })} />
                    <Segmented label="Position" value={title.place} options={TITLE_PLACES.map((pl) => ({ value: pl, label: pl === "top" ? "Top" : pl === "middle" ? "Middle" : "Bottom" }))} onChange={(pl) => set({ place: pl })} />
                  </div>
                </Card>
                <Card title="Style">
                  <Row label="Colour">
                    <Swatches label="Colour" value={title.color} options={TITLE_COLORS} hex={TITLE_HEX} onChange={(c) => set({ color: c })} />
                  </Row>
                  <Row label="Background">
                    <Segmented label="Box" value={title.box ? "box" : "none"} options={[{ value: "none", label: "None" }, { value: "box", label: "Box", tip: "A dark box behind the text" }]} onChange={(v) => set({ box: v === "box" })} />
                  </Row>
                </Card>
                <TimingCard start={title.start} end={title.end} fps={fps} total={total} clock={clock} set={set} />
              </>,
            )
          : body(
              "animate",
              <>
                <Card title="In and out">
                  <Row label="Comes in">
                    <Select label="How the title comes in" value={title.animIn} options={TITLE_ANIMS.map((a) => ({ value: a, label: TITLE_ANIM_NAME[a] }))} onChange={(a) => set({ animIn: a })} data-anim-in />
                  </Row>
                  <Row label="Goes out">
                    <Select label="How the title goes out" value={title.animOut} options={TITLE_ANIMS.map((a) => ({ value: a, label: TITLE_ANIM_NAME[a] }))} onChange={(a) => set({ animOut: a })} data-anim-out />
                  </Row>
                  <Hint>Over its first and last half second. Move the playhead to the start of the title and press Play to see it.</Hint>
                </Card>
                <TransformCard project={project} target={{ kind: "title", id: title.id }} clock={clock} apply={apply} seek={seek} />
              </>,
            )}
      </div>
    );
  }

  if (overlay) {
    const set = (patch: { start?: number; end?: number; color?: TitleColor; in?: number }, key?: string) => apply({ type: "overlay", id: overlay.id, patch }, key ? `overlay-${key}-${overlay.id}` : undefined);
    const info = overlay.media ? project.media[overlay.media] : undefined;
    const sticker = overlay.kind === "sticker" && overlay.sticker ? overlay.sticker : null;
    const video = overlay.kind === "video" && info?.kind === "video" ? info : null;
    const tab = tabs.overlay;
    return (
      <div data-inspector="overlay">
        <PanelHeader icon={sticker ? StickerIcon : video ? PictureInPictureIcon : ImageSquareIcon} title={sticker ? "Sticker" : video ? "Video layer" : "Logo"} sub={sticker ? STICKER_DEFS[sticker].name : info?.name} />
        {many}
        <Tabs
          label="Overlay properties"
          value={tab}
          options={[
            { value: "style", label: sticker ? "Style" : video ? "Video" : "Picture" },
            { value: "animate", label: "Animate" },
          ]}
          onChange={(v) => setTabs((t) => ({ ...t, overlay: v }))}
        />
        {tab === "style"
          ? body(
              "style",
              <>
                <Card title={sticker ? "Sticker" : video ? "Recording" : "Picture"}>
                  {sticker ? (
                    <Row label="Colour">
                      <Swatches label="Colour" value={overlay.color} options={TITLE_COLORS} hex={STICKER_HEX} onChange={(c) => set({ color: c })} />
                    </Row>
                  ) : video ? (
                    <>
                      <p className={cx(mono, "mb-1 text-[11px] leading-4 text-[var(--ed-text-3)]")}>
                        {video.width}×{video.height} · {Math.round(video.fps)} fps · {formatTime(video.duration)}
                      </p>
                      <PropRow label="Starts at" value={overlay.in} spec={{ min: 0, max: Math.max(0, video.duration - EDIT_LIMITS.minClip), step: 1 / video.fps, decimals: 2, unit: " s" }} slider={false} onChange={(v) => set({ in: v }, "in")} field="overlay-in" hint="How far into the recording this layer begins" />
                      <Hint>A recording over the picture. Drag it on the picture, size it by its corners, or animate it under Animate. It cannot last longer than what is left of the recording.</Hint>
                    </>
                  ) : (
                    <>
                      {info?.kind === "image" ? (
                        <p className={cx(mono, "text-[11px] leading-4 text-[var(--ed-text-3)]")}>
                          {info.width}×{info.height} · {(info.bytes / 1e6).toFixed(1)} MB
                        </p>
                      ) : null}
                      <Hint>Use only logos and pictures you have the right to use. It stays on this computer.</Hint>
                    </>
                  )}
                </Card>
                <TimingCard start={overlay.start} end={overlay.end} fps={fps} total={total} clock={clock} set={set} />
              </>,
            )
          : body("animate", <TransformCard project={project} target={{ kind: "overlay", id: overlay.id }} clock={clock} apply={apply} seek={seek} />)}
      </div>
    );
  }

  const sound = sel?.kind === "sound" ? project.sounds.find((x) => x.id === sel.id) : undefined;
  const soundInfo = sound ? project.media[sound.media] : undefined;
  if (sound && soundInfo?.kind === "audio") {
    const set = (patch: { start?: number; end?: number; offset?: number; volume?: number; fadeIn?: number; fadeOut?: number }, key?: string) => apply({ type: "sound", id: sound.id, patch }, key ? `sound-${key}-${sound.id}` : undefined);
    return (
      <div data-inspector="sound">
        <PanelHeader icon={sound.kind === "voice" ? MicrophoneIcon : WaveformIcon} title={sound.kind === "voice" ? "Voice-over" : "Sound"} sub={`${soundInfo.name} · ${formatTime(soundInfo.duration)}`} />
        {many}
        {body(
          "sound",
          <>
            <Card title="Sound">
              <PropRow label="Volume" value={Math.round(sound.volume * 100)} spec={PCT0} onChange={(v) => set({ volume: v / 100 }, "volume")} field="sound-volume" />
              <PropRow label="Starts at" value={sound.offset} spec={{ min: 0, max: Math.max(0, soundInfo.duration - EDIT_LIMITS.minClip), step: 0.1, decimals: 1, unit: " s" }} onChange={(v) => set({ offset: v }, "offset")} field="sound-offset" hint="How far into the file it begins" />
            </Card>
            <Card title="Fades">
              <PropRow label="Fade in" value={sound.fadeIn} spec={SECS(EDIT_LIMITS.fadeMax)} onChange={(v) => set({ fadeIn: v }, "fadeIn")} field="sound-fadeIn" />
              <PropRow label="Fade out" value={sound.fadeOut} spec={SECS(EDIT_LIMITS.fadeMax)} onChange={(v) => set({ fadeOut: v }, "fadeOut")} field="sound-fadeOut" />
            </Card>
            <TimingCard start={sound.start} end={sound.end} fps={fps} total={total} clock={clock} set={set} />
            <Hint>{sound.kind === "voice" ? "Recorded here; it stays on this computer." : "It must be yours to use, like the music."} It plays with the music, and stops where the video ends.</Hint>
            <Button icon={TrashIcon} onClick={() => apply({ type: "removeSound", id: sound.id })} className="self-start" data-remove-sound>
              Remove this sound
            </Button>
          </>,
        )}
      </div>
    );
  }

  if (sel?.kind === "music" && music && musicInfo) {
    const set = (field: "volume" | "offset" | "fadeIn" | "fadeOut", k = 1) => (v: number) => apply({ type: "music", patch: { [field]: v / k } }, `music-${field}`);
    return (
      <div data-inspector="music">
        <PanelHeader icon={MusicNotesIcon} title="Music" sub={`${musicInfo.name} · ${formatTime(musicInfo.duration)}`} />
        {many}
        {body(
          "music",
          <>
            <Card title="Sound">
              <PropRow label="Volume" value={Math.round(music.volume * 100)} spec={PCT0} onChange={set("volume", 100)} field="volume" />
              <PropRow label="Starts at" value={music.offset} spec={{ min: 0, max: Math.max(0, musicInfo.duration - 0.1), step: 0.1, decimals: 1, unit: " s" }} onChange={set("offset")} field="offset" hint="How far into the song the video begins" />
            </Card>
            <Card title="Fades">
              <PropRow label="Fade in" value={music.fadeIn} spec={SECS(EDIT_LIMITS.fadeMax)} onChange={set("fadeIn")} field="fadeIn" />
              <PropRow label="Fade out" value={music.fadeOut} spec={SECS(EDIT_LIMITS.fadeMax)} onChange={set("fadeOut")} field="fadeOut" />
            </Card>
            <Hint>The music runs the length of the video. It must be yours to use: platforms may mute or claim a video with music you do not have the rights to, and crediting the artist is not permission.</Hint>
            <Button icon={TrashIcon} onClick={() => apply({ type: "removeMusic" })} className="self-start">
              Remove music
            </Button>
          </>,
        )}
      </div>
    );
  }

  return (
    <div data-inspector="project">
      <PanelHeader icon={MonitorPlayIcon} title="Project" sub={frame ? `${frame.width} × ${frame.height} · ${Math.round(frame.fps)} fps` : "No clips yet"} />
      {many}
      {body(
        "project",
        <>
          <Card title="Format">
            {frame ? (
              <dl className="grid grid-cols-[84px_1fr] gap-x-3 gap-y-1.5 text-[12.5px]">
                <dt className="text-[var(--ed-text-2)]">Size</dt>
                <dd className={cx(mono, "text-[12px] text-[var(--ed-text)]")}>
                  {frame.width} × {frame.height}
                </dd>
                <dt className="text-[var(--ed-text-2)]">Frame rate</dt>
                <dd className={cx(mono, "text-[12px] text-[var(--ed-text)]")}>{Math.round(frame.fps)} fps</dd>
                <dt className="text-[var(--ed-text-2)]">Length</dt>
                <dd className={cx(mono, "text-[12px] text-[var(--ed-text)]")}>{timecode(total, frame.fps)}</dd>
                <dt className="text-[var(--ed-text-2)]">Clips</dt>
                <dd className={cx(mono, "text-[12px] text-[var(--ed-text)]")}>{project.clips.length}</dd>
              </dl>
            ) : (
              <Hint>Add a recording to begin.</Hint>
            )}
          </Card>
          <Card title="Shape">
            <Segmented label="Shape" value={project.frame} options={FRAMES.map((f) => ({ value: f, label: FRAME_NAME[f] }))} onChange={(f) => apply({ type: "frame", frame: f })} />
            <Hint className="mt-1.5">Original is the first clip&apos;s shape. A clip of another shape is fitted whole, or set to Fill in its properties.</Hint>
          </Card>
          {project.markers.length ? (
            <Card title="Markers" action={<IconButton small icon={TrashIcon} onClick={() => apply({ type: "clearMarkers" })} tip="Remove every marker" data-clear-markers />}>
              <div className="flex flex-wrap gap-1.5">
                {project.markers.map((m) => (
                  <Button key={m} onClick={() => seek(m)} tip="Go to this marker" className={cx(mono, "h-7 px-2 text-[11.5px]")}>
                    {formatTime(m)}
                  </Button>
                ))}
              </div>
              <Hint className="mt-1.5">Dragged things stop at markers when snapping is on. Double-click a marker on the ruler to remove it.</Hint>
            </Card>
          ) : null}
          <div className="mt-4 flex flex-col items-center gap-2 px-6 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-[var(--ed-panel-2)] text-[var(--ed-text-3)]">
              <CursorClickIcon size={18} aria-hidden="true" />
            </span>
            <Hint className="text-center">Select a clip, a title, a logo or the music to edit it here.</Hint>
          </div>
        </>,
      )}
    </div>
  );
}

/** The editor's keys, for the shortcuts list. */
export const SHORTCUTS: [string, string[]][] = [
  ["Play or pause", ["Space"]],
  ["One frame back or on", ["←", "→"]],
  ["Start or end", ["Home", "End"]],
  ["Split at the playhead", ["S"]],
  ["Freeze the frame at the playhead", ["F"]],
  ["Marker at the playhead, on or off", ["M"]],
  ["Previous or next marker", ["⇧←", "⇧→"]],
  ["Snapping on or off", ["N"]],
  ["Delete the selection", ["⌫"]],
  ["Copy, cut, paste", ["⌘C", "⌘X", "⌘V"]],
  ["Undo, redo", ["⌘Z", "⇧⌘Z"]],
  ["Add to the selection", ["⇧ click"]],
  ["Clear the selection", ["Esc"]],
  ["Zoom the timeline", ["⌘ scroll"]],
  ["These shortcuts", ["?"]],
];

export function ShortcutRow({ what, keys }: { what: string; keys: string[] }) {
  return (
    <>
      <dt className="text-[12.5px] text-[var(--ed-text-2)]">{what}</dt>
      <dd className="flex justify-end gap-1">
        {keys.map((k) => (
          <Kbd key={k}>{k}</Kbd>
        ))}
      </dd>
    </>
  );
}
