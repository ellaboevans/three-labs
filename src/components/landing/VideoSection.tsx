import { MiniTimelineArt, RecordModesArt, SizeLadderArt, WaveformArt } from "./Artwork";
import { Em, FeatureCard } from "./FeatureCard";
import { Frame } from "./Frame";
import { CLIP, PICTURES, pictureUrl } from "./pictures";
import { Reveal, Section } from "./Section";

/**
 * "Video" (PRD-009 section 4d). What it says is what PRD-007, PRD-008 and ADR-014/015 say, and what the studio's
 * Video dialog offers today:
 *  - three ways to record: a turntable (one full turn, it loops), a camera move, and your own moves;
 *  - 1080p, 1440p or 4K (where the browser can encode it), at 30 or 60 frames a second, MP4 (H.264), no sound;
 *  - every frame is drawn one at a time, none dropped, so making it can take longer than it lasts;
 *  - the editor: trim, split and reorder, titles, transitions, effects, filters, a song with fades, MP4 export;
 *  - everything on this computer.
 * The clip is a native <video> with preload="none" and a poster: the 5.5 MB file is not fetched until someone presses
 * play (LANDING P1), it never autoplays (A8), and the page needs no client JavaScript for it. (The hero plays the same
 * clip in place, on request, with its own button.)
 */

export function VideoSection() {
  return (
    <Section id="video" eyebrow="Video" title="Turn it. Cut it." lede="Record a turntable, a camera move or your own moves, then cut it together in the editor.">
      <div className="grid gap-3 lg:grid-cols-2">
        <Reveal>
          <figure>
            <div className="lp-frame aspect-video">
              {/* preload="none": nothing of the clip is fetched until play is pressed */}
              <video
                controls
                playsInline
                loop
                preload="none"
                poster={pictureUrl(PICTURES.clipPoster)}
                width={CLIP.width}
                height={CLIP.height}
                aria-label={CLIP.label}
                className="absolute inset-0 h-full w-full object-cover outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--lp-brass)]"
              >
                <source src={`/landing/${CLIP.file}`} type="video/mp4" />
                Your browser cannot play this video.
              </video>
              <span className="lp-readout top-9 left-9">Turntable · {CLIP.seconds} s · {CLIP.height}p</span>
            </div>
            <figcaption className="mt-3 text-sm text-[var(--lp-muted)]">Made by the studio. Press play.</figcaption>
          </figure>
        </Reveal>
        <Reveal i={1}>
          <figure>
            <Frame picture={PICTURES.editor} readout="The editor" plain sizes="(min-width: 1024px) 600px, 100vw" className="aspect-video" />
            <figcaption className="mt-3 text-sm text-[var(--lp-muted)]">The editor, with that clip on its timeline.</figcaption>
          </figure>
        </Reveal>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <FeatureCard icon="record" title="Three ways to record" art={<RecordModesArt />} span="md:col-span-2" i={0}>
          A turntable that makes <Em>one full turn and loops</Em>, a camera move through your shots, or a replay of your own moves.
        </FeatureCard>
        <FeatureCard icon="sharp" title="Sharp, and smooth" art={<SizeLadderArt />} i={1}>
          1080p, 1440p or 4K where your browser can make it, at 30 or 60 frames a second. Every frame is drawn one at a time, so <Em>none are dropped</Em>, even when making the video takes longer than it lasts.
        </FeatureCard>
        <FeatureCard icon="song" title="Silent until you add a song" art={<WaveformArt />} i={0}>
          A recording has no sound. <Em>Add a song in the editor</Em>, with a volume and a fade in and out.
        </FeatureCard>
        <FeatureCard icon="cut" title="Cut it together" art={<MiniTimelineArt />} span="md:col-span-2" i={1}>
          <Em>Trim, split and reorder clips</Em>, add titles, transitions, effects and filters, then export an MP4. All of it happens on your computer.
        </FeatureCard>
      </div>
    </Section>
  );
}
