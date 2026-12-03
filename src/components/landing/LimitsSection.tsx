import { Reveal, Section } from "./Section";

/**
 * "What it won't do" (PRD-009 section 6). Every limit is one the project's own documents state:
 *  - desktop only, no phones or tablets: README 1a, RULES 5;
 *  - Card, Revolve and Relief, Relief holding to about 25° off-axis with no back, and no model generated from a
 *    picture ("Generated: not planned"): PRD-005 and the product catalogue;
 *  - no automatic cut-out (a manual brush, no learned model): README 1a, ADR-006;
 *  - the editor works on recordings made in this studio, plus logos and pictures: RULES 28j, PRD-008 E2;
 *  - where it has been tested: PHASES (Chrome on one Apple M3 laptop; other machines not verified) and ADR-015
 *    "Not checked" (Safari and Firefox). This says what was tested, not what is supported.
 * Set as a plain list with hairlines, not cards: the limits are the one place the page should look sober.
 */
const LIMITS: { title: string; text: string }[] = [
  { title: "Desktop only", text: "It needs a computer with a mouse and keyboard. Phones and tablets are not supported." },
  { title: "A picture is not a full 3D object", text: "A cut-out becomes a card or a round solid, and Relief is a front with no back that holds up to about 25° off to the side. The studio does not build a complete model from one picture." },
  { title: "No automatic cut-out", text: "Bring a PNG with a transparent background, or clear the background yourself with the brush." },
  { title: "The editor is for studio recordings", text: "It cuts together recordings made in this studio, with your own logos and pictures on top." },
  { title: "Tested in one place", text: "The studio has been tested in Chrome on an Apple M3 laptop. Other browsers and computers have not been checked, so it may run slowly, or not at all, elsewhere." },
];

export function LimitsSection() {
  return (
    <Section id="limits" eyebrow="Limits" title="What it won't do." lede="The limits, so you know before you start.">
      <ul className="border-t border-[var(--lp-line)]">
        {LIMITS.map((l, i) => (
          <li key={l.title} className="border-b border-[var(--lp-line)]">
            <Reveal i={i}>
              <div className="grid gap-2 py-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-10">
                <p className="font-medium">{l.title}</p>
                <p className="max-w-[60ch] text-pretty text-[var(--lp-muted)]">{l.text}</p>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </Section>
  );
}
