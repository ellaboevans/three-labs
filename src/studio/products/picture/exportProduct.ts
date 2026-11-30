/**
 * Export a picture product as one file (ADR-006 §9): a zip, made on this device, saved through
 * the browser's own download. It holds
 *
 * - `product.json`: the settings (rung, material, real height, thickness, both sides) and what
 *   the analysis measured;
 * - `original.png` and `cutout.png`: the picture as opened, and with its background removed;
 * - `model.glb`: the 3D object at its real size in metres, which this studio's own 3D-model import
 *   (or any glTF viewer) can open.
 */
import { Group, Mesh, MeshStandardMaterial, type Material } from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { PICTURE_SURFACES } from "../../materials";
import { pictureAspect, RUNG_INFO, type PictureRef } from "../catalog";
import { makeZip } from "./files";
import { buildPictureGeometry, colourHex, pictureTexture } from "./pictureGeometry";
import { encodePng, readPictureFiles, type OpenPicture } from "./pictureModel";
import { DEPTH_FILES, MODEL_SOURCE } from "../../relief/files";

const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

/** The object as a glTF binary, real size in metres. */
async function toGlb(p: OpenPicture, ref: PictureRef): Promise<Uint8Array> {
  const d = PICTURE_SURFACES[ref.material];
  const texture = pictureTexture(p);
  const surface = (map: boolean, color = "#ffffff") =>
    new MeshStandardMaterial({
      map: map ? texture : null,
      color,
      roughness: d.roughness,
      metalness: d.metalness,
      transparent: "opacity" in d,
      opacity: "opacity" in d ? d.opacity : 1,
    });
  const plain = colourHex(p.silhouette.meanColor);
  const edge = colourHex(p.silhouette.meanColor.map((v) => v * 0.7) as [number, number, number]);
  const front = surface(true);
  const geometry = buildPictureGeometry(p, ref);
  // a relief with a depth map has two groups (front; sides and flat back); everything else as before
  const reliefBuilt = ref.rung === "relief" && geometry.groups.length === 2;
  const materials: Material[] = reliefBuilt
    ? [front, surface(false, edge)]
    : ref.rung === "revolve"
      ? [front, ref.wrap ? front : surface(false, plain)]
      : [front, surface(false, edge), ref.wrap ? front : surface(false, plain)];
  const mesh = new Mesh(geometry, materials);
  mesh.name = ref.name;
  mesh.scale.setScalar(ref.heightCm / 100);
  const root = new Group();
  root.add(mesh);
  try {
    const out = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
    return new Uint8Array(out as ArrayBuffer);
  } finally {
    geometry.dispose();
    texture.dispose();
    new Set(materials).forEach((m) => m.dispose());
  }
}

/** The depth map as a picture to look at (8-bit) and as the exact numbers. */
async function depthFiles(d: { width: number; height: number; data: Uint16Array }): Promise<{ name: string; data: Uint8Array }[]> {
  const rgba = new Uint8ClampedArray(d.width * d.height * 4);
  for (let i = 0; i < d.data.length; i++) rgba.set([d.data[i] >> 8, d.data[i] >> 8, d.data[i] >> 8, 255], i * 4);
  const png = new Uint8Array(await (await encodePng({ width: d.width, height: d.height, data: rgba })).arrayBuffer());
  const bin = new Uint8Array(d.data.length * 2);
  const dv = new DataView(bin.buffer);
  for (let i = 0; i < d.data.length; i++) dv.setUint16(i * 2, d.data[i], true);
  return [
    { name: "depth.png", data: png },
    { name: "depth.u16le.bin", data: bin },
  ];
}

/** Build the export zip for the product on the turntable. Never throws; returns null with a reason on failure. */
export async function exportPicture(p: OpenPicture, ref: PictureRef): Promise<{ ok: true; blob: Blob; fileName: string } | { ok: false; error: string }> {
  try {
    const files = await readPictureFiles(ref.key);
    if (!files) return { ok: false, error: "The picture is not stored on this device, so it cannot be exported. Upload it again." };
    const s = p.silhouette;
    const info = {
      format: "three-lab studio product",
      version: 1,
      exported: new Date().toISOString(),
      name: ref.name,
      rung: ref.rung,
      rungLimits: RUNG_INFO[ref.rung].limits,
      suggestedRung: ref.suggested,
      material: ref.material,
      heightCm: ref.heightCm,
      widthCm: round(ref.heightCm * pictureAspect(ref), 2),
      thicknessMm: ref.rung === "card" || ref.rung === "relief" ? ref.thicknessMm : null,
      pictureOnBack: ref.rung === "relief" ? false : ref.wrap,
      analysis: {
        reasons: s.reasons,
        symmetry: round(s.symmetry),
        leanDegrees: round(s.tiltDeg, 2),
        solidity: round(s.solidity),
        holes: round(s.holes),
        parts: s.parts,
        shading: round(s.shading),
      },
      relief:
        ref.rung === "relief"
          ? {
              label: "Relief: estimated depth, front only",
              depthStrength: round(ref.reliefDepth, 3),
              depthMap: files.depth ? { width: files.depth.width, height: files.depth.height, note: "0 is the farthest point in the picture and 65535 the nearest; an estimate, not a measurement" } : null,
              model: { name: DEPTH_FILES[0].name, source: MODEL_SOURCE, licence: "Apache-2.0", sha256: DEPTH_FILES[0].sha256 },
            }
          : undefined,
      files: {
        "original.png": "the picture as opened",
        "cutout.png": "with its background removed",
        "model.glb": "the 3D object, real size in metres",
        ...(ref.rung === "relief" && files.depth ? { "depth.png": "the estimated depth, 8-bit, light is near (for looking at)", "depth.u16le.bin": "the estimated depth, exact: 16-bit little-endian, row by row" } : {}),
      },
    };
    const enc = new TextEncoder();
    const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
    const zip = makeZip(
      [
        { name: "product.json", data: enc.encode(JSON.stringify(info, null, 2) + "\n") },
        { name: "original.png", data: await bytes(files.original) },
        { name: "cutout.png", data: await bytes(files.cutout) },
        { name: "model.glb", data: await toGlb(p, ref) },
        ...(ref.rung === "relief" && files.depth ? await depthFiles(files.depth) : []),
      ],
      new Date(),
    );
    const safe = ref.name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "product";
    return { ok: true, blob: new Blob([zip as BlobPart], { type: "application/zip" }), fileName: `${safe}.zip` };
  } catch {
    return { ok: false, error: "The export could not be made." };
  }
}

/** Save a blob through the browser's download (an in-memory link; nothing is sent anywhere). */
export function download(blob: Blob, fileName: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
