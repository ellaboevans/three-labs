import { CompareMoods } from "./CompareMoods";
import { Reveal, Section } from "./Section";

/**
 * "Light" (PRD-009 section 4b). What it says is what the studio's Lighting card and README say today:
 *  - six setups to start from (Rembrandt, Glass edge, Butterfly, Clamshell, High-key, Rim-lit);
 *  - a key, a fill and a rim light, each with a shape (rectangle, strip or octa), power, colour temperature,
 *    softbox size and height;
 *  - the photographer can be asked to move the key light (one undo step);
 *  - the room is lit in one of two moods, Noir or Daylight, chosen when you come in (README 1a, ADR-002).
 * The picture is Studio view in each mood, window screenshots made by scripts/landing-capture.mjs, one over the other.
 */
const POINTS: { title: string; text: string }[] = [
  { title: "Six setups to start from", text: "Rembrandt, Glass edge, Butterfly, Clamshell, High-key and Rim-lit." },
  { title: "Three lights, all yours", text: "A key, a fill and a rim light. Choose each one's shape, power, colour temperature, size and height." },
  { title: "Someone to carry it", text: "Ask the photographer to move the key light. They walk over, carry it and go back. It is one undo step." },
];

export function LightSection() {
  return (
    <Section id="light" eyebrow="Light" title="Place the light. See where it falls." lede="Pick a mood when you come in, Noir or Daylight, then light the product from the setups or by hand.">
      <Reveal>
        <CompareMoods />
        <p className="mt-3 text-sm text-[var(--lp-muted)]">The same room in both moods. Drag the line.</p>
      </Reveal>
      <ul className="mt-10 grid gap-3 sm:grid-cols-3">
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
