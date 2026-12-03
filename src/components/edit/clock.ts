/**
 * Small values outside React state (ADR-015 "Performance pass"): the playhead's time changes on
 * every frame while playing, and where items were drawn changes with every frame shown; only the
 * few small things that show them should redraw, not the whole editor.
 */
import { useSyncExternalStore } from "react";

export interface Signal<T> {
  get(): T;
  set(v: T): void;
  subscribe(fn: () => void): () => void;
}

export function createSignal<T>(initial: T): Signal<T> {
  let v = initial;
  const subs = new Set<() => void>();
  return {
    get: () => v,
    set: (next) => {
      if (Object.is(next, v)) return;
      v = next;
      subs.forEach((fn) => fn());
    },
    subscribe: (fn) => {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}

export const useSignal = <T,>(s: Signal<T>): T => useSyncExternalStore(s.subscribe, s.get, s.get);

/** The playhead's time, in seconds. */
export type Clock = Signal<number>;
export const createClock = (): Clock => createSignal(0);
export const useClock = (c: Clock) => useSignal(c);
