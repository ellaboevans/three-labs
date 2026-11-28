"use client";

/** An imported model on the turntable: scaled to the height the user chose, pivot at its base. */
import { useContext, useEffect, useSyncExternalStore } from "react";
import { useThree } from "@react-three/fiber";
import type { Material, Mesh } from "three";
import { EnvContext } from "../envmap";
import { cmToSet, type ImportRef } from "./catalog";
import { ensureModel, modelEntry, subscribeModels, type ModelEntry } from "./importModel";

/** The state of the model an import refers to; starts reading it back from this device if needed. */
export function useImportedModel(ref: ImportRef | null): ModelEntry | null {
  const key = ref?.key ?? null;
  const entry = useSyncExternalStore(subscribeModels, () => modelEntry(key), () => null);
  useEffect(() => {
    if (ref) ensureModel(ref);
  }, [ref]);
  return entry;
}

export function Imported({ importRef }: { importRef: ImportRef }) {
  const entry = useImportedModel(importRef);
  const { map, exposure } = useContext(EnvContext);
  const invalidate = useThree((s) => s.invalidate);
  const model = entry?.status === "ready" ? entry.model : null;

  // The model's own materials get the studio's reflections, like every other product.
  useEffect(() => {
    if (!model) return;
    model.object.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const mat = m as Material & { envMap?: unknown; envMapIntensity?: number };
        if ("envMapIntensity" in mat) {
          mat.envMap = map;
          mat.envMapIntensity = exposure;
          mat.needsUpdate = true;
        }
      }
    });
    invalidate();
  }, [model, map, exposure, invalidate]);

  if (!model) return null;
  const s = cmToSet(importRef.heightCm) / model.height;
  return <primitive object={model.object} scale={s} />;
}
