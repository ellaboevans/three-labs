import type { CSSProperties } from "react";
import { BRIEFS } from "@/studio/play/briefs";
import { VIEWS } from "@/studio/shots";

/**
 * The line drawings on the landing page's feature cards (FeatureCard.tsx), in the manner of a product page's bento:
 * monochrome hairlines, one brass accent, cropped by the card's edge. All are code: no picture files, nothing fetched.
 *
 * Nothing in them is invented. What reads as data is the studio's own:
 *  - light plan: the studio's K, F and R lights around the turntable (the studio's own map labels them so);
 *  - lens: the apertures its shots use (f/2.8, 4, 5.6, 8 in `src/studio/shots.ts`), the Hero 3/4's f/4 picked out;
 *  - frames: the four it offers (1:1, 4:5, 3:2, 16:9); quality: Low, Medium, High, Cinema, and Auto;
 *  - the file: the studio's own file-name pattern (`studio-<shape>-<mm>mm-f<aperture>.png`, `StudioScene.tsx` shotName);
 *  - recording: its three modes (Turntable, Camera move, My moves) and its sizes (1080p, 1440p, 4K) and rates (30, 60);
 *  - timeline: the editor's own tracks (Text, Overlay, Video, Music);
 *  - Cutout and Revolve, Relief, Import: the rungs of the product catalogue (PRD-005);
 *  - the address: a share link keeps the setup after `#`, which a browser does not send to a server (ADR-004);
 *  - the prompt: the words of Relief's own download prompt.
 * Pieces marked `data-part` rise in one after another when their card arrives (Reveal.tsx). Colours come from `.lp-art`.
 * The drawings are decorative: the card's words carry the meaning, and the whole drawing is `aria-hidden`.
 */

