/**
 * The product on the turntable, rebuilt for the path-traced Render from the scene document
 * (PHASES "Phase 8b", ADR-011): the same geometry builders and placements the live product uses,
 * with every surface taken from the material library's traced counterparts (`materials.ts`).
 * A product the user brought (a model, a picture) is read from this device's store by the key the
 * document holds, exactly as the live view reads it.
 *
 * Nothing here looks at the live scene. Part of the Render's own chunk: loaded only when Render is pressed.
 */
import {
  Color,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import {
  tracedFabric,
  tracedGem,
  tracedGlass,
  tracedMatte,
  tracedMetal,
  tracedPaper,
  tracedPicture,
  tracedPlastic,
  type TracedDef,
} from "../materials";
import { buildBottle, LABEL_WRAP, labelTexture } from "../products/Bottle";
import { cmToSet, type SubjectState } from "../products/catalog";
import { modelEntry } from "../products/importModel";
import { buildPictureGeometry, colourHex, pictureTexture } from "../products/picture/pictureGeometry";
import { pictureEntry } from "../products/picture/pictureModel";
import { buildGem, buildRingMetal, RING_FINISH, RING_PLACEMENT } from "../products/Ring";
import { RING_MM } from "../products/shapes";
import { buildWatch, WATCH_FINISH, watchPlacement } from "../products/Watch";
import { watchDialTexture } from "../products/watchFace";
import { armsIfReady } from "../products/arms";
import { strapLeatherTexture } from "../products/leather";
import { faceOutward, signedVolume } from "./winding";

/** Things made for one Render, freed when it ends. */
export type Keep = <T extends { dispose: () => void }>(x: T) => T;

/** A traced surface as a three.js material. `color` and `map` fill in what the library leaves to the product. */
export function tracedMaterial(def: TracedDef, keep: Keep, given: { color?: string; map?: Texture | null } = {}): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    color: def.color ?? given.color ?? "#ffffff",
    map: given.map ?? null,
    roughness: def.roughness,
    metalness: def.metalness,
    transmission: def.transmission ?? 0,
    ior: def.ior ?? 1.5,
    thickness: def.thickness ?? 0,
    specularIntensity: def.specularIntensity ?? 1,
    side: def.doubleSided ? DoubleSide : FrontSide,
  });
  if (def.attenuationColor) m.attenuationColor = new Color(def.attenuationColor);
  if (def.attenuationDistance !== undefined) m.attenuationDistance = def.attenuationDistance;
  return keep(m);
}

const mesh = (geometry: BufferGeometry, material: Material | Material[], name: string) => {
  const m = new Mesh(geometry, material);
  m.name = name;
  return m;
};

