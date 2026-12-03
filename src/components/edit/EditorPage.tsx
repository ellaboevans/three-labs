"use client";

/**
 * The video editor (PRD-008, ADR-015): cut studio recordings together, give them speed, filters,
 * effects and transitions, add music, titles, logos and stickers, animate them with keyframes, and
 * export one MP4, all on this computer. A page of its own, `/studio/edit`, in front of the studio,
 * which waits behind it; this file and everything under `studio/edit/` load only here.
 *
 * Laid out as modern editors are (ADR-015 "A modern editor"): a slim top bar (back to the studio,
 * the video's facts, undo, a menu, Export), the library's rail and its panel on the left, the viewer
 * in the middle, the selection's properties on the right, and the timeline along the bottom, as soft
 * panels on a dark ground, each sized by dragging the gutters between them. Messages arrive as toasts;
 * files can be dropped anywhere on the page; items have a right-click menu.
 *
 * The edit is its own document with its own undo (`studio/edit/project.ts`), kept in this browser
 * between visits (`library.ts`) and in a project file on request (`container.ts`). The studio's
 * scene document is never touched from here.
 *
 * Under Cache Components the page is hidden, not unmounted, when the user goes back to the studio:
 * every effect here is cleaned up then (decoders closed, the export stopped) and runs again when it
 * is shown, starting from the project kept in the browser.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftIcon,
  ArrowUUpLeftIcon,
  ArrowUUpRightIcon,
  ArrowsOutLineHorizontalIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ClipboardTextIcon,
  CopyIcon,
  CornersInIcon,
  CornersOutIcon,
  DotsThreeIcon,
  EyeIcon,
  DownloadSimpleIcon,
  ExportIcon,
  FilmStripIcon,
  FloppyDiskIcon,
  FolderOpenIcon,
  GridNineIcon,
  IntersectIcon,
  KeyboardIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  MusicNotesIcon,
  PauseIcon,
  PlayIcon,
  ScissorsIcon,
  ShieldCheckIcon,
  SkipBackIcon,
  SkipForwardIcon,
  SquareSplitHorizontalIcon,
  StackPlusIcon,
  TextTIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@/components/ui/icons";
import { titleFamilies, loadTitleFonts } from "@/studio/edit/fonts";
import type { TitleFamilies } from "@/studio/edit/compose";
import { PROJECT_EXTENSION, readProjectFile, writeProjectFile } from "@/studio/edit/container";
import { collect, loadProject, openStore, saveProject, type MediaStore } from "@/studio/edit/library";
import { logoThumb, probeMusic, probePicture, probeRecording, songPeaks, thumbnailsFor, type Peaks } from "@/studio/edit/media";
import { getClipboard, setClipboard } from "@/studio/edit/clipboard";
import { clearIncoming, peekIncoming, STUDIO_PATH } from "@/studio/edit/handoff";
import { dropKind } from "@/studio/edit/dropped";
import { previewPlan, type PreviewAsk } from "@/studio/edit/preview";
import { Player } from "@/studio/edit/player";
import { chooseSound, exportEdit, ExportCancelled, type ExportResult, type SoundCodec } from "@/studio/edit/exporter";
import {
  applyEdit,
  clipboardMedia,
  clipStarts,
  commit,
  copyItems,
  editFileName,
  EDIT_LIMITS,
  emptyProject,
  EXPORT_SIDES,
  exportSize,
  FRAMES,
  historyOf,
  locate,
  outputFrame,
  redo,
  timelineFps,
  totalLength,
  undo,
  type Clip,
  type EditCommand,
  type ImageMedia,
  type ItemRef,
  type StickerId,
  type EditHistory,
  type EditProject,
  type TitlePreset,
} from "@/studio/edit/project";
import { formatTime, HEADER_W, sameSel, timecode, Timeline, type ClipPictures, type Selection } from "./Timeline";
import { CanvasHandles, type Drawn } from "./CanvasHandles";
import { createClock, createSignal, useClock, type Clock } from "./clock";
import { FRAME_NAME, Inspector, Library, LibraryRail, SHORTCUTS, ShortcutRow, type LibraryTab } from "./panels";
import { rootClass, rootStyle } from "./theme";
import { Button as UIButton } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuShortcut, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PortalContainerProvider } from "@/components/ui/portal";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { Button, cx, fadeIn, Hint, IconButton, mono, PrimaryButton, Range, Select, Spinner, Splitter, Tip, ToolButton } from "./ui";

const mb = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;

type ExportPhase =
  | { kind: "idle" }
  | { kind: "running"; done: number; total: number; ms: number }
  | { kind: "done"; result: ExportResult; name: string }
  | { kind: "cancelled" }
  | { kind: "failed"; reason: string };

type SavePicker = (o: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
const savePicker = (): SavePicker | null => {
  const w = window as unknown as { showSaveFilePicker?: SavePicker };
  return typeof w.showSaveFilePicker === "function" ? w.showSaveFilePicker.bind(window) : null;
};

function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const hasFiles = (e: ReactDragEvent) => [...e.dataTransfer.types].includes("Files");

/* ---------- the panels' sizes: this device's choice, not the edit's ---------- */

const LAYOUT_KEY = "three-lab.studio.edit-layout.v1";
interface Layout {
  library: number;
  inspector: number;
  timeline: number;
}
const LAYOUT_RANGE: Record<keyof Layout, [number, number]> = { library: [248, 560], inspector: [300, 480], timeline: [200, 640] };
const LAYOUT_DEFAULT: Layout = { library: 312, inspector: 336, timeline: 316 };
const fitLayout = (l: Layout): Layout => {
  const out = { ...l };
  for (const k of Object.keys(LAYOUT_RANGE) as (keyof Layout)[]) out[k] = Math.round(Math.min(LAYOUT_RANGE[k][1], Math.max(LAYOUT_RANGE[k][0], out[k])));
  return out;
};
/** Read strictly (RULES 28): three numbers or the defaults. */
function readLayout(): Layout {
  try {
    const t = localStorage.getItem(LAYOUT_KEY);
    if (!t || t.length > 200) return LAYOUT_DEFAULT;
    const o = JSON.parse(t) as Partial<Record<keyof Layout, unknown>>;
    if (!o || typeof o !== "object" || !(["library", "inspector", "timeline"] as const).every((k) => typeof o[k] === "number" && Number.isFinite(o[k]))) return LAYOUT_DEFAULT;
    return fitLayout(o as Layout);
  } catch {
    return LAYOUT_DEFAULT;
  }
}
function keepLayout(l: Layout) {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(l));
  } catch {
    /* blocked: the sizes last for this visit */
  }
}

/** Development only: what a browser check may read back. */
interface DevApi {
  project: () => EditProject;
  history: () => { past: number; future: number };
  exportPhase: () => ExportPhase;
  url: () => string | null;
  time: () => number;
  playing: () => boolean;
  notice: () => string | null;
  seek: (t: number) => void;
  /** Apply a command as the panels do. */
  apply: (cmd: EditCommand) => void;
  /** What is selected, last is the one the properties show. */
  selected: () => Selection[];
  /** Whether a change from the library is being looked at. */
  previewing: () => boolean;
  /** Add a recording as "Edit video…" does (checked by `probeRecording` the same way). */
  addRecording: (blob: Blob, name: string) => Promise<void>;
}

/** Development only: put the hook on the window, and take it off again. */
function exposeDev(api: DevApi): () => void {
  const w = window as unknown as { __editor?: DevApi };
  w.__editor = api;
  return () => {
    delete w.__editor;
  };
}

/** The time code, in hours, minutes, seconds and frames: redraws as time passes, alone. */
function Timecode({ clock, total, fps }: { clock: Clock; total: number; fps: number }) {
  const time = useClock(clock);
  return (
    <span className={cx(mono, "flex items-baseline gap-2 text-[13px]")} data-timecode>
      <span className="text-[var(--ed-text)]">{timecode(time, fps)}</span>
      <span className="text-[12px] text-[var(--ed-text-3)]">{timecode(total, fps)}</span>
    </span>
  );
}

