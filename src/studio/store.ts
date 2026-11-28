"use client";

import { useSyncExternalStore } from "react";
import {
  apply,
  defaultDoc,
  parseDoc,
  redo as redoHistory,
  startHistory,
  undo as undoHistory,
  DOC_MAX_BYTES,
  DOC_VERSION,
  type Command,
  type History,
  type StudioDoc,
} from "./doc";
import type { LightId } from "./lights";
import type { Mood } from "./mood";

/**
 * The studio's store (ADR-004): holds the scene document and its history, applies commands,
 * and saves to this device. A custom store rather than a library: it is about 150 lines and
 * needs nothing a library would add.
 */

export const STORAGE_KEY = "three-lab.studio.doc.v1";
/** Where a saved setup that failed validation is moved, so it is not silently lost. */
export const REJECTED_KEY = "three-lab.studio.doc.rejected";
/** Set when the user asks to change mood: the next load shows the entry screen instead of going straight in. */
export const PICK_MOOD_KEY = "three-lab.studio.pick-mood";
const SAVE_DELAY_MS = 400;

export type ChangeKind = "init" | "command" | "undo" | "redo" | "replace";

export interface StudioState {
  history: History;
  /** A light being dragged: drawn here, but not in the document until release. */
  preview: Partial<Record<LightId, [number, number]>>;
  /** A message for the user, for example why a saved setup was not loaded. */
  notice: string | null;
  /** What made the last change, so the UI can decide to glide the camera rather than jump. */
  last: { kind: ChangeKind; cmd: Command | null; seq: number };
  /** Whether the current document has been written to this device. */
  saved: "saved" | "pending" | "unavailable" | "off";
  /**
   * The room this session is in, or null while the entry screen is showing. Set once, by
   * `chooseMood`, and never changed after that (RULES 9): the document's mood always equals it.
   */
  mood: Mood | null;
  /** True when the entry screen is showing because the user asked to change mood. */
  changingMood: boolean;
}

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // blocked by browser settings
  }
}

/**
 * Reads the saved setup. Bad data is moved aside and reported, never thrown. `chosen` says the
 * setup was saved by a version that has moods, so its mood is the user's remembered choice.
 */
function loadSaved(s: Storage | null): { doc: StudioDoc; notice: string | null; chosen: boolean } {
  const r = readSaved(s);
  return { ...r, chosen: r.from === DOC_VERSION };
}
function readSaved(s: Storage | null): { doc: StudioDoc; notice: string | null; from?: number } {
  if (!s) return { doc: defaultDoc(), notice: null };
  let text: string | null = null;
  try {
    text = s.getItem(STORAGE_KEY);
  } catch {
    return { doc: defaultDoc(), notice: "Setups cannot be saved in this browser (storage is blocked)." };
  }
  if (text === null) return { doc: defaultDoc(), notice: null };
  const r = parseDoc(text);
  if (r.ok) return { doc: r.doc, notice: null, from: r.from };
  try {
    s.setItem(REJECTED_KEY, text.slice(0, DOC_MAX_BYTES));
    s.removeItem(STORAGE_KEY);
  } catch {
    /* nothing more to do */
  }
  return { doc: defaultDoc(), notice: `Your saved setup could not be loaded (${r.error}). The studio started from the default setup.` };
}

export interface StudioStore {
  get: () => StudioState;
  subscribe: (fn: () => void) => () => void;
  dispatch: (cmd: Command) => void;
  undo: () => void;
  redo: () => void;
  /**
   * Replace the whole document. `undoable` makes it one undo step (Reset); otherwise history starts
   * afresh (the perf harness). `persist: false` keeps it off this device's saved setup.
   */
  replace: (doc: StudioDoc, opts?: { persist?: boolean; undoable?: boolean }) => void;
  setPreview: (id: LightId, x: number, z: number) => void;
  /** End a drag: one `moveLight` command, one undo step. */
  commitPreview: (id: LightId) => void;
  clearPreview: () => void;
  dismissNotice: () => void;
  /**
   * The entry screen's choice: fixes the session's mood and remembers it on this device at once.
   * Does nothing once a mood is set; there is no live switching.
   */
  chooseMood: (mood: Mood) => void;
  /**
   * Before going back to the entry screen to change mood: writes the setup to this device now and
   * marks the next load to show the entry screen. Returns whether the setup was saved (it is not
   * when the browser blocks storage; the caller should say so). The caller then reloads the page.
   */
  prepareMoodChange: () => boolean;
}

