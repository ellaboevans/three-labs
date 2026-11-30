"use client";

/**
 * The camera on the tripod (PHASES "Phase 9", ADR-012): a full-frame mirrorless body with its
 * viewfinder hump, grip, mode dial, top screen, shutter button and side terminal cover, and a 24-105
 * mm f/4 standard zoom with a ridged zoom ring and focus ring, a red band, lettering, a coated front
 * glass and a hood. Real sizes (`camera/spec.ts`), in the camera's own frame: -z is where the lens
 * points. The maker's name and the model are lettered (`workstation/brands.ts` has the words).
 *
 * Parts are merged by material, so the camera is a handful of draw calls, not forty.
 */
import { useContext, useEffect, useMemo } from "react";
import { CylinderGeometry, DoubleSide } from "three";
import { EnvContext } from "../envmap";
import { Parts, type Mat } from "../workstation/geo";
import { cameraBackTexture, cameraLcdOverlayTexture, cameraMakerTexture, cameraModelTexture, lensTextTexture } from "../workstation/textures";
import { PhotoQuads } from "../workstation/PhotoQuads";
import { CAMERA, CAMERA_LCD, CAMERA_PORT_AT } from "./spec";

const BODY: Mat = { color: "#1c1d20", rough: 0.55, metal: 0.3 };
const RUBBER: Mat = { color: "#0f0f11", rough: 0.92, metal: 0 };
const METAL: Mat = { color: "#b4b7bd", rough: 0.28, metal: 1, env: true };
const LENS: Mat = { color: "#121214", rough: 0.5, metal: 0.35 };
const RED: Mat = { color: "#c1121f", rough: 0.4, metal: 0.2 };
const GLASS: Mat = { color: "#0a1220", rough: 0.04, metal: 0.55, env: true };
const SCREEN: Mat = { color: "#040406", rough: 0.15, metal: 0.2 };
const HOOD: Mat = { color: "#0b0b0d", rough: 0.85, metal: 0.05, double: true };

const { body, core, grip, lens } = CAMERA;
/** The picture's box inside the rear screen's 660 × 440 drawing, between the two overlay bars. */
const LCD_BOX = [{ x: 6, y: 6, w: 648, h: 428 }];
const hw = body.w / 2;
const cy = core.bottom; // the bottom of the main block
const topY = cy + core.h; // the top of the main block, under the hump
/** Where along the lens (0 at the mount, 1 at the front glass) a feature sits, as a z. */
const z0 = core.front - 0.0085;
const zEnd = core.front - lens.len;
const lensZ = (f: number) => z0 + (zEnd - z0) * f;

function buildCamera() {
  const p = new Parts();
  // the main block, the viewfinder hump on top, and the grip standing out the front on the right
  p.slab(BODY, body.w, core.h, core.d, 0.008, 0, cy, core.front + core.d / 2);
  p.slab(BODY, 0.06, 0.0175, 0.058, 0.01, 0, topY, core.front + 0.032);
  p.slab(RUBBER, grip.w, core.h, core.front - grip.front + 0.003, 0.012, hw - grip.w / 2, cy, (grip.front + core.front) / 2 + 0.0015);
  p.box(RED, 0.0022, 0.05, 0.0007, hw - grip.w + 0.004, cy + core.h / 2, grip.front - 0.0004);
  // the lens mount: a steel ring round the throat, and the dark throat
  p.cylZ(METAL, 0.0345, 0.0345, core.front + 0.002, core.front - 0.008, 40);
  p.cylZ(LENS, 0.0285, 0.0285, core.front - 0.006, core.front - 0.0095, 36);
  // the lens, from the mount forward
  p.cylZ(LENS, 0.0375, 0.0385, lensZ(0), lensZ(0.24), 44);
  p.cylZ(LENS, 0.0405, 0.0405, lensZ(0.24), lensZ(0.55), 48); // the zoom ring
  p.ridgesZ(RUBBER, 72, 0.0405, 0.0017, 0.0013, lensZ(0.26), lensZ(0.53));
  p.cylZ(LENS, 0.0408, 0.0408, lensZ(0.55), lensZ(0.72), 48);
  p.cylZ(RED, 0.0416, 0.0416, lensZ(0.605), lensZ(0.625), 48); // the red band
  p.cylZ(LENS, 0.0414, 0.0414, lensZ(0.72), lensZ(0.9), 48); // the focus ring
  p.ridgesZ(RUBBER, 96, 0.0414, 0.0011, 0.0011, lensZ(0.74), lensZ(0.88));
  p.cylZ(LENS, 0.0406, 0.0404, lensZ(0.9), lensZ(1), 48);
  p.cylZ(METAL, 0.0398, 0.0398, lensZ(0.985), lensZ(1.0005), 48); // the filter thread
  p.cylZ(GLASS, 0.0335, 0.0335, lensZ(1) + 0.0005, lensZ(1) - 0.0035, 40); // the front glass, recessed
  p.cylZ(GLASS, 0.027, 0.0295, lensZ(1) - 0.0035, lensZ(1) - 0.02, 36); // and the glass behind it
  p.cylZ(HOOD, 0.0435, 0.0545, lensZ(1), lensZ(1) - lens.hoodLen, 48, true); // the hood, open both ends
  // top plate: mode dial, top screen, shutter button, small dial
  p.cylY(BODY, 0.0155, 0.009, -0.043, topY, 0.012, 32);
  p.cylY(RUBBER, 0.0118, 0.0014, -0.043, topY + 0.009, 0.012, 24);
  p.box(SCREEN, 0.032, 0.0009, 0.018, 0.034, topY + 0.00045, 0.0);
  p.cylY(METAL, 0.0085, 0.005, hw - 0.015, topY, grip.front + 0.02, 24);
  p.cylY(RUBBER, 0.0075, 0.006, hw - 0.032, topY, grip.front + 0.016, 20);
  // the back: the viewfinder's eyecup (the back plate and the rear screen are textured planes, below)
  p.slab(RUBBER, 0.036, 0.024, 0.012, 0.006, 0, topY - 0.003, core.front + core.d - 0.002);
  // the left side: the terminal cover and the open port the tether goes into
  p.box(RUBBER, 0.002, 0.03, 0.042, -hw - 0.0004, cy + core.h / 2 - 0.004, 0.006);
  p.box(SCREEN, 0.003, 0.0045, 0.0105, CAMERA_PORT_AT[0] + 0.0006, CAMERA_PORT_AT[1], CAMERA_PORT_AT[2]);
  // strap lugs
  for (const sx of [-1, 1]) p.box(METAL, 0.005, 0.014, 0.01, sx * (hw + 0.0015), cy + core.h - 0.012, core.front + core.d - 0.016);
  // a quick-release plate under the body
  p.box(BODY, 0.08, 0.008, 0.038, 0, cy - 0.004, core.front + core.d / 2);
  // the lens band for lettering is a separate mesh (below)
  return p.build();
}

