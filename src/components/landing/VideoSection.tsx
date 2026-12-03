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
const POINTS: { title: string; text: string }[] = [
  { title: "Three ways to record", text: "A turntable that makes one full turn and loops, a camera move through your shots, or a replay of your own moves." },
  { title: "Sharp, and smooth", text: "1080p, 1440p or 4K where your browser can make it, at 30 or 60 frames a second. Every frame is drawn one at a time, so none are dropped, even when making the video takes longer than it lasts." },
  { title: "Silent until you add a song", text: "A recording has no sound. Add a song in the editor, with a volume and a fade in and out." },
  { title: "Cut it together", text: "Trim, split and reorder clips, add titles, transitions, effects and filters, then export an MP4. All of it happens on your computer." },
];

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
                className="absolute inset-0 h-full w-full object-cover"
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
      <ul className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
