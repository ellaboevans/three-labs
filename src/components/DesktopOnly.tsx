"use client";

/**
 * What a phone or tablet sees at `/studio` (RULES 1: desktop only; README 1a "Front door"): a drawing of the
 * studio on a monitor, a line saying it needs a computer, and two ways on: copy the link to open it there, or
 * go back to the home page. Nothing of the studio is loaded behind it.
 *
 * The drawing is code (no picture file, nothing fetched), in the manner of the landing page's line drawings:
 * hairlines and one brass accent, the logo's viewfinder corners round the Bottle on its turntable.
 *
 * `pending` is the moment before the page's script has asked the device what it is: the screen is in the page
 * already and CSS alone decides whether it shows (`touch-only`), so a phone never sees the loading screen
 * first and a computer never sees this.
 */
import Link from "next/link";
import { useState } from "react";
import { Logo } from "@/components/landing/Logo";
import { Button } from "@/components/ui/button";
import { ArrowLeftIcon, CheckIcon, CopyIcon } from "@/components/ui/icons";

const BRASS = "#d9be75";

/** A monitor showing the set (softbox, bottle, turntable, viewfinder corners), with a phone set aside, struck through. */
function Drawing() {
  return (
    <svg aria-hidden viewBox="0 0 340 236" fill="none" className="w-full max-w-[21rem]">
      <defs>
        <linearGradient id="do-screen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1c1a19" />
          <stop offset="1" stopColor="#0d0c0c" />
        </linearGradient>
        <linearGradient id="do-beam" x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0" stopColor={BRASS} stopOpacity="0.34" />
          <stop offset="1" stopColor={BRASS} stopOpacity="0" />
        </linearGradient>
        <radialGradient id="do-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={BRASS} stopOpacity="0.16" />
          <stop offset="1" stopColor={BRASS} stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="170" cy="110" rx="168" ry="110" fill="url(#do-glow)" />

      {/* the monitor on its stand */}
      <path d="M146 176h28l4 28h-36z" fill="#151413" stroke="rgba(255,255,255,0.16)" />
      <rect x="112" y="204" width="96" height="7" rx="3.5" fill="#1a1918" stroke="rgba(255,255,255,0.2)" />
      <rect x="30" y="16" width="260" height="162" rx="12" fill="#121110" stroke="rgba(255,255,255,0.26)" />
      <rect x="40" y="26" width="240" height="142" rx="5" fill="url(#do-screen)" />

      {/* on the screen: the softbox and its light, the bottle on the turntable */}
      <polygon points="92,70 176,104 176,146 108,112" fill="url(#do-beam)" />
      <line x1="84" y1="96" x2="84" y2="150" stroke="rgba(255,255,255,0.3)" />
      <path d="M72 150h24" stroke="rgba(255,255,255,0.3)" />
      <g transform="translate(86 80) rotate(24)">
        <rect x="-9" y="-19" width="18" height="38" rx="2" fill="#f1e7d2" stroke="#0b0a0a" strokeWidth="2" />
      </g>
      <ellipse cx="190" cy="146" rx="44" ry="7" fill="#070606" stroke="rgba(255,255,255,0.14)" />
      <rect x="183" y="78" width="14" height="9" rx="2" fill={BRASS} />
      <path d="M185 87h10v8c7 3 11 8 11 15v30a4 4 0 0 1-4 4h-24a4 4 0 0 1-4-4v-30c0-7 4-12 11-15z" fill="#9b3f12" />
      <rect x="175.5" y="113" width="29" height="17" rx="1" fill="#efe8d8" />
      <path d="M181 121.5h18" stroke="#5a4a2a" strokeWidth="1.5" />

      {/* the viewfinder's corners, as in the logo */}
      <path d="M52 52V38h14M254 38h14v14M268 142v14h-14M66 156H52v-14" stroke={BRASS} strokeWidth="2.5" strokeLinecap="square" />

      {/* a phone, set aside */}
      <g opacity="0.9">
        <rect x="284" y="128" width="46" height="88" rx="9" fill="#0e0d0d" stroke="rgba(255,255,255,0.3)" strokeDasharray="3 4" />
        <path d="M301 137h12" stroke="rgba(255,255,255,0.3)" strokeLinecap="round" />
        <path d="M293 192l28-40" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function DesktopOnly({ pending = false }: { pending?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      // the address as it is, so a shared setup's link still opens that setup on the computer
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      /* the browser refused: the address bar still has the link */
    }
  };
  return (
    <main
      data-desktop-only
      className={`fixed inset-0 z-[200] flex-col overflow-y-auto bg-[#0b0a0a] text-white ${pending ? "hidden touch-only:flex" : "flex"}`}
      style={{ padding: "max(1.25rem, env(safe-area-inset-top)) max(1.5rem, env(safe-area-inset-right)) max(1.5rem, env(safe-area-inset-bottom)) max(1.5rem, env(safe-area-inset-left))" }}
    >
      <p className="flex items-center gap-2 text-sm font-semibold tracking-tight text-white/90">
        <Logo />
        Big Studio
      </p>

      <div className="m-auto flex w-full max-w-[26rem] flex-col items-center py-10 text-center">
        <Drawing />
        <p className="mt-9 text-[11px] uppercase tracking-[0.32em] text-[#d9be75]/85">Desktop only</p>
        <h1 className="mt-3 text-balance text-[1.7rem] font-medium leading-tight tracking-tight">The studio needs a computer</h1>
        <p className="mt-3 text-pretty text-[15px] leading-relaxed text-white/60">
          You light the product and move the camera with a mouse and keyboard, so the studio does not run on phones or tablets. Open this page on a laptop or
          desktop to step inside.
        </p>

        <div className="mt-8 flex w-full flex-col items-center gap-2">
          <Button onClick={() => void copy()} className="h-12 w-full max-w-[18rem] rounded-full bg-white text-base font-medium text-neutral-950 hover:bg-white/90 focus-visible:ring-[#d9be75]/70">
            {copied ? <CheckIcon weight="bold" /> : <CopyIcon />}
            <span aria-live="polite">{copied ? "Link copied" : "Copy the link"}</span>
          </Button>
          <Button asChild variant="ghost" className="h-12 w-full max-w-[18rem] rounded-full text-base font-normal text-white/70 hover:bg-white/10 hover:text-white focus-visible:ring-[#d9be75]/70">
            <Link href="/">
              <ArrowLeftIcon />
              Back to the home page
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
