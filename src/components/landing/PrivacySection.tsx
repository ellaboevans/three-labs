import { Reveal, Section } from "./Section";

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
const POINTS: { title: string; text: string }[] = [
  { title: "No account", text: "There is nothing to sign up for, and nothing is sent to a server to be stored." },
  { title: "Your pictures and models stay here", text: "A picture or a 3D model you bring is read on your computer and kept on it." },
  { title: "Your setup saves on this device", text: "Your lights, camera and product are saved in your browser as you go, with undo and redo." },
  { title: "A share link carries the setup, nothing else", text: "It holds the setup in the part of the address that browsers do not send to any server. It never holds a picture or a model." },
  { title: "Videos are made on your computer", text: "Each frame is drawn, encoded and saved by your browser. Nothing is uploaded." },
  { title: "One download, and only if you ask", text: "Relief needs a depth model. It asks first, fetches it from this studio's own server and keeps it on your device. Your picture is not sent anywhere." },
];

export function PrivacySection() {
  return (
    <Section id="privacy" eyebrow="Privacy" title="No account. Nothing uploaded." lede="Everything happens on your computer. You can check: open your browser's network panel and watch.">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {POINTS.map((p, i) => (
          <li key={p.title}>
            <Reveal i={i}>
              <div className="lp-card h-full p-6">
                <p className="font-medium">{p.title}</p>
                <p className="mt-2 text-pretty text-sm text-[var(--lp-muted)]">{p.text}</p>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </Section>
  );
}
