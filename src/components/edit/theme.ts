/**
 * The video editor's look (ADR-015 "A modern editor"): every colour it uses, in one place.
 *
 * They are set as CSS variables in the style of the editor's root element, not in a stylesheet,
 * so a stale or missing stylesheet cannot take them away. (It did once: a dev server that had
 * compiled an older `globals.css` drew every panel transparent and every line white.) Components
 * read them as `var(--ed-…)`; the timeline's canvases read the same values from `T`.
 *
 * The editor has no stylesheet of its own. Everything else is Tailwind utilities and shadcn/ui
 * components (`src/components/ui`). A CSS module is not an option in this project: `next.config.ts`
 * sends every `.css` file through the Tailwind loader as plain CSS, so a module's class map comes
 * back empty and its classes are silently never applied. That is how a tooltip once became an
 * ordinary block that pushed the whole page up each time it showed.
 */
import type { CSSProperties } from "react";

export const T = {
  /** The page's ground, and the surfaces on it, from lowest to highest. */
  bg: "#08080a",
  panel: "#111114",
  panel2: "#18181c",
  raised: "#202025",
  hover: "#27272d",
  /** The viewer's stage, around the frame. */
  stage: "#0b0b0d",
  /** Hairlines. */
  line: "rgba(255,255,255,0.06)",
  line2: "rgba(255,255,255,0.10)",
  line3: "rgba(255,255,255,0.18)",
  /** Words, from strongest to quietest. */
  text: "#f4f4f5",
  text2: "#a1a1aa",
  text3: "#6c6c76",
  /** The one accent: what is selected, what is on, what is in progress. The brass of the landing page and the studio's viewfinder marks (owner, 2026-12-03; it was violet). */
  accent: "#d9be75",
  accentHi: "#ecd9a0",
  accentSoft: "rgba(217,190,117,0.14)",
  accentRing: "rgba(217,190,117,0.55)",
  /** Text and icons on a filled accent: the studio's near-black, never white (white on brass is 1.7:1). */
  onAccent: "#14110a",
  warn: "#fbbf24",
  ok: "#34d399",
  danger: "#f87171",
  info: "#7cc7ff",
  /** The tracks. */
  title: "#f0834a",
  overlay: "#e85aa0",
  music: "#22c08a",
  video: "#191b22",
} as const;

const VARS: Record<keyof typeof T, string> = {
  bg: "--ed-bg",
  panel: "--ed-panel",
  panel2: "--ed-panel-2",
  raised: "--ed-raised",
  hover: "--ed-hover",
  stage: "--ed-stage",
  line: "--ed-line",
  line2: "--ed-line-2",
  line3: "--ed-line-3",
  text: "--ed-text",
  text2: "--ed-text-2",
  text3: "--ed-text-3",
  accent: "--ed-accent",
  accentHi: "--ed-accent-hi",
  accentSoft: "--ed-accent-soft",
  accentRing: "--ed-accent-ring",
  onAccent: "--ed-on-accent",
  warn: "--ed-warn",
  ok: "--ed-ok",
  danger: "--ed-danger",
  info: "--ed-info",
  title: "--ed-title",
  overlay: "--ed-overlay",
  music: "--ed-music",
  video: "--ed-video",
};

/**
 * shadcn/ui's own tokens, as the editor wants them: its components (buttons, tabs, menus, tooltips…)
 * read these, so inside the editor they take its colours. The root also carries the `dark` class,
 * for the components' `dark:` variants.
 */
export const SHADCN: Record<string, string> = {
  "--background": T.bg,
  "--foreground": T.text,
  "--card": T.panel2,
  "--card-foreground": T.text,
  "--popover": "#17171b",
  "--popover-foreground": T.text,
  "--primary": "#ffffff",
  "--primary-foreground": "#09090b",
  "--secondary": T.raised,
  "--secondary-foreground": T.text,
  "--muted": T.raised,
  "--muted-foreground": T.text2,
  "--accent": T.hover,
  "--accent-foreground": T.text,
  "--destructive": T.danger,
  "--border": T.line2,
  "--input": T.line3,
  "--ring": T.accentRing,
  "--radius": "0.625rem",
  /** The toasts (`components/ui/toast.tsx`): each tone in the editor's own colours, and the words under the pill. */
  "--sileo-state-success": T.ok,
  "--sileo-state-loading": T.text2,
  "--sileo-state-error": T.danger,
  "--sileo-state-warning": T.warn,
  "--sileo-state-info": T.info,
  "--sileo-state-action": T.accentHi,
  "--toast-detail": T.text2,
  /** The filled part of a small slider. */
  "--slider-range": T.accent,
};

/** The style of the editor's root: the colours as variables (its own and shadcn/ui's), the ground, the type. */
export const rootStyle: CSSProperties = {
  ...(Object.fromEntries((Object.keys(VARS) as (keyof typeof T)[]).map((k) => [VARS[k], T[k]])) as CSSProperties),
  ...(SHADCN as CSSProperties),
  background: T.bg,
  color: T.text,
  fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  fontSize: 13,
  // a whole number of pixels: with 1.4 (18.2 px) everything under a line of text sat on a fraction of a pixel
  lineHeight: "18px",
  colorScheme: "dark",
};

/** Classes for the editor's root: shadcn/ui's dark variants, and smooth type. */
export const rootClass = "dark antialiased";
