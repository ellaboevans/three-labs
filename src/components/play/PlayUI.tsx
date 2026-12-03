"use client";

/**
 * The game layer's interface (PRD-003, PHASES "Phase 6"): the brief card in the panel, the brief
 * picker, the review after a capture, and the Studio Journal. Plain HTML; nothing in the canvas.
 *
 * Accessibility (PRD-003 R7): every score is a number and words as well as stars or a bar, never
 * colour alone; every control is a button reachable from the keyboard; dialogs take focus when they
 * open, close on Escape and give focus back.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePresenceClosing } from "@/components/ui/presence";
import { CheckIcon, StarIcon, XIcon } from "@/components/ui/icons";
import type { MetricResult, Review } from "@/studio/play/analyse";
import type { Brief } from "@/studio/play/briefs";
import type { BriefRecord, Progress } from "@/studio/play/progress";
import { finished, type TutorialState } from "@/studio/play/tutorial";
import { exportName, type JournalEntry } from "@/studio/play/journal";
import { RENDER_LABEL, renderCaption } from "@/studio/render/rules";

const pill = "rounded-lg px-2.5 py-1.5 text-xs transition border border-white/10 text-white/75 hover:bg-white/10 disabled:opacity-40";
const primary = "rounded-lg px-3 py-1.5 text-xs font-medium transition bg-white text-black hover:bg-white/90";

/** Five stars, the earned ones filled, for the eye; "4 of 5 stars" for everyone. */
export function Stars({ n, size = 13, className = "" }: { n: number; size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center align-[-2px] ${className}`} role="img" aria-label={`${n} of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <StarIcon key={i} size={size} weight="fill" aria-hidden="true" className={i < n ? "text-amber-200" : "text-white/25"} />
      ))}
    </span>
  );
}

/** A score bar with its number beside it. */
function Bar({ score }: { score: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="relative h-1.5 w-24 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
        <span className="absolute inset-y-0 left-0 rounded-full bg-white/70" style={{ width: `${score}%` }} />
      </span>
      <span className="font-mono text-[11px] tabular-nums text-white/85">{score}/100</span>
    </span>
  );
}

/**
 * A modal panel: focus goes in, Escape closes, focus comes back. It comes and goes with the app's
 * dialog motion (`ui/presence.tsx`): show it inside `Presence`. While it is closing it stands down,
 * and focus goes back at once rather than when the animation ends.
 */
