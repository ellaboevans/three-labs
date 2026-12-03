"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ArrowCounterClockwiseIcon,
  CornersInIcon,
  CornersOutIcon,
  KeyboardIcon,
  PauseIcon,
  PictureInPictureIcon,
  PlayIcon,
  RepeatIcon,
  SpeakerHighIcon,
  SpeakerLowIcon,
  SpeakerSlashIcon,
  SpeakerXIcon,
  WarningIcon,
} from "@/components/ui/icons";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PortalContainerProvider } from "@/components/ui/portal";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { RATES, SHORTCUTS, clamp, formatTime, keyAction, nextRate, rateLabel, spokenTime, type PlayerAction } from "./playback";

/**
 * The landing page's video player (VideoDialog.tsx opens it): the clip with controls of the page's own, in place of the
 * browser's. It is mounted only while its dialog is open, so nothing of the clip is fetched before someone asks for it
 * (LANDING P1), and it lets go of the file and the decoder when it closes.
 *
 * Performance: the playhead, the buffered bar and the time readout are written straight to the DOM from one
 * requestAnimationFrame loop that runs only while the clip plays (LANDING P2: nothing draws at rest), so playing
 * re-renders nothing. React state holds only what changes on a click (playing, speed, loop, full screen...).
 *
 * Controls: play and pause (also a click on the picture), a scrubber with what is loaded and the time under the pointer,
 * the time, sound (or "No sound" for a clip without any, LANDING L4), speed, loop, picture in picture, full screen
 * (also a double-click), frame by frame when paused, the keys in `playback.ts`, a list of them, and loading and
 * error states. The controls fade out while it plays and the pointer is still, and come back on any movement, key or
 * focus.
 *
 * Mount it on the client only (it reads what the browser supports when it first renders).
 */
export interface MediaPlayerProps {
  src: string;
  poster?: string;
  /** The clip's own size, for the player's shape. */
  width: number;
  height: number;
  /** What the clip shows, for someone who cannot see it. */
  label: string;
  /** Shown at the top left over the picture (the dialog passes its title). */
  title?: ReactNode;
  /** Shown at the top right over the picture (the dialog passes its close button). */
  actions?: ReactNode;
  /** Frames a second: turns on frame-by-frame stepping. */
  fps?: number;
  /** False for a clip with no sound: the volume controls become a "No sound" note. */
  hasAudio?: boolean;
  loop?: boolean;
  autoPlay?: boolean;
  /** Take focus on mount, so the keys work at once. */
  autoFocus?: boolean;
  className?: string;
}

/** A refused `play()` (autoplay blocked, no data) leaves the player paused and ready; an aborted one (the source was reloaded) is not a refusal. */
type Refusal = (e: unknown) => void;

/** How long the pointer must rest before the controls fade while playing. */
const IDLE_MS = 2500;

type Video = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

