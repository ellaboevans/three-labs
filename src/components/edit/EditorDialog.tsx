"use client";

/**
 * The video editor (PRD-008, ADR-015): cut studio recordings together, give them speed, filters,
 * effects and transitions, add music and titles, and export one MP4, all on this computer. Opened
 * from the Video dialog ("Edit video…" after a recording, or "Open the editor"); this file and
 * everything under `studio/edit/` load only then.
 *
 * Laid out as editors are: a bar across the top (the video's facts, the project file, Export), a
 * library on the left, the player in the middle, the selection's properties on the right, and a
 * toolbar and labelled tracks along the bottom (`panels.tsx`, `Timeline.tsx`).
 *
 * The edit is its own document with its own undo (`studio/edit/project.ts`), kept in this browser
 * between visits (`library.ts`) and in a project file on request (`container.ts`). The studio's
 * scene document is never touched from here.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardCopy, ClipboardPaste, CopyPlus, Download, FolderOpen, Pause, Play, Redo2, Save, Scissors, SkipBack, SkipForward, Trash2, Type as TypeIcon, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog } from "@/components/play/PlayUI";
import { titleFamilies, loadTitleFonts } from "@/studio/edit/fonts";
import type { TitleFamilies } from "@/studio/edit/compose";
import { PROJECT_EXTENSION, readProjectFile, writeProjectFile } from "@/studio/edit/container";
import { collect, loadProject, openStore, saveProject, type MediaStore } from "@/studio/edit/library";
import { decodePicture, probeMusic, probePicture, probeRecording, thumbnailsFor } from "@/studio/edit/media";
import { getClipboard, setClipboard } from "@/studio/edit/clipboard";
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
import { formatTime, HEADER_W, sameSel, Timeline, type ClipPictures, type Selection } from "./Timeline";
import { CanvasHandles, type Drawn } from "./CanvasHandles";
import { createClock, createSignal, useClock, type Clock } from "./clock";
import { FRAME_NAME, Inspector, Library, primary, type LibraryTab } from "./panels";

const tool = "inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1.5 text-xs text-white/75 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;

export interface EditorDialogProps {
  /** A recording to add to the project as the dialog opens (from "Edit video…"). */
  incoming: { blob: Blob; name: string } | null;
  onDownload: (blob: Blob, name: string) => void;
  onClose: () => void;
}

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

/** The time code: redraws as time passes, alone. */
function Timecode({ clock, total }: { clock: Clock; total: number }) {
  const time = useClock(clock);
  return (
    <span className="px-1 font-mono tabular-nums text-white/85" data-timecode>
      {formatTime(time)} <span className="text-white/40">/ {formatTime(total)}</span>
    </span>
  );
}

/** Split is offered where the playhead is far enough inside a clip. */
function SplitButton({ clock, project, disabled, onSplit }: { clock: Clock; project: EditProject; disabled: boolean; onSplit: () => void }) {
  const here = locate(project, useClock(clock));
  const min = here ? EDIT_LIMITS.minClip * here.clip.speed : 0;
  const can = !!here && here.src - here.clip.in >= min && here.clip.out - here.src >= min;
  return (
    <button type="button" className={tool} onClick={onSplit} disabled={!can || disabled} title="Split the clip at the playhead (S)">
      <Scissors size={14} aria-hidden="true" />
      Split
    </button>
  );
}

