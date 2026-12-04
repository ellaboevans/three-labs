"use client";

/**
 * The entry screen (PRD-001 R13, RULES 9): the user picks Noir or Daylight once, before any room
 * is loaded. No 3D here, so nothing of either room is built. **Pictures (owner, 2026-12-03):** four small WebP frames
 * taken from the studio itself (`public/studio/lobby`, ASSETS.md): a card preview of each room, and a backdrop that
 * crossfades to the room the pointer or focus is on. The backdrop is a crop of the right-hand side of the room, clear of
 * the Ghana flag: text is never put over the flag (RULES 5). The card previews show the whole frame, and nothing is
 * drawn over them.
 */
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { STUDIO_SIGN } from "@/studio/identity";
import { MOODS, MOOD_SPECS, type Mood } from "@/studio/mood";
import { PrivacyNote } from "./PrivacyNote";

/** The studio's own frames, how they were made recorded in ASSETS.md. Fixed sizes, so nothing shifts as they load. */
const LOBBY: Record<Mood, { card: string; backdrop: string; alt: string }> = {
  noir: { card: "/studio/lobby/card-noir.webp", backdrop: "/studio/lobby/backdrop-noir.webp", alt: "The studio in the Noir mood: a dark room, a bottle on a turntable in a pool of warm light, softboxes and stands." },
  daylight: { card: "/studio/lobby/card-daylight.webp", backdrop: "/studio/lobby/backdrop-daylight.webp", alt: "The studio in the Daylight mood: the same room, with daylight through tall windows on the left." },
};

export function MoodEntry({
  current, changing, fixed, error, shared = null, onChoose, onRetry,
}: {
  /** The mood of the setup on this device, to mark as current when changing. */
  current: Mood;
  /** True when the user came here from "Change mood". */
  changing: boolean;
  /** The session's mood once it is fixed. If its room failed to load, only that mood can be tried again. */
  fixed: Mood | null;
  error: string | null;
  /** A shared link is being opened: the mood it was made in. */
  shared?: Mood | null;
  onChoose: (mood: Mood) => void;
  onRetry: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  // the room the backdrop shows: the one in front of the pointer or focus, starting with the one the buttons start on
  const [look, setLook] = useState<Mood>(() => shared ?? (changing ? current : (MOODS[0] as Mood)));
  return (
    <main className="relative isolate grid min-h-screen place-items-center overflow-hidden bg-neutral-950 p-8 text-white">
      {/* the backdrop: the room beside the cards, dimmed, fading into the page on its left; it follows the mood in front of the pointer or focus */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-y-0 right-0 w-[min(75vw,900px)] [mask-image:linear-gradient(to_right,transparent,black_55%)]">
          {MOODS.map((m) => (
            <Image
              key={m}
              src={LOBBY[m].backdrop}
              alt=""
              width={800}
              height={900}
              unoptimized
              priority={m === MOODS[0]}
              className={`absolute inset-0 h-full w-full object-cover object-left transition-opacity duration-700 motion-reduce:transition-none ${look === m ? "opacity-100" : "opacity-0"}`}
            />
          ))}
        </div>
        <div className="absolute inset-0 bg-neutral-950/35" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_40%,transparent,rgba(10,10,10,0.7))]" />
      </div>
      <div className="w-full max-w-[860px]">
        <p className="text-[11px] uppercase tracking-[0.32em] text-[#ffd7a1]/80">{STUDIO_SIGN}</p>
        <h1 className="mt-3 text-3xl font-medium tracking-tight">{shared ? "Open a shared setup" : changing ? "Change the mood" : "Choose your studio"}</h1>
        <p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-white/55">
          {shared
            ? `Someone shared a studio setup made in the ${MOOD_SPECS[shared].label} room. Pick the room to open it in: in ${MOOD_SPECS[shared].label} it looks as it was made. Opening it replaces your setup on this device; Undo puts yours back.`
            : changing
              ? "Pick the room to carry on in. Your lights, camera and product are kept."
              : "The same room in two moods. You choose once, here; the room is then loaded in that mood only."}
        </p>

        <div className="mt-8 grid grid-cols-2 gap-5" role="group" aria-label="Mood">
          {MOODS.map((m, i) => {
            const spec = MOOD_SPECS[m];
            return (
              <button
                key={m}
                ref={i === (shared ? MOODS.indexOf(shared) : changing ? MOODS.indexOf(current) : 0) ? first : undefined}
                type="button"
                disabled={fixed !== null && fixed !== m}
                onClick={() => onChoose(m)}
                onPointerEnter={() => setLook(m)}
                onFocus={() => setLook(m)}
                aria-describedby={`mood-${m}-detail`}
                className="group rounded-2xl border border-white/12 bg-neutral-950/55 p-4 text-left backdrop-blur-md transition hover:border-white/40 hover:bg-neutral-950/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:cursor-default disabled:opacity-40"
              >
                <span className="relative block aspect-video w-full overflow-hidden rounded-xl bg-neutral-900">
                  <Image src={LOBBY[m].card} alt={LOBBY[m].alt} width={800} height={450} unoptimized className="h-full w-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.03] motion-reduce:transition-none" />
                </span>
                <span className="mt-4 flex items-baseline justify-between gap-3">
                  <span className="text-xl font-medium">{spec.label}</span>
                  {shared === m ? (
                    <span className="rounded-full border border-[#ffd7a1]/50 px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#ffd7a1]/90">Shared in this room</span>
                  ) : (
                    changing && m === current && <span className="rounded-full border border-white/25 px-2 py-0.5 text-[10px] uppercase tracking-wider text-white/70">Current</span>
                  )}
                </span>
                <span className="mt-1 block text-sm text-white/75">{spec.blurb}</span>
                <span id={`mood-${m}-detail`} className="mt-2 block text-xs leading-relaxed text-white/45">
                  {spec.detail}
                </span>
                {/* once chosen, the loading screen takes over (StudioBoot) */}
                <span className="mt-4 block text-xs font-medium text-white/80">Enter in {spec.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div role="alert" className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">
            <span>{error}</span>
            <button type="button" onClick={onRetry} className="shrink-0 rounded-full border border-amber-200/40 px-3 py-1 text-xs hover:bg-amber-200/10">
              Try again
            </button>
          </div>
        )}

        <p className="mt-6 text-xs leading-relaxed text-white/35">
          Your choice is remembered on this device. To change it later, use “Change mood…” in the controls: you come back here and the
          room reloads, with your setup kept. Nothing leaves this device.
        </p>
        <PrivacyNote />
      </div>
    </main>
  );
}
