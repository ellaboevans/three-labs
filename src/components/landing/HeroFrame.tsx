"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PauseIcon, PlayIcon } from "@/components/ui/icons";
import { CLIP, PICTURES, pictureUrl } from "./pictures";

/**
 * The hero's picture: the studio's own Hero 3/4 frame, which plays the studio's own turntable of the same shot in
 * place when asked. Nothing of the 5.5 MB clip is fetched until the button is pressed (LANDING P1); it is muted, loops,
 * and has a pause button (WCAG 2.2.2); it never starts by itself, so reduced motion needs no special case.
 * The still and the clip are the same shot, so the change is the bottle starting to turn.
 */
export function HeroFrame({ readout }: { readout: string }) {
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  const press = () => {
    if (!started) return setStarted(true); // the video mounts with autoPlay and starts as soon as it has data
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };
  const label = !started ? "Play the turntable" : playing ? "Pause" : "Play";

  return (
    <div className="lp-frame aspect-[4/3] sm:aspect-video">
      <Image src={pictureUrl(PICTURES.heroBottle)} alt={PICTURES.heroBottle.alt} fill priority unoptimized sizes="(min-width: 1280px) 1220px, 100vw" className="object-cover" />
      {started ? (
        <video
          ref={video}
          src={`/landing/${CLIP.file}`}
          autoPlay
          muted
          loop
          playsInline
          aria-label={CLIP.label}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ease-out ${playing ? "opacity-100" : "opacity-0"}`}
        />
      ) : null}
      <span className="lp-readout top-6 left-6 sm:top-9 sm:left-9">{started ? `Turntable · ${CLIP.seconds} s · ${CLIP.height}p` : readout}</span>
      <Button
        type="button"
        variant="glass"
        size="lg"
        onClick={press}
        aria-busy={started && !playing ? true : undefined}
        className="absolute bottom-6 left-6 z-10 h-10 max-w-[calc(100%-3rem)] rounded-full px-4 text-sm sm:bottom-9 sm:left-9 sm:h-11 sm:px-5 transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
      >
        {playing ? <PauseIcon size={16} weight="fill" aria-hidden /> : <PlayIcon size={16} weight="fill" aria-hidden />}
        <span className="max-[240px]:sr-only">{label}</span>
      </Button>
    </div>
  );
}
