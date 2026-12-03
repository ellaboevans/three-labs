import type { ReactNode } from "react";
import { Reveal, Section } from "./Section";
import { CLIP } from "./pictures";
import captures from "../../../public/landing/captures.json";
import { WATCH_TRIBUTE_CREDIT } from "@/studio/products/credit";

/**
 * The FAQ (PRD-009 section 7), as native disclosure elements: they open and close by mouse, finger, Enter and Space with
 * no script, and every answer is in the page for search and for find-in-page. Each answer has a source:
 *  1 uploads, 6 sound: RULES 2, PRD-007; 2 phones: README 1a; 4 your own product: the catalogue (PRD-005) and the studio's
 *  drop message; 5 how long: measured (below); 7 the watch: the studio's own credit; 8 photographs: the sentences of
 *  `GALLERY_DISCLAIMER` (works.ts) about where they come from and the studio's not being connected to the institutions.
 * Two answers are the owner's to confirm (LANDING.md): 3, which browsers (only what was tested is said, never what is
 * supported), and 9, cost (only what the product does, not a price).
 * The video time is not typed: the 6 s clip's recording time is read from `public/landing/captures.json`, which the
 * capture script writes. The 12 s figure is PRD-007's own measurement (9.2 s, Apple M3, 1080p, 2026-12-02).
 */
const clipRecord = (captures as { files: { file: string; recordSeconds?: number }[] }).files.find((f) => f.file === CLIP.file)?.recordSeconds;

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "Does it upload my pictures?",
    a: "No. There is no account and no server that keeps your pictures, models or setups. Everything stays on your computer, and you can check in your browser's network panel.",
  },
  { q: "Does it work on a phone?", a: "No. It is built for a computer with a mouse and keyboard. Phones and tablets are not supported." },
  {
    q: "Which browsers does it work in?",
    a: "It has been tested in Chrome on an Apple M3 laptop. Safari, Firefox and other computers have not been checked, so it may run slowly, or not at all, there.",
  },
  {
    q: "Can I use my own product?",
    a: "Yes. Bring a cut-out PNG (best with a transparent background), a JPEG or WebP, or a 3D model as a .glb or .gltf. It stays on your device. Flat things work as a card, round things as a spun solid, and a front-facing picture as Relief.",
  },
  {
    q: "How long does a video take to make?",
    a: (
      <>
        {clipRecord != null ? (
          <>A {CLIP.seconds}-second, {CLIP.height}p turntable took about {Math.round(clipRecord)} seconds on an Apple M3 laptop, and a 12-second one {"9.2"} seconds. </>
        ) : null}
        Every frame is drawn one at a time, so a slower computer takes longer, and making a video can take longer than the video lasts.
      </>
    ),
  },
  { q: "Does a video have sound?", a: "No, a recording is silent. In the editor you can add a song, with a volume and a fade in and out." },
  { q: "Is the watch a real brand's?", a: WATCH_TRIBUTE_CREDIT },
  {
    q: "Where do the photographs come from?",
    a: "Each historical photograph is downloaded from the institution that holds the print, shown whole and unretouched, and credited under the photographs above. The studio is not connected to, approved by or endorsed by any of these institutions.",
  },
  {
    q: "Does it cost anything?",
    a: "There is nothing to pay for in the studio: no accounts, and nothing in it takes payment. It is a portfolio project.",
  },
];

export function FaqSection() {
  return (
    <Section id="faq" eyebrow="FAQ" title="Questions, answered." lede="Plain answers, with what has and has not been checked.">
      <div className="space-y-2.5">
        {FAQ.map((f, i) => (
          <Reveal key={f.q} i={Math.min(i, 3)}>
            <details className="lp-faq group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-[1.25rem] px-6 py-5 text-left text-[1.0625rem] font-medium outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <span>{f.q}</span>
                <span aria-hidden className="relative size-3.5 shrink-0 text-[var(--lp-muted)] transition-colors duration-150 group-open:text-[var(--lp-text)]">
                  <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-current" />
                  <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-current transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-open:rotate-90 motion-reduce:transition-none" />
                </span>
              </summary>
              <div className="px-6 pb-6 text-pretty text-[0.9375rem] leading-relaxed text-[var(--lp-muted)] sm:pr-[3.25rem]">{f.a}</div>
            </details>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}
