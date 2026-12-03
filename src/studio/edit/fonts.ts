/**
 * The titles' two typefaces (ADR-015 §3), both SIL OFL 1.1 and served by this site, never fetched
 * from anywhere else (RULES 2; `ASSETS.md`): Geist (sans, already the app's face) and Playfair
 * Display (serif). `next/font` downloads them when the site is built and self-hosts them
 * (`app/layout.tsx`); the page exposes each family as a CSS variable. A canvas draws with a font
 * only once it has loaded, so the editor waits for both before it draws a title.
 */
import type { TitleFamilies } from "./compose";
import type { TitleStyle } from "./project";

export const TITLE_FONT: Record<TitleStyle, { cssVar: string; weight: number; fallback: string }> = {
  sans: { cssVar: "--font-geist-sans", weight: 600, fallback: "system-ui, sans-serif" },
  serif: { cssVar: "--font-title-serif", weight: 700, fallback: "Georgia, serif" },
};

export function titleFamilies(): TitleFamilies {
  const css = getComputedStyle(document.documentElement);
  const family = (s: TitleStyle) => {
    const v = css.getPropertyValue(TITLE_FONT[s].cssVar).trim();
    return v ? `${v}, ${TITLE_FONT[s].fallback}` : TITLE_FONT[s].fallback;
  };
  return { sans: family("sans"), serif: family("serif") };
}

/** The families, once both faces have loaded (a canvas silently draws in a fallback otherwise). */
export async function loadTitleFonts(): Promise<TitleFamilies> {
  const f = titleFamilies();
  await Promise.all((Object.keys(TITLE_FONT) as TitleStyle[]).map((s) => document.fonts.load(`${TITLE_FONT[s].weight} 64px ${f[s]}`, "AURÉ Title 0123").catch(() => [])));
  return f;
}
