"use client";

import Image from "next/image";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PlayIcon, XIcon } from "@/components/ui/icons";
import { MediaPlayer } from "./MediaPlayer";
import { formatTime } from "./playback";
import { CLIP, PICTURES, pictureUrl } from "./pictures";

/**
 * The Video section's clip (PRD-009 4d): the first frame in its viewfinder frame, which opens the clip in a dialog with
 * the page's own player (MediaPlayer.tsx). Until it is pressed only the poster is loaded: the player, and with it the
 * 5.5 MB clip, mounts when the dialog opens and is let go when it closes (LANDING P1). It plays when opened, because
 * opening it is the visitor asking for it; nothing plays by itself (A8).
 */
export function VideoDialog() {
  const [open, setOpen] = useState(false);
  const readout = `Turntable · ${CLIP.seconds} s · ${CLIP.height}p`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`Play the clip: ${CLIP.label}`}
          className="lp-frame group/clip block aspect-video w-full cursor-pointer text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--lp-brass)]"
        >
          <Image src={pictureUrl(PICTURES.clipPoster)} alt="" fill unoptimized sizes="(min-width: 1024px) 600px, 100vw" className="object-cover" />
          <span className="lp-readout top-9 left-9">{readout}</span>
          <span aria-hidden className="absolute inset-0 grid place-items-center">
            <span className="grid size-16 place-items-center rounded-full border border-white/35 bg-black/55 text-white shadow-xl backdrop-blur-md transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/clip:scale-105 group-hover/clip:bg-black/70 group-active/clip:scale-[0.97] motion-reduce:transform-none">
              <PlayIcon size={26} weight="fill" className="translate-x-px" />
            </span>
          </span>
          <span
            aria-hidden
            className="absolute right-9 bottom-9 z-[2] rounded-full bg-black/60 px-2 py-1 font-mono text-xs text-white tabular-nums backdrop-blur-md"
          >
            {formatTime(CLIP.seconds)}
          </span>
        </button>
      </DialogTrigger>

      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/80 supports-backdrop-filter:backdrop-blur-sm duration-200 data-closed:duration-150"
        // the player takes focus itself, so its keys work at once and no tooltip opens on the first control
        onOpenAutoFocus={(e) => e.preventDefault()}
        // Escape in full screen leaves full screen only, not the dialog too
        onEscapeKeyDown={(e) => {
          if (document.fullscreenElement) e.preventDefault();
        }}
        className="block gap-0 overflow-hidden rounded-2xl bg-black p-0 text-white ring-white/10 duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] data-closed:duration-150 sm:max-w-none motion-reduce:data-open:zoom-in-100 motion-reduce:data-closed:zoom-out-100"
        // as wide as fits, keeping the clip's shape within the window's height
        style={{ width: `min(calc(100vw - 2rem), calc((100dvh - 2rem) * ${CLIP.width / CLIP.height}), 1600px)`, maxWidth: "none" }}
      >
        <DialogDescription className="sr-only">{CLIP.label}</DialogDescription>
        <MediaPlayer
          src={`/landing/${CLIP.file}`}
          poster={pictureUrl(PICTURES.clipPoster)}
          width={CLIP.width}
          height={CLIP.height}
          label={CLIP.label}
          fps={CLIP.fps}
          hasAudio={CLIP.audio}
          loop
          autoPlay
          autoFocus
          title={<DialogTitle className="text-sm font-medium text-white">{readout}</DialogTitle>}
          actions={
            <DialogClose asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close"
                className="size-9 rounded-full text-white transition-[background-color,transform] duration-150 hover:bg-white/15 hover:text-white active:scale-[0.97] focus-visible:ring-[var(--ring)]/70"
              >
                <XIcon size={18} aria-hidden />
              </Button>
            </DialogClose>
          }
        />
      </DialogContent>
    </Dialog>
  );
}
