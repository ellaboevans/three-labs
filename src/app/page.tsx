import type { Viewport } from "next";
import { CameraSection } from "@/components/landing/CameraSection";
import { ClosingCta } from "@/components/landing/ClosingCta";
import { FaqSection } from "@/components/landing/FaqSection";
import { Hero } from "@/components/landing/Hero";
import { LightSection } from "@/components/landing/LightSection";
import { LimitsSection } from "@/components/landing/LimitsSection";
import { LookAroundSection } from "@/components/landing/LookAroundSection";
import { PrivacySection } from "@/components/landing/PrivacySection";
import { ProductSection } from "@/components/landing/ProductSection";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteNav } from "@/components/landing/SiteNav";
import { StackSection } from "@/components/landing/StackSection";
import { VideoSection } from "@/components/landing/VideoSection";

// The landing page is always dark (owner, 2026-12-03): the status bar and the page's own controls stay dark whatever the
// visitor's setting is. This overrides the root layout's light-or-dark viewport for this page only; the studio is unchanged.
export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0e0d0d",
};

/**
 * The front door (docs/studio/LANDING.md, PRD-009). One job (send the visitor to /studio), one solid action with one
 * label (`OpenStudio`), no 3D, encoder or model loaded until asked, and only claims that the project's own documents
 * make. The look is the studio's own: two moods (Noir, Daylight), brass viewfinder marks, every picture framed with the
 * lens and aperture the studio gives it (globals.css, `.landing`). Server-rendered; the only client code is the hero's
 * play button and the Noir/Daylight slider. The copy is a draft for the owner to approve.
 */
export default function Home() {
  return (
    <div id="top" className="landing flex min-h-svh flex-col">
      <div aria-hidden className="lp-bg" />
      <a
        href="#main"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-50 focus-visible:rounded-lg focus-visible:bg-primary focus-visible:px-3 focus-visible:py-2 focus-visible:text-sm focus-visible:text-primary-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--lp-bg)] focus-visible:outline-none"
      >
        Skip to content
      </a>
      <SiteNav />
      <main id="main" className="flex-1">
        <Hero />
        <ProductSection />
        <LightSection />
        <CameraSection />
        <VideoSection />
        <LookAroundSection />
        <PrivacySection />
        <LimitsSection />
        <StackSection />
        <FaqSection />
        <ClosingCta />
      </main>
      <SiteFooter />
    </div>
  );
}
