import Image from "next/image";
import { Section } from "./Section";
import { PICTURES, pictureUrl, type LandingPicture } from "./pictures";
import { WATCH_TRIBUTE_CREDIT } from "@/studio/products/credit";

/**
 * "Product" (PRD-009 section 4a). What it says is what PRD-005 and the product catalogue say:
 *  - three presets built in code (Bottle, Watch, Jewellery);
 *  - a cut-out PNG becomes a card (flat things) or a solid spun from its silhouette (round things);
 *  - Relief: a depth estimate made on this device, front only, asked before anything is downloaded;
 *  - your own 3D model, shown as it was made, and kept on this computer.
 * The Watch is an unofficial fan tribute, so its credit line sits under it, exactly as the studio words it.
 */
const PRESETS: { name: string; picture: LandingPicture; note?: string }[] = [
  { name: "Bottle", picture: PICTURES.presetBottle },
  { name: "Watch", picture: PICTURES.presetWatch, note: WATCH_TRIBUTE_CREDIT },
  { name: "Jewellery", picture: PICTURES.presetJewellery },
];

const WAYS: { title: string; text: string }[] = [
  { title: "A cut-out PNG", text: "Flat things stand up as a card. Round things, like bottles and jars, are spun into a solid from their outline." },
  { title: "Relief", text: "A front-facing picture is pushed out using a depth estimate made on your computer. It has no back, and it asks before it downloads anything." },
  { title: "Your own 3D model", text: "A .glb or .gltf is shown as it was made. It stays on this device." },
];

export function ProductSection() {
  return (
    <Section id="product" title="Bring a product. Or use ours." lede="A bottle, a watch and jewellery are ready on the turntable. Or bring a picture or a model of your own.">
      {/* on a phone the three presets sit in a row you swipe; from 640 px up they are a grid. The row takes focus so the keyboard can scroll it (it is a scroll area with nothing focusable inside) */}
      <ul tabIndex={0} aria-label="The three presets" className="-mx-5 flex scroll-px-5 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain px-5 pb-2 sm:mx-0 sm:grid sm:scroll-px-0 sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0">
        {PRESETS.map(({ name, picture, note }) => (
          <li key={name} className="w-[72%] max-w-[320px] shrink-0 snap-start sm:w-auto sm:max-w-none">
            <figure>
              <Image
                src={pictureUrl(picture)}
                alt={picture.alt}
                width={picture.width}
                height={picture.height}
                unoptimized
                sizes="(min-width: 640px) 33vw, 72vw"
                className="h-auto w-full rounded-2xl bg-muted"
              />
              <figcaption className="mt-3 text-sm font-medium">{name}</figcaption>
              {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
            </figure>
          </li>
        ))}
      </ul>
      <h3 className="mt-14 text-sm font-medium text-muted-foreground">Bring your own</h3>
      <ul className="mt-4 grid gap-x-8 gap-y-6 sm:grid-cols-3">
        {WAYS.map((w) => (
          <li key={w.title}>
            <p className="font-medium">{w.title}</p>
            <p className="mt-1.5 text-pretty text-sm text-muted-foreground">{w.text}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
