import { LightPlanArt, SetupChipsArt } from "./Artwork";
import { CompareMoods } from "./CompareMoods";
import { Em, FeatureCard } from "./FeatureCard";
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

export function LightSection() {
  return (
    <Section id="light" eyebrow="Light" title="Place the light. See where it falls." lede="Pick a mood when you come in, Noir or Daylight, then light the product from the setups or by hand.">
      <Reveal>
        <CompareMoods />
        <p className="mt-3 text-sm text-[var(--lp-muted)]">The same room in both moods. Drag the line.</p>
      </Reveal>
      <div className="mt-10 grid gap-3 md:grid-cols-3">
        <FeatureCard icon="lights" title="Three lights, all yours" art={<LightPlanArt />} span="md:col-span-2" i={0}>
          A key, a fill and a rim light. <Em>Choose each one&apos;s shape, power, colour temperature, size and height.</Em>
        </FeatureCard>
        <FeatureCard icon="setups" title="Six setups to start from" art={<SetupChipsArt />} i={1}>
          <Em>Rembrandt, Glass edge, Butterfly, Clamshell, High-key and Rim-lit.</Em>
        </FeatureCard>
        <FeatureCard icon="walk" title="Someone to carry it" span="md:col-span-3" i={2}>
          Ask the photographer to move the key light. <Em>They walk over, carry it and go back.</Em> It is one undo step.
        </FeatureCard>
      </div>
    </Section>
  );
}
