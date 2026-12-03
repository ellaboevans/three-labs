import Image from "next/image";
import { Section } from "./Section";
import { PICTURES, pictureUrl, type LandingPicture } from "./pictures";

/**
 * "Camera" (PRD-009 section 4c). What it says is what the studio's Camera card and `src/studio/shots.ts` say today:
 *  - six shots (Hero 3/4, Front, Low hero, High 45°, Label macro, Overhead);
 *  - exposure, focal length and aperture; depth of field and the viewfinder show in Camera view;
 *  - four frame shapes (1:1, 4:5, 3:2, 16:9) and a quality setting from Low up to Cinema (the highest, ADR-009), or Auto;
 *  - "Capture PNG" saves a PNG.
 * The six pictures are those shots of the Bottle, each the studio's own "Capture PNG" at the Cinema tier.
 * The Render (path traced) button is left out on purpose: its limits are not summed up in one line the page can stand behind yet.
 */
const SHOTS: { name: string; picture: LandingPicture }[] = [
  { name: "Hero 3/4", picture: PICTURES.shotHero },
  { name: "Front", picture: PICTURES.shotFront },
  { name: "Low hero", picture: PICTURES.shotLow },
  { name: "High 45°", picture: PICTURES.shotHigh },
  { name: "Label macro", picture: PICTURES.shotMacro },
  { name: "Overhead", picture: PICTURES.shotOverhead },
];

const POINTS: { title: string; text: string }[] = [
  { title: "A real lens", text: "Set the focal length, the aperture and the exposure. Depth of field, grain and the viewfinder show in Camera view." },
  { title: "Your frame", text: "Square, 4:5, 3:2 or 16:9." },
  { title: "Your quality", text: "Choose from Low up to Cinema, the highest setting, or let Auto pick one for your computer." },
  { title: "A PNG, when you say", text: "Press Capture and the picture is saved on your computer." },
];

export function CameraSection() {
  return (
    <Section id="camera" title="Pick the shot. Press the shutter." lede="Six shots to start from, then set the lens and the frame yourself.">
      <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5">
        {SHOTS.map(({ name, picture }) => (
          <li key={name}>
            <figure>
              <Image
                src={pictureUrl(picture)}
                alt={picture.alt}
                width={picture.width}
                height={picture.height}
                unoptimized
                sizes="(min-width: 640px) 33vw, 50vw"
                className="h-auto w-full rounded-xl bg-muted"
              />
              <figcaption className="mt-2 text-sm font-medium">{name}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <ul className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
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
