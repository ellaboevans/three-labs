"use client";

/**
 * The 3D object made from a picture (Card or Revolve), in object units: height 1, base at the
 * origin, picture facing +z. The caller scales it (on the turntable: to its real height, through
 * `cmToSet`). Used by the turntable and by the editor's preview, so both show the same thing.
 */
import { useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { EnvContext } from "../../envmap";
import { PictureSurface } from "../../materialsLib";
import { cmToSet, type PictureRef } from "../catalog";
import { buildPictureGeometry, colourHex, pictureTexture, type PictureLook } from "./pictureGeometry";
import { ensurePicture, pictureEntry, subscribePictures, type OpenPicture, type PictureEntry } from "./pictureModel";

export function PictureMesh({ picture, look, onRelief }: { picture: OpenPicture; look: PictureLook; onRelief?: (stats: { triangles: number } | null) => void }) {
  const texture = useMemo(() => pictureTexture(picture), [picture]);
  useEffect(() => () => texture.dispose(), [texture]);
  const geometry = useMemo(
    () => buildPictureGeometry(picture, { rung: look.rung, material: look.material, heightCm: look.heightCm, thicknessMm: look.thicknessMm, wrap: look.wrap, reliefDepth: look.reliefDepth }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the parts of `look` that shape the geometry are listed
    [picture, look.rung, look.heightCm, look.thicknessMm, look.reliefDepth],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => {
    onRelief?.(geometry.userData.relief ? { triangles: geometry.userData.relief.triangles } : null);
  }, [geometry, onRelief]);
  const plain = colourHex(picture.silhouette.meanColor);
  // the edge of a card: its average colour, a little darker, as the cut edge of printed board is
  const edge = colourHex(picture.silhouette.meanColor.map((v) => v * 0.7) as [number, number, number]);
  const k = look.material;
  return (
    <mesh geometry={geometry} castShadow>
      <PictureSurface attach="material-0" kind={k} map={texture} />
      {look.rung === "relief" && geometry.groups.length === 2 ? (
        // the front carries the picture; the sides and the flat back are the edge colour (two draw calls)
        <PictureSurface attach="material-1" kind={k} color={edge} />
      ) : look.rung === "revolve" ? (
        look.wrap ? <PictureSurface attach="material-1" kind={k} map={texture} /> : <PictureSurface attach="material-1" kind={k} color={plain} />
      ) : (
        <>
          <PictureSurface attach="material-1" kind={k} color={edge} />
          {look.wrap ? <PictureSurface attach="material-2" kind={k} map={texture} /> : <PictureSurface attach="material-2" kind={k} color={plain} />}
        </>
      )}
    </mesh>
  );
}

/** The state of a stored picture product; starts reading it back from this device if needed. */
export function usePicture(ref: PictureRef | null): PictureEntry | null {
  const key = ref?.key ?? null;
  const entry = useSyncExternalStore(subscribePictures, () => pictureEntry(key), () => null);
  useEffect(() => {
    if (ref) ensurePicture(ref.key, ref.name);
  }, [ref]);
  return entry;
}

/** A picture product on the turntable, at its real height. */
export function Picture({ pictureRef }: { pictureRef: PictureRef }) {
  const entry = usePicture(pictureRef);
  // read so the component re-renders with exposure like the other products
  void useContext(EnvContext);
  if (entry?.status !== "ready") return null;
  return (
    <group scale={cmToSet(pictureRef.heightCm)}>
      <PictureMesh picture={entry.picture} look={pictureRef} />
    </group>
  );
}