/** Whether the playhead is far enough inside a clip to split it there. */
function canSplitAt(project: EditProject, t: number): boolean {
  const here = locate(project, t);
  const min = here ? EDIT_LIMITS.minClip * here.clip.speed : 0;
  return !!here && here.src - here.clip.in >= min && here.clip.out - here.src >= min;
}

/** Split is offered where the playhead is far enough inside a clip. */
function SplitButton({ clock, project, disabled, onSplit }: { clock: Clock; project: EditProject; disabled: boolean; onSplit: () => void }) {
  const can = canSplitAt(project, useClock(clock));
  return <IconButton icon={SquareSplitHorizontalIcon} onClick={onSplit} disabled={!can || disabled} tip="Split the clip at the playhead" kbd="S" data-split />;
}

/** Play the part of `p` that a change touches, once and silently; the playhead then goes back. */
function playOnce(pl: Player, p: EditProject, ask: PreviewAsk): boolean {
  const plan = previewPlan(p, ask.kind, ask.clipId, pl.time);
  if (!plan?.stretch) return false;
  pl.preview(p, plan.at, { ...plan.stretch, loop: false });
  return true;
}

/** Keys are the field's while one is being typed into. */
const typing = (el: HTMLElement | null) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable || !!el.closest?.("[role=menu], [role=dialog], [role=listbox], [role=slider]"));

/** A line of a menu, at the editor's type size. */
const menuItem = "gap-2 px-2 py-1.5 text-[12.5px]";

/** A short upright line between groups of buttons, centred on the row (shadcn/ui Separator). */
const Divider = () => <Separator orientation="vertical" className="mx-1.5 data-vertical:h-5 data-vertical:self-center" />;

/** A panel: a soft, rounded surface on the page's ground. */
function Panel({ children, className, label, style, ...data }: { children: ReactNode; className?: string; label?: string; style?: React.CSSProperties } & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <section aria-label={label} style={style} className={cx("flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[14px] bg-[var(--ed-panel)] shadow-[inset_0_0_0_1px_var(--ed-line)]", className)} {...data}>
      {children}
    </section>
  );
}