const svgBase = "absolute inset-0 h-full w-full";
const mono = (fill?: string): CSSProperties => ({ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.04em", ...(fill ? { fill } : {}) });
const muted = "var(--lp-muted)";
const text = "var(--lp-text)";

/** A regular hexagon's points, centred at (cx, cy) with radius r. */
const hex = (cx: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 3) * k + Math.PI / 6;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");

/* ---------------------------------------------------------------- Light */

/** The three lights around the turntable, seen from above: key, fill and rim, with the camera below. */
export function LightPlanArt() {
  const grad = (id: string, x2: number, y2: number, o: number) => (
    <linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
      <stop offset="0" style={{ stopColor: "var(--br)", stopOpacity: o }} />
      <stop offset="1" style={{ stopColor: "var(--br)", stopOpacity: 0 }} />
    </linearGradient>
  );
  return (
    <svg viewBox="0 0 560 250" preserveAspectRatio="xMidYMax meet" className={svgBase}>
      <defs>
        {grad("lp-cone-key", 1, 1, 0.5)}
        {grad("lp-cone-fill", -1, 1, 0.3)}
        {grad("lp-cone-rim", 0, 1, 0.34)}
      </defs>
      <g data-part>
        <polygon points="140,66 256,132 238,182" fill="url(#lp-cone-key)" />
        <g transform="translate(116 64) rotate(-30)">
          <rect x="-38" y="-11" width="76" height="22" rx="4" fill="var(--fl)" stroke="var(--ln)" />
          <line x1="-30" y1="0" x2="30" y2="0" stroke="var(--ln-2)" />
        </g>
        <text x="80" y="42" style={mono(muted)}>K</text>
      </g>
      <g data-part>
        <polygon points="428,86 318,134 332,178" fill="url(#lp-cone-fill)" />
        <g transform="translate(446 84) rotate(26)">
          <rect x="-28" y="-9" width="56" height="18" rx="4" fill="var(--fl)" stroke="var(--ln)" />
        </g>
        <text x="476" y="62" style={mono(muted)}>F</text>
      </g>
      <g data-part>
        <polygon points="250,34 310,34 296,118 264,118" fill="url(#lp-cone-rim)" />
        <rect x="232" y="22" width="96" height="9" rx="3" fill="var(--fl)" stroke="var(--ln)" />
        <text x="338" y="31" style={mono(muted)}>R</text>
      </g>
      <g data-part>
        <circle cx="280" cy="156" r="42" fill="var(--fl)" stroke="var(--ln)" />
        <circle cx="280" cy="156" r="14" fill="none" stroke="var(--br)" strokeWidth="1.5" />
        <circle cx="280" cy="156" r="2.5" fill="var(--br)" />
      </g>
      <g data-part>
        <path d="M280 210 v22" stroke="var(--ln-2)" strokeDasharray="3 4" />
        <rect x="266" y="232" width="28" height="18" rx="4" fill="var(--fl)" stroke="var(--ln)" />
      </g>
    </svg>
  );
}

/** The six lighting setups, as the studio names them, the first one picked out. */
export function SetupChipsArt() {
  const names = ["Rembrandt", "Glass edge", "Butterfly", "Clamshell", "High-key", "Rim-lit"];
  return (
    <div className="absolute inset-0 flex flex-col items-start gap-2 overflow-hidden px-6 pt-1">
      {names.map((n, i) => (
        <span
          key={n}
          data-part
          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[11px] tracking-[0.04em] ${i === 0 ? "border-[var(--br)] text-[var(--lp-text)]" : "border-[var(--ln-2)] text-[var(--lp-muted)]"}`}
          style={{ marginLeft: i % 2 ? 36 : 0 }}
        >
          <span className="size-1.5 rounded-full" style={{ background: i === 0 ? "var(--br)" : "var(--ln-2)" }} />
          {n}
        </span>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------- Camera */

/** The apertures the shots use, as an iris closing down; f/4 (the Hero 3/4) picked out. */
export function LensArt() {
  const stops: { f: string; open: number }[] = [
    { f: "f/2.8", open: 31 },
    { f: "f/4", open: 24 },
    { f: "f/5.6", open: 17 },
    { f: "f/8", open: 11 },
  ];
  return (
    <svg viewBox="0 0 560 230" preserveAspectRatio="xMidYMax meet" className={svgBase}>
      {stops.map((s, i) => {
        const cx = 92 + i * 125;
        const on = s.f === "f/4";
        return (
          <g key={s.f} data-part>
            <circle cx={cx} cy={112} r={46} fill="var(--fl)" stroke={on ? "var(--br)" : "var(--ln)"} strokeWidth={on ? 1.5 : 1} />
            <circle cx={cx} cy={112} r={39} fill="none" stroke="var(--ln-2)" />
            <polygon points={hex(cx, 112, s.open)} fill="var(--lp-bg)" stroke={on ? "var(--br)" : "var(--ln)"} />
            <text x={cx} y={186} textAnchor="middle" style={mono(on ? text : muted)}>{s.f}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** The four frame shapes, sitting on one line, the 3:2 picked out. */
export function FrameShapesArt() {
  const shapes: { l: string; w: number; h: number }[] = [
    { l: "1:1", w: 70, h: 70 },
    { l: "4:5", w: 60, h: 75 },
    { l: "3:2", w: 99, h: 66 },
    { l: "16:9", w: 117, h: 66 },
  ];
  let x = 36;
  return (
    <svg viewBox="0 0 520 220" preserveAspectRatio="xMidYMax meet" className={svgBase}>
      {shapes.map((s) => {
        const px = x;
        x += s.w + 26;
        const on = s.l === "3:2";
        return (
          <g key={s.l} data-part>
            <rect x={px} y={146 - s.h} width={s.w} height={s.h} rx="6" fill="var(--fl)" stroke={on ? "var(--br)" : "var(--ln)"} strokeWidth={on ? 1.5 : 1} />
            <text x={px + s.w / 2} y={172} textAnchor="middle" style={mono(on ? text : muted)}>{s.l}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** The quality settings as rising steps, Cinema at the top, with Auto beside them. */
export function QualityArt() {
  const steps: { l: string; h: number }[] = [
    { l: "Low", h: 46 },
    { l: "Medium", h: 80 },
    { l: "High", h: 114 },
    { l: "Cinema", h: 148 },
  ];
  return (
    <div className="absolute inset-0 flex items-end justify-center gap-2.5 px-6">
      {steps.map((s) => {
        const on = s.l === "Cinema";
        return (
          <div
            key={s.l}
            data-part
            className="flex w-14 flex-col items-center rounded-t-lg border border-b-0 pt-2 text-[10px] tracking-[0.04em]"
            style={{ height: s.h, borderColor: on ? "var(--br)" : "var(--ln-2)", background: "var(--fl)", color: on ? "var(--lp-text)" : "var(--lp-muted)" }}
          >
            {s.l}
          </div>
        );
      })}
      <span data-part className="absolute top-1 right-6 rounded-md border border-[var(--ln-2)] px-2 py-1 text-[10px] tracking-[0.04em] text-[var(--lp-muted)]">Auto</span>
    </div>
  );
}

/** A saved picture: the studio's own file name, with two earlier ones behind it. */
export function CaptureFileArt() {
  const rows: { name: string; on?: boolean }[] = [{ name: "studio-3x2-50mm-f4.0.png", on: true }, { name: "studio-4x5-50mm-f5.6.png" }, { name: "studio-16x9-35mm-f4.0.png" }];
  return (
    <div className="absolute inset-0 flex flex-col items-center gap-2.5 overflow-hidden px-6 pt-2">
      {rows.map((r, i) => (
        // the reveal animates this wrapper's opacity, so the earlier files' fade lives on the row inside it
        <div key={r.name} data-part className="w-full max-w-[360px]">
          <div
            className="flex items-center gap-3 rounded-xl border px-3 py-2.5"
            style={{ borderColor: r.on ? "var(--br)" : "var(--ln-2)", background: "var(--fl)", opacity: r.on ? 1 : 0.7 - i * 0.12 }}
          >
            <span className="rounded-md border border-[var(--ln)] px-1.5 py-0.5 text-[9px] tracking-[0.08em] text-[var(--lp-muted)]">PNG</span>
            <span className="truncate text-[11px] tracking-[0.02em]" style={{ color: r.on ? "var(--lp-text)" : "var(--lp-muted)" }}>{r.name}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- Video */

/** The three ways to record, as the dialog's own segmented control, with a turntable's orbit under it. */
export function RecordModesArt() {
  const modes = ["Turntable", "Camera move", "My moves"];
  return (
    <div className="absolute inset-0 flex flex-col items-center px-6 pt-1">
      <div data-part className="flex rounded-full border border-[var(--ln-2)] p-1" style={{ background: "var(--fl)" }}>
        {modes.map((m, i) => (
          <span key={m} className="rounded-full px-3.5 py-1.5 text-[11px] tracking-[0.04em]" style={i === 0 ? { background: "var(--lp-text)", color: "var(--lp-bg)" } : { color: "var(--lp-muted)" }}>
            {m}
          </span>
        ))}
      </div>
      <svg viewBox="0 0 320 120" className="mt-4 h-[120px] w-full max-w-[320px]">
        <g data-part>
          <ellipse cx="160" cy="74" rx="124" ry="30" fill="none" stroke="var(--ln-2)" strokeDasharray="3 5" />
          <ellipse cx="160" cy="74" rx="34" ry="9" fill="var(--fl)" stroke="var(--ln)" />
          <circle cx="160" cy="62" r="9" fill="none" stroke="var(--br)" strokeWidth="1.5" />
          <circle cx="262" cy="92" r="4" fill="var(--br)" />
        </g>
        <text data-part x="160" y="116" textAnchor="middle" style={mono(muted)}>one full turn, then it loops</text>
      </svg>
    </div>
  );
}

/** The sizes it records, as frames inside one another, with the two frame rates. */
export function SizeLadderArt() {
  return (
    <svg viewBox="0 0 440 230" preserveAspectRatio="xMidYMax meet" className={svgBase}>
      <g data-part>
        <rect x="56" y="26" width="320" height="180" rx="8" fill="none" stroke="var(--ln-2)" />
        <text x="68" y="46" style={mono(muted)}>4K</text>
      </g>
      <g data-part>
        <rect x="56" y="76" width="240" height="130" rx="8" fill="none" stroke="var(--ln)" />
        <text x="68" y="96" style={mono(muted)}>1440p</text>
      </g>
      <g data-part>
        <rect x="56" y="118" width="180" height="88" rx="8" fill="var(--fl)" stroke="var(--br)" strokeWidth="1.5" />
        <text x="68" y="138" style={mono(text)}>1080p</text>
      </g>
      <g data-part>
        <rect x="318" y="150" width="54" height="22" rx="11" fill="none" stroke="var(--ln)" />
        <text x="345" y="165" textAnchor="middle" style={mono(muted)}>30 fps</text>
        <rect x="318" y="180" width="54" height="22" rx="11" fill="none" stroke="var(--ln-2)" />
        <text x="345" y="195" textAnchor="middle" style={mono(muted)}>60 fps</text>
      </g>
    </svg>
  );
}

/** A song's waveform with a fade in and a fade out, as the editor draws it. Deterministic: no random numbers. */
export function WaveformArt() {
  const bars = Array.from({ length: 56 }, (_, i) => {
    const body = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.37) * (0.55 + 0.45 * Math.sin(i * 0.11 + 1)));
    const env = Math.min(1, i / 8, (55 - i) / 18); // fade in over 8 bars, out over 18
    return Math.max(4, 96 * body * env);
  });
  return (
    <svg viewBox="0 0 560 200" preserveAspectRatio="xMidYMax slice" className={svgBase}>
      <g data-part>
        {bars.map((h, i) => (
          <rect key={i} x={20 + i * 9.6} y={118 - h / 2} width="5" height={h} rx="2.5" fill={i < 22 ? "var(--br)" : "var(--ln)"} opacity={i < 22 ? 0.9 : 1} />
        ))}
      </g>
      <g data-part>
        <polyline points="20,170 100,130 330,130 556,170" fill="none" stroke="var(--ln)" strokeDasharray="3 4" />
      </g>
    </svg>
  );
}

/** The editor's timeline in miniature: its own tracks, three clips, a split, a title and a song. */
export function MiniTimelineArt() {
  return (
    <svg viewBox="0 0 560 230" preserveAspectRatio="xMidYMax meet" className={svgBase}>
      <text x="8" y="46" style={mono(muted)}>Text</text>
      <text x="8" y="80" style={mono(muted)}>Overlay</text>
      <text x="8" y="130" style={mono(muted)}>Video</text>
      <text x="8" y="186" style={mono(muted)}>Music</text>
      <g data-part>
        <rect x="84" y="32" width="120" height="20" rx="5" fill="var(--fl)" stroke="var(--br)" />
      </g>
      <g data-part>
        <rect x="84" y="102" width="150" height="50" rx="6" fill="var(--fl)" stroke="var(--ln)" />
        <rect x="240" y="102" width="120" height="50" rx="6" fill="var(--fl)" stroke="var(--ln)" />
        <rect x="366" y="102" width="170" height="50" rx="6" fill="var(--fl)" stroke="var(--ln)" />
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <rect key={k} x={92 + k * 24} y="110" width="18" height="34" rx="3" fill="var(--ln-2)" />
        ))}
      </g>
      <g data-part>
        <rect x="84" y="164" width="452" height="34" rx="6" fill="none" stroke="var(--ln-2)" />
        <path d="M92 181 q14 -14 28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0" fill="none" stroke="var(--ln)" />
      </g>
      <g data-part>
        <line x1="237" y1="22" x2="237" y2="206" stroke="var(--br)" strokeWidth="1.5" />
        <path d="M230 18 h14 l-7 9 z" fill="var(--br)" />
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------- Product */

const bottle = "M24 0 h18 v14 h-6 v14 c15 8 28 22 28 44 v38 c0 6 -4 10 -10 10 H12 c-6 0 -10 -4 -10 -10 V72 c0 -22 13 -36 28 -44 V14 h-6 Z";

/** A cut-out becoming a card, and a round thing becoming a solid: the catalogue's Card and Revolve. */
export function CutoutArt() {
  return (
    <svg viewBox="0 0 440 230" preserveAspectRatio="xMidYMax meet" className={svgBase}>
      <g data-part>
        <rect x="64" y="40" width="108" height="150" rx="8" fill="none" stroke="var(--ln-2)" strokeDasharray="4 5" />
        <path d={bottle} transform="translate(84 62)" fill="var(--fl)" stroke="var(--ln)" />
        <text x="118" y="214" textAnchor="middle" style={mono(muted)}>Card</text>
      </g>
      <g data-part>
        <path d="M196 120 h40 m-8 -8 l8 8 l-8 8" fill="none" stroke="var(--ln)" />
      </g>
      <g data-part>
        <path d={bottle} transform="translate(268 62)" fill="var(--fl)" stroke="var(--br)" strokeWidth="1.5" />
        {[84, 102, 120, 138, 156].map((y) => (
          <ellipse key={y} cx="298" cy={y} rx="28" ry="6" fill="none" stroke="var(--ln-2)" />
        ))}
        <text x="298" y="214" textAnchor="middle" style={mono(muted)}>Revolve</text>
      </g>
    </svg>
  );
}

/** A depth estimate as a row of columns rising to a bump, front only. */
export function ReliefArt() {
  return (
    <svg viewBox="0 0 440 230" preserveAspectRatio="xMidYMax meet" className={svgBase}>
      <g data-part>
        {Array.from({ length: 15 }, (_, i) => {
          const h = 14 + 120 * Math.exp(-((i - 7) ** 2) / 14);
          return (
            <g key={i}>
              <rect x={40 + i * 26} y={200 - h} width="18" height={h} rx="3" fill="var(--fl)" stroke="var(--ln-2)" />
              <rect x={40 + i * 26} y={200 - h} width="18" height="3" rx="1.5" fill="var(--br)" />
            </g>
          );
        })}
      </g>
      <text data-part x="40" y="222" style={mono(muted)}>depth, estimated on this device</text>
    </svg>
  );
}

/** A 3D model as a wireframe cube with its file names beside it: .glb and .gltf, as the studio takes them. */
export function ModelArt() {
  const c = { x: 170, y: 118, r: 52 };
  const pts = Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 3) * k - Math.PI / 2;
    return [c.x + c.r * Math.cos(a), c.y + c.r * Math.sin(a)] as const;
  });
  const p = (k: number) => `${pts[k][0].toFixed(1)},${pts[k][1].toFixed(1)}`;
  return (
    <svg viewBox="0 0 440 230" preserveAspectRatio="xMidYMax meet" className={svgBase}>
      <g data-part>
        <polygon points={pts.map((_, k) => p(k)).join(" ")} fill="var(--fl)" stroke="var(--ln)" />
        <polyline points={`${p(1)} ${c.x},${c.y} ${p(5)}`} fill="none" stroke="var(--br)" strokeWidth="1.5" />
        <line x1={c.x} y1={c.y} x2={pts[3][0]} y2={pts[3][1]} stroke="var(--ln)" />
      </g>
      <g data-part>
        <rect x="268" y="82" width="64" height="26" rx="7" fill="none" stroke="var(--br)" />
        <text x="300" y="99" textAnchor="middle" style={mono(text)}>.glb</text>
        <rect x="268" y="120" width="64" height="26" rx="7" fill="none" stroke="var(--ln-2)" />
        <text x="300" y="137" textAnchor="middle" style={mono(muted)}>.gltf</text>
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------- Privacy */

/** A share link's address: the part a server is asked for, and the part after `#` that stays in the browser. */
export function FragmentArt() {
  return (
    <div className="absolute inset-0 flex items-start justify-center px-6 pt-2">
      <div data-part className="inline-grid grid-cols-[auto_auto] gap-x-0 gap-y-3">
        <div className="flex items-center rounded-l-full border border-r-0 border-[var(--ln-2)] px-4 py-2.5 text-[12px] tracking-[0.02em]" style={{ background: "var(--fl)", color: "var(--lp-muted)" }}>
          …/studio
        </div>
        <div className="flex items-center rounded-r-full border border-[var(--br)] px-4 py-2.5 text-[12px] tracking-[0.02em]" style={{ background: "var(--fl)", color: "var(--lp-text)" }}>
          #s=••••••••
        </div>
        <div className="border-t border-[var(--ln)] pt-2 text-[10px] tracking-[0.04em] text-[var(--lp-muted)]">asked of the server</div>
        <div className="border-t border-[var(--br)] pt-2 pl-3 text-[10px] tracking-[0.04em] text-[var(--lp-text)]">stays in your browser</div>
      </div>
    </div>
  );
}

/** Relief's own download prompt, with its two buttons: it asks before it fetches anything. */
export function DownloadAskArt() {
  return (
    <div className="absolute inset-0 flex items-start justify-center px-6 pt-2">
      <div data-part className="w-full max-w-[280px] rounded-xl border border-[var(--ln-2)] p-3.5" style={{ background: "var(--fl)" }}>
        <p className="font-sans text-[11px] leading-snug text-[var(--lp-muted)]">
          <span className="text-[var(--lp-text)]">Relief downloads a depth model</span> from this studio&apos;s own server. Your picture is not sent anywhere.
        </p>
        <div className="mt-3 flex gap-2">
          <span className="rounded-md px-2.5 py-1 text-[10px] font-medium tracking-[0.02em]" style={{ background: "var(--lp-text)", color: "var(--lp-bg)" }}>Download</span>
          <span className="rounded-md border border-[var(--ln)] px-2.5 py-1 text-[10px] tracking-[0.02em] text-[var(--lp-muted)]">Not now</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Look around */

/** The Walk card's named views (read from `shots.ts`) and its two other ways in, the first view picked out. */
export function ViewsArt() {
  const names = [...VIEWS.map((v) => v.label), "Auto tour", "Walk in first person"];
  return (
    <div className="absolute inset-0 flex flex-wrap content-start items-start gap-2 overflow-hidden px-6 pt-1">
      {names.map((n, i) => (
        <span
          key={n}
          data-part
          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[11px] tracking-[0.04em] ${i === 0 ? "border-[var(--br)] text-[var(--lp-text)]" : "border-[var(--ln-2)] text-[var(--lp-muted)]"}`}
        >
          <span className="size-1.5 rounded-full" style={{ background: i === 0 ? "var(--br)" : "var(--ln-2)" }} />
          {n}
        </span>
      ))}
    </div>
  );
}

/** The studio's own briefs, in its own order: the tutorial first, then the three jobs, each from a made-up client. */
export function BriefsArt() {
  const rows = [...BRIEFS].sort((a, b) => a.order - b.order);
  return (
    <div className="absolute inset-0 flex flex-col gap-2 overflow-hidden px-6 pt-1">
      {rows.map((b, i) => (
        <div key={b.id} data-part className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5" style={{ borderColor: i === 0 ? "var(--br)" : "var(--ln-2)", background: "var(--fl)" }}>
          <span className="truncate text-[11px] tracking-[0.04em]" style={{ color: i === 0 ? "var(--lp-text)" : "var(--lp-muted)" }}>{b.title}</span>
          <span className="shrink-0 rounded-md border border-[var(--ln-2)] px-1.5 py-0.5 text-[9px] tracking-[0.08em] text-[var(--lp-muted)]">{b.kind === "tutorial" ? "TUTORIAL" : "OPTIONAL"}</span>
        </div>
      ))}
    </div>
  );
}
