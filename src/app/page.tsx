import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * The front door (docs/studio/LANDING.md). A placeholder that already follows the rules: one job
 * (send the visitor to /studio), one primary action with one label, nothing animated, nothing drawn,
 * no 3D, encoder or model loaded, and no client JavaScript of its own (no icons here: icons.ts is client-only), and only claims that the project's own documents make
 * (RULES 2: no account, nothing uploaded, everything on the device; README: desktop only).
 * The copy is a draft for the owner to approve. The real sections come after this.
 */
// Press feedback (LANDING.md A3 to A6): named properties, not `transition: all`; the strong ease-out; 150 ms;
// a press to 0.97 that reduced motion leaves out. Hover styles come from the Button and are gated for touch.
const PRESS =
  "transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:active:scale-100";

export default function Home() {
  return (
    <div className="landing flex min-h-svh flex-1 flex-col">
      <a
        href="#main"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-50 focus-visible:rounded-lg focus-visible:bg-primary focus-visible:px-3 focus-visible:py-2 focus-visible:text-sm focus-visible:text-primary-foreground"
      >
        Skip to content
      </a>
      <header className="mx-auto flex w-full max-w-[1220px] items-center justify-between gap-4 px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <span className="min-w-0 truncate text-sm font-semibold tracking-tight">Big Studio</span>
        <Button asChild variant="link" size="sm" className={`shrink-0 ${PRESS}`}>
          <Link href="/studio">Open the studio</Link>
        </Button>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-[1220px] flex-1 flex-col justify-center px-5 py-16">
        <h1 className="max-w-[18ch] text-balance text-4xl font-semibold tracking-tight [overflow-wrap:anywhere] min-[420px]:text-5xl sm:text-6xl">
          A photo studio in your browser.
        </h1>
        <p className="mt-5 max-w-[46ch] text-pretty text-lg text-muted-foreground">
          Light a product, move the camera, and take the picture.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Button asChild size="lg" className={`h-11 max-w-full rounded-xl px-4 text-base min-[360px]:px-5 ${PRESS}`}>
            <Link href="/studio">Open the studio</Link>
          </Button>
        </div>
        <p className="mt-6 max-w-[56ch] text-sm text-muted-foreground">
          No account. Nothing is uploaded: everything stays on your device. It needs a desktop browser; phones and tablets are not supported.
        </p>
      </main>
      <footer className="mx-auto w-full max-w-[1220px] px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-sm text-muted-foreground">
        Big Studio
      </footer>
    </div>
  );
}