export default function EditorPage() {
  const router = useRouter();
  const [store, setStore] = useState<MediaStore | null>(null);
  const [history, setHistory] = useState<EditHistory>(() => historyOf(emptyProject()));
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** Everything selected (Shift- or ⌘-click adds more); the last is the one the properties show. */
  const [selected, setSelected] = useState<NonNullable<Selection>[]>([]);
  const setSelection = useCallback((s: Selection) => setSelected(s ? [s] : []), []);
  /** Select one item, or (with Shift or ⌘) add it to the selection or take it out. */
  const select = useCallback((s: Selection, additive: boolean) => {
    if (!s) return setSelected([]);
    setSelected((cur) => (!additive ? [s] : cur.some((x) => sameSel(x, s)) ? cur.filter((x) => !sameSel(x, s)) : [...cur, s]));
  }, []);
  /** Where the preview drew each item at rest (for the handles on the picture). */
  const [drawn] = useState(() => createSignal<Drawn>({ boxes: [], k: 1 }));
  /** Small decoded logos for the Media tab. */
  const [pictureThumbs, setPictureThumbs] = useState<Record<string, ImageBitmap>>({});
  // the playhead's time lives outside React state: only the time code, the playhead and Split follow it
  const [clock] = useState(createClock);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [tab, setTab] = useState<LibraryTab>("media");
  /** The exported picture's short side; 0 is the edit's own size. */
  const [side, setSide] = useState(0);
  const [thumbs, setThumbs] = useState<Record<string, ClipPictures>>({});
  const [peaks, setPeaks] = useState<{ key: string; peaks: Peaks } | null>(null);
  const [phase, setPhase] = useState<ExportPhase>({ kind: "idle" });
  const [sound, setSound] = useState<SoundCodec | null | undefined>(undefined);
  const [families, setFamilies] = useState<TitleFamilies | null>(null);
  const [layout, setLayout] = useState<Layout>(readLayout);
  const [guides, setGuides] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  /** An open popover, and the button it opened from. */
  /** The export popover and the shortcuts dialog. */
  const [exportOpen, setExportOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  /** What a right-click on the timeline was on (null: an empty part of it). */
  const [menuTarget, setMenuTarget] = useState<NonNullable<Selection> | null>(null);
  /** The change being looked at, for the viewer's badge (null: the edit as it is). */
  const [looking, setLooking] = useState<string | null>(null);
  const lookLabel = useRef<string | null>(null);
  const lookTimer = useRef(0);
  /** A change just made that moves: shown once, when the edit has it. */
  const showOnce = useRef<PreviewAsk | null>(null);
  /** A change just made is being played once: the pointer leaving its tile does not stop it. */
  const once = useRef(false);
  /** The floating layer: where tooltips, menus, popovers and toasts are put. */
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  /** Files are being dragged over the page. */
  const [dropping, setDropping] = useState(false);
  const dragDepth = useRef(0);
  const project = history.present;
  const total = totalLength(project);
  const fps = timelineFps(project);
  const frame = outputFrame(project);

  const canvas = useRef<HTMLCanvasElement>(null);
  const previewBox = useRef<HTMLDivElement>(null);
  const viewer = useRef<HTMLDivElement>(null);
  const player = useRef<Player | null>(null);
  const abort = useRef<AbortController | null>(null);
  const musicInput = useRef<HTMLInputElement>(null);
  const pictureInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const timelineBox = useRef<HTMLDivElement>(null);
  const merge = useRef<{ key: string; at: number } | null>(null);
  const devUrl = useRef<string | null>(null);
  const exporting = phase.kind === "running";

  /** Apply a command as one undo step; a run of quick changes to the same control (`mergeKey`) is one step (`sticky`: however slow, as in one drag). */
  const apply = useCallback((cmd: EditCommand, mergeKey?: string, sticky = false) => {
    const now = performance.now();
    const m = merge.current;
    const join = !!mergeKey && m?.key === mergeKey && (sticky || now - m.at < 1200);
    merge.current = mergeKey ? { key: mergeKey, at: now } : null;
    setHistory((h) => {
      const next = commit(h, cmd);
      if (next === h || !join || !h.past.length) return next;
      // fold into the step before: keep the older "past", take the newest "present"
      return { past: h.past, present: next.present, future: [] };
    });
  }, []);

  // open the store, the kept project, the fonts, and add the recording the studio handed over, if any.
  // It runs again each time the page is shown: from the project kept in the browser, with a clean slate.
  useEffect(() => {
    let live = true;
    void (async () => {
      const s = await openStore();
      const kept = await loadProject(s);
      let h = historyOf(kept?.project ?? emptyProject());
      const notes: string[] = [];
      if (kept?.missing.length) notes.push(`${kept.missing.length === 1 ? "One recording or song is" : `${kept.missing.length} recordings or songs are`} no longer in this browser (${kept.missing.join(", ")}), so ${kept.missing.length === 1 ? "it was" : "they were"} taken out of the project.`);
      const incoming = peekIncoming();
      if (incoming) {
        try {
          const info = await probeRecording(incoming.blob, incoming.name);
          const key = await s.put(incoming.blob);
          const next = commit(h, { type: "addClip", media: key, info });
          if (next === h) notes.push("That recording could not be added: the project is at its limit (60 clips, 10 minutes).");
          h = next;
        } catch (e) {
          notes.push(e instanceof Error ? e.message : String(e));
        }
      }
      if (!s.lasting) notes.push("This browser cannot keep clips between visits, so they last until the page is closed. Save the project to a file to keep it.");
      const f = await loadTitleFonts().catch(() => titleFamilies());
      const codec = await chooseSound();
      if (!live) return;
      // taken only by the run that kept it (an effect run twice must not lose it)
      if (incoming) clearIncoming(incoming.id);
      setStore(s);
      setHistory(h);
      setFamilies(f);
      setSound(codec);
      setNotice(notes.join(" ") || null);
      setPhase({ kind: "idle" });
      setBusy(null);
      setReady(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  // keep the project in this browser, and let go of media nothing can need any more
  useEffect(() => {
    if (!ready) return;
    saveProject(project);
  }, [project, ready]);
  const historyRef = useRef(history);
  useEffect(() => {
    historyRef.current = history;
  });
  useEffect(
    () => () => {
      // keep what is on the clipboard: it can be pasted next time the editor is open
      if (store) void collect(store, { past: [], present: historyRef.current.present, future: [] }, clipboardMedia(getClipboard()));
    },
    [store],
  );

  // timeline pictures for each recording: made once each, one recording at a time (media.ts keeps them)
  useEffect(() => {
    if (!store) return;
    let live = true;
    for (const [key, info] of Object.entries(project.media)) {
      if (info.kind !== "video") continue;
      thumbnailsFor(key, () => store.get(key)).then(
        (t) => live && setThumbs((m) => (m[key] === t ? m : { ...m, [key]: t })),
        (e: unknown) => {
          console.warn("The timeline's pictures could not be made for a clip.", e);
          if (live) setThumbs((m) => (m[key] ? m : { ...m, [key]: "failed" }));
        },
      );
    }
    return () => {
      live = false;
    };
  }, [store, project.media]);

  // small pictures of the logos for the Media tab (each checked again before it is decoded; kept by media.ts)
  useEffect(() => {
    if (!store) return;
    let live = true;
    for (const [key, info] of Object.entries(project.media)) {
      if (info.kind !== "image") continue;
      logoThumb(key, () => store.get(key)).then(
        (bmp) => live && setPictureThumbs((m) => (m[key] === bmp ? m : { ...m, [key]: bmp })),
        () => {},
      );
    }
    return () => {
      live = false;
    };
  }, [store, project.media]);

  // the song's waveform for the music track: worked out once per song (media.ts keeps it)
  const songKey = project.music?.media ?? null;
  useEffect(() => {
    if (!store || !songKey) return;
    let live = true;
    songPeaks(songKey, () => store.get(songKey)).then(
      (p) => live && setPeaks({ key: songKey, peaks: p }),
      (e: unknown) => console.warn("The song's waveform could not be drawn.", e),
    );
    return () => {
      live = false;
    };
  }, [store, songKey]);

  // the preview: a player on the canvas, sized to fit its box in the edit's shape
  const media = useCallback((key: string) => (store ? store.get(key) : Promise.resolve(null)), [store]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !families || !store) return;
    const p = new Player(c, historyRef.current.present, { media, families, onTime: clock.set, onPlaying: setPlaying, onBoxes: (boxes, k) => drawn.set({ boxes, k }), onPreviewing: (on) => (on || (once.current = false), setLooking(on ? lookLabel.current : null)) });
    player.current = p;
    return () => {
      p.dispose();
      player.current = null;
    };
  }, [families, store, media, clock, drawn]);
  useEffect(() => {
    const pl = player.current;
    pl?.setProject(project);
    // a change that moves, just made from the library: play the part it changes, once
    const ask = showOnce.current;
    showOnce.current = null;
    if (pl && ask) once.current = playOnce(pl, project, ask);
  }, [project]);
  const aspect = frame ? frame.width / frame.height : 16 / 9;
  useEffect(() => {
    const box = previewBox.current;
    const c = canvas.current;
    if (!box || !c) return;
    // the picture is resized on screen at once, and read again at its new size only when the
    // resizing stops (dragging a splitter must not start a decode on every move: RULES 28j)
    let timer = 0;
    const fit = (now: boolean) => {
      const r = box.getBoundingClientRect();
      let w = r.width - 56, h = w / aspect;
      if (h > r.height - 48) {
        h = r.height - 48;
        w = h * aspect;
      }
      w = Math.max(16, w);
      h = Math.max(16, h);
      c.style.width = `${Math.round(w)}px`;
      c.style.height = `${Math.round(h)}px`;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
      if (c.width === W && c.height === H) return;
      // through the player, which draws the picture again at once (setting a canvas's size clears it)
      const resize = () => {
        if (player.current) player.current.resize(W, H);
        else {
          c.width = W;
          c.height = H;
        }
      };
      window.clearTimeout(timer);
      if (now) resize();
      else timer = window.setTimeout(resize, 140);
    };
    fit(true);
    const ro = new ResizeObserver(() => fit(false));
    ro.observe(box);
    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
    };
  }, [aspect, ready]);

  // full screen is the viewer alone (Escape leaves it, as everywhere)
  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void viewer.current?.requestFullscreen().catch(() => setNotice("This browser would not show the viewer full screen."));
  };

  // a selection that no longer exists (after undo or delete) is dropped
  const exists = (s: NonNullable<Selection>) =>
    s.kind === "clip" ? project.clips.some((c) => c.id === s.id) : s.kind === "title" ? project.titles.some((t) => t.id === s.id) : s.kind === "overlay" ? project.overlays.some((o) => o.id === s.id) : !!project.music;
  const live = selected.filter(exists);
  const sel: Selection = live.length ? live[live.length - 1] : null;
  const refs: ItemRef[] = live.flatMap((s) => (s.kind === "music" ? [] : [{ kind: s.kind, id: s.id }]));

  const seek = useCallback((t: number) => void player.current?.seek(t), []);
  const togglePlay = useCallback(() => {
    const p = player.current;
    if (!p) return;
    if (p.isPlaying) p.pause();
    else void p.play();
  }, []);
  const split = useCallback(() => apply({ type: "split", at: player.current?.time ?? 0 }), [apply]);
  const musicSelected = live.some((s) => s.kind === "music");
  const remove = useCallback(() => {
    if (!refs.length && !musicSelected) return;
    apply({ type: "removeMany", refs, music: musicSelected });
    setSelected([]);
  }, [apply, refs, musicSelected]);

  /* ---------- copy, cut and paste: in this page only ---------- */
  const copy = useCallback(() => {
    const c = copyItems(project, refs);
    if (!c) return setNotice("Select a clip, a title, a logo or a sticker to copy. (The music is not copied.)");
    setClipboard(c);
    const n = c.clips.length + c.titles.length + c.overlays.length;
    setNotice(`Copied ${n} item${n === 1 ? "" : "s"}. ⌘V pastes at the playhead.`);
  }, [project, refs]);
  const cutItems = useCallback(() => {
    const c = copyItems(project, refs);
    if (!c) return setNotice("Select a clip, a title, a logo or a sticker to cut.");
    setClipboard(c);
    apply({ type: "removeMany", refs });
    setSelected([]);
    const n = c.clips.length + c.titles.length + c.overlays.length;
    setNotice(`Cut ${n} item${n === 1 ? "" : "s"}. ⌘V pastes at the playhead.`);
  }, [project, refs, apply]);
  const paste = useCallback(async () => {
    const c = getClipboard();
    if (!c) return setNotice("Nothing has been copied yet.");
    // the files the items use must still be in this browser
    if (store) for (const k of clipboardMedia(c)) if (!(await store.get(k))) return setNotice("What was copied uses a recording or picture that is no longer in this browser.");
    const at = player.current?.time ?? 0;
    const cmd: EditCommand = { type: "paste", at, items: c };
    const next = applyEdit(project, cmd);
    if (next === project) return setNotice("That cannot be pasted here: the project is at its limit (60 clips, 20 titles, 30 overlays, 10 minutes).");
    apply(cmd);
    // select what was pasted: new ids follow on from the project's next id, clips first
    let id = project.nextId;
    const pasted: NonNullable<Selection>[] = [
      ...c.clips.map(() => ({ kind: "clip" as const, id: id++ })),
      ...c.titles.map(() => ({ kind: "title" as const, id: id++ })),
      ...c.overlays.map(() => ({ kind: "overlay" as const, id: id++ })),
    ];
    setSelected(pasted);
    setNotice(null);
  }, [project, apply, store]);

  /* ---------- looking at a change before it is made (ADR-015 "Previews") ---------- */
  /** A library tile under the pointer: after a moment, the viewer shows the change; null puts it away. */
  const showPreview = useCallback((ask: PreviewAsk | null) => {
    window.clearTimeout(lookTimer.current);
    if (!ask) {
      if (player.current?.previewing && !once.current) player.current.endPreview();
      return;
    }
    // a moment's wait: passing over tiles on the way somewhere else starts nothing (RULES 28j)
    lookTimer.current = window.setTimeout(() => {
      const pl = player.current;
      if (!pl || pl.isPlaying || abort.current) return;
      const look = applyEdit(historyRef.current.present, ask.cmd);
      const plan = previewPlan(look, ask.kind, ask.clipId, pl.homeTime);
      if (!plan) return;
      lookLabel.current = ask.label;
      once.current = false;
      pl.preview(look, plan.at, plan.stretch);
    }, 140);
  }, []);
  /** A library tile clicked: the change is made (one undo step), then seen. */
  const commitPreview = useCallback(
    (ask: PreviewAsk) => {
      window.clearTimeout(lookTimer.current);
      const pl = player.current;
      if (pl?.previewing) pl.endPreview();
      const before = historyRef.current.present;
      const after = applyEdit(before, ask.cmd);
      apply(ask.cmd);
      if (!pl || pl.isPlaying) return;
      if (ask.kind === "still") {
        // a look shows on the frame at the playhead; when its clip is elsewhere, the playhead goes to it
        const plan = previewPlan(after, "still", ask.clipId, pl.time);
        if (plan && plan.at !== pl.time) void pl.seek(plan.at);
      } else if (after === before) once.current = playOnce(pl, before, ask);
      else showOnce.current = ask;
    },
    [apply],
  );

  /* ---------- logos and stickers ---------- */
  const addOverlay = useCallback(
    (o: { kind: "image"; media: string; info: ImageMedia } | { kind: "sticker"; sticker: StickerId }) => {
      const cmd: EditCommand = { type: "addOverlay", at: player.current?.time ?? 0, overlay: o };
      if (applyEdit(project, cmd) === project) return setNotice("No more overlays fit in this project (30 at most).");
      const id = project.nextId;
      apply(cmd);
      setSelection({ kind: "overlay", id });
    },
    [project, apply, setSelection],
  );
  const addPicture = async (file: File | undefined) => {
    if (!file || !store) return;
    setBusy("Reading the picture…");
    try {
      const info = await probePicture(file, file.name);
      const key = await store.put(file);
      addOverlay({ kind: "image", media: key, info });
      setNotice(null);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const addTitle = useCallback(
    (preset?: TitlePreset) => {
      const id = project.nextId;
      apply({ type: "addTitle", at: player.current?.time ?? 0, preset });
      setSelection({ kind: "title", id });
    },
    [apply, project.nextId, setSelection],
  );

  // keys, while the editor is open: not while typing, not while exporting
  const openKeys = useCallback(() => setKeysOpen(true), []);
  const keys = useRef({ togglePlay, split, remove, seek, fps, total, apply, copy, cutItems, paste, openKeys, selectedCount: live.length });
  useEffect(() => {
    keys.current = { togglePlay, split, remove, seek, fps, total, apply, copy, cutItems, paste, openKeys, selectedCount: live.length };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // a menu, popover or dialog that is open has the keys (it marks the ones it used)
      if (e.defaultPrevented || typing(e.target as HTMLElement | null)) return;
      if (abort.current) return;
      const k = keys.current;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") {
        setHistory((h) => (e.shiftKey ? redo(h) : undo(h)));
        merge.current = null;
      } else if (mod && key === "y") {
        setHistory((h) => redo(h));
        merge.current = null;
      } else if (mod && key === "c") k.copy();
      else if (mod && key === "x") k.cutItems();
      else if (mod && key === "v") void k.paste();
      else if (mod) return;
      else if (e.key === "Escape" && k.selectedCount) setSelected([]);
      else if (e.key === " ") k.togglePlay();
      else if (key === "s") k.split();
      else if (e.key === "Delete" || e.key === "Backspace") k.remove();
      else if (e.key === "ArrowLeft") k.seek((player.current?.time ?? 0) - 1 / k.fps);
      else if (e.key === "ArrowRight") k.seek((player.current?.time ?? 0) + 1 / k.fps);
      else if (e.key === "Home") k.seek(0);
      else if (e.key === "End") k.seek(k.total);
      else if (e.key === "?") k.openKeys();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ---------- music ---------- */
  const addMusic = async (file: File | undefined) => {
    if (!file || !store) return;
    setBusy("Reading the song…");
    try {
      const info = await probeMusic(file, file.name);
      const key = await store.put(file);
      apply({ type: "setMusic", media: key, info });
      setSelection({ kind: "music" });
      setNotice(null);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  /* ---------- the project file ---------- */
  const saveFile = async () => {
    if (!store) return;
    setBusy("Saving the project…");
    try {
      const blob = await writeProjectFile(project, (k) => store.get(k));
      downloadBlob(blob, `studio-edit-project${PROJECT_EXTENSION}`);
      setNotice(`Project saved (${mb(blob.size)}): the edit and every clip, song and picture in it, in one file. Open it here again with Open.`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const openFile = async (file: File | undefined) => {
    if (!file || !store) return;
    setBusy("Opening the project…");
    try {
      const { project: p, media: files } = await readProjectFile(file);
      // every logo is checked as a picture before any of the file is kept (never half-used)
      for (const [key, info] of Object.entries(p.media)) {
        if (info.kind !== "image") continue;
        const blob = files.get(key);
        const seen = blob ? await probePicture(blob, info.name).catch(() => null) : null;
        if (!seen || seen.width !== info.width || seen.height !== info.height) throw new Error(`The picture "${info.name}" in this project is not what the project says it is, so nothing was opened.`);
      }
      for (const b of files.values()) await store.put(b);
      player.current?.pause();
      setHistory(historyOf(p));
      setSelection(null);
      setNotice(`Opened ${file.name}.`);
      void player.current?.seek(0);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  /* ---------- export ---------- */
  const name = editFileName(project, frame ? exportSize(frame, side) : undefined);
  const runExport = async () => {
    if (!store || !families || !frame) return;
    let file: FileSystemFileHandle | null = null;
    const pick = savePicker();
    if (pick) {
      try {
        file = await pick({ suggestedName: name, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] });
      } catch {
        return;
      }
    }
    player.current?.pause();
    const ctl = new AbortController();
    abort.current = ctl;
    setPhase({ kind: "running", done: 0, total: Math.round(total * fps), ms: 0 });
    let last = -Infinity;
    try {
      const result = await exportEdit({
        project,
        media: (k) => store.get(k),
        families,
        file,
        shortSide: side,
        signal: ctl.signal,
        onProgress: (done, n, ms) => {
          if (ms - last > 200 || done === n) {
            last = ms;
            setPhase({ kind: "running", done, total: n, ms });
          }
        },
      });
      if (process.env.NODE_ENV === "development" && !result.savedToFile) {
        if (devUrl.current) URL.revokeObjectURL(devUrl.current);
        devUrl.current = URL.createObjectURL(result.blob);
      }
      setPhase({ kind: "done", result, name });
    } catch (e) {
      if (ctl.signal.aborted || e instanceof ExportCancelled) setPhase({ kind: "cancelled" });
      else setPhase({ kind: "failed", reason: e instanceof Error ? e.message : String(e) });
    } finally {
      abort.current = null;
    }
  };

  // development: what a browser check may read
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const api: DevApi = {
      project: () => history.present,
      history: () => ({ past: history.past.length, future: history.future.length }),
      exportPhase: () => phase,
      url: () => devUrl.current,
      time: () => player.current?.time ?? 0,
      playing: () => player.current?.isPlaying ?? false,
      notice: () => notice,
      seek: (t) => void player.current?.seek(t),
      apply: (cmd) => apply(cmd),
      selected: () => live,
      previewing: () => player.current?.previewing ?? false,
      addRecording: async (blob, name) => {
        if (!store) throw new Error("not ready");
        const info = await probeRecording(blob, name);
        apply({ type: "addClip", media: await store.put(blob), info });
      },
    };
    return exposeDev(api);
  }, [history, phase, notice, apply, live, store]);
  // leaving (or hiding) the page stops an export and lets its file go
  useEffect(
    () => () => {
      abort.current?.abort();
      if (devUrl.current) URL.revokeObjectURL(devUrl.current);
      devUrl.current = null;
    },
    [],
  );

  // the timeline's scale: the whole edit fits the width at zoom 1
  const [boxWidth, setBoxWidth] = useState(900);
  useEffect(() => {
    const el = timelineBox.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxWidth(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);
  const pps = Math.max(8, ((boxWidth - HEADER_W - 24) / (Math.max(total, 8) + 2)) * zoom);
  const zoomBy = useCallback((f: number) => setZoom((z) => Math.min(16, Math.max(1, z * f))), []);

  const selClip = sel?.kind === "clip" ? project.clips.find((c) => c.id === sel.id) : undefined;
  const music = project.music;
  // what the library's one-click tiles act on: the selected clip, or the one under the playhead
  const target = (): Clip | undefined => selClip ?? locate(project, Math.min(clock.get(), Math.max(0, total - 1e-6)))?.clip;
  // the cut a transition goes on: before the selected clip (after it, for the first), or the cut nearest the playhead
  const selIndex = selClip ? project.clips.indexOf(selClip) : -1;
  const cut: Clip | undefined = selIndex > 0 ? selClip : selIndex === 0 ? project.clips[1] : undefined;
  const cutTarget = (): Clip | undefined => {
    if (cut || project.clips.length < 2) return cut;
    const starts = clipStarts(project);
    const t = clock.get();
    let best = 1;
    for (let i = 2; i < project.clips.length; i++) if (Math.abs(starts[i] - t) < Math.abs(starts[best] - t)) best = i;
    return project.clips[best];
  };
  const outSize = frame ? exportSize(frame, side) : null;
  const soundName = music ? (sound === "opus" ? "Opus sound" : sound === "aac" ? "AAC sound" : "sound") : "no sound";
  const soundNote = useMemo(
    () => (sound === "opus" ? "This browser cannot make AAC sound, so the music is exported as Opus: it plays in browsers, but QuickTime and some apps may play the video silent. Chrome, Edge or Safari export AAC." : null),
    [sound],
  );
  const resize = (k: keyof Layout, d: number) => setLayout((l) => fitLayout({ ...l, [k]: l[k] + d }));
  // a change being looked at is put away when the library shows something else, and its wait with the page
  useEffect(() => showPreview(null), [tab, showPreview]);
  useEffect(() => () => window.clearTimeout(lookTimer.current), []);
  // the sizes are kept once they settle (not on every move of a splitter)
  useEffect(() => {
    const t = window.setTimeout(() => keepLayout(layout), 300);
    return () => window.clearTimeout(t);
  }, [layout]);
  const back = () => router.push(STUDIO_PATH);
  const sizeOptions = EXPORT_SIDES.filter((v) => v === 0 || (frame && v < Math.min(frame.width, frame.height))).map((v) => ({ value: v, label: v === 0 ? `Full size${frame ? ` (${Math.min(frame.width, frame.height)}p)` : ""}` : `${v}p` }));
  const progress = phase.kind === "running" ? phase.done / Math.max(1, phase.total) : 0;

  /* ---------- messages, as toasts (shadcn/ui Sonner) ---------- */
  // the last notice: goes by itself after a while, or when dismissed
  useEffect(() => {
    if (!notice) {
      toast.dismiss("notice");
      return;
    }
    const clear = () => setNotice(null);
    toast(notice, { id: "notice", duration: 9000, onDismiss: clear, onAutoClose: clear });
  }, [notice]);
  // work in hand stays until it is done
  useEffect(() => {
    if (busy) toast.loading(busy, { id: "busy", duration: Infinity });
    else toast.dismiss("busy");
  }, [busy]);
  // an export: its progress (with Cancel), then what was made (with Download), or why not
  useEffect(() => {
    if (phase.kind === "running") toast.loading(`Exporting · frame ${phase.done} of ${phase.total}`, { id: "export", duration: Infinity, cancel: { label: "Cancel", onClick: () => abort.current?.abort() } });
    else if (phase.kind === "done") {
      const r = phase.result;
      toast.success(`${r.savedToFile ? "Saved" : "Made"} ${phase.name}`, {
        id: "export",
        description: `${mb(r.bytes)} in ${Math.max(1, Math.round(r.ms / 1000))} s${r.sound ? `, ${r.sound === "aac" ? "AAC" : "Opus"} sound` : ""}`,
        duration: 12000,
        cancel: undefined,
        action: r.savedToFile ? undefined : { label: "Download", onClick: () => downloadBlob(r.blob, phase.name) },
      });
    } else if (phase.kind === "failed") toast.error("The video could not be exported", { id: "export", description: phase.reason, duration: Infinity, cancel: undefined });
    else if (phase.kind === "cancelled") toast("Export cancelled. Nothing was saved.", { id: "export", duration: 5000, cancel: undefined });
    else toast.dismiss("export");
  }, [phase]);
  // leaving (or hiding) the page takes its toasts with it
  useEffect(() => () => void toast.dismiss(), []);

  /* ---------- files dropped anywhere on the page: logos and music, checked as when they are chosen ---------- */
  const dropFiles = async (files: File[]) => {
    let music = false;
    const refused: string[] = [];
    for (const f of files) {
      const k = dropKind(f);
      if (k === "picture") await addPicture(f);
      else if (k === "music" && !music) {
        music = true;
        await addMusic(f);
      } else refused.push(f.name);
    }
    if (refused.length) setNotice(`${refused.join(", ")}: only logos (PNG, JPEG or WebP) and music can be dropped here. Recordings come from the studio's Video dialog.`);
  };
  const drag = {
    onDragEnter: (e: ReactDragEvent) => {
      if (!hasFiles(e) || exporting) return;
      e.preventDefault();
      dragDepth.current += 1;
      setDropping(true);
    },
    onDragOver: (e: ReactDragEvent) => {
      if (!hasFiles(e) || exporting) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (!dragDepth.current) setDropping(false);
    },
    onDrop: (e: ReactDragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDropping(false);
      if (!exporting && store) void dropFiles([...e.dataTransfer.files]);
    },
  };

  // the item a right-click was on (null: an empty part of the timeline)
  const menuClip = menuTarget?.kind === "clip" ? project.clips.find((c) => c.id === menuTarget.id) : undefined;
  const menuClipIndex = menuClip ? project.clips.indexOf(menuClip) : -1;

  return (
    <PortalContainerProvider value={layer}>
      <TooltipProvider delayDuration={450} skipDelayDuration={200}>
        <div className={cx(rootClass, "fixed inset-0 z-10 flex flex-col overflow-hidden overscroll-none")} style={rootStyle} data-editor {...drag}>
          {/* ---------- the top bar ---------- */}
          <header className="flex h-[52px] shrink-0 items-center gap-1 px-3" data-topbar>
            <ToolButton icon={ArrowLeftIcon} onClick={back} disabled={exporting} tip="Back to the studio, as you left it" data-back>
              Studio
            </ToolButton>
            <Divider />
            <h1 className="px-1 text-[14px] leading-none font-semibold tracking-[-0.01em] text-foreground">Video editor</h1>
            {frame && outSize ? (
              <span className={cx(mono, "ml-2 hidden h-7 items-center gap-2 rounded-full bg-[var(--ed-panel)] px-3 text-[11px] leading-none text-muted-foreground shadow-[inset_0_0_0_1px_var(--ed-line)] lg:inline-flex")} data-export-summary>
                {outSize.width} × {outSize.height}
                <span className="h-3 w-px bg-border" />
                {Math.round(frame.fps)} fps
                <span className="h-3 w-px bg-border" />
                {formatTime(total)}
                {music ? (
                  <>
                    <span className="h-3 w-px bg-border" />
                    {sound === "opus" ? "Opus" : "AAC"}
                  </>
                ) : null}
              </span>
            ) : null}
            <span className="flex-1" />
            <Tip
              text={
                store?.lasting === false
                  ? "This browser cannot keep clips between visits: save the project to a file to keep it. Nothing is uploaded."
                  : "Clips, songs and pictures stay in this browser between visits (it may clear them if the disk fills, so save the project to keep it safe). Nothing is uploaded."
              }
            >
              <span className={cx("mr-2 hidden h-8 items-center gap-1.5 text-[11.5px] leading-none xl:flex", store?.lasting === false ? "text-[var(--ed-warn)]" : "text-[var(--ed-text-3)]")} data-privacy>
                <ShieldCheckIcon size={14} aria-hidden="true" />
                {store?.lasting === false ? "Kept until you close the page" : "On this device"}
              </span>
            </Tip>
            <IconButton icon={ArrowUUpLeftIcon} onClick={() => setHistory((h) => undo(h))} disabled={!history.past.length || exporting} tip="Undo" kbd="⌘Z" data-undo />
            <IconButton icon={ArrowUUpRightIcon} onClick={() => setHistory((h) => redo(h))} disabled={!history.future.length || exporting} tip="Redo" kbd="⇧⌘Z" data-redo />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton icon={DotsThreeIcon} tip="Project and shortcuts" data-menu />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className="w-60" data-project-menu>
                <DropdownMenuItem className={menuItem} disabled={!!busy || !store || exporting} onSelect={() => projectInput.current?.click()}>
                  <FolderOpenIcon aria-hidden="true" />
                  Open project…
                </DropdownMenuItem>
                <DropdownMenuItem className={menuItem} disabled={!frame || !!busy || exporting} onSelect={() => void saveFile()}>
                  <FloppyDiskIcon aria-hidden="true" />
                  Save project…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className={menuItem} onSelect={() => setKeysOpen(true)}>
                  <KeyboardIcon aria-hidden="true" />
                  Keyboard shortcuts
                  <DropdownMenuShortcut>?</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className={menuItem} disabled={exporting} onSelect={back}>
                  <ArrowLeftIcon aria-hidden="true" />
                  Back to the studio
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <p className="px-1.5 py-1 text-[11px] leading-snug text-[var(--ed-text-3)]">A project file holds the edit and every clip, song and picture in it, in one file you keep.</p>
              </DropdownMenuContent>
            </DropdownMenu>
            <input ref={projectInput} type="file" accept={PROJECT_EXTENSION} className="hidden" onChange={(e) => (void openFile(e.target.files?.[0]), (e.target.value = ""))} data-project-input />
            <Popover open={exportOpen} onOpenChange={setExportOpen}>
              <PopoverTrigger asChild>
                <PrimaryButton icon={exporting ? undefined : ExportIcon} disabled={!frame || !ready} className="relative ml-1.5 min-w-[104px] overflow-hidden" data-export-open>
                  {exporting ? (
                    <>
                      <Spinner />
                      {Math.round(progress * 100)}%
                    </>
                  ) : (
                    "Export"
                  )}
                  {exporting ? <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[var(--ed-accent)]" style={{ transform: `scaleX(${progress})`, transformOrigin: "left" }} aria-hidden="true" /> : null}
                </PrimaryButton>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={8} aria-label="Export video" className="w-[360px] gap-3 rounded-[14px] p-4" data-export-popover>
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-[13.5px] leading-tight font-semibold text-foreground">Export video</h2>
                  <p className="text-[11.5px] leading-tight text-[var(--ed-text-3)]">An MP4, made on this computer</p>
                </div>
                <dl className="grid grid-cols-[76px_1fr] items-center gap-x-3 gap-y-2.5 rounded-[12px] bg-card p-3 text-[12.5px]">
                  <dt className="text-muted-foreground">Size</dt>
                  <dd>
                    <Select label="Export size" value={side} options={sizeOptions} onChange={setSide} disabled={!frame || exporting} data-export-size />
                  </dd>
                  <dt className="text-muted-foreground">Picture</dt>
                  <dd className={cx(mono, "text-[12px] text-foreground")}>{outSize && frame ? `${outSize.width} × ${outSize.height} · ${Math.round(frame.fps)} fps` : "–"}</dd>
                  <dt className="text-muted-foreground">Length</dt>
                  <dd className={cx(mono, "text-[12px] text-foreground")}>{timecode(total, fps)}</dd>
                  <dt className="text-muted-foreground">Format</dt>
                  <dd className="text-foreground">MP4 · H.264{music ? ` + ${soundName}` : ", no sound"}</dd>
                  <dt className="text-muted-foreground">File</dt>
                  <Tip text={name}>
                    <dd className={cx(mono, "truncate text-[11px] text-muted-foreground")}>{name}</dd>
                  </Tip>
                </dl>
                {soundNote && music ? <Hint className="text-[var(--ed-warn)]">{soundNote}</Hint> : null}
                {phase.kind === "running" ? (
                  <div className="flex flex-col gap-2" role="status" aria-live="polite">
                    <Progress value={progress * 100} className="h-1.5 **:data-[slot=progress-indicator]:bg-[var(--ed-accent)]" />
                    <span className={cx(mono, "text-[11.5px] text-muted-foreground")}>
                      Frame {phase.done} of {phase.total} · {Math.round(phase.ms / 1000)} s
                    </span>
                  </div>
                ) : phase.kind === "done" ? (
                  <p className="text-[12px] leading-snug text-[var(--ed-ok)]" data-export-done>
                    {phase.result.savedToFile ? "Saved" : "Made"} {phase.name}: {mb(phase.result.bytes)}, in {Math.max(1, Math.round(phase.result.ms / 1000))} s.
                  </p>
                ) : phase.kind === "failed" ? (
                  <p className="text-[12px] leading-snug text-[var(--ed-warn)]" role="alert">
                    The video could not be exported: {phase.reason}
                  </p>
                ) : (
                  <Hint>Every frame is drawn as the viewer shows it. {savePicker() ? "You choose where the file goes, and it is written straight there." : "The file is downloaded when it is ready."} Nothing is uploaded.</Hint>
                )}
                <div className="flex items-center gap-2">
                  {phase.kind === "done" && !phase.result.savedToFile ? (
                    <Button icon={DownloadSimpleIcon} onClick={() => downloadBlob(phase.result.blob, phase.name)} className="h-9 flex-1" data-download>
                      Download
                    </Button>
                  ) : null}
                  {exporting ? (
                    <Button onClick={() => abort.current?.abort()} className="h-9 flex-1" data-cancel-export>
                      Cancel export
                    </Button>
                  ) : (
                    <PrimaryButton icon={ExportIcon} onClick={() => void runExport()} disabled={!frame || !ready || !!busy} className="h-9 flex-1" data-export>
                      {phase.kind === "done" ? "Export again" : "Export"}
                    </PrimaryButton>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </header>

          {/* ---------- library · viewer · properties ---------- */}
          <div className="flex min-h-0 flex-1 pl-1 pr-2">
            <LibraryRail tab={tab} onTab={setTab} />
            <Panel className="ml-1 shrink-0" label="Library" style={{ width: layout.library }} data-library-panel>
              <Library
                onPreview={showPreview}
                onCommit={commitPreview}
                onAddOverlay={addOverlay}
                onImportPicture={() => pictureInput.current?.click()}
                pictureThumbs={pictureThumbs}
                stickerFont={families?.sans ?? "system-ui, sans-serif"}
                tab={tab}
                onTab={setTab}
                project={project}
                thumbs={thumbs}
                clip={selClip}
                target={target}
                cut={cut}
                cutTarget={cutTarget}
                apply={apply}
                onAddMusic={() => musicInput.current?.click()}
                onAddTitle={addTitle}
                onSelect={setSelection}
                disabled={exporting}
              />
            </Panel>
            <Splitter axis="x" label="Size the library" onDelta={(d) => resize("library", d)} />

            <Panel className="flex-1" label="Viewer" data-player>
              <div ref={viewer} className="flex min-h-0 flex-1 flex-col bg-[var(--ed-panel)]">
                <div ref={previewBox} className="relative m-2 mb-0 grid min-h-0 flex-1 place-items-center overflow-hidden rounded-[10px] bg-[var(--ed-stage)]">
                  <div className="relative leading-[0]">
                    <canvas ref={canvas} className="block rounded-[3px] bg-black shadow-[0_24px_64px_-24px_rgba(0,0,0,0.95),0_0_0_1px_rgba(255,255,255,0.06)]" aria-label="Preview of the edit" data-preview />
                    {guides && frame ? (
                      <div className="pointer-events-none absolute inset-0" aria-hidden="true" data-guides>
                        <span className="absolute inset-y-0 left-1/3 w-px bg-white/20" />
                        <span className="absolute inset-y-0 left-2/3 w-px bg-white/20" />
                        <span className="absolute inset-x-0 top-1/3 h-px bg-white/20" />
                        <span className="absolute inset-x-0 top-2/3 h-px bg-white/20" />
                        <span className="absolute inset-[5%] rounded-[2px] border border-dashed border-white/25" />
                        <span className="absolute inset-[10%] rounded-[2px] border border-white/15" />
                      </div>
                    ) : null}
                    <CanvasHandles drawn={drawn} project={project} primary={sel} playing={playing} disabled={exporting || !ready} clock={clock} apply={apply} onSelect={select} />
                  </div>
                  {looking ? (
                    <div className={cx(fadeIn, "pointer-events-none absolute left-3 top-3 z-10 flex h-7 items-center gap-1.5 rounded-full bg-black/70 px-3 text-[11.5px] leading-4 font-medium text-white shadow-[0_4px_12px_rgba(0,0,0,0.5)] backdrop-blur-sm")} data-preview-badge>
                      <EyeIcon size={14} aria-hidden="true" />
                      Preview · {looking}
                    </div>
                  ) : null}
                  {ready && !frame ? (
                    <div className="absolute inset-0 grid place-items-center bg-[var(--ed-stage)]">
                      <div className="flex max-w-[360px] flex-col items-center gap-3 text-center">
                        <span className="grid size-14 place-items-center rounded-[16px] bg-secondary text-muted-foreground shadow-[0_0_0_1px_var(--ed-line-2),0_12px_40px_-8px_rgba(124,108,255,0.45)]">
                          <FilmStripIcon size={26} aria-hidden="true" />
                        </span>
                        <p className="text-[15px] leading-tight font-semibold tracking-[-0.01em] text-foreground">Start with a recording</p>
                        <Hint className="text-center text-[12.5px]">Record a turntable video in the studio&apos;s Camera view, then choose &ldquo;Edit video…&rdquo;. It appears here, ready to cut.</Hint>
                        <PrimaryButton icon={ArrowLeftIcon} onClick={back} className="mt-1">
                          Back to the studio
                        </PrimaryButton>
                      </div>
                    </div>
                  ) : null}
                  {!ready ? (
                    <p className="absolute flex items-center gap-2 text-[12.5px] text-[var(--ed-text-3)]">
                      <Spinner /> Opening the editor…
                    </p>
                  ) : null}
                </div>
                {/* the transport: three equal columns, everything centred on one line */}
                <div className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4" data-transport>
                  <Timecode clock={clock} total={total} fps={fps} />
                  <div className="flex items-center gap-1">
                    <IconButton icon={SkipBackIcon} onClick={() => seek(0)} disabled={exporting} tip="Go to the start" kbd="Home" />
                    <IconButton icon={CaretLeftIcon} onClick={() => seek(clock.get() - 1 / fps)} disabled={exporting} tip="One frame back" kbd="←" />
                    <Tip text={playing ? "Pause" : "Play"} kbd="Space">
                      <UIButton
                        type="button"
                        variant="default"
                        size="icon-lg"
                        onClick={togglePlay}
                        disabled={!total || exporting}
                        aria-label={playing ? "Pause" : "Play"}
                        className="mx-1.5 size-10 rounded-full shadow-[0_4px_16px_-4px_rgba(255,255,255,0.35)] hover:scale-105 hover:bg-primary active:scale-95"
                        data-play
                      >
                        {/* 18 px in a 40 px button: whole pixels on each side (17 px left half a pixel, and the icon sat low and right).
                            The triangle is drawn right of its box's centre, so that its weight is centred to the eye: no nudge. */}
                        {playing ? <PauseIcon weight="fill" className="size-[18px]" aria-hidden="true" /> : <PlayIcon weight="fill" className="size-[18px]" aria-hidden="true" />}
                      </UIButton>
                    </Tip>
                    <IconButton icon={CaretRightIcon} onClick={() => seek(clock.get() + 1 / fps)} disabled={exporting} tip="One frame on" kbd="→" />
                    <IconButton icon={SkipForwardIcon} onClick={() => seek(total)} disabled={exporting} tip="Go to the end" kbd="End" />
                  </div>
                  <div className="flex items-center justify-end gap-1">
                    <Select label="The video's shape" value={project.frame} options={FRAMES.map((f) => ({ value: f, label: FRAME_NAME[f] }))} onChange={(f) => apply({ type: "frame", frame: f })} disabled={exporting} className="w-[108px]" data-frame-shape />
                    <IconButton icon={GridNineIcon} active={guides} onClick={() => setGuides(!guides)} tip="Guides: thirds, and the safe areas for titles" />
                    <IconButton icon={fullscreen ? CornersInIcon : CornersOutIcon} onClick={toggleFullscreen} tip={fullscreen ? "Leave full screen" : "The viewer, full screen"} />
                  </div>
                </div>
              </div>
            </Panel>
            <Splitter axis="x" label="Size the properties" onDelta={(d) => resize("inspector", -d)} />

            <Panel className="shrink-0" label="Properties" style={{ width: layout.inspector }}>
              <ScrollArea className="min-h-0 flex-1">
                <fieldset disabled={exporting} className="min-w-0">
                  <Inspector project={project} sel={sel} count={live.length} clock={clock} fps={fps} apply={apply} onTab={setTab} seek={seek} />
                </fieldset>
              </ScrollArea>
            </Panel>
          </div>

          <div className="pl-[68px] pr-2">
            <Splitter axis="y" label="Size the timeline" onDelta={(d) => resize("timeline", -d)} />
          </div>

          {/* ---------- the timeline ---------- */}
          <div className="shrink-0 pb-2 pl-[68px] pr-2" style={{ height: layout.timeline }}>
            <Panel className="h-full" label="Timeline">
              <div className="flex h-12 shrink-0 items-center gap-0.5 px-2" data-toolbar>
                <SplitButton clock={clock} project={project} disabled={exporting} onSplit={split} />
                <IconButton icon={TrashIcon} onClick={remove} disabled={!live.length || exporting} tip="Delete the selection" kbd="⌫" data-delete />
                <IconButton icon={StackPlusIcon} onClick={() => selClip && apply({ type: "duplicateClip", id: selClip.id })} disabled={!selClip || exporting} tip="Duplicate the selected clip" data-duplicate />
                <Divider />
                <IconButton icon={CopyIcon} onClick={copy} disabled={!refs.length || exporting} tip="Copy the selection" kbd="⌘C" data-copy />
                <IconButton icon={ScissorsIcon} onClick={cutItems} disabled={!refs.length || exporting} tip="Cut the selection" kbd="⌘X" data-cut-items />
                <IconButton icon={ClipboardTextIcon} onClick={() => void paste()} disabled={exporting} tip="Paste at the playhead" kbd="⌘V" data-paste />
                <Divider />
                <ToolButton icon={TextTIcon} onClick={() => addTitle()} disabled={exporting || project.titles.length >= EDIT_LIMITS.titles} tip="A title at the playhead" data-add-title>
                  Title
                </ToolButton>
                <ToolButton icon={MusicNotesIcon} onClick={() => musicInput.current?.click()} disabled={exporting} tip="A song from this computer">
                  Music
                </ToolButton>
                <input ref={pictureInput} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => (void addPicture(e.target.files?.[0]), (e.target.value = ""))} data-picture-input />
                <input ref={musicInput} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus" className="hidden" onChange={(e) => (void addMusic(e.target.files?.[0]), (e.target.value = ""))} data-music-input />
                <span className="flex-1" />
                <div className="flex h-8 items-center gap-1 rounded-[10px] bg-background px-1">
                  <IconButton small icon={MagnifyingGlassMinusIcon} onClick={() => zoomBy(1 / 1.5)} disabled={zoom <= 1} tip="Zoom out" />
                  <Range className="w-28" min={0} max={4} step={0.01} value={Math.log2(zoom)} onChange={(v) => setZoom(2 ** v)} label="Zoom the timeline" field="zoom" />
                  <IconButton small icon={MagnifyingGlassPlusIcon} onClick={() => zoomBy(1.5)} disabled={zoom >= 16} tip="Zoom in" kbd="⌘ scroll" />
                  <IconButton small icon={ArrowsOutLineHorizontalIcon} onClick={() => setZoom(1)} disabled={zoom === 1} tip="Fit the whole video" />
                </div>
              </div>
              <ContextMenu>
                <ContextMenuTrigger asChild disabled={exporting}>
                  {/* a right-click on empty track clears the target first; an item's own handler then names it */}
                  <div ref={timelineBox} className="flex min-h-0 flex-1 flex-col" onContextMenuCapture={() => setMenuTarget(null)}>
                    <Timeline
                      project={project}
                      clock={clock}
                      playing={playing}
                      selected={live}
                      pps={pps}
                      thumbs={thumbs}
                      peaks={peaks && peaks.key === songKey ? peaks.peaks : null}
                      onSeek={seek}
                      onSelect={select}
                      onTrim={(id, a, b) => apply({ type: "trim", id, in: a, out: b })}
                      onMove={(id, to) => apply({ type: "moveClip", id, to })}
                      onSpanTimes={(item, id, start, end) => apply(item === "title" ? { type: "title", id, patch: { start, end } } : { type: "overlay", id, patch: { start, end } })}
                      onAddMusic={() => musicInput.current?.click()}
                      onCut={(id) => {
                        setSelection({ kind: "clip", id });
                        setTab("transitions");
                      }}
                      onZoom={zoomBy}
                      onMenu={setMenuTarget}
                    />
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-56" data-context-menu>
                  {menuClip ? (
                    <>
                      <ContextMenuItem className={menuItem} disabled={!canSplitAt(project, clock.get())} onSelect={split}>
                        <SquareSplitHorizontalIcon aria-hidden="true" />
                        Split at the playhead
                        <ContextMenuShortcut>S</ContextMenuShortcut>
                      </ContextMenuItem>
                      <ContextMenuItem className={menuItem} onSelect={() => apply({ type: "duplicateClip", id: menuClip.id })}>
                        <StackPlusIcon aria-hidden="true" />
                        Duplicate
                      </ContextMenuItem>
                      {menuClipIndex > 0 ? (
                        <ContextMenuItem
                          onSelect={() => {
                            setSelection({ kind: "clip", id: menuClip.id });
                            setTab("transitions");
                          }}
                        >
                          <IntersectIcon aria-hidden="true" />
                          Transition…
                        </ContextMenuItem>
                      ) : null}
                      <ContextMenuSeparator />
                    </>
                  ) : null}
                  {menuTarget && menuTarget.kind !== "music" ? (
                    <>
                      <ContextMenuItem className={menuItem} onSelect={copy}>
                        <CopyIcon aria-hidden="true" />
                        Copy
                        <ContextMenuShortcut>⌘C</ContextMenuShortcut>
                      </ContextMenuItem>
                      <ContextMenuItem className={menuItem} onSelect={cutItems}>
                        <ScissorsIcon aria-hidden="true" />
                        Cut
                        <ContextMenuShortcut>⌘X</ContextMenuShortcut>
                      </ContextMenuItem>
                    </>
                  ) : null}
                  <ContextMenuItem className={menuItem} onSelect={() => void paste()}>
                    <ClipboardTextIcon aria-hidden="true" />
                    Paste at the playhead
                    <ContextMenuShortcut>⌘V</ContextMenuShortcut>
                  </ContextMenuItem>
                  {menuTarget ? (
                    <>
                      <ContextMenuSeparator />
                      <ContextMenuItem className={menuItem} variant="destructive" onSelect={remove}>
                        <TrashIcon aria-hidden="true" />
                        {live.length > 1 ? `Delete ${live.length} items` : "Delete"}
                        <ContextMenuShortcut>⌫</ContextMenuShortcut>
                      </ContextMenuItem>
                    </>
                  ) : null}
                </ContextMenuContent>
              </ContextMenu>
            </Panel>
          </div>

          {/* ---------- files dragged over the page ---------- */}
          {dropping ? (
            <div className={cx(fadeIn, "pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black/70 backdrop-blur-[3px]")} data-drop-overlay>
              <div className="absolute inset-3 rounded-[20px] border-2 border-dashed border-[var(--ed-accent)]" />
              <div className="flex max-w-[400px] flex-col items-center gap-3 rounded-[18px] bg-popover px-10 py-8 text-center shadow-2xl">
                <span className="grid size-12 place-items-center rounded-full bg-[var(--ed-accent)] text-white">
                  <UploadSimpleIcon size={22} weight="bold" aria-hidden="true" />
                </span>
                <p className="text-[15px] leading-tight font-semibold text-foreground">Drop to add</p>
                <Hint className="text-center text-[12.5px]">Logos: PNG, JPEG or WebP · Music: MP3, M4A, WAV or FLAC. Checked first, kept on this computer.</Hint>
              </div>
            </div>
          ) : null}

          {/* ---------- the shortcuts ---------- */}
          <Dialog open={keysOpen} onOpenChange={setKeysOpen}>
            <DialogContent className="gap-3 rounded-[14px] sm:max-w-[380px]" data-shortcuts>
              <DialogHeader>
                <DialogTitle className="text-[14px]">Keyboard shortcuts</DialogTitle>
                <DialogDescription className="sr-only">The keys the video editor answers to.</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[1fr_auto] items-center gap-y-2.5">
                {SHORTCUTS.map(([what, k]) => (
                  <ShortcutRow key={what} what={what} keys={k} />
                ))}
              </dl>
            </DialogContent>
          </Dialog>

          {/* ---------- the floating layer: tooltips, menus, popovers and toasts are put here ----------
              It has no size and is fixed, so nothing in it can ever take room in the layout (a tooltip
              that did once pushed the whole page up each time it showed). */}
          <div ref={setLayer} className="fixed left-0 top-0 z-50 size-0 motion-reduce:**:animate-none!" data-editor-layer>
            <Toaster position="top-center" offset={64} closeButton visibleToasts={3} />
          </div>
        </div>
      </TooltipProvider>
    </PortalContainerProvider>
  );
}