/** The product named by the document, standing at the origin (the turntable top), as the live `ProductView`. */
export function buildProduct(subject: SubjectState, keep: Keep): Object3D {
  const root = new Group();
  root.name = `product:${subject.id}`;
  switch (subject.id) {
    case "bottle": {
      const p = subject.bottle;
      const g = buildBottle(p);
      for (const geo of [g.glass, g.liquid, g.metal]) keep(geo);
      const label = keep(new CylinderGeometry(LABEL_WRAP.radius, LABEL_WRAP.radius, g.shape.labelH, 96, 1, true, -LABEL_WRAP.theta / 2, LABEL_WRAP.theta));
      const print = keep(labelTexture());
      const labelMesh = mesh(label, tracedMaterial(tracedPaper(), keep, { map: print }), "bottle:label");
      labelMesh.position.set(0, g.shape.labelY, 0);
      root.add(
        mesh(g.liquid, tracedMaterial(tracedPlastic("liquid", p.liquid), keep), "bottle:liquid"),
        mesh(g.glass, tracedMaterial(tracedGlass("bottle", p.tint), keep), "bottle:glass"),
        labelMesh,
        mesh(g.metal, tracedMaterial(tracedMetal("gold"), keep), "bottle:cap"),
      );
      break;
    }
    case "watch": {
      const p = subject.watch;
      const g = buildWatch();
      for (const geo of [g.brushed, g.polished, g.hands, g.dial, g.crystal, g.strap]) keep(geo);
      if (signedVolume(g.strap) < 0) faceOutward(g.strap); // wound inside out in the live watch (winding.ts)
      const f = WATCH_FINISH[p.metal];
      const at = watchPlacement(g.lift);
      const body = new Group();
      body.position.set(...at.body.position);
      body.rotation.set(at.body.rotationX, 0, 0);
      const head = new Group();
      head.position.set(0, 0, at.headZ);
      head.add(
        mesh(g.brushed, tracedMaterial(tracedMetal(f.brushed), keep), "watch:case"),
        mesh(g.polished, tracedMaterial(tracedMetal(f.polished), keep), "watch:bezel"),
        mesh(g.dial, tracedMaterial({ ...tracedMatte("#ffffff"), color: null }, keep, { map: keep(watchDialTexture(p.dial, armsIfReady())) }), "watch:dial"),
        mesh(g.hands, tracedMaterial(tracedMetal(f.hands), keep), "watch:hands"),
        mesh(g.crystal, tracedMaterial(tracedGlass("crystal"), keep), "watch:crystal"),
      );
      body.add(mesh(g.strap, tracedMaterial({ ...tracedFabric("leather"), color: null }, keep, { map: keep(strapLeatherTexture(p.strap)) }), "watch:strap"), head);
      root.add(body);
      root.scale.setScalar(at.scale);
      break;
    }
    case "ring": {
      const p = subject.ring;
      const metal = keep(buildRingMetal());
      const gem = buildGem(p.gem);
      keep(gem.shell);
      gem.fire.dispose(); // the inner mirrors are the live view's stand-in for refraction; the Render refracts
      const stone = mesh(gem.shell, tracedMaterial(tracedGem(p.gem), keep), "ring:stone");
      stone.position.set(0, RING_MM.girdleY, 0);
      root.add(mesh(metal, tracedMaterial(tracedMetal(RING_FINISH[p.metal]), keep), "ring:band"), stone);
      root.scale.setScalar(RING_PLACEMENT.scale);
      root.rotation.set(0, RING_PLACEMENT.rotationY, 0);
      break;
    }
    case "import": {
      const ref = subject.import;
      const entry = ref ? modelEntry(ref.key) : null;
      if (!ref || entry?.status !== "ready") throw new Error("The imported model is not loaded on this device yet, so there is nothing to render.");
      // A copy: the model on the turntable is the live view's, and the tracer must not touch it.
      const copy = entry.model.object.clone(true);
      copy.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        m.geometry = keep(m.geometry.clone());
        const one = (src: Material) => {
          const s = src as Material & { color?: Color; map?: Texture | null; roughness?: number; metalness?: number; transmission?: number; ior?: number; thickness?: number; emissive?: Color; emissiveMap?: Texture | null; emissiveIntensity?: number; opacity: number };
          // the model's own colour, picture and finish; no clear coat or bump (the tracer draws neither reliably)
          const t = new MeshPhysicalMaterial({
            color: s.color ?? new Color("#ffffff"),
            map: s.map ?? null,
            roughness: s.roughness ?? 0.6,
            metalness: s.metalness ?? 0,
            transmission: s.transmission ?? 0,
            ior: s.ior ?? 1.5,
            thickness: s.thickness ?? 0,
            side: src.side,
            transparent: src.transparent,
            opacity: s.opacity,
            alphaTest: src.alphaTest,
          });
          if (s.emissive) {
            t.emissive = s.emissive.clone();
            t.emissiveMap = s.emissiveMap ?? null;
            t.emissiveIntensity = s.emissiveIntensity ?? 1;
          }
          return keep(t);
        };
        m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material);
        m.name = m.name || "import:part";
      });
      copy.scale.multiplyScalar(cmToSet(ref.heightCm) / entry.model.height);
      root.add(copy);
      break;
    }
    case "picture": {
      const ref = subject.picture;
      const entry = ref ? pictureEntry(ref.key) : null;
      if (!ref || entry?.status !== "ready") throw new Error("The picture product is not loaded on this device yet, so there is nothing to render.");
      const picture = entry.picture;
      const print = keep(pictureTexture(picture));
      const def = tracedPicture(ref.material);
      const withPrint = () => tracedMaterial(def, keep, { map: print });
      const plain = () => tracedMaterial(def, keep, { color: colourHex(picture.silhouette.meanColor) });
      // the same surfaces as the live PictureMesh: front, then back (Revolve) or edge and back (Card)
      const geometry = keep(buildPictureGeometry(picture, ref));
      const edgeColour = () => tracedMaterial(def, keep, { color: colourHex(picture.silhouette.meanColor.map((v) => v * 0.7) as [number, number, number]) });
      const materials =
        ref.rung === "relief" && geometry.groups.length === 2
          ? [withPrint(), edgeColour()]
          : ref.rung === "revolve"
          ? [withPrint(), ref.wrap ? withPrint() : plain()]
          : [withPrint(), tracedMaterial(def, keep, { color: colourHex(picture.silhouette.meanColor.map((v) => v * 0.7) as [number, number, number]) }), ref.wrap ? withPrint() : plain()];
      root.add(mesh(geometry, materials, `picture:${ref.rung}`));
      root.scale.setScalar(cmToSet(ref.heightCm));
      break;
    }
  }
  return root;
}