/**
 * `mood` starts the session in that mood without the entry screen. It is for development tools
 * (the perf harness, the bake) only; the studio itself never passes it.
 */
export function createStudioStore(opts: { storage?: Storage | null; now?: () => number; mood?: Mood } = {}): StudioStore {
  const s = opts.storage === undefined ? storage() : opts.storage;
  const now = opts.now ?? (() => performance.now());
  const loaded = loadSaved(s);
  let asked = false;
  try {
    asked = s?.getItem(PICK_MOOD_KEY) === "1";
  } catch {
    /* storage blocked: nothing was asked */
  }
  // Straight into the remembered mood, unless there is none yet or the user asked to choose again.
  const mood: Mood | null = opts.mood ?? (loaded.chosen && !asked ? loaded.doc.mood : null);
  let state: StudioState = {
    history: startHistory(opts.mood ? { ...loaded.doc, mood: opts.mood } : loaded.doc),
    preview: {},
    notice: loaded.notice,
    last: { kind: "init", cmd: null, seq: 0 },
    saved: s ? "saved" : "unavailable",
    mood,
    changingMood: mood === null && asked,
  };
  let persist = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());

  const save = () => {
    timer = null;
    if (!s || !persist) return;
    try {
      s.setItem(STORAGE_KEY, JSON.stringify(state.history.present));
      set({ saved: "saved" });
    } catch {
      set({ saved: "unavailable", notice: "This setup could not be saved on this device (storage is full or blocked)." });
    }
  };
  const scheduleSave = () => {
    if (!s || !persist) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, SAVE_DELAY_MS);
  };
  const set = (patch: Partial<StudioState>) => {
    state = { ...state, ...patch };
    emit();
  };
  const change = (history: History, kind: ChangeKind, cmd: Command | null) => {
    if (history === state.history) return;
    set({ history, last: { kind, cmd, seq: state.last.seq + 1 }, saved: s && persist ? "pending" : state.saved });
    scheduleSave();
  };

  return {
    get: () => state,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    dispatch: (cmd) => {
      if (cmd.type === "setMood") return; // only the entry screen sets the mood, through chooseMood
      persist = true;
      change(apply(state.history, cmd, now()), "command", cmd);
    },
    undo: () => {
      persist = true;
      change(undoHistory(state.history), "undo", null);
    },
    redo: () => {
      persist = true;
      change(redoHistory(state.history), "redo", null);
    },
    replace: (doc, o = {}) => {
      persist = o.persist ?? true;
      if (timer && !persist) {
        clearTimeout(timer);
        timer = null;
      }
      state = { ...state, preview: {} };
      const h = state.history;
      const past = o.undoable ? [...h.past, h.present] : [];
      // whatever replaces the document, the session stays in its room
      const next = state.mood && doc.mood !== state.mood ? { ...doc, mood: state.mood } : doc;
      change({ ...startHistory(next), past }, "replace", null);
      if (!persist) set({ saved: "off" });
    },
    setPreview: (id, x, z) => set({ preview: { ...state.preview, [id]: [x, z] } }),
    commitPreview: (id) => {
      const p = state.preview[id];
      const rest = { ...state.preview };
      delete rest[id];
      state = { ...state, preview: rest };
      if (p) {
        persist = true;
        change(apply(state.history, { type: "moveLight", id, x: p[0], z: p[1] }, now()), "command", { type: "moveLight", id, x: p[0], z: p[1] });
      }
      emit();
    },
    clearPreview: () => set({ preview: {} }),
    dismissNotice: () => set({ notice: null }),
    chooseMood: (m) => {
      if (state.mood !== null) return;
      persist = true;
      const history = apply(state.history, { type: "setMood", mood: m }, now());
      state = { ...state, history, mood: m, changingMood: false, last: { kind: "command", cmd: { type: "setMood", mood: m }, seq: state.last.seq + 1 } };
      if (timer) clearTimeout(timer);
      save(); // now, not after the usual delay: the choice is remembered even if nothing else changes
      try {
        s?.removeItem(PICK_MOOD_KEY);
      } catch {
        /* storage blocked */
      }
      emit();
    },
    prepareMoodChange: () => {
      if (!s) return false;
      if (timer) clearTimeout(timer);
      if (persist) save();
      try {
        s.setItem(PICK_MOOD_KEY, "1");
      } catch {
        return false;
      }
      return persist && state.saved === "saved";
    },
  };
}

export function useStudio(store: StudioStore): StudioState {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
