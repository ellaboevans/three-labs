"use client";

/**
 * The studio's dock (PHASES "Phase 10"): a slim floating bar of categories along the bottom of the
 * window, in place of the sidebar. Each category opens a card of just its tools above it; the
 * studio itself is left open and clear. The Studio and Camera view switch sits in the dock, and in
 * Camera view the capture buttons join it. The tools live in `StudioScene`; this file is the bar.
 *
 * Keyboard: Tab reaches the bar; Left and Right move along it; Enter or Space opens a category; Escape
 * closes the card and returns here.
 */
import type { KeyboardEvent, ReactNode } from "react";

export type DockCat = "product" | "lighting" | "set" | "camera" | "walk" | "play" | "share";

const I = (d: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

export interface DockItem {
  id: DockCat;
  label: string;
  /** What it holds, for the tooltip. */
  hint: string;
  icon: ReactNode;
  /** Only in one view: Walk is for Studio view. */
  only?: "studio" | "camera";
}

export const DOCK_ITEMS: DockItem[] = [
  { id: "product", label: "Product", hint: "What is on the turntable, and how it looks", icon: I(<path d="M7.5 2.5h5v3l2.2 3.2v8a1 1 0 0 1-1 1H6.3a1 1 0 0 1-1-1v-8l2.2-3.2v-3zM7.5 5.5h5" />) },
  { id: "lighting", label: "Lighting", hint: "Lighting setups, each light, and the photographer", icon: I(<><rect x="3.5" y="4" width="13" height="8.5" rx="1.5" /><path d="M10 12.5v5M6.5 17.5h7" /></>) },
  { id: "set", label: "Set", hint: "Backdrop, props, the turntable and the black cards", icon: I(<path d="M3 15l7-4 7 4M3 11l7-4 7 4M3 7l7-4 7 4" />) },
  { id: "camera", label: "Camera", hint: "Shots, exposure, lens and quality", icon: I(<><rect x="2.5" y="6" width="15" height="10.5" rx="2" /><circle cx="10" cy="11.2" r="3" /><path d="M7 6l1-2h4l1 2" /></>), },
  { id: "walk", label: "Walk", hint: "Views of the studio, the tour, and walking in first person", icon: I(<><circle cx="10" cy="4" r="1.8" /><path d="M10 6.5v5l-3 5M10 11.5l3 5M6.5 9l3.5-1.5 3.5 1.5" /></>), only: "studio" },
  { id: "play", label: "Play", hint: "Briefs, the tutorial and your Journal", icon: I(<><circle cx="10" cy="10" r="7" /><path d="M8.5 7l5 3-5 3z" /></>) },
  { id: "share", label: "Share", hint: "Share a link, undo, reset and change the mood", icon: I(<path d="M10 12.5V3M7 6l3-3 3 3M4 11.5v4.5a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-4.5" />) },
];

export const DOCK_LABEL: Record<DockCat, string> = Object.fromEntries(DOCK_ITEMS.map((i) => [i.id, i.label])) as Record<DockCat, string>;

export function Dock({
  cat, camMode, onToggle, itemRef, playActive, children,
}: {
  /** The open category, or null. */
  cat: DockCat | null;
  camMode: boolean;
  onToggle: (id: DockCat, button: HTMLButtonElement) => void;
  itemRef: (id: DockCat, el: HTMLButtonElement | null) => void;
  /** A brief or the tutorial is running: the Play item says so. */
  playActive: boolean;
  /** The view switch, after the categories. */
  children?: ReactNode;
}) {
  const items = DOCK_ITEMS.filter((i) => !i.only || (i.only === "camera") === camMode);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-dock-item]")];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    buttons[(at + (e.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length].focus();
  };
  return (
    <div role="toolbar" aria-label="Studio tools" onKeyDown={onKey} className="glass dock-in flex items-center gap-1 rounded-2xl p-1.5">
      {items.map((i) => {
        const on = cat === i.id;
        return (
          <button
            key={i.id}
            ref={(el) => itemRef(i.id, el)}
            data-dock-item
            type="button"
            onClick={(e) => onToggle(i.id, e.currentTarget)}
            aria-expanded={on}
            aria-haspopup="true"
            aria-controls="studio-flyout"
            title={`${i.label}: ${i.hint}`}
            className={`dock-item-in group relative flex w-[3.6rem] flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] leading-none transition-[transform,background-color,color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:bg-white/12 active:translate-y-0 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              on ? "bg-white/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]" : "text-white/90 hover:text-white"
            }`}
          >
            {i.icon}
            <span>{i.label}</span>
            {i.id === "play" && playActive ? <span className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-[#ffd7a1]" aria-label="running" /> : null}
          </button>
        );
      })}
      {children ? <div className="mx-1 h-8 w-px bg-white/20" aria-hidden="true" /> : null}
      {children}
    </div>
  );
}
