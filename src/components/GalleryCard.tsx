"use client";

/**
 * The card for one framed picture (PRD-006 step 4, ADR-013): opened by clicking the picture on
 * the wall or choosing it in the Walk card's list. It shows the picture and says what it shows for
 * people who cannot see it. For a historical photograph it gives the full credit: who made it, who
 * holds the print, the licence as the holder states it and where that was read, and a link to the
 * holder's own page. For the maker's portrait it gives the maker's own words about themselves, and
 * says plainly that the picture is a present-day photograph toned to sit with the old prints.
 *
 * Plain HTML, the same shape as "Privacy and credits": a header and a footer that stay and a body
 * that scrolls. Focus goes in when it opens and back to where it was when it closes; Escape or a
 * click outside closes it; it comes and goes with the app's dialog motion (`ui/presence.tsx`: the scene
 * wraps it in `Presence`, and focus goes back as soon as it starts to close). Every word about the
 * work comes from `gallery/works.ts`.
 */
import { useEffect, useRef } from "react";
import { usePresenceClosing } from "@/components/ui/presence";
import { GALLERY, galleryUrl } from "@/studio/gallery/works";

const row = "grid grid-cols-[7.5rem_1fr] gap-x-3 py-1";
const term = "text-[11px] uppercase tracking-[0.14em] text-white/45";

export function GalleryCard({ id, onClose }: { id: string | null; onClose: () => void }) {
  const work = GALLERY.find((w) => w.id === id) ?? null;
  const closer = useRef<HTMLButtonElement>(null);
  const closing = usePresenceClosing();
  useEffect(() => {
    if (!work || closing) return;
    const before = document.activeElement as HTMLElement | null;
    closer.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    // capture: this dialog is on top, so it takes Escape before the dock's card does
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before?.isConnected) before.focus();
    };
  }, [work, onClose, closing]);
  if (!work) return null;
  return (
    <div className="dialog-backdrop fixed inset-0 z-50 grid place-items-center bg-black/65 p-4 backdrop-blur-sm sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gallery-card-title"
        className="dialog-panel flex max-h-[min(90vh,760px)] w-full max-w-[720px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-neutral-900 text-sm leading-relaxed text-white/80 shadow-2xl"
      >
        <div className="shrink-0 border-b border-white/10 px-6 py-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#ffd7a1]/80">{work.name}</p>
          <h2 id="gallery-card-title" className="mt-1 text-lg font-medium text-white">
            {work.title}, {work.year}
          </h2>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4" tabIndex={0} aria-label={`${work.title}: picture and credit, scrollable`}>
          <div className="grid gap-5 sm:grid-cols-[minmax(0,15rem)_1fr]">
            <div>
              {/* the same file the frame on the wall shows, from this site; nothing is fetched from anywhere else */}
              <div
                role="img"
                aria-label={work.alt}
                className="w-full rounded-md border border-white/10 bg-neutral-950 bg-contain bg-center bg-no-repeat"
                style={{ backgroundImage: `url(${galleryUrl(work)})`, aspectRatio: `${work.file.w} / ${work.file.h}` }}
              />
              <p className="mt-2 text-xs text-white/55">{work.alt}</p>
            </div>
            {work.kind === "historical" ? (
            <dl>
              <div className={row}>
                <dt className={term}>Photographer</dt>
                <dd>
                  <span className="text-white">{work.name}</span>
                  {work.photographerNote ? <span className="text-white/60"> ({work.photographerNote})</span> : null}
                </dd>
              </div>
              <div className={row}>
                <dt className={term}>Made</dt>
                <dd>
                  {work.year}. {work.medium}.
                </dd>
              </div>
              <div className={row}>
                <dt className={term}>Held by</dt>
                <dd>
                  {work.holder}, {work.accession}.{work.creditLine !== work.holder ? ` ${work.creditLine}.` : ""}
                </dd>
              </div>
              <div className={row}>
                <dt className={term}>Licence</dt>
                <dd>
                  <span className="text-white">{work.licence}.</span> <span className="text-white/60">Read on {work.read}: {work.licenceSource}.</span>
                </dd>
              </div>
              <div className={row}>
                <dt className={term}>Source</dt>
                <dd>
                  <a href={work.page} target="_blank" rel="noreferrer noopener" className="break-all text-[#ffd7a1] underline decoration-[#ffd7a1]/40 underline-offset-4 hover:decoration-[#ffd7a1] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                    {work.page.replace(/^https:\/\//, "")}
                  </a>
                  <span className="text-white/60"> (opens the holder&apos;s own page in a new tab)</span>
                </dd>
              </div>
              <div className={row}>
                <dt className={term}>Shown here</dt>
                <dd className="text-white/60">
                  A reproduction, scaled down from the holder&apos;s file with nothing cropped or retouched, and hung larger than the print itself. Unofficial: the studio is not connected to
                  the holder.
                </dd>
              </div>
            </dl>
            ) : (
            <div>
              <p className="text-white">{work.role}</p>
              <dl className="mt-2">
                {work.about.map((a) => (
                  <div key={a.label} className={row}>
                    <dt className={term}>{a.label}</dt>
                    <dd>{a.text}</dd>
                  </div>
                ))}
              </dl>
              <blockquote className="mt-3 border-l-2 border-[#ffd7a1]/50 pl-3 italic text-white/85">“{work.quote}”</blockquote>
              <dl className="mt-3 border-t border-white/10 pt-2">
                <div className={row}>
                  <dt className={term}>Shown here</dt>
                  <dd className="text-white/60">{work.treatment}</dd>
                </div>
                <div className={row}>
                  <dt className={term}>Picture</dt>
                  <dd className="text-white/60">{work.rights}</dd>
                </div>
              </dl>
            </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 justify-end border-t border-white/10 px-6 py-3">
          <button ref={closer} type="button" onClick={onClose} className="rounded-full border border-white/30 px-4 py-1.5 text-sm text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
