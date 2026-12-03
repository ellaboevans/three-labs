import { ImageResponse } from "next/og";
import { cacheLife } from "next/cache";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SHOTS } from "@/studio/shots";
import { shotReadout } from "./shotReadout";

/**
 * The picture a shared link shows (Open Graph and Twitter use the same one). It is drawn the way the page's cards are:
 * Noir ground, brass line art, viewfinder corner marks. The drawing is a top-down light plan (two softboxes, the
 * product on its turntable, the camera), not a photograph, so it needs no image file. The readout is read from the
 * first shot, as the page's hero does. Geist only (RULES 16c), from the file already in `public/fonts`.
 */
export const SHARE_SIZE = { width: 1200, height: 630 } as const;
export const SHARE_ALT =
  "Big Studio: a photo studio in your browser. A top-down light plan with two softboxes, a product on a turntable and a camera.";

const BG = "#0e0d0d";
const LINE = "#2a2827";
const TEXT = "#ede9e3";
const MUTED = "#a19c94";
const BRASS = "#d9be75";

/** Four viewfinder corner marks, inset from the edge. */
function Corners({ inset, arm }: { inset: number; arm: number }) {
  const mark = (pos: Record<string, number>, borders: Record<string, string>) => (
    <div
      style={{
        position: "absolute",
        width: arm,
        height: arm,
        display: "flex",
        ...pos,
        ...borders,
      }}
    />
  );
  const b = `3px solid ${BRASS}`;
  return (
    <>
      {mark({ top: inset, left: inset }, { borderTop: b, borderLeft: b })}
      {mark({ top: inset, left: SHARE_SIZE.width - inset - arm }, { borderTop: b, borderRight: b })}
      {mark({ top: SHARE_SIZE.height - inset - arm, left: inset }, { borderBottom: b, borderLeft: b })}
      {mark({ top: SHARE_SIZE.height - inset - arm, left: SHARE_SIZE.width - inset - arm }, { borderBottom: b, borderRight: b })}
    </>
  );
}

/** The light plan, 460 wide by 470 tall. */
function Plan() {
  return (
    <svg width="460" height="470" viewBox="0 0 460 470" fill="none">
      {/* the light each softbox throws onto the product */}
      <polygon points="92,96 172,62 262,196 204,252" fill={BRASS} fillOpacity="0.1" />
      <polygon points="402,120 432,170 272,230 250,214" fill={BRASS} fillOpacity="0.055" />
      {/* the turntable and the product */}
      <circle cx="230" cy="226" r="86" stroke={LINE} strokeWidth="2" strokeDasharray="3 9" strokeLinecap="round" />
      <circle cx="230" cy="226" r="52" stroke={MUTED} strokeOpacity="0.45" strokeWidth="2" />
      <circle cx="230" cy="226" r="30" fill={BRASS} fillOpacity="0.16" stroke={BRASS} strokeWidth="2.5" />
      <circle cx="230" cy="226" r="9" fill={BRASS} />
      {/* key softbox, upper left, and the fill, right */}
      <polygon points="70,104 160,66 176,100 88,138" fill={BG} stroke={BRASS} strokeWidth="3" strokeLinejoin="round" />
      <line x1="84" y1="108" x2="168" y2="73" stroke={BRASS} strokeOpacity="0.5" strokeWidth="2" />
      <polygon points="398,108 438,172 408,190 372,126" fill={BG} stroke={MUTED} strokeWidth="3" strokeLinejoin="round" />
      {/* the camera and its frame of view */}
      <line x1="230" y1="398" x2="132" y2="196" stroke={MUTED} strokeOpacity="0.5" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
      <line x1="230" y1="398" x2="328" y2="196" stroke={MUTED} strokeOpacity="0.5" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
      <rect x="204" y="398" width="52" height="34" rx="7" fill={BG} stroke={TEXT} strokeWidth="3" />
      <circle cx="230" cy="415" r="9" stroke={TEXT} strokeWidth="3" />
      <rect x="216" y="390" width="16" height="8" rx="2" fill={TEXT} />
    </svg>
  );
}

/**
 * The card as PNG bytes. Cached, so the build draws it once and the route is a static file, not a render per request.
 * Bytes are returned (not the response object) because only plain data can be cached.
 */
async function drawCard(): Promise<ArrayBuffer> {
  "use cache";
  cacheLife("max");
  const font = await readFile(join(process.cwd(), "public/fonts/Geist-Regular.ttf"));
  const readout = shotReadout(SHOTS[0]).toUpperCase();

  const image = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: BG,
          color: TEXT,
          fontFamily: "Geist",
        }}
      >
        {/* the page's dot field, and the warm glow behind the plan */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            backgroundImage: `radial-gradient(circle at 1px 1px, rgba(237,233,227,0.09) 1.5px, transparent 0)`,
            backgroundSize: "28px 28px",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            backgroundImage: "radial-gradient(ellipse 520px 460px at 900px 300px, rgba(217,190,117,0.2), rgba(217,190,117,0))",
          }}
        />
        <Corners inset={36} arm={44} />

        {/* words */}
        <div
          style={{
            position: "absolute",
            left: 92,
            top: 92,
            bottom: 92,
            width: 640,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", fontSize: 24, letterSpacing: 5, color: BRASS }}>
            <svg width="44" height="44" viewBox="0 0 64 64" fill="none" style={{ marginRight: 20 }}>
              <rect width="64" height="64" rx="14" fill={BG} stroke={LINE} strokeWidth="2" />
              <path d="M11 25V11h14M39 11h14v14M53 39v14H39M25 53H11V39" stroke={BRASS} strokeWidth="5" strokeLinecap="square" />
              <circle cx="32" cy="32" r="7.5" fill={BRASS} />
            </svg>
            {readout}
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 132, lineHeight: 1, letterSpacing: -5, display: "flex" }}>Big Studio</div>
            <div style={{ fontSize: 38, lineHeight: 1.25, color: MUTED, marginTop: 24, whiteSpace: "nowrap", display: "flex" }}>
              A photo studio in your browser.
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 24, color: MUTED, letterSpacing: 1 }}>
            No account. Nothing uploaded.
          </div>
        </div>

        {/* the plan */}
        <div style={{ position: "absolute", left: 670, top: 80, display: "flex" }}>
          <Plan />
        </div>
      </div>
    ),
    { ...SHARE_SIZE, fonts: [{ name: "Geist", data: font, weight: 400, style: "normal" }] },
  );
  return image.arrayBuffer();
}

export async function shareCard(): Promise<Response> {
  return new Response(await drawCard(), { headers: { "Content-Type": "image/png" } });
}
