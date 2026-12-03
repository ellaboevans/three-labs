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
import { CameraIcon, LightbulbIcon, PackageIcon, PersonSimpleWalkIcon, PlayCircleIcon, ShareNetworkIcon, StackSimpleIcon, type Icon } from "@/components/ui/icons";

export type DockCat = "product" | "lighting" | "set" | "camera" | "walk" | "play" | "share";

/** Each category's icon, from the app's one icon set (ADR-016), at the dock's size. */
const I = (C: Icon) => <C size={20} aria-hidden="true" />;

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
  { id: "product", label: "Product", hint: "What is on the turntable, and how it looks", icon: I(PackageIcon) },
  { id: "lighting", label: "Lighting", hint: "Lighting setups, each light, and the photographer", icon: I(LightbulbIcon) },
  { id: "set", label: "Set", hint: "Backdrop, props, the turntable and the black cards", icon: I(StackSimpleIcon) },
  { id: "camera", label: "Camera", hint: "Shots, exposure, lens and quality", icon: I(CameraIcon) },
  { id: "walk", label: "Walk", hint: "Views of the studio, the tour, and walking in first person", icon: I(PersonSimpleWalkIcon), only: "studio" },
  { id: "play", label: "Play", hint: "Briefs, the tutorial and your Journal", icon: I(PlayCircleIcon) },
  { id: "share", label: "Share", hint: "Share a link, undo, reset and change the mood", icon: I(ShareNetworkIcon) },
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
