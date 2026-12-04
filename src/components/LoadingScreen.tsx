"use client";

/**
 * The one loading screen (README 1a "Front door"): the studio's, and since 2026-12-04 the video editor's,
 * so that opening either looks and reads the same. A picture the studio made, the dark deepest in the
 * bottom right where the words are, a heading, the steps (done, under way, to come), one segment of a bar
 * per step, and "Everything stays on this device".
 *
 * It only draws what it is told: whoever uses it holds the stage and says which steps there are
 * (`StudioBoot` with `studio/boot.ts`, `EditorBoot` with `studio/edit/boot.ts`). No timer decides a step and
 * there is no percentage (RULES 33). The one timeout here lets go of the element after it has faded.
 *
 * Plain HTML and CSS: nothing of three.js or of the editor is needed to draw it, so it can be in the page
 * the server sends.
 */
import { useEffect, useState } from "react";
import { Logo } from "@/components/landing/Logo";
import { pictureUrl, type LandingPicture } from "@/components/landing/pictures";
import { CheckIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/spinner";
import { STUDIO_SIGN } from "@/studio/identity";

export interface LoadingStep {
  key: string;
  label: string;
  state: "done" | "now" | "next";
}

/** How long the loading screen takes to fade away, as in its class below. */
const EXIT_MS = 500;

export function LoadingScreen({
  shown,
  picture,
  title,
  steps,
  sentence,
  fixed = false,
  ...data
}: {
  /** False once what it covers is ready (or it must stand down): it fades, then leaves the page. */
  shown: boolean;
  /** One of the studio's own captures. Never a picture of the room: those show the flag (RULES 5). */
  picture: LandingPicture;
  title: string;
  steps: LoadingStep[];
  /** For a screen reader: the step under way, as one sentence. */
  sentence: string;
  /** Over the whole window, for a page with no box of its own to fill. */
  fixed?: boolean;
} & Record<`data-${string}`, string | boolean | undefined>) {
  // kept in the page while it fades out, then let go (state from an earlier render, set during render)
  const [mounted, setMounted] = useState(shown);
  // true once it has come back after standing down: only then does it fade in (the first paint must not)
  const [returning, setReturning] = useState(false);
  if (shown && !mounted) {
    setMounted(true);
    setReturning(true);
  }
  useEffect(() => {
    if (shown || !mounted) return;
    const t = window.setTimeout(() => setMounted(false), EXIT_MS + 80);
    return () => window.clearTimeout(t);
  }, [shown, mounted]);
  if (!mounted) return null;

  const now = steps.findIndex((s) => s.state === "now");
  return (
    <div
      {...data}
      data-state={shown ? "open" : "closed"}
      inert={!shown}
      className={`${fixed ? "fixed" : "absolute"} inset-0 z-[100] overflow-hidden bg-[#0b0a0a] text-white transition-opacity duration-500 ease-out data-[state=closed]:pointer-events-none data-[state=closed]:opacity-0 motion-reduce:duration-0 ${returning ? "animate-in fade-in duration-300 motion-reduce:animate-none" : ""}`}
    >
      {/* the picture, settling slowly; then the dark, deepest in the bottom right where the words are.
          Not on a phone (which is about to be shown the "desktop only" screen): hidden, it is not fetched. */}
      <div aria-hidden className="loader-drift absolute inset-0 bg-cover bg-center touch-only:hidden" style={{ backgroundImage: `url(${pictureUrl(picture)})` }} />
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 120% at 100% 100%, rgba(11,10,10,0.98) 0%, rgba(11,10,10,0.9) 26%, rgba(11,10,10,0.55) 52%, rgba(11,10,10,0.18) 78%, rgba(11,10,10,0.08) 100%), linear-gradient(180deg, rgba(11,10,10,0.5) 0%, rgba(11,10,10,0) 22%)",
        }}
      />

      <p className="absolute left-8 top-7 flex items-center gap-2 text-sm font-semibold tracking-tight text-white/90">
        <Logo />
        Big Studio
      </p>

      <div className="absolute bottom-0 right-0 w-full max-w-[27rem] p-8 sm:p-10">
        <p className="text-[11px] uppercase tracking-[0.32em] text-[#d9be75]/85">{STUDIO_SIGN}</p>
        <h1 className="mt-3 text-[1.7rem] font-medium leading-tight tracking-tight">{title}</h1>

        {/* for a screen reader: one sentence per step; the list and the bar below say the same to the eye */}
        <p role="status" aria-live="polite" className="sr-only">
          {sentence}
        </p>

        <ol aria-hidden className="mt-6 space-y-2.5">
          {steps.map((s) => (
            <li key={s.key} data-step={s.state} className={`flex items-center gap-3 text-sm transition-colors duration-300 ${s.state === "now" ? "text-white" : s.state === "done" ? "text-white/55" : "text-white/30"}`}>
              <span className="grid size-4 shrink-0 place-items-center">
                {s.state === "done" ? (
                  <CheckIcon weight="bold" className="size-3.5 text-[#d9be75]" />
                ) : s.state === "now" ? (
                  <Spinner className="size-3.5 text-white/80 motion-reduce:animate-none" />
                ) : (
                  <span className="size-1 rounded-full bg-white/30" />
                )}
              </span>
              {s.label}
            </li>
          ))}
        </ol>

        {/* one segment per step: brass when done, a moving glint while under way */}
        <div aria-hidden className="mt-7 flex gap-1.5">
          {steps.map((s) => (
            <span key={s.key} className="relative h-[3px] flex-1 overflow-hidden rounded-full bg-white/12">
              <span className={`absolute inset-0 origin-left rounded-full bg-[#d9be75] transition-transform duration-500 ease-out motion-reduce:duration-0 ${s.state === "done" ? "scale-x-100" : "scale-x-0"}`} />
              {s.state === "now" && <span className="loader-glint absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-white/70 to-transparent" />}
            </span>
          ))}
        </div>

        <p aria-hidden className="mt-4 flex justify-between gap-4 font-mono text-[11px] tabular-nums text-white/40">
          <span>{now < 0 ? "Ready" : `Step ${now + 1} of ${steps.length}`}</span>
          <span>Everything stays on this device</span>
        </p>
      </div>
    </div>
  );
}