export function CanonR5() {
  const { map, exposure } = useContext(EnvContext);
  const maker = useMemo(() => cameraMakerTexture(), []);
  const model = useMemo(() => cameraModelTexture(), []);
  const lensText = useMemo(() => lensTextTexture(), []);
  const built = useMemo(() => buildCamera(), []);
  // the back: rubber with the buttons and dial, and the rear screen showing the camera's own picture, live
  const backTex = useMemo(() => cameraBackTexture(), []);
  const lcdOverlay = useMemo(() => cameraLcdOverlayTexture(), []);
  useEffect(
    () => () => {
      lcdOverlay.dispose();
      backTex.dispose();
    },
    [lcdOverlay, backTex],
  );
  const band = useMemo(() => {
    const h = Math.abs(lensZ(0.72) - lensZ(0.55)) * 0.62;
    return new CylinderGeometry(0.04135, 0.04135, h, 40, 1, true, Math.PI - 0.8, 1.6).rotateX(-Math.PI / 2).translate(0, 0, (lensZ(0.55) + lensZ(0.72)) / 2);
  }, []);
  useEffect(
    () => () => {
      built.forEach((b) => b.geo.dispose());
      band.dispose();
      maker?.dispose();
      model?.dispose();
      lensText?.dispose();
    },
    [built, band, maker, model, lensText],
  );
  return (
    <group>
      {built.map(({ mat, geo }, i) => (
        <mesh key={i} geometry={geo}>
          <meshStandardMaterial
            color={mat.color}
            roughness={mat.rough}
            metalness={mat.metal}
            envMap={mat.env ? (map ?? undefined) : undefined}
            envMapIntensity={mat.env ? 1.4 * exposure : undefined}
            side={mat.double ? DoubleSide : undefined}
          />
        </mesh>
      ))}
      {/* the back plate (rubber, buttons, dial, the maker's name) and, in front of it, the rear screen */}
      <mesh position={[0, cy + core.h / 2, core.front + core.d + 0.0002]}>
        <planeGeometry args={[body.w, core.h]} />
        <meshStandardMaterial map={backTex} roughness={0.85} metalness={0} />
      </mesh>
      <group position={[CAMERA_LCD.x, cy + core.h / 2 + CAMERA_LCD.y, core.front + core.d]}>
        <mesh position={[0, 0, 0.0005]}>
          <planeGeometry args={[CAMERA_LCD.w, CAMERA_LCD.h]} />
          <meshBasicMaterial color="#050507" />
        </mesh>
        {/* the picture, fitted whole into the 3:2 screen with a little margin */}
        <PhotoQuads boxes={LCD_BOX} canvasW={660} canvasH={440} planeW={CAMERA_LCD.w} planeH={CAMERA_LCD.h} z={0.0007} />
        <mesh position={[0, 0, 0.0009]}>
          <planeGeometry args={[CAMERA_LCD.w, CAMERA_LCD.h]} />
          <meshBasicMaterial map={lcdOverlay} transparent />
        </mesh>
      </group>
      {/* the maker's name on the front of the body, and the model on the grip */}
      {maker && (
        <mesh position={[-0.043, topY - 0.01, core.front - 0.0006]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.03, 0.0075]} />
          <meshStandardMaterial map={maker} transparent roughness={0.5} metalness={0.3} />
        </mesh>
      )}
      {model && (
        <mesh position={[hw - grip.w / 2, topY - 0.012, grip.front - 0.0007]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.024, 0.006]} />
          <meshStandardMaterial map={model} transparent roughness={0.5} metalness={0.2} />
        </mesh>
      )}
      {/* the lens's own line of lettering, round the barrel between the zoom and focus rings */}
      {lensText && (
        <mesh geometry={band}>
          <meshStandardMaterial map={lensText} transparent alphaTest={0.3} roughness={0.5} side={DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
