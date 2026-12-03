import { OpenStudio } from "./OpenStudio";
import { Reveal } from "./Section";

/**
 * The closing call to action (PRD-009): the same one action, once more, after the last section, where it is the only solid
 * button in view (LANDING L1). The line is the hero's verbs, said as an invitation.
 */
export function ClosingCta() {
  return (
    <section aria-labelledby="closing-title" className="mx-auto w-full max-w-[1220px] px-5 pb-20 sm:pb-28">
      <Reveal>
        <div className="lp-card flex flex-col items-start gap-8 p-8 sm:p-14 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 id="closing-title" className="text-[clamp(2rem,5.5vw,4.5rem)] leading-[1] font-medium tracking-[-0.045em] [overflow-wrap:anywhere]">
              <span className="block">Light it.</span>
              <span className="block">Frame it.</span>
              <span className="block">Shoot it.</span>
            </h2>
            <p className="mt-4 max-w-[40ch] text-pretty text-lg text-[var(--lp-muted)]">Open the studio and start with the bottle on the turntable.</p>
          </div>
          <OpenStudio variant="primary" />
        </div>
      </Reveal>
    </section>
  );
}
