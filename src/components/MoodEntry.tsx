"use client";

/**
 * The entry screen (PRD-001 R13, RULES 9): the user picks Noir or Daylight once, before any room
 * is loaded. Plain HTML and CSS: no 3D, and no pictures, so nothing of either room is fetched here.
 */
import { useEffect, useRef } from "react";
import { STUDIO_SIGN } from "@/studio/identity";
import { MOODS, MOOD_SPECS, type Mood } from "@/studio/mood";
import { PrivacyNote } from "./PrivacyNote";

/** A small drawn sketch of each room: the cyc, the windows down the left, a softbox. No image files. */
function Sketch({ mood }: { mood: Mood }) {
  const day = mood === "daylight";
  return (
    <div
      aria-hidden="true"
      className="relative h-40 w-full overflow-hidden rounded-xl"
      style={{ background: day ? "linear-gradient(180deg,#e9e6df 0%,#d9d6cf 58%,#a9a8a4 58%,#8f8e8b 100%)" : "linear-gradient(180deg,#17171a 0%,#101012 58%,#0b0b0c 58%,#050506 100%)" }}
    >
      {/* windows */}
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="absolute top-5 h-16 w-7 rounded-[2px]"
          style={{
            left: 14 + i * 36,
            transform: "skewY(-8deg)",
            background: day ? "linear-gradient(180deg,#cfe1f7,#f6f6ef)" : "linear-gradient(180deg,#0f1626,#1a2238)",
            boxShadow: day ? "0 0 24px 6px rgba(207,225,247,0.55)" : "none",
            outline: `1px solid ${day ? "#3a3d42" : "#000"}`,
          }}
        />
      ))}
      {/* the cyc */}
      <span className="absolute bottom-[42%] right-8 h-24 w-36 rounded-t-md" style={{ background: day ? "#f3f1ec" : "#2c2c31" }} />
      {/* pool of light on the set */}
      <span
        className="absolute bottom-3 right-10 h-10 w-32 rounded-[50%]"
        style={{ background: day ? "radial-gradient(closest-side,rgba(255,255,255,0.75),rgba(255,255,255,0))" : "radial-gradient(closest-side,rgba(255,214,160,0.5),rgba(255,214,160,0))" }}
      />
      {/* a softbox on a stand */}
      <span className="absolute bottom-10 right-[11.5rem] h-12 w-px" style={{ background: day ? "#4b4d52" : "#77797e" }} />
      <span className="absolute bottom-[5.2rem] right-[10.4rem] h-7 w-9 rounded-[2px]" style={{ background: day ? "#fafafa" : "#f4e6cf", boxShadow: day ? "none" : "0 0 18px 4px rgba(255,214,160,0.45)", outline: "2px solid #111" }} />
      {/* the product */}
      <span className="absolute bottom-6 right-[5.6rem] h-9 w-4 rounded-t-[5px]" style={{ background: "#9b3f12" }} />
    </div>
  );
}

export function MoodEntry({
  current, changing, loading, fixed, error, shared = null, onChoose, onRetry,
}: {
  /** The mood of the setup on this device, to mark as current when changing. */
  current: Mood;
  /** True when the user came here from "Change mood". */
  changing: boolean;
  /** The mood being loaded, once chosen. */
  loading: Mood | null;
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
  return (
    <main className="grid min-h-screen place-items-center bg-neutral-950 p-8 text-white">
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
            const busy = loading === m;
            return (
              <button
                key={m}
                ref={i === (shared ? MOODS.indexOf(shared) : changing ? MOODS.indexOf(current) : 0) ? first : undefined}
                type="button"
                disabled={loading !== null || (fixed !== null && fixed !== m)}
                onClick={() => onChoose(m)}
                aria-describedby={`mood-${m}-detail`}
                className={`group rounded-2xl border p-4 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:cursor-default ${
                  busy ? "border-white/70 bg-white/10" : "border-white/12 bg-white/[0.04] hover:border-white/40 hover:bg-white/[0.08] disabled:opacity-40"
                }`}
              >
                <Sketch mood={m} />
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
                <span className="mt-4 block text-xs font-medium text-white/80" aria-live="polite">
                  {busy ? `Loading the ${spec.label} room…` : `Enter in ${spec.label}`}
                </span>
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
