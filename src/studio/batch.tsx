"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useThree } from "@react-three/fiber";
import { Color, Material, Matrix4, Mesh, Texture, Vector2, Vector3, type BufferGeometry, type Group, type Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Merges the static meshes under it by material (RULES 20, PRD-002): one draw call per distinct
 * material instead of one per mesh. Done once after mount; the originals stay in React's tree,
 * hidden, so nothing about how they are written changes.
 *
 * Only for things that never move or change after mount. Skipped automatically: text, materials
 * with custom shader hooks, skinned or instanced meshes, multi-material meshes, and anything
 * hidden at mount. Mark a mesh `userData={{ noBatch: true }}` to keep it out.
 *
 * Equal materials are merged even when they are separate instances: the key is the material's
 * type and every parameter (colours by exact float value, textures by identity).
 */

const MERGEABLE = new Set(["MeshStandardMaterial", "MeshPhysicalMaterial", "MeshBasicMaterial", "MeshLambertMaterial"]);
const IGNORE = new Set(["uuid", "id", "name", "userData", "version", "_listeners", "uniformsGroups"]);
const noHook = Material.prototype.onBeforeCompile;

function valueKey(v: unknown): string {
  if (v === null || v === undefined) return "-";
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "string") return String(v);
  if (v instanceof Color) return `c${v.r},${v.g},${v.b}`;
  if (v instanceof Texture) return `t${v.uuid}`;
  if (v instanceof Vector2) return `v${v.x},${v.y}`;
  if (v instanceof Vector3) return `v${v.x},${v.y},${v.z}`;
  if (typeof v === "function") return "f";
  try {
    return JSON.stringify(v) ?? "?";
  } catch {
    return "?";
  }
}

/** A key that is equal for two materials only if they would render identically. Null: do not batch. */
export function materialKey(m: Material): string | null {
  const any = m as Material & { isDerivedMaterial?: boolean };
  if (!MERGEABLE.has(m.type) || any.isDerivedMaterial || m.onBeforeCompile !== noHook) return null;
  const parts = [m.type];
  for (const k of Object.keys(m).sort()) {
    if (!IGNORE.has(k)) parts.push(`${k}=${valueKey((m as unknown as Record<string, unknown>)[k])}`);
  }
  return parts.join(";");
}

function attributeKey(g: BufferGeometry): string | null {
  if (!g.index || !g.attributes.position || !g.attributes.normal || Object.keys(g.morphAttributes).length) return null;
  return Object.keys(g.attributes)
    .sort()
    .map((n) => {
      const a = g.attributes[n] as { itemSize: number; normalized: boolean; array: ArrayLike<number> };
      return `${n}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}`;
    })
    .join(",");
}

function visibleWithin(o: Object3D, root: Object3D) {
  for (let p: Object3D | null = o; p && p !== root; p = p.parent) if (!p.visible) return false;
  return true;
}

export interface BatchResult {
  merged: Mesh[];
  hidden: Mesh[];
  /** meshes before and draw calls after, for the record */
  before: number;
  after: number;
}

/** Merge the eligible meshes under `root`. Pure three.js, reversible with `unbatch`. */
export function batchMeshes(root: Group): BatchResult {
  root.updateWorldMatrix(true, true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<string, Mesh[]>();
  let before = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    before++;
    const a = m as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
    if (a.isInstancedMesh || a.isSkinnedMesh || Array.isArray(m.material) || m.userData.noBatch || !visibleWithin(m, root)) return;
    const mk = materialKey(m.material as Material);
    const gk = attributeKey(m.geometry);
    if (mk === null || gk === null) return;
    const key = `${mk}|${gk}|${m.castShadow}|${m.receiveShadow}|${m.renderOrder}|${m.frustumCulled}|${m.layers.mask}`;
    const list = groups.get(key);
    if (list) list.push(m);
    else groups.set(key, [m]);
  });

  const merged: Mesh[] = [];
  const hidden: Mesh[] = [];
  let kept = before;
  const local = new Matrix4();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const parts = list.map((m) => m.geometry.clone().applyMatrix4(local.multiplyMatrices(toRoot, m.matrixWorld)));
    const geo = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    if (!geo) continue;
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const first = list[0];
    const mesh = new Mesh(geo, first.material);
    mesh.name = `batch:${(first.material as Material).type}:${list.length}`;
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.frustumCulled = first.frustumCulled;
    mesh.layers.mask = first.layers.mask;
    mesh.userData.batched = list.length;
    root.add(mesh);
    merged.push(mesh);
    for (const m of list) {
      m.visible = false;
      m.userData.batchedInto = mesh.name; // still part of the picture, drawn by the merged mesh
      hidden.push(m);
    }
    kept -= list.length - 1;
  }
  return { merged, hidden, before, after: kept };
}

export function unbatch(root: Group, r: BatchResult) {
  for (const m of r.merged) {
    root.remove(m);
    m.geometry.dispose();
  }
  for (const m of r.hidden) {
    m.visible = true;
    delete m.userData.batchedInto;
  }
}

/** Development only: the last result per batch name, for the perf overlay and harness. */
export const batchStats: Record<string, { before: number; after: number }> = {};

export function StaticBatch({ name, children }: { name: string; children: ReactNode }) {
  const root = useRef<Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const g = root.current;
    if (!g) return;
    const r = batchMeshes(g);
    if (process.env.NODE_ENV === "development") batchStats[name] = { before: r.before, after: r.after };
    invalidate();
    return () => unbatch(g, r);
  }, [name, invalidate]);
  // named so the room bake can find what never moves (its shadow casters)
  return (
    <group ref={root} name={`static:${name}`}>
      {children}
    </group>
  );
}
