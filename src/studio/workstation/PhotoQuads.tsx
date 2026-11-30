"use client";

/**
 * The camera's picture drawn onto a screen, straight from the GPU (PHASES "Phase 9", ADR-012): small
 * quads laid over the places on a screen's drawing where a photograph belongs, each fitted whole into
 * its box at the picture's own proportion. They all share one material (the picture is the preview's
 * render target) and one geometry, so a screen with thirty photographs is one draw call, and the
 * picture is never copied through the CPU. A per-quad shade stands in for the earlier takes in a
 * library, a little under or over.
 */
import { useEffect, useMemo, useState } from "react";
import { getPreview, subscribePreview, type Preview } from "./preview";
import { photoGeometry, type PhotoBox } from "./photoGeometry";

/** The preview, kept up to date: a new target replaces the old when the frame's shape changes. */
export function usePreview(): Preview | null {
  const [p, setP] = useState<Preview | null>(getPreview());
  useEffect(() => {
    const f = () => setP(getPreview());
    f();
    return subscribePreview(f);
  }, []);
  return p;
}

export function PhotoQuads({
  boxes, canvasW, canvasH, planeW, planeH, centerY = 0, z = 0,
}: { boxes: PhotoBox[]; canvasW: number; canvasH: number; planeW: number; planeH: number; centerY?: number; z?: number }) {
  const preview = usePreview();
  const aspect = preview?.aspect ?? 0.8;
  const geo = useMemo(() => photoGeometry(boxes, canvasW, canvasH, planeW, planeH, centerY, aspect), [boxes, canvasW, canvasH, planeW, planeH, centerY, aspect]);
  useEffect(() => () => geo.dispose(), [geo]);
  if (!preview) return null;
  return (
    <mesh geometry={geo} position={[0, 0, z]}>
      <meshBasicMaterial map={preview.texture} vertexColors />
    </mesh>
  );
}
