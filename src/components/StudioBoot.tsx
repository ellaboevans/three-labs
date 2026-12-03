"use client";

/**
 * The studio's loading screen (README 1a "Front door"): one screen from the first paint until the room's
 * first frame is drawn, then it fades and the studio is there. It says what is really happening, in three
 * steps (`studio/boot.ts`): the code, the chosen room's light, the set. No timer and no invented percentage.
 *
 * It is one element that stays mounted while the things under it change (the code arriving, the room, the
 * scene), so nothing flashes between steps. Whoever does a step says so with `<BootMark at="…" />` or
 * `useBootReport()`; the entry screen reports `entry` and the loading screen stands down for it.
 *
 * The picture is the studio's own capture of the Bottle (`public/landing`, ASSETS.md), the same file the
 * landing page's hero shows. Not a picture of the room: those show the flag, which is never a backdrop and
 * never has words over it (RULES 5). Plain HTML and CSS: nothing of three.js is needed to draw this.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useReducer, useState, type ReactNode } from "react";
import { Logo } from "@/components/landing/Logo";
import { PICTURES, pictureUrl } from "@/components/landing/pictures";
import { CheckIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/spinner";
import { BOOT_START, bootSentence, bootSteps, loaderShown, nextBoot, type BootReport, type BootStage, type BootState } from "@/studio/boot";
import { STUDIO_SIGN } from "@/studio/identity";
import type { Mood } from "@/studio/mood";

const Report = createContext<(r: BootReport) => void>(() => {});

/** Says where opening has got to. Outside the studio (a test, a story) it does nothing. */
export const useBootReport = () => useContext(Report);

/** Draws nothing: reports a stage for as long as it is rendered. Put it where a "Loading…" line would go. */
export function BootMark({ at, mood }: { at: BootStage; mood?: Mood }) {
  const report = useBootReport();
  // before paint, so the loading screen never shows a step that is already over
  useLayoutEffect(() => report({ stage: at, mood }), [report, at, mood]);
  return null;
}

/** Holds the stage for what is inside it, and draws the loading screen over it. */
export function StudioBoot({ children }: { children: ReactNode }) {
  const [boot, report] = useReducer(nextBoot, BOOT_START);
  return (
    <Report.Provider value={report}>
      {children}
      <StudioLoader boot={boot} />
    </Report.Provider>
  );
}

/** How long the loading screen takes to fade away, as in its class below. */
const EXIT_MS = 500;

function StudioLoader({ boot }: { boot: BootState }) {
  const shown = loaderShown(boot);
  // kept in the page while it fades out, then let go (state from an earlier render, set during render)
  const [mounted, setMounted] = useState(shown);
  // true once it has come back after the entry screen: only then does it fade in (the first paint must not)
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

  const steps = bootSteps(boot);
  const now = steps.findIndex((s) => s.state === "now");
  return (
    <div
      data-studio-loader
      data-state={shown ? "open" : "closed"}
      inert={!shown}
      className={`absolute inset-0 z-[100] overflow-hidden bg-[#0b0a0a] text-white transition-opacity duration-500 ease-out data-[state=closed]:pointer-events-none data-[state=closed]:opacity-0 motion-reduce:duration-0 ${returning ? "animate-in fade-in duration-300 motion-reduce:animate-none" : ""}`}
    >
      {/* the picture, settling slowly; then the dark, deepest in the bottom right where the words are.
          Not on a phone (which is about to be shown the "desktop only" screen): hidden, it is not fetched. */}
      <div aria-hidden className="loader-drift absolute inset-0 bg-cover bg-center touch-only:hidden" style={{ backgroundImage: `url(${pictureUrl(PICTURES.heroBottle)})` }} />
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
        <h1 className="mt-3 text-[1.7rem] font-medium leading-tight tracking-tight">Setting up the studio</h1>

        {/* for a screen reader: one sentence per step; the list and the bar below say the same to the eye */}
        <p role="status" aria-live="polite" className="sr-only">
          {bootSentence(boot)}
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
