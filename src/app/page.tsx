import { OpenStudio } from "@/components/landing/OpenStudio";
import { CameraSection } from "@/components/landing/CameraSection";
import { LightSection } from "@/components/landing/LightSection";
import { LimitsSection } from "@/components/landing/LimitsSection";
import { PrivacySection } from "@/components/landing/PrivacySection";
import { ProductSection } from "@/components/landing/ProductSection";
import { VideoSection } from "@/components/landing/VideoSection";

/**
 * The front door (docs/studio/LANDING.md, PRD-009). One job (send the visitor to /studio), one primary action
 * with one label (`OpenStudio`), nothing animated, nothing drawn, no 3D, encoder or model loaded, and no client
 * JavaScript of its own (no icons here: icons.ts is client-only). Only claims that the project's own documents
 * make (RULES 2: no account, nothing uploaded, everything on the device; README: desktop only). The copy is a
 * draft for the owner to approve. The sections come one at a time (PRD-009 step 3). The anchor tabs and the closing
 * bar wait until there are enough sections to need them: a tab needs something to point at, and a repeated button
 * in one viewport would break LANDING L1.
 */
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
        <OpenStudio variant="text" />
      </header>
      <main id="main" className="flex-1">
        <div className="mx-auto flex min-h-[78svh] w-full max-w-[1220px] flex-col justify-center px-5 py-16">
          <h1 className="max-w-[18ch] text-balance text-4xl font-semibold tracking-tight [overflow-wrap:anywhere] min-[420px]:text-5xl sm:text-6xl">
            A photo studio in your browser.
          </h1>
          <p className="mt-5 max-w-[46ch] text-pretty text-lg text-muted-foreground">
            Light a product, move the camera, and take the picture.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <OpenStudio variant="primary" />
          </div>
          <p className="mt-6 max-w-[56ch] text-sm text-muted-foreground">
            No account. Nothing is uploaded: everything stays on your device. It needs a desktop browser; phones and tablets are not supported.
          </p>
        </div>
        <ProductSection />
        <LightSection />
        <CameraSection />
        <VideoSection />
        <PrivacySection />
        <LimitsSection />
      </main>
      <footer className="mx-auto w-full max-w-[1220px] px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-sm text-muted-foreground">
        Big Studio
      </footer>
    </div>
  );
}
