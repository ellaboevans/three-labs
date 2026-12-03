"use client";

import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { PICTURES, pictureUrl } from "./pictures";

/**
 * The same room in its two moods, one over the other, with a handle to compare them (the studio's Noir and Daylight,
 * `room-noir` and `room-daylight`). The control is a native range input laid over the picture: it is what moves the
 * handle by mouse, finger and arrow keys, it has a name, and the picture shows its focus ring. The line and the grip are
 * drawn from the same value. `clip-path` is the only thing that changes, and only while it is dragged.
 */
export function CompareMoods() {
  const [pos, setPos] = useState(50);
  return (
    <div
      className="lp-frame aspect-video select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-[var(--lp-brass)]"
      style={{ "--pos": `${pos}%` } as CSSProperties}
    >
      <Image src={pictureUrl(PICTURES.roomDaylight)} alt={PICTURES.roomDaylight.alt} fill unoptimized sizes="(min-width: 1280px) 1220px, 100vw" className="object-cover" />
      <div className="absolute inset-0" style={{ clipPath: "inset(0 calc(100% - var(--pos)) 0 0)" }}>
        <Image src={pictureUrl(PICTURES.roomNoir)} alt={PICTURES.roomNoir.alt} fill unoptimized sizes="(min-width: 1280px) 1220px, 100vw" className="object-cover" />
      </div>
      <span className="lp-readout top-9 left-9">Noir</span>
      <span className="lp-readout top-9 right-9">Daylight</span>
      <div aria-hidden className="pointer-events-none absolute inset-y-0 z-[1] w-px -translate-x-1/2 bg-[#d9be75] shadow-[0_0_2px_rgb(0_0_0/0.6)]" style={{ left: "var(--pos)" }}>
        <span className="absolute top-1/2 left-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#d9be75] bg-[rgb(10_9_9/0.72)] font-mono text-[10px] text-[#ede9e3] backdrop-blur">
          ‹ ›
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Compare the Noir and Daylight moods: drag, or use the arrow keys"
        aria-valuetext={`${pos}% Noir, ${100 - pos}% Daylight`}
        className="absolute inset-0 z-10 h-full w-full cursor-ew-resize touch-pan-y opacity-0"
      />
    </div>
  );
}
