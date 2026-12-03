import type { CSSProperties } from "react";
import { HeroFrame } from "./HeroFrame";
import { OpenStudio } from "./OpenStudio";
import { shotReadout } from "./shotReadout";
import { SHOTS } from "@/studio/shots";

/**
 * The hero (PRD-009 section 1). One thesis: the studio's own frame, with its own viewfinder readout (the Hero 3/4 shot's
 * lens and aperture, read from `shots.ts`), turning when asked, under a centred headline. The words are the placeholder's: a photo studio in a
 * browser, three verbs, and the small print the project's documents back (RULES 2, README 1a). A page-load sequence
 * brings the pieces in 70 ms apart; reduced motion skips it.
 */
const rise = (i: number) => ({ "--i": i }) as CSSProperties;

export function Hero() {
  const readout = `${shotReadout(SHOTS[0])} · 16:9`;
  return (
    <section aria-labelledby="top-title" className="mx-auto w-full max-w-[1220px] px-5 pt-14 pb-6 text-center sm:pt-24">
      <h1
        id="top-title"
        className="lp-rise mx-auto max-w-[13ch] text-balance text-[clamp(2.25rem,8.5vw,6.75rem)] leading-[0.94] font-medium tracking-[-0.05em] [overflow-wrap:anywhere]"
        style={rise(0)}
      >
        A photo studio in your browser.
      </h1>
      <p className="lp-rise mx-auto mt-6 max-w-[40ch] text-pretty text-lg text-[var(--lp-muted)] sm:text-xl" style={rise(1)}>
        Light a product, move the camera, and take the picture.
      </p>
      <div className="lp-rise mt-9 flex flex-col items-center gap-5" style={rise(2)}>
        <OpenStudio variant="primary" />
        <p className="max-w-[46ch] text-sm text-[var(--lp-muted)]">
          No account. Nothing is uploaded: everything stays on your device. It needs a desktop browser; phones and tablets are not supported.
        </p>
      </div>
      <div className="lp-rise mt-12 sm:mt-14" style={rise(3)}>
        <HeroFrame readout={readout} />
      </div>
    </section>
  );
}