export default function EditorDialog({ incoming, onDownload, onClose }: EditorDialogProps) {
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
  const [phase, setPhase] = useState<ExportPhase>({ kind: "idle" });
  const [sound, setSound] = useState<SoundCodec | null | undefined>(undefined);
  const [families, setFamilies] = useState<TitleFamilies | null>(null);
  const project = history.present;
  const total = totalLength(project);
  const fps = timelineFps(project);
  const frame = outputFrame(project);

  const canvas = useRef<HTMLCanvasElement>(null);
  const previewBox = useRef<HTMLDivElement>(null);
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

  // open the store, the kept project, the fonts, and add the recording this dialog was opened with
  useEffect(() => {
    let live = true;
    void (async () => {
      const s = await openStore();
      const kept = await loadProject(s);
      let h = historyOf(kept?.project ?? emptyProject());
      const notes: string[] = [];
      if (kept?.missing.length) notes.push(`${kept.missing.length === 1 ? "One recording or song is" : `${kept.missing.length} recordings or songs are`} no longer in this browser (${kept.missing.join(", ")}), so ${kept.missing.length === 1 ? "it was" : "they were"} taken out of the project.`);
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
      setStore(s);
      setHistory(h);
      setFamilies(f);
      setSound(codec);
      setNotice(notes.join(" ") || null);
      setReady(true);
    })();
    return () => {
      live = false;
    };
  }, [incoming]);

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

  // small pictures of the logos for the Media tab (each checked again before it is decoded)
  useEffect(() => {
    if (!store) return;
    let live = true;
    for (const [key, info] of Object.entries(project.media)) {
      if (info.kind !== "image" || pictureThumbs[key]) continue;
      void store
        .get(key)
        .then((b) => (b ? decodePicture(b, 256) : null))
        .then(
          (bmp) => {
            if (!bmp) return;
            if (!live) return bmp.close();
            setPictureThumbs((m) => (m[key] ? (bmp.close(), m) : { ...m, [key]: bmp }));
          },
          () => {},
        );
    }
    return () => {
      live = false;
    };
  }, [store, project.media, pictureThumbs]);
  const thumbsRef = useRef(pictureThumbs);
  useEffect(() => {
    thumbsRef.current = pictureThumbs;
  });
  useEffect(
    () => () => {
      for (const b of Object.values(thumbsRef.current)) b.close();
    },
    [],
  );

  // the preview: a player on the canvas, sized to fit its box in the edit's shape
  const media = useCallback((key: string) => (store ? store.get(key) : Promise.resolve(null)), [store]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !families || !store) return;
    const p = new Player(c, historyRef.current.present, { media, families, onTime: clock.set, onPlaying: setPlaying, onBoxes: (boxes, k) => drawn.set({ boxes, k }) });
    player.current = p;
    return () => {
      p.dispose();
      player.current = null;
    };
  }, [families, store, media, clock, drawn]);
  useEffect(() => {
    player.current?.setProject(project);
  }, [project]);
  const aspect = frame ? frame.width / frame.height : 16 / 9;
  useEffect(() => {
    const box = previewBox.current;
    const c = canvas.current;
    if (!box || !c) return;
    const fit = () => {
      const r = box.getBoundingClientRect();
      let w = r.width, h = w / aspect;
      if (h > r.height) {
        h = r.height;
        w = h * aspect;
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
      c.style.width = `${Math.round(w)}px`;
      c.style.height = `${Math.round(h)}px`;
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
        player.current?.resized();
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [aspect, ready]);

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
  const keys = useRef({ togglePlay, split, remove, seek, fps, apply, copy, cutItems, paste, selectedCount: live.length });
  useEffect(() => {
    keys.current = { togglePlay, split, remove, seek, fps, apply, copy, cutItems, paste, selectedCount: live.length };
  });
  // Escape clears the selection first; with nothing selected it closes the editor (the dialog's own
  // Escape). Heard before the dialog's, in the capture phase.
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || abort.current || !keys.current.selectedCount) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      setSelected([]);
    };
    window.addEventListener("keydown", onEsc, true);
    return () => window.removeEventListener("keydown", onEsc, true);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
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
      else if (e.key === " ") k.togglePlay();
      else if (key === "s") k.split();
      else if (e.key === "Delete" || e.key === "Backspace") k.remove();
      else if (e.key === "ArrowLeft") k.seek((player.current?.time ?? 0) - 1 / k.fps);
      else if (e.key === "ArrowRight") k.seek((player.current?.time ?? 0) + 1 / k.fps);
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
      onDownload(blob, `studio-edit-project${PROJECT_EXTENSION}`);
      setNotice(`Project saved (${mb(blob.size)}): the edit and every clip and song in it, in one file. Open it here again with "Open project…".`);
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
      addRecording: async (blob, name) => {
        if (!store) throw new Error("not ready");
        const info = await probeRecording(blob, name);
        apply({ type: "addClip", media: await store.put(blob), info });
      },
    };
    return exposeDev(api);
  }, [history, phase, notice, apply, live, store]);
  useEffect(
    () => () => {
      abort.current?.abort();
      if (devUrl.current) URL.revokeObjectURL(devUrl.current);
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

  const close = () => {
    if (!exporting) onClose();
  };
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
  const soundNote = useMemo(
    () => (sound === "opus" ? "This browser cannot make AAC sound, so the music is exported as Opus: it plays in browsers, but QuickTime and some apps may play the video silent. Chrome, Edge or Safari export AAC." : null),
    [sound],
  );

  return (
    <Dialog title="Video editor" onClose={close} full>
      <div className="flex h-full min-h-0 flex-col gap-2 text-[12px] text-white/75">
        {/* the bar across the top: the video's facts, what is happening, the project file, Export */}
        <div className="flex flex-wrap items-center gap-2" data-topbar>
          <p className="font-mono text-[11px] text-white/75" data-export-summary>
            {frame && outSize ? `${outSize.width} × ${outSize.height} · ${Math.round(frame.fps)} fps · ${formatTime(total)} · MP4 (H.264${music ? (sound === "opus" ? " + Opus sound" : sound === "aac" ? " + AAC sound" : " + sound") : ", no sound"})` : "Add a recording to begin."}
          </p>
          <div className="min-w-0 flex-1 truncate text-[11px]">
            {phase.kind === "running" ? (
              <span role="status" aria-live="polite" className="flex items-center gap-2">
                <span className="relative block h-1.5 w-40 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-amber-200" style={{ width: `${(phase.done / Math.max(1, phase.total)) * 100}%` }} />
                </span>
                <span className="font-mono tabular-nums text-white/80">
                  Exporting: frame {phase.done} of {phase.total} · {Math.round(phase.ms / 1000)} s
                </span>
              </span>
            ) : phase.kind === "done" ? (
              <span role="status" className="text-white/85" data-export-done>
                {phase.result.savedToFile ? "Saved" : "Made"} {phase.name}: {mb(phase.result.bytes)}, in {Math.max(1, Math.round(phase.result.ms / 1000))} s{phase.result.sound ? `, with ${phase.result.sound === "aac" ? "AAC" : "Opus"} sound` : ""}.
              </span>
            ) : phase.kind === "cancelled" ? (
              <span role="status">Export cancelled. Nothing was saved.</span>
            ) : phase.kind === "failed" ? (
              <span role="alert" className="text-amber-100">
                The video could not be exported: {phase.reason}
              </span>
            ) : busy ? (
              <span className="text-white/60">{busy}</span>
            ) : notice ? (
              <span role="status" className="text-amber-100/90" title={notice} data-notice>
                {notice}
              </span>
            ) : null}
          </div>
          {exporting ? (
            <button type="button" className={primary} onClick={() => abort.current?.abort()} data-autofocus>
              Cancel export
            </button>
          ) : (
            <>
              <button type="button" className={tool} onClick={() => projectInput.current?.click()} disabled={!!busy || !store} title="Open a saved project file">
                <FolderOpen size={14} aria-hidden="true" />
                Open project…
              </button>
              <input ref={projectInput} type="file" accept={PROJECT_EXTENSION} className="hidden" onChange={(e) => (void openFile(e.target.files?.[0]), (e.target.value = ""))} data-project-input />
              <button type="button" className={tool} onClick={() => void saveFile()} disabled={!frame || !!busy} title="One file with the edit and every clip and song in it">
                <Save size={14} aria-hidden="true" />
                Save project…
              </button>
              {phase.kind === "done" && !phase.result.savedToFile ? (
                <button type="button" className={tool} onClick={() => onDownload(phase.result.blob, phase.name)}>
                  <Download size={14} aria-hidden="true" />
                  Download MP4
                </button>
              ) : null}
              <label className="flex items-center gap-1.5 text-[11px] text-white/55">
                Size
                <select value={side} onChange={(e) => setSide(Number(e.target.value))} disabled={!frame} className="rounded-md border border-white/15 bg-black/50 px-1.5 py-1 text-white" data-export-size>
                  {EXPORT_SIDES.filter((v) => v === 0 || (frame && v < Math.min(frame.width, frame.height))).map((v) => (
                    <option key={v} value={v}>
                      {v === 0 ? "Full size" : `${v}p`}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className={primary} onClick={() => void runExport()} disabled={!frame || !ready || !!busy} data-export>
                {phase.kind === "done" ? "Export again" : "Export"}
              </button>
            </>
          )}
        </div>

        {/* library · player · properties */}
        <div className="flex min-h-0 flex-1 gap-2">
          <div className="w-[330px] shrink-0">
            <Library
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
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-2" data-player>
            {/* the surround is lighter than the frame, and the frame is outlined, so its shape shows (a 9:16 frame is mostly black bars around a wide clip) */}
            <div ref={previewBox} className="relative grid min-h-0 flex-1 place-items-center rounded-lg bg-[#1b1b1e]">
              <div className="relative leading-[0]">
                <canvas ref={canvas} className="bg-black shadow-[0_0_0_1px_rgba(255,255,255,0.22)]" aria-label="Preview of the edit" data-preview />
                <CanvasHandles drawn={drawn} project={project} primary={sel} playing={playing} disabled={exporting || !ready} clock={clock} apply={apply} onSelect={select} />
              </div>
              {!ready ? <p className="absolute text-white/50">Opening the editor…</p> : null}
            </div>
            <div className="flex items-center gap-1.5">
              <Timecode clock={clock} total={total} />
              <span className="flex flex-1 items-center justify-center gap-1.5">
                <button type="button" className={tool} onClick={() => seek(clock.get() - 1 / fps)} disabled={exporting} aria-label="One frame back" title="One frame back (←)">
                  <SkipBack size={14} aria-hidden="true" />
                </button>
                <button type="button" className={`${primary} inline-flex items-center gap-1.5`} onClick={togglePlay} disabled={!total || exporting} aria-label={playing ? "Pause" : "Play"} title="Play or pause (Space)" data-play>
                  {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                  {playing ? "Pause" : "Play"}
                </button>
                <button type="button" className={tool} onClick={() => seek(clock.get() + 1 / fps)} disabled={exporting} aria-label="One frame on" title="One frame on (→)">
                  <SkipForward size={14} aria-hidden="true" />
                </button>
              </span>
              <label className="flex items-center gap-1.5 text-[11px] text-white/55">
                Shape
                <select value={project.frame} onChange={(e) => apply({ type: "frame", frame: e.target.value as (typeof FRAMES)[number] })} disabled={exporting} className="rounded-md border border-white/15 bg-black/50 px-1.5 py-1 text-white" data-frame-shape>
                  {FRAMES.map((f) => (
                    <option key={f} value={f}>
                      {FRAME_NAME[f]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <aside className="w-[300px] shrink-0 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.03] p-3" aria-label="Properties">
            <fieldset disabled={exporting} className="min-w-0">
              <Inspector project={project} sel={sel} count={live.length} clock={clock} fps={fps} apply={apply} onTab={setTab} seek={seek} />
            </fieldset>
          </aside>
        </div>

        {/* the toolbar over the tracks */}
        <div className="flex flex-wrap items-center gap-1.5" data-toolbar>
          <button type="button" className={tool} onClick={() => setHistory((h) => undo(h))} disabled={!history.past.length || exporting} title="Undo (⌘Z)">
            <Undo2 size={14} aria-hidden="true" />
            Undo
          </button>
          <button type="button" className={tool} onClick={() => setHistory((h) => redo(h))} disabled={!history.future.length || exporting} title="Redo (⇧⌘Z)">
            <Redo2 size={14} aria-hidden="true" />
            Redo
          </button>
          <span className="mx-1 h-4 w-px bg-white/15" />
          <SplitButton clock={clock} project={project} disabled={exporting} onSplit={split} />
          <button type="button" className={tool} onClick={() => selClip && apply({ type: "duplicateClip", id: selClip.id })} disabled={!selClip || exporting} title="Duplicate the selected clip">
            <CopyPlus size={14} aria-hidden="true" />
            Duplicate
          </button>
          <span className="mx-1 h-4 w-px bg-white/15" />
          <button type="button" className={tool} onClick={copy} disabled={!refs.length || exporting} title="Copy the selection (⌘C)" data-copy>
            <ClipboardCopy size={14} aria-hidden="true" />
            Copy
          </button>
          <button type="button" className={tool} onClick={cutItems} disabled={!refs.length || exporting} title="Cut the selection (⌘X)" data-cut-items>
            <Scissors size={14} aria-hidden="true" />
            Cut
          </button>
          <button type="button" className={tool} onClick={() => void paste()} disabled={exporting} title="Paste at the playhead (⌘V)" data-paste>
            <ClipboardPaste size={14} aria-hidden="true" />
            Paste
          </button>
          <button type="button" className={tool} onClick={remove} disabled={!live.length || exporting} title="Delete the selection (Delete)">
            <Trash2 size={14} aria-hidden="true" />
            Delete
          </button>
          <span className="mx-1 h-4 w-px bg-white/15" />
          <button type="button" className={tool} onClick={() => addTitle()} disabled={exporting || project.titles.length >= EDIT_LIMITS.titles} title="Add a title at the playhead">
            <TypeIcon size={14} aria-hidden="true" />
            Add title
          </button>
          <input ref={pictureInput} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => (void addPicture(e.target.files?.[0]), (e.target.value = ""))} data-picture-input />
          <input ref={musicInput} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus" className="hidden" onChange={(e) => (void addMusic(e.target.files?.[0]), (e.target.value = ""))} data-music-input />
          <span className="ml-auto flex items-center gap-1.5 text-white/55">
            <ZoomOut size={14} aria-hidden="true" />
            <input type="range" min={1} max={8} step={0.25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-28 accent-amber-200" aria-label="Zoom the timeline" />
            <ZoomIn size={14} aria-hidden="true" />
          </span>
        </div>

        <div ref={timelineBox}>
          <Timeline
            project={project}
            clock={clock}
            selected={live}
            pps={pps}
            thumbs={thumbs}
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
          />
        </div>

        <p className="truncate text-[10px] text-white/40" title="Clips are kept in this browser between visits; the browser may clear them if the disk fills, so save the project to keep it safe.">
          Everything happens on this computer: clips, music and the exported video are never uploaded. Save the project to keep it safe.{music ? " Music must be yours to use: crediting the artist is not permission." : ""}
          {soundNote ? ` ${soundNote}` : ""}
        </p>
      </div>
    </Dialog>
  );
}