export function Dialog({ title, onClose, children, wide = false, full = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; /** Nearly the whole window (the video editor). */ full?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const closing = usePresenceClosing();
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (closing) return;
    const before = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>("[data-autofocus]");
    if (first) first.focus();
    else box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (before?.isConnected) before.focus?.();
    };
  }, [closing]);
  const id = `dialog-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className={`dialog-backdrop absolute inset-0 z-20 grid place-items-center ${full ? "bg-black/90 p-3" : "bg-black/55 p-6 backdrop-blur-sm"}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={`dialog-panel flex max-h-full w-full ${full ? "h-full max-w-[1600px]" : wide ? "max-w-5xl" : "max-w-3xl"} flex-col overflow-hidden rounded-2xl border border-white/15 bg-neutral-950/95 text-white shadow-2xl outline-none`}
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3">
          <h2 id={id} className="text-sm font-medium">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="grid h-7 w-7 place-items-center rounded-md text-white/60 hover:bg-white/10 hover:text-white" aria-label="Close">
            <XIcon size={16} aria-hidden="true" />
          </button>
        </div>
        <div className={full ? "min-h-0 flex-1 overflow-hidden p-4" : "overflow-y-auto p-5"}>{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* In the panel                                                        */
/* ------------------------------------------------------------------ */

const PRODUCT_NAMES: Record<string, string> = { bottle: "Bottle", watch: "Watch", ring: "Jewellery", any: "Any product" };

export function PlayCard({
  brief, tutorial, record, onOpenBriefs, onOpenJournal, onLeave,
}: {
  brief: Brief | null;
  tutorial: TutorialState | null;
  record: BriefRecord | null;
  onOpenBriefs: () => void;
  onOpenJournal: () => void;
  onLeave: () => void;
}) {
  if (!brief) {
    return (
      <section className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3" aria-label="Play">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Sandbox</h2>
          <div className="flex gap-1">
            <button type="button" onClick={onOpenBriefs} className={pill}>
              Briefs…
            </button>
            <button type="button" onClick={onOpenJournal} className={pill}>
              Journal…
            </button>
          </div>
        </div>
        <p className="text-[11px] leading-snug text-white/45">Everything is open and nothing is scored. Briefs are optional: a client asks, you shoot, and the studio explains what worked.</p>
      </section>
    );
  }
  const steps = brief.steps;
  return (
    <section className="space-y-2 rounded-xl border border-amber-200/25 bg-amber-200/[0.04] p-3" aria-label="Brief">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-[0.18em] text-amber-100/60">{brief.kind === "tutorial" ? "Tutorial" : "Brief"} · {PRODUCT_NAMES[brief.product]}</p>
          <h2 className="text-sm font-medium">{brief.title}</h2>
          <p className="text-[11px] text-white/45">{brief.client}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={onOpenJournal} className={pill}>
            Journal…
          </button>
          <button type="button" onClick={onLeave} className={pill} title="Back to the sandbox. Your setup stays as it is.">
            Leave
          </button>
        </div>
      </div>
      <p className="text-[12px] leading-snug text-white/80">“{brief.ask}”</p>
      {tutorial && steps.length > 0 && (
        <ol className="space-y-1 text-[11px] leading-snug" aria-label="Tutorial steps">
          {steps.map((s, i) => {
            const done = tutorial.done.includes(s.when);
            return (
              <li key={s.when} className={`flex gap-2 ${done ? "text-white/45" : "text-white/85"}`}>
                <span aria-hidden="true" className="grid w-4 shrink-0 place-items-center">{done ? <CheckIcon size={13} weight="bold" /> : i + 1}</span>
                <span>
                  {s.text}
                  <span className="sr-only">{done ? " Done." : " Not done yet."}</span>
                </span>
              </li>
            );
          })}
          {finished(tutorial, steps.map((s) => s.when)) && <li className="pt-1 text-amber-100/90">Tutorial complete. Try a brief next, or keep playing in the sandbox.</li>}
        </ol>
      )}
      {brief.hints.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-[11px] leading-snug text-white/50">
          {brief.hints.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-white/50">
        {record ? (
          <>
            Best so far: <Stars n={record.stars} /> {record.best}/100, {record.attempts} {record.attempts === 1 ? "try" : "tries"}.
          </>
        ) : (
          "Capture in Camera view to get a review. No time limit; try as often as you like."
        )}
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Brief picker                                                        */
/* ------------------------------------------------------------------ */

export function BriefPicker({ briefs, progress, onStart, onClose }: { briefs: Brief[]; progress: Progress; onStart: (b: Brief) => void; onClose: () => void }) {
  return (
    <Dialog title="Briefs" onClose={onClose}>
      <p className="mb-4 text-[12px] leading-snug text-white/55">
        Optional: start any of them, in any order, and leave whenever you like. Starting one only puts its product on the turntable; your lights, camera and backdrop stay as they are, and Undo takes it back. The sandbox never changes.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {briefs.map((b, i) => {
          const rec = progress.briefs[b.id];
          return (
            <li key={b.id} className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <p className="text-[10px] uppercase tracking-[0.18em] text-white/40">
                {b.kind === "tutorial" ? "Tutorial" : "Brief"} · {PRODUCT_NAMES[b.product]}
              </p>
              <h3 className="text-sm font-medium">{b.title}</h3>
              <p className="text-[11px] text-white/45">{b.client}</p>
              <p className="flex-1 text-[12px] leading-snug text-white/75">“{b.ask}”</p>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-white/50">
                  {rec ? (
                    <>
                      Best <Stars n={rec.stars} /> {rec.best}/100
                    </>
                  ) : b.kind === "tutorial" && progress.tutorialDone ? (
                    <span className="inline-flex items-center gap-1">
                      Done <CheckIcon size={12} weight="bold" aria-hidden="true" />
                    </span>
                  ) : (
                    "Not tried yet"
                  )}
                </span>
                <button type="button" onClick={() => onStart(b)} className={primary} data-autofocus={i === 0 ? true : undefined}>
                  Start
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Review                                                              */
/* ------------------------------------------------------------------ */

function MetricRow({ m }: { m: MetricResult }) {
  return (
    <li className="space-y-1 border-t border-white/10 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[12px] font-medium">{m.label}</h4>
        <Bar score={m.score} />
      </div>
      <ul className="space-y-0.5 text-[12px] leading-snug text-white/75">
        {m.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {m.tip && (
        <p className="text-[12px] leading-snug text-amber-100/85">
          <span className="font-medium">Try: </span>
          {m.tip}
        </p>
      )}
    </li>
  );
}

export function ReviewDialog({
  brief, review, imageUrl, tutorialDone, saved, onSave, onDownload, onClose,
}: {
  brief: Brief;
  review: Review;
  imageUrl: string;
  tutorialDone: boolean;
  saved: "no" | "saving" | "yes" | string;
  onSave: () => void;
  onDownload: () => void;
  onClose: () => void;
}) {
  const scored = review.metrics.filter((m) => m.weight > 0);
  return (
    <Dialog title={`Review: ${brief.title}`} onClose={onClose} wide>
      <div className="grid gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL of the capture, not a remote image */}
          <img src={imageUrl} alt={`Your capture for the brief ${brief.title}`} className="w-full rounded-lg border border-white/10" />
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={onClose} className={primary} data-autofocus>
              Try again
            </button>
            <button type="button" onClick={onSave} disabled={saved === "saving" || saved === "yes"} className={pill}>
              {saved === "yes" ? (
                <span className="inline-flex items-center gap-1.5">
                  In the Journal <CheckIcon size={13} weight="bold" aria-hidden="true" />
                </span>
              ) : saved === "saving" ? (
                "Saving…"
              ) : (
                "Save to Journal"
              )}
            </button>
            <button type="button" onClick={onDownload} className={pill}>
              Download PNG
            </button>
          </div>
          {saved !== "no" && saved !== "saving" && saved !== "yes" && (
            <p role="alert" className="text-[11px] text-amber-100/85">
              {saved}
            </p>
          )}
          <p className="text-[11px] leading-snug text-white/40">Try again keeps everything as it is: adjust and capture once more. Nothing is lost and nothing is locked.</p>
        </div>
        <div className="space-y-3">
          {tutorialDone && <p className="rounded-lg border border-amber-200/30 bg-amber-200/10 p-2 text-[12px] text-amber-50">Tutorial complete: you have used every control a shoot needs.</p>}
          <div>
            <p className="flex items-baseline gap-3">
              <Stars n={review.stars} size={20} />
              <span className="text-2xl font-medium tabular-nums">{review.overall}</span>
              <span className="text-[12px] text-white/50">of 100</span>
            </p>
            <p className="mt-1 text-[12px] leading-snug text-white/80" aria-live="polite">
              {review.summary}
            </p>
          </div>
          <ul className="space-y-3">
            {scored.map((m) => (
              <MetricRow key={m.key} m={m} />
            ))}
          </ul>
          <p className="border-t border-white/10 pt-3 text-[11px] leading-snug text-white/40">
            The score is worked out from the picture itself: the same setup gives the same score. Weights for this brief:{" "}
            {scored.map((m) => `${m.label} ${m.weight}`).join(", ")}.
          </p>
        </div>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Journal                                                             */
/* ------------------------------------------------------------------ */

/** A Journal preview. The object URL lives exactly as long as the image element shows it. */
function Thumb({ blob, alt }: { blob: Blob; alt: string }) {
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const el = img.current;
    if (!el) return;
    const u = URL.createObjectURL(blob);
    el.src = u;
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  // eslint-disable-next-line @next/next/no-img-element -- a local object URL from this device's Journal
  return <img ref={img} alt={alt} className="aspect-[4/5] w-full rounded-md bg-black/40 object-contain" />;
}

export function JournalDialog({
  entries, skipped, loading, onExport, onUse, onDelete, onClose,
}: {
  entries: JournalEntry[];
  skipped: number;
  loading: boolean;
  onExport: (e: JournalEntry) => void;
  onUse: (e: JournalEntry) => void;
  onDelete: (e: JournalEntry) => void;
  onClose: () => void;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <Dialog title="Studio Journal" onClose={onClose} wide>
      <p className="mb-4 text-[12px] leading-snug text-white/55">
        Shots you kept, stored in this browser on this device only. Export a shot as a PNG, or use its exact setup again (one undo step).
      </p>
      {loading ? (
        <p className="text-[12px] text-white/50">Opening the Journal…</p>
      ) : entries.length === 0 ? (
        <p className="text-[12px] text-white/50">Nothing here yet. In Camera view, “Save to Journal” keeps a sandbox shot; after a brief’s review, “Save to Journal” keeps the shot with its score.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {entries.map((e, i) => {
            const when = new Date(e.savedAt);
            const date = Number.isNaN(when.getTime()) ? e.savedAt : when.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
            return (
              <li key={e.id} className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-2">
                <Thumb blob={e.thumb} alt={e.render ? renderCaption(e.render) : e.score ? `Shot for ${e.score.briefTitle}, ${e.score.stars} of 5 stars` : "Sandbox shot"} />
                {/* a Render is labelled as one, and is never scored */}
                <p className="text-[11px] text-white/75" title={e.render ? renderCaption(e.render) : undefined}>{e.render ? RENDER_LABEL : e.score ? e.score.briefTitle : "Sandbox"}</p>
                {e.render ? <p className="text-[11px] text-white/50">{renderCaption(e.render).slice(RENDER_LABEL.length + 3)} · not scored</p> : null}
                <p className="text-[11px] text-white/50">
                  {e.score ? (
                    <>
                      <Stars n={e.score.stars} /> {e.score.overall}/100 ·{" "}
                    </>
                  ) : null}
                  {date}
                </p>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  <button type="button" onClick={() => onExport(e)} className={pill} title={exportName(e)} data-autofocus={i === 0 ? true : undefined}>
                    Export PNG
                  </button>
                  <button type="button" onClick={() => onUse(e)} className={pill}>
                    Use setup
                  </button>
                  {confirm === e.id ? (
                    <>
                      <button type="button" onClick={() => onDelete(e)} className={`${pill} border-red-300/40 text-red-100`}>
                        Delete it
                      </button>
                      <button type="button" onClick={() => setConfirm(null)} className={pill}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirm(e.id)} className={pill} aria-label="Delete this shot">
                      Delete…
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {skipped > 0 && <p className="mt-3 text-[11px] text-amber-100/80">{skipped} stored {skipped === 1 ? "shot was" : "shots were"} damaged and left out.</p>}
    </Dialog>
  );
}
