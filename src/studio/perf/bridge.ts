import { useSyncExternalStore } from "react";
import type { StudioDoc } from "../doc";
import type { LightId } from "../lights";

/**
 * The only perf module the studio itself imports. It is the seam between the scene
 * and the dev-only measurement tools (overlay, `window.__perf`, `npm run perf`):
 *
 * - ablation switches, so the harness can remove one cost at a time (PRD-002);
 * - a driver the scene registers, so the harness can put it into a fixed state.
 *
 * Outside development every switch is permanently off and nothing registers, so the
 * scene renders exactly as it does without this file.
 */

export interface Ablations {
  /** Glass renders opaque: no transmission pass. */
  transmission: boolean;
  /** Turntable top uses the plain material: no planar reflection pass. */
  mirror: boolean;
  /** No depth-of-field pass. */
  dof: boolean;
  /** No bloom pass. */
  bloom: boolean;
  /** The key spotlight stops casting (no VSM shadow pass); contact shadows are baked once and unaffected. */
  shadows: boolean;
  /** The reflection map is frozen: light changes no longer rebuild it. */
  envRebuild: boolean;
  /**
   * Not a cost removed but one put back: depth of field's background blur at full size at every
   * tier, as Medium and Low drew it before the 2026-11-29 performance pass (`dof.ts`). Lets the
   * harness show, in one session, what the smaller pass saves.
   */
  dofFull: boolean;
}
export type AblationKey = keyof Ablations;

export const NO_ABLATIONS: Readonly<Ablations> = Object.freeze({
  transmission: false,
  mirror: false,
  dof: false,
  bloom: false,
  shadows: false,
  envRebuild: false,
  dofFull: false,
});

let current: Readonly<Ablations> = NO_ABLATIONS;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const snapshot = () => current;

/** Dev tools only. Keys not named are switched back on. */
export function setAblations(next: Partial<Ablations>) {
  current = Object.freeze({ ...NO_ABLATIONS, ...next });
  listeners.forEach((fn) => fn());
}

function useLiveAblations(): Readonly<Ablations> {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
function useNoAblations(): Readonly<Ablations> {
  return NO_ABLATIONS;
}
/** Which costs the perf harness has switched off. Always "none" outside development. */
export const useAblations = process.env.NODE_ENV === "development" ? useLiveAblations : useNoAblations;

/**
 * What the harness drives. The fixed scene state is a whole scene document (ADR-004), loaded
 * without saving it; a light drag goes through the same preview path the pointer uses.
 */
export interface StudioDriver {
  apply: (doc: StudioDoc) => void;
  /** Same as a floor drag in progress: drawn, not yet in the document. */
  preview: (id: LightId, x: number, z: number) => void;
  setDragging: (dragging: boolean) => void;
  /**
   * First-person walking: off, the scripted lap once ("lap"), over and over (the perf harness's
   * "lap" scene), or the user's own walk without capturing the mouse ("user").
   */
  walk?: (mode: "user" | "lap" | "lap-loop" | null) => void;
}

let driver: StudioDriver | null = null;
export function registerDriver(d: StudioDriver) {
  driver = d;
  return () => {
    if (driver === d) driver = null;
  };
}
export const getDriver = () => driver;

/** Event counts the frame sampler cannot see. Written in development only. */
export const perfCounters = { envRebuilds: 0, envBySize: {} as Record<number, number> };
