import { CaptureFileArt, FrameShapesArt, LensArt, QualityArt } from "./Artwork";
import { Em, FeatureCard } from "./FeatureCard";
import { Frame } from "./Frame";
import { PICTURES, type LandingPicture } from "./pictures";
import { Reveal, Section } from "./Section";
import { shotReadout } from "./shotReadout";
import { SHOTS } from "@/studio/shots";

/**
 * "Camera" (PRD-009 section 4c). What it says is what the studio's Camera card and `src/studio/shots.ts` say today:
 *  - six shots (Hero 3/4, Front, Low hero, High 45°, Label macro, Overhead), each with the lens and aperture the
 *    studio gives it, printed from `shots.ts` (`shotReadout`), not typed here;
 *  - exposure, focal length and aperture; depth of field and the viewfinder show in Camera view;
 *  - four frame shapes (1:1, 4:5, 3:2, 16:9) and a quality setting from Low up to Cinema (the highest, ADR-009), or Auto;
 *  - "Capture PNG" saves a PNG.
 * The six pictures are those shots of the Bottle, each the studio's own "Capture PNG" at the Cinema tier.
 * The Render (path traced) button is left out on purpose: its limits are not summed up in one line the page can stand behind yet.
 */
const PICTURE_FOR: Record<string, LandingPicture> = {
  hero: PICTURES.shotHero,
  front: PICTURES.shotFront,
  low: PICTURES.shotLow,
  high: PICTURES.shotHigh,
  macro: PICTURES.shotMacro,
  overhead: PICTURES.shotOverhead,
};


export function CameraSection() {
  return (
    <Section id="camera" eyebrow="Camera" title="Pick the shot. Press the shutter." lede="Six shots to start from, then set the lens and the frame yourself.">
      {/* the first shot is the big one: two cells across and two down on a wide screen */}
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {SHOTS.map((shot, i) => {
          const picture = PICTURE_FOR[shot.key];
          const lead = i === 0;
          const last = i === SHOTS.length - 1;
          return (
            <li key={shot.key} className={lead ? "col-span-2 md:row-span-2" : last ? "col-span-2 md:col-span-1" : undefined}>
              <Reveal i={i} className="h-full">
                <Frame
                  picture={picture}
                  readout={shotReadout(shot)}
                  plain={!lead}
                  priority={false}
                  sizes={lead ? "(min-width: 768px) 806px, 100vw" : "(min-width: 768px) 399px, 50vw"}
                  className={lead ? "aspect-[3/2] md:aspect-auto md:h-full" : last ? "aspect-[3/1] md:aspect-[3/2]" : "aspect-[3/2]"}
                />
              </Reveal>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <FeatureCard icon="lens" title="A real lens" art={<LensArt />} span="md:col-span-2" i={0}>
          Set the focal length, the aperture and the exposure. <Em>Depth of field, grain and the viewfinder show in Camera view.</Em>
        </FeatureCard>
        <FeatureCard icon="frame" title="Your frame" art={<FrameShapesArt />} i={1}>
          <Em>Square, 4:5, 3:2 or 16:9.</Em>
        </FeatureCard>
        <FeatureCard icon="quality" title="Your quality" art={<QualityArt />} i={0}>
          Choose from Low up to Cinema, <Em>the highest setting</Em>, or let Auto pick one for your computer.
        </FeatureCard>
        <FeatureCard icon="png" title="A PNG, when you say" art={<CaptureFileArt />} span="md:col-span-2" i={1}>
          Press Capture and <Em>the picture is saved on your computer.</Em>
        </FeatureCard>
      </div>
    </Section>
  );
}