export function MediaPlayer({
  src,
  poster,
  width,
  height,
  label,
  title,
  actions,
  fps,
  hasAudio = true,
  loop: loopProp = false,
  autoPlay = false,
  autoFocus = false,
  className,
}: MediaPlayerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<Video>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const bufferRef = useRef<HTMLDivElement>(null);
  const hoverFillRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const seekRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLSpanElement>(null);

  // per-frame values live in refs, never in state
  const durationRef = useRef(0);
  const lastText = useRef("");
  const scrubbingRef = useRef(false);
  const resumeAfterScrub = useRef(false);
  const trackRect = useRef<DOMRect | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const seekFrame = useRef(0);
  const idleTimer = useRef<number | undefined>(undefined);
  const overControls = useRef(false);

  // the portal container for tooltips and menus: inside the player, so they show in full screen and take its colours
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);
  const setRoot = useCallback((el: HTMLDivElement | null) => {
    rootRef.current = el;
    setPortal(el);
  }, []);
  // tooltips go outside the player (see Tip), except in full screen, where only the player is shown
  const [tipHost, setTipHost] = useState<HTMLDivElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(autoPlay);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(loopProp);
  const [fullscreen, setFullscreen] = useState(false);
  const [pip, setPip] = useState(false);
  const [idle, setIdle] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  // a control reached by keyboard keeps the controls up (judged when it takes focus: Chrome also flags a clicked
  // button as :focus-visible after a later key press, which would keep them up for good)
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [pipSupported] = useState(() => typeof document !== "undefined" && document.pictureInPictureEnabled === true);

  const onPlayRefused: Refusal = (e) => {
    if ((e as { name?: string } | null)?.name !== "AbortError") setWaiting(false);
  };

  /** Draw the playhead at `t` seconds: transforms and text only, no layout read, no React render. */
  const paint = useCallback((t: number) => {
    const d = durationRef.current;
    const f = d > 0 ? clamp(t / d, 0, 1) : 0;
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${f})`;
    if (thumbRef.current) thumbRef.current.style.transform = `translateX(${(f - 1) * 100}%)`;
    const text = formatTime(t, d);
    if (text !== lastText.current) {
      lastText.current = text;
      if (currentRef.current) currentRef.current.textContent = text;
      const s = seekRef.current;
      if (s) {
        s.setAttribute("aria-valuenow", String(Math.floor(clamp(t, 0, d))));
        s.setAttribute("aria-valuetext", spokenTime(t, d));
      }
    }
  }, []);

  const paintBuffered = useCallback(() => {
    const v = videoRef.current;
    const d = durationRef.current;
    if (!v || !bufferRef.current || !(d > 0)) return;
    // the loaded range around the playhead (the one that matters for playing on), or none
    let end = 0;
    const t = v.currentTime;
    for (let i = 0; i < v.buffered.length; i++) {
      if (v.buffered.start(i) <= t + 0.5 && v.buffered.end(i) >= t) end = v.buffered.end(i);
    }
    bufferRef.current.style.transform = `scaleX(${clamp(end / d, 0, 1)})`;
  }, []);

  // first paint, before the browser shows anything
  // (the bars are moved with inline `transform` only: Tailwind's scale and translate classes set other properties, which would stack)
  useLayoutEffect(() => {
    lastText.current = "";
    paint(0);
    if (bufferRef.current) bufferRef.current.style.transform = "scaleX(0)";
    if (hoverFillRef.current) hoverFillRef.current.style.transform = "scaleX(0)";
  }, [paint]);

  // the one per-frame loop, and only while playing (requestAnimationFrame also stops by itself in a hidden tab)
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v && !scrubbingRef.current) paint(v.currentTime);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, paint]);

  // start, focus, and on close let go of everything: full screen, picture in picture, the download and the decoder
  useEffect(() => {
    const v = videoRef.current;
    const root = rootRef.current;
    // the cleanup below empties the element; React's development double mount runs it once before the real mount
    if (v && v.getAttribute("src") !== src) v.setAttribute("src", src);
    const onPipIn = () => setPip(true);
    const onPipOut = () => setPip(false);
    const onFs = () => setFullscreen(root != null && document.fullscreenElement === root);
    v?.addEventListener("enterpictureinpicture", onPipIn);
    v?.addEventListener("leavepictureinpicture", onPipOut);
    document.addEventListener("fullscreenchange", onFs);
    const timer = idleTimer;
    const frame = seekFrame;
    return () => {
      v?.removeEventListener("enterpictureinpicture", onPipIn);
      v?.removeEventListener("leavepictureinpicture", onPipOut);
      document.removeEventListener("fullscreenchange", onFs);
      window.clearTimeout(timer.current);
      cancelAnimationFrame(frame.current);
      if (root && document.fullscreenElement === root) void document.exitFullscreen().catch(() => {});
      if (v && document.pictureInPictureElement === v) void document.exitPictureInPicture().catch(() => {});
      if (v) {
        v.pause();
        v.removeAttribute("src");
        v.load(); // aborts the download and frees the decoder now, not whenever the element is collected
      }
    };
  }, [src]);

  // start and take focus when asked (both only when the player opens)
  useEffect(() => {
    if (autoFocus) rootRef.current?.focus({ preventScroll: true });
    if (autoPlay)
      videoRef.current?.play().catch((e: unknown) => {
        if ((e as { name?: string } | null)?.name !== "AbortError") setWaiting(false);
      });
  }, [autoFocus, autoPlay]);

  /** Show the controls, and hide them again after a rest. */
  const wake = useCallback(() => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      if (!overControls.current) setIdle(true); // a pointer resting on the controls keeps them; leaving them wakes the timer again
    }, IDLE_MS);
  }, []);

  // ---- actions ----

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v || error) return;
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0;
      v.play().catch(onPlayRefused);
    } else v.pause();
  };

  const seekTo = (t: number) => {
    const v = videoRef.current;
    const d = durationRef.current;
    if (!v || !(d > 0)) return;
    const to = clamp(t, 0, d);
    v.currentTime = to;
    if (to < d) setEnded(false);
    paint(to);
  };

  const step = (frames: number) => {
    const v = videoRef.current;
    if (!v || !fps) return;
    if (!v.paused) v.pause();
    // land in the middle of a frame, so rounding never shows the one beside it
    const n = Math.floor(v.currentTime * fps + 1e-3) + frames;
    const last = Math.max(0, Math.floor(durationRef.current * fps) - 1);
    seekTo((clamp(n, 0, last) + 0.5) / fps);
  };

  const setVolumeTo = (value: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = clamp(value, 0, 1);
    v.muted = v.volume === 0;
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.muted || v.volume === 0) {
      if (v.volume === 0) v.volume = 0.5;
      v.muted = false;
    } else v.muted = true;
  };

  const setSpeed = (r: number) => {
    const v = videoRef.current;
    if (v) v.playbackRate = r;
  };

  const toggleFullscreen = () => {
    const root = rootRef.current;
    const v = videoRef.current;
    if (!root) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (root.requestFullscreen) void root.requestFullscreen().catch(() => {});
    else v?.webkitEnterFullscreen?.(); // older Safari: only the video itself can go full screen
  };

  const togglePip = () => {
    const v = videoRef.current;
    if (!v || !pipSupported) return;
    if (document.pictureInPictureElement === v) void document.exitPictureInPicture().catch(() => {});
    else void v.requestPictureInPicture().catch(() => {});
  };

  const retry = () => {
    const v = videoRef.current;
    if (!v) return;
    setError(false);
    setWaiting(true);
    v.load();
    v.play().catch(onPlayRefused);
  };

  const run = (a: PlayerAction) => {
    const v = videoRef.current;
    if (!v) return;
    switch (a.type) {
      case "toggle":
        return togglePlay();
      case "seekBy":
        return seekTo(v.currentTime + a.seconds);
      case "seekByFraction":
        return seekTo(v.currentTime + a.fraction * durationRef.current);
      case "seekTo":
        return seekTo(a.fraction * durationRef.current);
      case "step":
        return step(a.frames);
      case "volumeBy":
        return setVolumeTo((v.muted ? 0 : v.volume) + a.delta);
      case "mute":
        return toggleMute();
      case "rate":
        return setSpeed(nextRate(v.playbackRate, a.dir));
      case "loop":
        return setLoop((l) => !l);
      case "fullscreen":
        return toggleFullscreen();
      case "pip":
        return togglePip();
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    // a control with keys of its own (the volume slider, a menu, the shortcuts list) keeps them
    if (target.closest("[data-own-keys], [role='menu'], [role='dialog'][data-slot='popover-content']")) return;
    // Space on a button presses that button, as it always does
    if (e.key === " " && target.closest("button")) return;
    const a = keyAction(e);
    if (!a) return;
    if ((a.type === "volumeBy" || a.type === "mute") && !hasAudio) return;
    if (a.type === "step" && !fps) return;
    if (a.type === "pip" && !pipSupported) return;
    if (error && a.type !== "fullscreen") return;
    e.preventDefault();
    wake();
    run(a);
  };

  // ---- the scrubber: pointer capture, the seek applied at most once a frame ----

  const fractionAt = (clientX: number) => {
    const r = trackRect.current ?? trackRef.current?.getBoundingClientRect();
    if (!r || r.width === 0) return 0;
    return clamp((clientX - r.left) / r.width, 0, 1);
  };

  const showHover = (clientX: number) => {
    const r = trackRect.current;
    const tip = tipRef.current;
    if (!r || !tip) return;
    const f = fractionAt(clientX);
    if (hoverFillRef.current) hoverFillRef.current.style.transform = `scaleX(${f})`;
    const x = clamp(f * r.width, 22, Math.max(22, r.width - 22)); // keep the label inside the bar's ends
    tip.style.transform = `translateX(${x}px) translateX(-50%)`;
    tip.textContent = formatTime(f * durationRef.current, durationRef.current);
  };

  const scrubTo = (clientX: number) => {
    const t = fractionAt(clientX) * durationRef.current;
    paint(t);
    pendingSeek.current = t;
    if (seekFrame.current) return;
    seekFrame.current = requestAnimationFrame(() => {
      seekFrame.current = 0;
      const v = videoRef.current;
      const to = pendingSeek.current;
      if (!v || to == null) return;
      // fastSeek (Safari, Firefox) lands on a nearby key frame quickly while dragging; the release seeks exactly
      if (typeof v.fastSeek === "function") v.fastSeek(to);
      else v.currentTime = to;
    });
  };

  const onSeekEnter = (e: PointerEvent<HTMLDivElement>) => {
    trackRect.current = trackRef.current?.getBoundingClientRect() ?? null;
    showHover(e.clientX);
  };

  const onSeekDown = (e: PointerEvent<HTMLDivElement>) => {
    const v = videoRef.current;
    if (e.button !== 0 || !v || !(durationRef.current > 0)) return;
    // the browser's own mouse focus lands on the bar (so the arrows work next) without the keyboard focus ring
    e.currentTarget.setPointerCapture(e.pointerId);
    trackRect.current = trackRef.current?.getBoundingClientRect() ?? null;
    scrubbingRef.current = true;
    setScrubbing(true);
    resumeAfterScrub.current = !v.paused && !v.ended;
    v.pause();
    setEnded(false);
    scrubTo(e.clientX);
  };

  const onSeekMove = (e: PointerEvent<HTMLDivElement>) => {
    showHover(e.clientX);
    if (scrubbingRef.current) scrubTo(e.clientX);
  };

  const endScrub = (e: PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    setScrubbing(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    cancelAnimationFrame(seekFrame.current);
    seekFrame.current = 0;
    // the last place dragged to (a cancelled pointer has no useful position of its own)
    seekTo(pendingSeek.current ?? videoRef.current?.currentTime ?? 0);
    pendingSeek.current = null;
    if (resumeAfterScrub.current) videoRef.current?.play().catch(() => {});
  };

  // ---- what shows ----

  const controlsShown = !playing || !idle || menuOpen || scrubbing || keyboardFocus || error;
  const showBigPlay = !playing && !waiting && !error && !scrubbing;
  const VolumeIcon = muted || volume === 0 ? SpeakerXIcon : volume < 0.5 ? SpeakerLowIcon : SpeakerHighIcon;
  const iconButton =
    "size-9 rounded-full text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/15 hover:text-white active:scale-[0.97] focus-visible:ring-[var(--ring)]/70 motion-reduce:active:scale-100 [&_svg:not([class*='size-'])]:size-[18px]";

  return (
    <PortalContainerProvider value={portal}>
      <TipHost.Provider value={fullscreen ? portal : tipHost}>
        {createPortal(<div ref={setTipHost} className="lp-player-tips" />, document.body)}
        <TooltipProvider delayDuration={500} skipDelayDuration={300}>
          <div
            ref={setRoot}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            onPointerMove={wake}
            onPointerDown={wake}
            onFocus={wake}
            onPointerLeave={() => {
              if (playing && !scrubbingRef.current) setIdle(true);
            }}
            data-fullscreen={fullscreen || undefined}
            className={cn(
              "lp-player group/player relative isolate overflow-hidden bg-black text-white outline-none select-none",
              !controlsShown && "cursor-none",
              className,
            )}
            style={{ aspectRatio: fullscreen ? undefined : `${width} / ${height}` }}
          >
            <video
              ref={videoRef}
              src={src}
              poster={poster}
              width={width}
              height={height}
              preload="auto"
              playsInline
              // Chrome reports a video without `controls` as tabbable (tabIndex 0) though it cannot take focus, and the
              // dialog's focus trap then tries to wrap Tab to it and gets stuck on the last control
              tabIndex={-1}
              loop={loop}
              aria-label={label}
              className="absolute inset-0 h-full w-full object-contain"
              onClick={togglePlay}
              onDoubleClick={toggleFullscreen}
              onLoadedMetadata={(e) => {
                durationRef.current = e.currentTarget.duration;
                setDuration(e.currentTarget.duration);
                lastText.current = "";
                paint(e.currentTarget.currentTime);
              }}
              onDurationChange={(e) => {
                if (Number.isFinite(e.currentTarget.duration)) {
                  durationRef.current = e.currentTarget.duration;
                  setDuration(e.currentTarget.duration);
                }
              }}
              onPlay={() => {
                setPlaying(true);
                setEnded(false);
                wake();
              }}
              onPause={() => setPlaying(false)}
              onEnded={() => {
                setPlaying(false);
                setEnded(true);
              }}
              onWaiting={() => setWaiting(true)}
              onCanPlay={() => setWaiting(false)}
              onPlaying={() => setWaiting(false)}
              onSeeked={(e) => {
                if (!scrubbingRef.current) paint(e.currentTarget.currentTime);
                paintBuffered();
              }}
              onTimeUpdate={(e) => {
                if (e.currentTarget.paused && !scrubbingRef.current) paint(e.currentTarget.currentTime);
              }}
              onProgress={paintBuffered}
              onVolumeChange={(e) => {
                setVolume(e.currentTarget.volume);
                setMuted(e.currentTarget.muted);
              }}
              onRateChange={(e) => setRate(e.currentTarget.playbackRate)}
              onError={() => {
                setError(true);
                setWaiting(false);
                setPlaying(false);
              }}
            />

            {/* the middle: loading, the big play or replay button, or the error */}
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
              {error ? (
                <div
                  role="alert"
                  className="pointer-events-auto flex max-w-xs flex-col items-center gap-3 rounded-2xl bg-black/70 px-5 py-4 text-center text-sm backdrop-blur-md"
                >
                  <WarningIcon size={24} aria-hidden />
                  <p>This video could not be played.</p>
                  <Button type="button" variant="glass" size="sm" onClick={retry} className="rounded-full px-3">
                    <ArrowCounterClockwiseIcon aria-hidden />
                    Try again
                  </Button>
                </div>
              ) : waiting && !scrubbing ? (
                <span className="lp-player-wait grid size-16 place-items-center rounded-full bg-black/50 backdrop-blur-md">
                  <Spinner className="size-7" />
                </span>
              ) : showBigPlay ? (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={ended ? "Play again" : "Play"}
                  className="pointer-events-auto grid size-16 place-items-center rounded-full border border-white/30 bg-black/55 text-white shadow-xl backdrop-blur-md transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none hover:scale-105 hover:bg-black/70 focus-visible:ring-3 focus-visible:ring-[var(--ring)]/70 active:scale-[0.97] motion-reduce:transform-none"
                >
                  {ended ? <ArrowCounterClockwiseIcon size={26} aria-hidden /> : <PlayIcon size={26} weight="fill" className="translate-x-px" aria-hidden />}
                </button>
              ) : null}
            </div>

            {/* the top: the title and the close button */}
            <div
              onPointerEnter={() => (overControls.current = true)}
              onPointerLeave={() => (overControls.current = false)}
              onFocus={(e) => setKeyboardFocus(e.target.matches(":focus-visible"))}
              onBlur={() => setKeyboardFocus(false)}
              className={cn(
                "absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent px-4 pt-3 pb-8 transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
                controlsShown ? "opacity-100" : "pointer-events-none opacity-0",
              )}
            >
              <div className="min-w-0 truncate pt-1.5 text-sm font-medium">{title}</div>
              {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
            </div>

            {/* the bottom: the scrubber and the controls */}
            <div
              onPointerEnter={() => (overControls.current = true)}
              onPointerLeave={() => (overControls.current = false)}
              onFocus={(e) => setKeyboardFocus(e.target.matches(":focus-visible"))}
              onBlur={() => setKeyboardFocus(false)}
              className={cn(
                "absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pt-10 pb-2 transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
                controlsShown ? "opacity-100" : "pointer-events-none opacity-0",
              )}
            >
              <div
                ref={seekRef}
                role="slider"
                tabIndex={0}
                aria-label="Seek"
                aria-valuemin={0}
                aria-valuemax={Math.floor(duration)}
                aria-valuenow={0} // then written by paint() as it plays; React leaves it alone while this stays 0
                aria-orientation="horizontal"
                aria-disabled={error || !(duration > 0) || undefined}
                onPointerEnter={onSeekEnter}
                onPointerDown={onSeekDown}
                onPointerMove={onSeekMove}
                onPointerUp={endScrub}
                onPointerCancel={endScrub}
                onLostPointerCapture={endScrub}
                data-scrubbing={scrubbing || undefined}
                className="group/seek relative mx-1 flex h-5 cursor-pointer touch-none items-center outline-none"
              >
                <div
                  ref={trackRef}
                  className="relative h-1 w-full origin-center overflow-hidden rounded-full bg-white/20 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/seek:scale-y-150 group-focus-visible/seek:scale-y-150 group-data-scrubbing/seek:scale-y-150"
                >
                  <div ref={bufferRef} className="absolute inset-0 origin-left bg-white/30" />
                  <div ref={hoverFillRef} className="absolute inset-0 origin-left bg-white/25 opacity-0 group-hover/seek:opacity-100" />
                  <div ref={fillRef} className="absolute inset-0 origin-left bg-[var(--lp-player-accent)]" />
                </div>
                <div ref={thumbRef} className="pointer-events-none absolute inset-0">
                  <span className="absolute top-1/2 right-0 size-3.5 translate-x-1/2 -translate-y-1/2 scale-75 rounded-full bg-white opacity-0 shadow-[0_1px_4px_rgba(0,0,0,0.6)] transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/seek:scale-100 group-hover/seek:opacity-100 group-focus-visible/seek:scale-100 group-focus-visible/seek:opacity-100 group-focus-visible/seek:ring-3 group-focus-visible/seek:ring-[var(--ring)]/70 group-data-scrubbing/seek:scale-100 group-data-scrubbing/seek:opacity-100" />
                </div>
                <div
                  ref={tipRef}
                  aria-hidden
                  className="pointer-events-none absolute bottom-full left-0 mb-2 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-xs tabular-nums opacity-0 transition-opacity duration-150 group-hover/seek:opacity-100 group-data-scrubbing/seek:opacity-100"
                />
              </div>

              <div className="mt-1 flex items-center gap-1">
                <Tip label={playing ? "Pause" : ended ? "Play again" : "Play"} keys="K">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={iconButton}
                    onClick={togglePlay}
                    disabled={error}
                    aria-label={playing ? "Pause" : ended ? "Play again" : "Play"}
                  >
                    {playing ? (
                      <PauseIcon weight="fill" aria-hidden />
                    ) : ended ? (
                      <ArrowCounterClockwiseIcon aria-hidden />
                    ) : (
                      <PlayIcon weight="fill" aria-hidden />
                    )}
                  </Button>
                </Tip>

                {hasAudio ? (
                  <div className="flex items-center">
                    <Tip label={muted || volume === 0 ? "Unmute" : "Mute"} keys="M">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className={iconButton}
                        onClick={toggleMute}
                        aria-label={muted || volume === 0 ? "Unmute" : "Mute"}
                      >
                        <VolumeIcon aria-hidden />
                      </Button>
                    </Tip>
                    <div data-own-keys className="w-20 px-1.5">
                      <Slider
                        size="sm"
                        min={0}
                        max={100}
                        step={1}
                        value={[muted ? 0 : Math.round(volume * 100)]}
                        onValueChange={([n]) => setVolumeTo(n / 100)}
                        aria-label="Volume"
                        aria-valuetext={`${muted ? 0 : Math.round(volume * 100)}%`}
                      />
                    </div>
                  </div>
                ) : (
                  <span className="flex h-9 items-center gap-1.5 px-2 text-xs text-white/75">
                    <SpeakerSlashIcon size={16} aria-hidden />
                    No sound
                  </span>
                )}

                <span className="ml-1 font-mono text-xs whitespace-nowrap text-white/90 tabular-nums">
                  <span ref={currentRef} />
                  <span className="text-white/55"> / {formatTime(duration)}</span>
                </span>

                <div className="ml-auto flex items-center gap-1">
                  <Tip label={loop ? "Loop is on" : "Loop is off"} keys="R">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Loop"
                      aria-pressed={loop}
                      onClick={() => setLoop((l) => !l)}
                      className={cn(iconButton, loop ? "text-[var(--lp-player-accent)] hover:text-[var(--lp-player-accent)]" : "text-white/70")}
                    >
                      <RepeatIcon aria-hidden />
                    </Button>
                  </Tip>

                  <DropdownMenu modal={false} onOpenChange={setMenuOpen}>
                    <Tip label="Speed" keys="< >">
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Speed: ${rateLabel(rate)}`}
                          className={cn(iconButton, "size-auto h-9 min-w-11 px-2.5 font-mono text-xs tabular-nums")}
                        >
                          {rate}×
                        </Button>
                      </DropdownMenuTrigger>
                    </Tip>
                    <DropdownMenuContent side="top" align="end" sideOffset={8} className="w-36">
                      <DropdownMenuLabel className="text-xs text-muted-foreground">Speed</DropdownMenuLabel>
                      <DropdownMenuRadioGroup value={String(rate)} onValueChange={(v) => setSpeed(Number(v))}>
                        {RATES.map((r) => (
                          <DropdownMenuRadioItem key={r} value={String(r)} className="font-mono text-xs tabular-nums">
                            {rateLabel(r)}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Popover onOpenChange={setMenuOpen}>
                    <Tip label="Keyboard shortcuts">
                      <PopoverTrigger asChild>
                        <Button type="button" variant="ghost" size="icon" aria-label="Keyboard shortcuts" className={iconButton}>
                          <KeyboardIcon aria-hidden />
                        </Button>
                      </PopoverTrigger>
                    </Tip>
                    <PopoverContent side="top" align="end" sideOffset={8} className="w-80 text-xs">
                      <p className="mb-2 font-medium">Keyboard shortcuts</p>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                        {SHORTCUTS.filter(
                          (s) => (hasAudio || !s.keys.includes("M")) && (fps || !s.keys.includes(",")) && (pipSupported || !s.keys.includes("P")),
                        ).map((s) => (
                          <div key={s.keys} className="contents">
                            <dt className="font-mono text-muted-foreground">{s.keys}</dt>
                            <dd>{s.does}</dd>
                          </div>
                        ))}
                      </dl>
                    </PopoverContent>
                  </Popover>

                  {pipSupported ? (
                    <Tip label={pip ? "Leave picture in picture" : "Picture in picture"} keys="P">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Picture in picture"
                        aria-pressed={pip}
                        onClick={togglePip}
                        disabled={error}
                        className={iconButton}
                      >
                        <PictureInPictureIcon aria-hidden />
                      </Button>
                    </Tip>
                  ) : null}

                  <Tip label={fullscreen ? "Leave full screen" : "Full screen"} keys="F">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={fullscreen ? "Leave full screen" : "Full screen"}
                      onClick={toggleFullscreen}
                      className={iconButton}
                    >
                      {fullscreen ? <CornersInIcon aria-hidden /> : <CornersOutIcon aria-hidden />}
                    </Button>
                  </Tip>
                </div>
              </div>
            </div>
          </div>
        </TooltipProvider>
      </TipHost.Provider>
    </PortalContainerProvider>
  );
}

/** Where tooltips are put: a host outside the dialog, or the player itself in full screen. */
const TipHost = createContext<HTMLElement | null>(null);

/**
 * A control's name and its key, shown after a short rest of the pointer on it (LANDING A9: none for the next one while
 * one is open).
 *
 * Two things keep Tab working in the dialog. The dialog's focus trap (Radix FocusScope) watches its own content, and
 * when a node is removed there while focus is between two controls it pulls focus back to the dialog itself; tooltips
 * opening and closing inside it did that (seen in Chrome: Tab skipped controls). So tooltips are put outside the
 * dialog, in a host carrying the player's colours, and they do not open on keyboard focus (every control has its name
 * for assistive technology, and the keys are in the shortcuts list). In full screen only the player can show, so they
 * go in the player.
 */
function Tip({ label, keys, children }: { label: string; keys?: string; children: ReactNode }) {
  const host = useContext(TipHost);
  return (
    <Tooltip>
      <TooltipTrigger asChild onFocus={(e) => e.preventDefault()}>
        {children}
      </TooltipTrigger>
      <PortalContainerProvider value={host}>
        <TooltipContent side="top" sideOffset={8}>
          {label}
          {keys ? <Kbd>{keys}</Kbd> : null}
        </TooltipContent>
      </PortalContainerProvider>
    </Tooltip>
  );
}
