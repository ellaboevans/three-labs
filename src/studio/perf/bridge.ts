import { useSyncExternalStore } from "react";
import type { LightCfg, LightId } from "../lights";
import type { CamPose, RoomView } from "../shots";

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
  /** The five room point lights are removed. */
  pointLights: boolean;
  /** The key spotlight stops casting (no VSM shadow pass); contact shadows are baked once and unaffected. */
  shadows: boolean;
  /** The reflection map is frozen: light changes no longer rebuild it. */
  envRebuild: boolean;
}
export type AblationKey = keyof Ablations;

export const NO_ABLATIONS: Readonly<Ablations> = Object.freeze({
  transmission: false,
  mirror: false,
  dof: false,
  bloom: false,
  pointLights: false,
  shadows: false,
  envRebuild: false,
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

/** Everything the harness pins so that two runs render the same thing. */
export interface StudioFixedState {
  mode: "studio" | "camera";
  view: RoomView;
  pose: CamPose;
  lights: Record<LightId, LightCfg>;
  backdrop: string;
  flags: boolean;
  props: boolean;
  spin: boolean;
  ev: number;
  quality: "fast" | "high";
}

export interface StudioDriver {
  apply: (state: StudioFixedState) => void;
  /** Same state change a floor drag makes. */
  moveLight: (id: LightId, x: number, z: number) => void;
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
export const perfCounters = { envRebuilds: 0 };
