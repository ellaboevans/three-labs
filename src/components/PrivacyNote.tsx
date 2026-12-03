"use client";

/**
 * "Privacy and credits" on the entry screen (PHASES "Phase 9", RULES 10 as amended): a small link
 * that opens a dialog saying what stays on the device, and that the real equipment modelled in the
 * studio is unofficial and not connected to the companies whose products they resemble. Plain HTML
 * and CSS, like the rest of the entry screen: nothing of the studio is fetched to show it. Every
 * brand name in it comes from `workstation/brands.ts` and `products/credit.ts`, the only two files
 * that name them. The framed photographs on the front wall (PRD-006) are declared here too: who
 * made each, who holds it, its licence as the holder states it, and that the studio is not
 * connected to the holders. The maker's own portrait, hung last, is declared separately: it is a
 * present-day picture, toned, with the maker's own words, published by their choice. Every word of
 * that comes from `gallery/works.ts`, and each part disappears when its entries are removed.
 */
import { useEffect, useRef, useState } from "react";
import { PHOTOGRAPHER_CREDIT } from "@/studio/crew/credit";
import { VIDEO_SOFTWARE_CREDIT } from "@/studio/video/credit";
import { EDITOR_FONTS, EDITOR_LOGOS, EDITOR_MUSIC, EDITOR_PRIVACY } from "@/studio/edit/credit";
import { Presence } from "@/components/ui/presence";
import { CHAIR_NOTE, EQUIPMENT, EQUIPMENT_DISCLAIMER } from "@/studio/workstation/brands";
import { WATCH_TRIBUTE_CREDIT } from "@/studio/products/credit";
import { ARMS_CREDIT } from "@/studio/products/arms";
import { creditOf, GALLERY_DISCLAIMER, GALLERY_NAME, GALLERY_RESPECT, HISTORICAL, MAKER, makerDeclaration } from "@/studio/gallery/works";

export function PrivacyNote() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closer.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const back = opener.current;
    return () => {
      window.removeEventListener("keydown", onKey);
      back?.focus();
    };
  }, [open]);
  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 text-xs text-white/55 underline decoration-white/25 underline-offset-4 hover:text-white/85 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        Privacy and credits
      </button>
      <Presence>
      {open && (
        <div className="dialog-backdrop fixed inset-0 z-50 grid place-items-center bg-black/65 p-4 backdrop-blur-sm sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          {/* the dialog keeps its shape: a header and a footer that stay, and a body that scrolls when the text is longer than the window */}
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="privacy-title"
            className="dialog-panel flex max-h-[min(86vh,720px)] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-neutral-900 text-sm leading-relaxed text-white/80 shadow-2xl"
          >
            <div className="shrink-0 border-b border-white/10 px-6 py-4">
              <h2 id="privacy-title" className="text-lg font-medium text-white">Privacy and credits</h2>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4" tabIndex={0} aria-label="Privacy and credits, scrollable">
              <h3 className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#ffd7a1]/80">Your pictures and setups</h3>
              <p className="mt-2">
                Everything you make here stays on this device. Pictures, models, setups and your Journal are kept in this browser only. A share link
                carries your setup and nothing else, never a picture or a model. Nothing is uploaded, and there are no accounts or analytics.
              </p>

              <h3 className="mt-5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#ffd7a1]/80">Real equipment, used with discretion</h3>
              <p className="mt-2">To make the studio feel real, some of what stands in it is modelled on real products:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {EQUIPMENT.map((e) => (
                  <li key={e.brand}>
                    <span className="text-white">{e.brand}</span>: {e.what}.
                  </li>
                ))}
                <li>{CHAIR_NOTE}</li>
              </ul>
              <p className="mt-3">{EQUIPMENT_DISCLAIMER}</p>

              <h3 className="mt-5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#ffd7a1]/80">The watch</h3>
              <p className="mt-2">
                {WATCH_TRIBUTE_CREDIT} The dial carries the maker&apos;s name and mark and the Ghana coat of arms, as the real watch does, drawn by hand from product photographs. The coat of arms is the national emblem: it is shown whole, upright and in proportion, with its motto, only on the watch&apos;s dial, and with respect. The rest of the watch is a design of its own.
              </p>
              <p className="mt-2">{ARMS_CREDIT}</p>

              {(HISTORICAL.length > 0 || MAKER) && (
                <section aria-labelledby="privacy-gallery">
                  <h3 id="privacy-gallery" className="mt-5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#ffd7a1]/80">{GALLERY_NAME.name}: the pictures on the wall</h3>
                  <p className="mt-2">{GALLERY_NAME.meaning}</p>
                  {HISTORICAL.length > 0 && (
                  <>
                  <p className="mt-2">Framed on the studio&apos;s front wall are {HISTORICAL.length} historical photographs:</p>
                  <ul className="mt-2 list-disc space-y-2 pl-5">
                    {HISTORICAL.map((w) => (
                      <li key={w.id}>
                        <span className="text-white">{creditOf(w)}</span> {w.creditLine !== w.holder ? `${w.creditLine}. ` : ""}Licence as the holder states it: {w.licence}.{" "}
                        <a href={w.page} target="_blank" rel="noreferrer noopener" className="text-[#ffd7a1] underline decoration-[#ffd7a1]/40 underline-offset-4 hover:decoration-[#ffd7a1] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                          The holder&apos;s page
                        </a>
                        .
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3">{GALLERY_DISCLAIMER}</p>
                  <p className="mt-2">{GALLERY_RESPECT}</p>
                  </>
                  )}
                  {MAKER && <p className="mt-3">{makerDeclaration(MAKER)}</p>}
                </section>
              )}

              <h3 className="mt-5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#ffd7a1]/80">The photographer</h3>
              <p className="mt-2">{PHOTOGRAPHER_CREDIT}</p>

              <h3 className="mt-5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#ffd7a1]/80">Video</h3>
              <p className="mt-2">Videos are made on this computer and never uploaded. {VIDEO_SOFTWARE_CREDIT}</p>
              <p className="mt-2">{EDITOR_PRIVACY}</p>
              <p className="mt-2">{EDITOR_MUSIC}</p>
              <p className="mt-2">{EDITOR_LOGOS}</p>
              <p className="mt-2">{EDITOR_FONTS}</p>

              <h3 className="mt-5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#ffd7a1]/80">Everything else</h3>
              <p className="mt-2">
                The bottle&apos;s name is made up. The Ghana flag and the US flag on the wall are drawn in their correct colours and proportions and are shown with respect.
              </p>
            </div>

            <div className="flex shrink-0 justify-end border-t border-white/10 px-6 py-3">
              <button ref={closer} type="button" onClick={() => setOpen(false)} className="rounded-full border border-white/30 px-4 py-1.5 text-sm text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      </Presence>
    </>
  );
}
