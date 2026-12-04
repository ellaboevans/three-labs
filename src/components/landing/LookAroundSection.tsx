import Image from "next/image";
import { BriefsArt, ViewsArt } from "./Artwork";
import { Em, FeatureCard } from "./FeatureCard";
import { Reveal, Section } from "./Section";
import { GALLERY_DISCLAIMER, GALLERY_NAME, GALLERY_RESPECT, HISTORICAL, creditOf, galleryUrl } from "@/studio/gallery/works";
import { BRIEFS } from "@/studio/play/briefs";
import { VIEWS } from "@/studio/shots";

/**
 * "Look around" (PRD-009 section 4e). Everything it says is read from the studio's own data, not retyped:
 *  - the named views (`VIEWS`, `shots.ts`), the tour and first-person walking: the Walk card;
 *  - the briefs (`BRIEFS`, `briefs.ts`): optional invitations that cannot set a time limit or lock anything, can be
 *    started in any order, and include a tutorial of about three minutes (the validator refuses the fields that would break that);
 *  - the gallery: its name and meaning, its four historical photographs, their plaque lines, credit lines and disclaimers
 *    (`works.ts`, the one file that names the people on the wall, which a test enforces: no name is typed here).
 * The four pictures are the files the studio serves, shown whole (the frame never crops them) and unretouched.
 * The studio's maker's own portrait also hangs on that wall; it is left out here until the owner says it may appear on a
 * public page (`ASSETS.md`).
 */
const listed = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function LookAroundSection() {
  const views = listed(VIEWS.map((v) => v.label));
  const tutorial = BRIEFS.find((b) => b.kind === "tutorial");
  return (
    <Section
      id="look-around"
      eyebrow="Look around"
      title="Walk in. Take your time."
      lede="Walk the studio in first person, try optional briefs with no time limit and nothing to fail, and see historical photographs on its wall."
    >
      <div className="grid gap-3 md:grid-cols-3">
        <FeatureCard icon="walk" title="Walk the room" art={<ViewsArt />} span="md:col-span-2" i={0}>
          Move through the studio in first person, take its tour, or jump to a named view: <Em>{views}.</Em>
        </FeatureCard>
        <FeatureCard icon="brief" title="Briefs, with no way to fail" art={<BriefsArt />} i={1}>
          {BRIEFS.length} optional briefs{tutorial ? ", starting with a first booking that takes about three minutes" : ""}. <Em>No time limit, nothing locked, and any order.</Em>
        </FeatureCard>
      </div>

      <div className="mt-16">
        <Reveal>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--lp-brass)]">{GALLERY_NAME.name}</p>
          <h3 className="mt-3 max-w-[26ch] text-balance text-2xl font-medium tracking-[-0.025em] sm:text-3xl">{GALLERY_NAME.line}</h3>
          <p className="mt-3 max-w-[56ch] text-pretty text-[var(--lp-muted)]">
            {GALLERY_NAME.short} The wall holds {HISTORICAL.length} historical photographs, each downloaded from the institution that holds the print.
          </p>
        </Reveal>
        <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {HISTORICAL.map((w, i) => (
            <li key={w.id}>
              <Reveal i={i}>
                <figure className="lp-card h-full p-3">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-[var(--lp-surface-2)]">
                    {/* shown whole: the frame never crops a historical photograph */}
                    <Image src={galleryUrl(w)} alt={w.alt} fill unoptimized sizes="(min-width: 1024px) 280px, (min-width: 640px) 50vw, 100vw" className="object-contain p-3" />
                  </div>
                  <figcaption className="px-1 pt-3 pb-1">
                    <p className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--lp-brass)]">{w.name}</p>
                    <p className="mt-1.5 text-[0.9375rem] leading-snug">
                      {w.title}, {w.year}
                    </p>
                    <p className="mt-1.5 text-xs leading-snug text-[var(--lp-muted)]">{w.holder}</p>
                  </figcaption>
                </figure>
              </Reveal>
            </li>
          ))}
        </ul>

        {/* the credit lines in full, as the studio's own "Privacy and credits" gives them: anchor target of the footer's Credits link */}
        <div id="credits" className="mt-10 scroll-mt-20">
          <Reveal>
            <h3 className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--lp-muted)]">Credits</h3>
            <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[var(--lp-muted)]">
              {HISTORICAL.map((w) => (
                <li key={w.id}>{creditOf(w)}</li>
              ))}
            </ul>
            <p className="mt-5 text-pretty text-sm leading-relaxed text-[var(--lp-muted)]">{GALLERY_DISCLAIMER}</p>
            <p className="mt-3 text-pretty text-sm leading-relaxed text-[var(--lp-muted)]">{GALLERY_RESPECT}</p>
          </Reveal>
        </div>
      </div>
    </Section>
  );
}
