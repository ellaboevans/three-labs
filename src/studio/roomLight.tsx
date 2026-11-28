"use client";

/**
 * The room's baked light at runtime (ADR-002 "Phase 4 notes").
 *
 * One lightmap per mood holds all the room's own light (work lights, window light, fill, the flags'
 * picture lights), with soft shadows from everything that never moves. Only the chosen mood's is
 * ever fetched. Baked surfaces (floor, walls, cyc, flag cloths) read it through their second UV set
 * and take no other room light: their materials opt out of the scene's fill light, which is for the
 * things that are not baked. The set lights stay live on everything.
 */
import { createContext, useContext } from "react";
import { BufferGeometry, Float32BufferAttribute, LinearFilter, SRGBColorSpace, TextureLoader, type Texture } from "three";
import { chartUv, type ChartId } from "./bake/atlas";
import { BAKE_META } from "./bake/bakeMeta";
import { EnvContext } from "./envmap";
import { MOOD_SPECS, type Mood, type MoodSpec } from "./mood";

export interface RoomAssets {
  mood: Mood;
  lightMap: Texture;
  /** `lightMapIntensity` at 0 EV: the stored value 1.0 as irradiance. */
  scale: number;
}

export interface RoomValue extends RoomAssets {
  spec: MoodSpec;
}

export const RoomContext = createContext<RoomValue | null>(null);

export function useRoom(): RoomValue {
  const r = useContext(RoomContext);
  if (!r) throw new Error("useRoom: no room is loaded");
  return r;
}

/**
 * Material props for a baked surface: spread onto a meshStandardMaterial whose geometry has `uv1`.
 *
 * A baked surface must not also take the scene's fill light (that is for the things that are not
 * baked). A material with its own environment map ignores the scene's, so it carries the studio's
 * reflection map at zero intensity: no light from either. A dedicated black map would do the same
 * but costs 4 MB (this three.js makes every such map at least 256 px). For the first frame or two,
 * before the reflection map exists, baked surfaces do take the fill light.
 */
export function useBaked() {
  const room = useRoom();
  const { map, exposure } = useContext(EnvContext);
  return { lightMap: room.lightMap, lightMapIntensity: room.scale * exposure, envMap: map, envMapIntensity: 0 };
}

/** Give a surface its place in the lightmap: a `uv1` made from its own uv. */
export function withChart<T extends BufferGeometry>(geo: T, chart: ChartId): T {
  geo.setAttribute("uv1", new Float32BufferAttribute(chartUv(chart, geo.getAttribute("uv").array), 2));
  return geo;
}

/** Where a mood's lightmap is served from. The version changes with every bake, so a stale copy is never used. */
export const roomUrl = (mood: Mood) => `/studio/bake/${BAKE_META[mood].file}?v=${BAKE_META[mood].version}`;

/**
 * Fetch one mood's lightmap. Nothing of the other mood is requested.
 * `flat` (development: the bake itself) skips the file and uses an even grey instead.
 */
export async function loadRoom(mood: Mood, flat = false): Promise<RoomAssets> {
  const meta = BAKE_META[mood];
  let lightMap: Texture;
  if (flat) {
    const c = document.createElement("canvas");
    c.width = c.height = 2;
    const g = c.getContext("2d")!;
    g.fillStyle = "#808080";
    g.fillRect(0, 0, 2, 2);
    lightMap = await new TextureLoader().loadAsync(c.toDataURL());
  } else {
    lightMap = await new TextureLoader().loadAsync(roomUrl(mood));
  }
  lightMap.channel = 1; // read with uv1
  lightMap.colorSpace = SRGBColorSpace;
  // a lightmap is smooth: no mipmaps (a third less memory), plain bilinear filtering
  lightMap.generateMipmaps = false;
  lightMap.minFilter = LinearFilter;
  lightMap.magFilter = LinearFilter;
  return { mood, lightMap, scale: Math.PI * meta.max };
}

export const moodSpec = (mood: Mood) => MOOD_SPECS[mood];
