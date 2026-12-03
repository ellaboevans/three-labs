import Image from "next/image";
import { Section } from "./Section";
import { PICTURES, pictureUrl, type LandingPicture } from "./pictures";

/**
 * "Light" (PRD-009 section 4b). What it says is what the studio's Lighting card and README say today:
 *  - six setups to start from (Rembrandt, Glass edge, Butterfly, Clamshell, High-key, Rim-lit);
 *  - a key, a fill and a rim light, each with a shape (rectangle, strip or octa), power, colour temperature,
 *    softbox size and height;
 *  - the photographer can be asked to move the key light (one undo step);
 *  - the room is lit in one of two moods, Noir or Daylight, chosen when you come in (README 1a, ADR-002).
 * The two pictures are Studio view in each mood, window screenshots made by scripts/landing-capture.mjs.
 */
const MOODS: { name: string; picture: LandingPicture }[] = [
  { name: "Noir", picture: PICTURES.roomNoir },
  { name: "Daylight", picture: PICTURES.roomDaylight },
];

const POINTS: { title: string; text: string }[] = [
  { title: "Six setups to start from", text: "Rembrandt, Glass edge, Butterfly, Clamshell, High-key and Rim-lit." },
  { title: "Three lights, all yours", text: "A key, a fill and a rim light. Choose each one's shape, power, colour temperature, size and height." },
  { title: "Someone to carry it", text: "Ask the photographer to move the key light. They walk over, carry it and go back. It is one undo step." },
];

export function LightSection() {
  return (
    <Section id="light" title="Place the light. See where it falls." lede="Pick a mood when you come in, Noir or Daylight, then light the product from the setups or by hand.">
      <ul className="grid gap-6 md:grid-cols-2">
        {MOODS.map(({ name, picture }) => (
          <li key={name}>
            <figure>
              <Image
                src={pictureUrl(picture)}
                alt={picture.alt}
                width={picture.width}
                height={picture.height}
                unoptimized
                sizes="(min-width: 768px) 50vw, 100vw"
                className="h-auto w-full rounded-2xl bg-muted"
              />
              <figcaption className="mt-3 text-sm font-medium">{name}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <ul className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-3">
        {POINTS.map((p) => (
          <li key={p.title}>
            <p className="font-medium">{p.title}</p>
            <p className="mt-1.5 text-pretty text-sm text-muted-foreground">{p.text}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
