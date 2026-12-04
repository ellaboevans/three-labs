import Image from "next/image";
import { CutoutArt, ModelArt, ReliefArt } from "./Artwork";
import { Em, FeatureCard } from "./FeatureCard";
import { Reveal, Section } from "./Section";
import { PICTURES, pictureUrl, type LandingPicture } from "./pictures";
import { WATCH_TRIBUTE_CREDIT } from "@/studio/products/credit";

/**
 * "Product" (PRD-009 section 4a). What it says is what PRD-005 and the product catalogue say:
 *  - three presets built in code (Bottle, Watch, Jewellery);
 *  - a cut-out PNG becomes a card (flat things) or a solid spun from its silhouette (round things);
 *  - Relief: a depth estimate made on this device, front only, asked before anything is downloaded;
 *  - your own 3D model, shown as it was made, and kept on this computer.
 * Each preset has a line under it. The Bottle's and the Jewellery's say what can be changed, read from the studio's own
 * product card and `catalog.ts` (the bottle's height, shoulder, liquid and glass tint; the ring's metal, gold, platinum
 * or rose, and stone, diamond, ruby, emerald or sapphire). The Watch is an unofficial fan tribute, so its line is the
 * credit, exactly as the studio words it.
 */
const PRESETS: { name: string; picture: LandingPicture; note?: string }[] = [
  { name: "Bottle", picture: PICTURES.presetBottle, note: "A glass bottle with a made-up label. Change its height, shoulder, liquid and glass tint." },
  { name: "Watch", picture: PICTURES.presetWatch, note: WATCH_TRIBUTE_CREDIT },
  { name: "Jewellery", picture: PICTURES.presetJewellery, note: "A ring in gold, platinum or rose metal, with a diamond, ruby, emerald or sapphire." },
];


export function ProductSection() {
  return (
    <Section id="product" eyebrow="Product" title="Bring a product. Or use ours." lede="A bottle, a watch and jewellery are ready on the turntable. Or bring a picture or a model of your own.">
      {/* all three presets are always on show, no row to swipe: one column on a phone, two on a tablet, three from 1024 px */}
      <ul aria-label="The three presets" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PRESETS.map(({ name, picture, note }, i) => (
          <li key={name}>
            <Reveal i={i}>
              <figure className="lp-card h-full p-2">
                <div className="relative aspect-[4/5] overflow-hidden rounded-[0.9rem] bg-[var(--lp-surface-2)]">
                  <Image src={pictureUrl(picture)} alt={picture.alt} fill unoptimized sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-cover" />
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
      <p id="product-own" className="mt-16 font-mono text-xs uppercase tracking-[0.14em] text-[var(--lp-muted)]">Bring your own</p>
      <div role="group" aria-labelledby="product-own" className="mt-5 grid gap-3 md:grid-cols-3">
        <FeatureCard icon="cutout" title="A cut-out PNG" art={<CutoutArt />} i={0}>
          Flat things stand up as a card. Round things, like bottles and jars, are <Em>spun into a solid from their outline.</Em>
        </FeatureCard>
        <FeatureCard icon="relief" title="Relief" art={<ReliefArt />} i={1}>
          A front-facing picture is pushed out using a depth estimate made on your computer. <Em>It has no back, and it asks before it downloads anything.</Em>
        </FeatureCard>
        <FeatureCard icon="model" title="Your own 3D model" art={<ModelArt />} i={2}>
          A .glb or .gltf is shown as it was made. <Em>It stays on this device.</Em>
        </FeatureCard>
      </div>
    </Section>
  );
}
