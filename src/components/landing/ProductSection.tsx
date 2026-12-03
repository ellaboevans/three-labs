import Image from "next/image";
import { Reveal, Section } from "./Section";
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
    <Section id="product" eyebrow="Product" title="Bring a product. Or use ours." lede="A bottle, a watch and jewellery are ready on the turntable. Or bring a picture or a model of your own.">
      {/* on a phone the three presets sit in a row you swipe; from 640 px up they are a grid. The row takes focus so the keyboard can scroll it (it is a scroll area with nothing focusable inside) */}
      <ul
        tabIndex={0}
        aria-label="The three presets"
        className="-mx-5 flex scroll-px-5 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain rounded-2xl px-5 pb-2 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:mx-0 sm:grid sm:scroll-px-0 sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0"
      >
        {PRESETS.map(({ name, picture, note }, i) => (
          <li key={name} className="w-[72%] max-w-[320px] shrink-0 snap-start sm:w-auto sm:max-w-none">
            <Reveal i={i}>
              <figure className="lp-card p-2">
                <div className="relative aspect-[4/5] overflow-hidden rounded-[0.9rem] bg-[var(--lp-surface-2)]">
                  <Image src={pictureUrl(picture)} alt={picture.alt} fill unoptimized sizes="(min-width: 640px) 33vw, 72vw" className="object-cover" />
                </div>
                <figcaption className="px-3 pt-3 pb-2">
                  <p className="font-medium">{name}</p>
                  {note ? <p className="mt-1.5 text-xs text-[var(--lp-muted)]">{note}</p> : null}
                </figcaption>
              </figure>
            </Reveal>
          </li>
        ))}
      </ul>
      <p className="mt-16 font-mono text-xs uppercase tracking-[0.14em] text-[var(--lp-muted)]">Bring your own</p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-3">
        {WAYS.map((w, i) => (
          <li key={w.title}>
            <Reveal i={i}>
              <div className="lp-card h-full p-6">
                <p className="font-medium">{w.title}</p>
                <p className="mt-2 text-pretty text-sm text-[var(--lp-muted)]">{w.text}</p>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </Section>
  );
}
