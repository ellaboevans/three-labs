import { DownloadAskArt, FragmentArt } from "./Artwork";
import { Em, FeatureCard } from "./FeatureCard";
import { Section } from "./Section";

/**
 * "Privacy" (PRD-009 section 5). Every line has a source:
 *  - no account, nothing uploaded, no network request carrying an image, model or setup: RULES 2 ("Verify in the
 *    browser's network panel", which is what the lede says);
 *  - pictures and models stay on this device: the studio's own Product card says so;
 *  - the setup saves on this device: ADR-004 (local storage autosave);
 *  - a share link carries the setup in the address's fragment, which a browser does not send to any server, never
 *    pictures or models: ADR-004 "Share links as built";
 *  - videos are made in the browser and saved as a file: PRD-007 V6;
 *  - Relief's one download, asked for first, from the studio's own server: the words of its own prompt.
 * Measured on 2026-12-03 on the development server: the landing page and the studio (opened, Camera view, one capture)
 * contacted only their own origin, with no request that was not a GET (LANDING.md, gate results).
 */

export function PrivacySection() {
  return (
    <Section id="privacy" eyebrow="Privacy" title="No account. Nothing uploaded." lede="Everything happens on your computer. You can check: open your browser's network panel and watch.">
      <div className="grid gap-3 md:grid-cols-12">
        <FeatureCard icon="share" title="A share link carries the setup, nothing else" art={<FragmentArt />} span="md:col-span-6" i={0}>
          It holds the setup in the part of the address that browsers do not send to any server. <Em>It never holds a picture or a model.</Em>
        </FeatureCard>
        <FeatureCard icon="download" title="One download, and only if you ask" art={<DownloadAskArt />} span="md:col-span-6" i={1}>
          Relief needs a depth model. It asks first, fetches it from this studio&apos;s own server and keeps it on your device. <Em>Your picture is not sent anywhere.</Em>
        </FeatureCard>
        <FeatureCard icon="noaccount" title="No account" span="md:col-span-3" i={0}>
          There is nothing to sign up for, and <Em>nothing is sent to a server to be stored.</Em>
        </FeatureCard>
        <FeatureCard icon="stays" title="Your pictures and models stay here" span="md:col-span-3" i={1}>
          A picture or a 3D model you bring is read on your computer and <Em>kept on it.</Em>
        </FeatureCard>
        <FeatureCard icon="saves" title="Your setup saves on this device" span="md:col-span-3" i={2}>
          Your lights, camera and product are saved in your browser as you go, <Em>with undo and redo.</Em>
        </FeatureCard>
        <FeatureCard icon="video" title="Videos are made on your computer" span="md:col-span-3" i={3}>
          Each frame is drawn, encoded and saved by your browser. <Em>Nothing is uploaded.</Em>
        </FeatureCard>
      </div>
    </Section>
  );
}
