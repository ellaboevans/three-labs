/**
 * The editor's preview (ADR-015 §3): plays the edit into a canvas, with the music, in real time.
 * It is a preview, so a frame the decoder is late with is skipped (the export never skips). Each
 * frame is drawn by the same `drawFrame` as the export, at the preview's size: the clip on screen,
 * or two during a transition, with their looks, effects and motion.
 *
 * The clock is the music's when there is music (the audio device keeps time; the picture follows),
 * and the page's otherwise. Seeking draws the exact frame at the playhead.
 *
 * A change can be looked at before it is made (`preview`): the edit as it would be, drawn at the
 * playhead, or played over the part it changes in a loop, without sound. The edit is not changed and
 * the playhead goes back to where it was (`endPreview`).
 *
 * A canvas is cleared when its size changes, so `resize` draws what was on screen again at once, at
 * the new size and shape, before the frames are read again for it (the preview used to go blank).
 */
import { drawFrame, dropScratch, fitContain, fitCover, MOTION_SCALE, type Box, type LayerImage, type Picture, type TitleFamilies } from "./compose";
import { decodePicture, decodeSong, openFrames, type Frames } from "./media";
import { clipSrc, clipStarts, gainAt, layersAt, soundParts, timelineFps, totalLength, type Clip, type ClipTiming, type EditProject, type Overlay, type TransitionKind } from "./project";
import type { VideoSample, WrappedCanvas } from "mediabunny";

type Mix = { kind: TransitionKind; progress: number } | null;
interface Held {
  id: string;
  canvas: HTMLCanvasElement;
}

export interface PlayerOptions {
  media: (key: string) => Promise<Blob | null>;
  families: TitleFamilies;
  onTime: (t: number) => void;
  onPlaying: (playing: boolean) => void;
  /** Where each item was drawn in the last frame shown at rest, and canvas pixels per CSS pixel (for the preview's handles and clicks). */
  onBoxes?: (boxes: Box[], k: number) => void;
  /** A change is being looked at (each time one starts), or no longer. */
  onPreviewing?: (on: boolean) => void;
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** The page's clock, from `t0`, started when it is asked for. */
const pageClock = (t0: number) => {
  const wall = performance.now();
  return () => t0 + (performance.now() - wall) / 1000;
};

/**
 * One decoder's frames for something on screen while playing: brought up to a time in its
 * recording, then drawn from. A decoded frame holds graphics memory until it is closed, so a stream
 * closes every one it takes.
 */
interface Stream {
  /** Its first frame, still on its way (awaited once before it is used). */
  first: Promise<void> | null;
  /** Bring it to the frame showing at `src`, skipping frames that are already late. */
  to(src: number, alive: () => boolean): Promise<void>;
  /** That frame, to draw now. */
  image(): Picture | null;
  shut(): void;
}
const drop = (s: VideoSample | null | undefined) => {
  try {
    s?.close();
  } catch {
    /* already closed */
  }
};
/** Forwards: each frame drawn straight from the decoder (no copy in between, which matters at 4K). */
function forward(frames: Frames, from: number, end: number): Stream {
  const gen = frames.from(from, end);
  let cur: VideoSample | null = null;
  let done = false, closed = false;
  const take = (r: IteratorResult<VideoSample, void>) => {
    if (r.done) done = true;
    else if (closed) drop(r.value);
    else {
      drop(cur);
      cur = r.value;
    }
  };
  const s: Stream = {
    first: null,
    async to(src, alive) {
      while (!done && !closed && (!cur || cur.timestamp + cur.duration <= src + 1e-6)) {
        take(await gen.next());
        if (!alive()) break;
      }
    },
    image: () => (cur ? { image: cur.toCanvasImageSource(), width: cur.displayWidth, height: cur.displayHeight } : null),
    shut() {
      closed = true;
      drop(cur);
      cur = null;
      void gen.return();
    },
  };
  s.first = gen.next().then(take);
  s.first.catch(() => {});
  return s;
}
/** Backwards (a reversed clip): frames come latest first, each a small canvas of its own. */
function backward(frames: Frames, from: number, end: number): Stream {
  const gen = frames.back(from, end);
  let cur: WrappedCanvas | null = null;
  let done = false, closed = false;
  const take = (r: IteratorResult<WrappedCanvas, void>) => {
    if (r.done) done = true;
    else if (!closed) cur = r.value;
  };
  const s: Stream = {
    first: null,
    async to(src, alive) {
      // the frame showing at `src` is the latest one that starts at or before it
      while (!done && !closed && (!cur || cur.timestamp > src + 1e-6)) {
        take(await gen.next());
        if (!alive()) break;
      }
    },
    image: () => (cur ? { image: cur.canvas, width: cur.canvas.width, height: cur.canvas.height } : null),
    shut() {
      closed = true;
      cur = null;
      void gen.return();
    },
  };
  s.first = gen.next().then(take);
  s.first.catch(() => {});
  return s;
}
/** One picture, held (a freeze frame): read once and copied, since the reader's canvases are used again. */
function still(frames: Frames, at: number): Stream {
  let canvas: HTMLCanvasElement | null = null;
  let closed = false;
  const s: Stream = {
    first: frames.at(at).then((f) => {
      if (!f || closed) return;
      const c = document.createElement("canvas");
      c.width = f.canvas.width;
      c.height = f.canvas.height;
      c.getContext("2d")?.drawImage(f.canvas, 0, 0);
      canvas = c;
    }),
    to: async () => {},
    image: () => (canvas ? { image: canvas, width: canvas.width, height: canvas.height } : null),
    shut() {
      closed = true;
      canvas = null;
    },
  };
  s.first?.catch(() => {});
  return s;
}
/** The stream for a clip, from `src` in its recording on: a held picture, backwards, or forwards. */
const clipStream = (frames: Frames, c: ClipTiming, src: number): Stream => (c.hold > 0 ? still(frames, c.in) : c.reverse ? backward(frames, src, c.in) : forward(frames, src, c.out));

/** A recording laid over the picture: whether it shows at `t`, and where in the recording it is then. */
const showing = (o: Overlay, t: number) => o.kind === "video" && !!o.media && t >= o.start && t < o.end;
const overSrc = (o: Overlay, t: number) => o.in + (t - o.start);

/** A stretch of the edit played on its own: `from` to `to`, over and over or once. */
interface Stretch {
  from: number;
  to: number;
  loop: boolean;
}

export class Player {
  private project: EditProject;
  private t = 0;
  private playing = false;
  /** Bumped by every seek, pause and play: work started under an older token stops. */
  private token = 0;
  private frames = new Map<string, Promise<Frames>>();
  private ctx: AudioContext | null = null;
  /** Seeks: one at a time, and only the latest one asked for while another was being read. */
  private seeking = false;
  private want: number | null = null;
  /** The frames last read by a seek (two during a transition), kept so a title, filter or slider change redraws them without decoding. */
  private held: Held[] = [];
  /** The same for recordings laid over the picture, by the overlay's id. */
  private heldOver = new Map<number, Held>();
  /** Everything sounding: the music and each other sound. */
  private sound: { src: AudioBufferSourceNode; gain: GainNode }[] = [];
  /** Decoded logos by media key, and the ones being decoded. */
  private pictures = new Map<string, Picture & { image: ImageBitmap }>();
  private decoding = new Set<string>();
  /** While a change is looked at: the edit to go back to, and the playhead's time then. */
  private real: { project: EditProject; t: number } | null = null;
  /** What was last drawn at rest (the frames are the held copies), to draw again at once after a resize. */
  private lastPaint: { images: (LayerImage | null)[]; mix: Mix; t: number; videos: Map<number, Picture> } | null = null;

  constructor(private canvas: HTMLCanvasElement, project: EditProject, private opts: PlayerOptions) {
    this.project = project;
    this.ensurePictures();
  }

  /** Decode the logos the edit uses that are not decoded yet; redraw when one arrives. */
  private ensurePictures() {
    const want = new Set(this.project.overlays.flatMap((o) => (o.kind === "image" && o.media ? [o.media] : [])));
    for (const [k, pic] of this.pictures) {
      if (want.has(k)) continue;
      pic.image.close();
      this.pictures.delete(k);
    }
    for (const k of want) {
      if (this.pictures.has(k) || this.decoding.has(k)) continue;
      this.decoding.add(k);
      void this.opts
        .media(k)
        .then((b) => (b ? decodePicture(b) : Promise.reject(new Error("A picture is missing from this computer."))))
        .then((image) => {
          if (this.disposed) return image.close();
          this.pictures.set(k, { image, width: image.width, height: image.height });
          if (!this.playing) void this.seek(this.t);
        })
        .catch((e: unknown) => console.warn("A logo could not be opened for the preview.", e))
        .finally(() => this.decoding.delete(k));
    }
  }
  private disposed = false;

  get time() {
    return this.t;
  }
  get isPlaying() {
    return this.playing;
  }

  setFamilies(f: TitleFamilies) {
    this.opts.families = f;
  }

  /** A new version of the edit: carry on from the same time (restarting the sound with the new settings). */
  setProject(p: EditProject) {
    // while a change is being looked at, the new edit is what to go back to
    if (this.real) {
      this.real = { ...this.real, project: p };
      return;
    }
    this.project = p;
    this.ensurePictures();
    this.t = Math.min(this.t, totalLength(p));
    if (this.playing) {
      this.pause();
      void this.play();
    } else void this.seek(this.t);
  }

  /**
   * Give the canvas a new size. Setting a canvas's size clears it, so what was on screen is drawn
   * again at once: at rest from the frames held (at the new size and shape, a little soft until they
   * are read again), while playing from a copy of the canvas. Then the frames are read at the new size.
   */
  resize(W: number, H: number) {
    const c = this.canvas;
    if (c.width === W && c.height === H) return;
    const atRest = !this.playing && !!this.lastPaint;
    let copy: HTMLCanvasElement | null = null;
    if (!atRest && c.width > 0 && c.height > 0) {
      copy = document.createElement("canvas");
      copy.width = c.width;
      copy.height = c.height;
      copy.getContext("2d")?.drawImage(c, 0, 0);
    }
    c.width = W;
    c.height = H;
    if (atRest && this.lastPaint) this.paint(this.lastPaint.images, this.lastPaint.mix, this.lastPaint.t, this.lastPaint.videos);
    else if (copy) {
      const g = c.getContext("2d");
      if (g) {
        const r = fitContain(copy.width, copy.height, W, H);
        g.fillStyle = "#000";
        g.fillRect(0, 0, W, H);
        g.drawImage(copy, r.x, r.y, r.w, r.h);
      }
    }
    this.resized();
  }

  /** The canvas changed size: frames are read at the new size (anything reading the old ones stops first). */
  resized() {
    const wasPlaying = this.playing;
    if (wasPlaying) this.pause();
    this.token++;
    this.closeFrames();
    this.held = [];
    this.heldOver.clear();
    if (wasPlaying) void this.play();
    else void this.seek(this.t);
  }

  /**
   * Show the frame at `t`. The playhead moves at once; frames are read one at a time, and while one
   * is being read only the latest request is kept (dragging the playhead asks many times a second).
   */
  async seek(t: number) {
    if (this.playing) this.pause();
    this.t = Math.max(0, Math.min(t, totalLength(this.project)));
    this.opts.onTime(this.t);
    this.want = this.t;
    if (this.seeking) return;
    this.seeking = true;
    try {
      while (this.want !== null) {
        const target = this.want;
        this.want = null;
        await this.show(target);
      }
    } finally {
      this.seeking = false;
    }
  }

  /** Read (or reuse) the frames at `t` and draw them, unless playing, a resize or closing has taken over. */
  private async show(t: number) {
    const my = this.token;
    const { layers, mix } = layersAt(this.project, t);
    try {
      const images: (LayerImage | null)[] = [];
      const used = new Set<Held>();
      for (const L of layers) {
        const info = this.project.media[L.clip.media];
        const fps = info?.kind === "video" ? info.fps : timelineFps(this.project);
        const id = `${L.clip.media}@${this.canvas.width}x${this.canvas.height}#${Math.floor(L.src * fps + 1e-6)}`;
        // the frame already read (a title, a filter or a slider changed, not the picture): no decoding
        let h = this.held.find((x) => x.id === id && !used.has(x));
        if (!h) {
          const f = await (await this.framesFor(L.clip.media)).at(L.src);
          if (my !== this.token) return;
          h = this.held.find((x) => !used.has(x) && !layers.some((o) => x.id.startsWith(`${o.clip.media}@`) && o !== L));
          if (!h) {
            h = { id: "", canvas: document.createElement("canvas") };
            this.held.push(h);
          }
          h.id = "";
          if (f) {
            if (h.canvas.width !== f.canvas.width || h.canvas.height !== f.canvas.height) {
              h.canvas.width = f.canvas.width;
              h.canvas.height = f.canvas.height;
            }
            h.canvas.getContext("2d")?.drawImage(f.canvas, 0, 0);
            h.id = id;
          }
        }
        used.add(h);
        images.push(h.id ? { image: h.canvas, width: h.canvas.width, height: h.canvas.height, clip: L.clip, local: L.local, duration: L.duration, src: L.src } : null);
      }
      // at most two frames are kept (a transition shows two clips)
      this.held = this.held.filter((x) => used.has(x));
      // recordings laid over the picture: each one's frame for this moment, read (or kept) the same way
      const videos = new Map<number, Picture>();
      for (const o of this.project.overlays) {
        if (!showing(o, t) || !o.media) continue;
        const info = this.project.media[o.media];
        const src = overSrc(o, t);
        const id = `${o.media}@${this.canvas.width}x${this.canvas.height}#${Math.floor(src * (info?.kind === "video" ? info.fps : 30) + 1e-6)}`;
        let h = this.heldOver.get(o.id);
        if (!h || h.id !== id) {
          const f = await (await this.framesFor(o.media)).at(src);
          if (my !== this.token) return;
          if (!h) {
            h = { id: "", canvas: document.createElement("canvas") };
            this.heldOver.set(o.id, h);
          }
          h.id = "";
          if (f) {
            if (h.canvas.width !== f.canvas.width || h.canvas.height !== f.canvas.height) {
              h.canvas.width = f.canvas.width;
              h.canvas.height = f.canvas.height;
            }
            h.canvas.getContext("2d")?.drawImage(f.canvas, 0, 0);
            h.id = id;
          }
        }
        if (h.id) videos.set(o.id, { image: h.canvas, width: h.canvas.width, height: h.canvas.height });
      }
      for (const k of [...this.heldOver.keys()]) if (!videos.has(k)) this.heldOver.delete(k);
      this.paint(images, mix, t, videos);
      this.lastPaint = { images, mix, t, videos };
    } catch (e) {
      // the frames were closed under it (a resize, playing, closing the editor): the newer work draws instead
      if (my === this.token) console.warn("The editor's preview could not read a frame.", e);
    }
  }

  private paint(images: readonly (LayerImage | null)[], mix: Mix, t: number, videos?: ReadonlyMap<number, Picture>) {
    const g = this.canvas.getContext("2d");
    if (!g) return;
    this.lastBoxes = drawFrame(g, this.canvas.width, this.canvas.height, { layers: images, mix, titles: this.project.titles, overlays: this.project.overlays, pictures: this.pictures, videos, t, families: this.opts.families });
    // only at rest: while playing, nothing shows the handles
    if (!this.playing) this.reportBoxes();
  }

  private lastBoxes: Box[] = [];
  private reportBoxes() {
    const k = this.canvas.clientWidth ? this.canvas.width / this.canvas.clientWidth : 1;
    this.opts.onBoxes?.(this.lastBoxes, k);
  }

  /**
   * Play from the playhead to the end, with the music and the sounds. A change being looked at is
   * put away first. `silent`: the picture only (while a voice-over is recorded, so the microphone
   * does not hear the edit).
   */
  async play(how: { silent?: boolean } = {}) {
    if (this.playing) return;
    if (this.real) this.endPreview();
    const p = this.project;
    const total = totalLength(p);
    if (total <= 0) return;
    if (this.t >= total - 1 / timelineFps(p)) this.t = 0;
    const my = ++this.token;
    this.want = null;
    this.held = [];
    this.heldOver.clear();
    this.lastPaint = null;
    this.playing = true;
    this.opts.onPlaying(true);
    try {
      await this.run(p, { from: this.t, to: total, loop: false }, my, !how.silent);
    } finally {
      if (my === this.token) {
        this.stopSound();
        this.playing = false;
        this.opts.onPlaying(false);
        this.reportBoxes();
      }
    }
  }

  /**
   * Look at a change before it is made: `p` is the edit as it would be. Without `stretch`, the frame
   * at `at` is drawn with it (the frames already read are used again: nothing is decoded when the
   * playhead is on the clip). With one, that stretch is played, without sound, in a loop or once.
   * The edit is not changed; `endPreview` puts it back, with the playhead where it was.
   */
  preview(p: EditProject, at: number, stretch: Stretch | null) {
    if (this.playing || this.disposed) return;
    if (!this.real) this.real = { project: this.project, t: this.t };
    this.project = p;
    this.token++;
    this.opts.onPreviewing?.(true);
    if (!stretch) {
      void this.seek(at);
      return;
    }
    const my = this.token;
    void this.run(p, stretch, my, false).then(() => {
      // played once: back as it was
      if (my === this.token && !stretch.loop) this.endPreview();
    });
  }

  /** Stop looking at a change: the edit as it is, and the playhead where it was. */
  endPreview() {
    const r = this.real;
    if (!r) return;
    this.real = null;
    this.token++;
    this.project = r.project;
    this.opts.onPreviewing?.(false);
    this.ensurePictures();
    void this.seek(Math.min(r.t, totalLength(r.project)));
  }

  /** Whether a change is being looked at. */
  get previewing() {
    return !!this.real;
  }

  /** The playhead's time to work from: where it was before a change was looked at, or now. */
  get homeTime() {
    return this.real ? this.real.t : this.t;
  }

  /** Play `stretch` of `p`: with the music (playing) or silent (looking at a change). */
  private async run(p: EditProject, stretch: Stretch, my: number, sound: boolean) {
    const { from, to } = stretch;
    let clock = sound ? await this.startSound(p, from, to, my) : pageClock(from);
    if (my !== this.token) return;
    // one decoder for each clip on screen (two during a transition) and for each recording laid over
    // the picture; keyed by the clip's id, or by minus the overlay's
    const streams = new Map<number, Stream>();
    const starts = clipStarts(p);
    const warming = new Set<number>();
    const alive = () => my === this.token;
    // the next clip's decoder is started a little before it is on screen, so its first frame is
    // ready when it is (starting it at that moment showed as a hitch at every cut and transition)
    const warm = (c: Clip) => {
      if (streams.has(c.id) || warming.has(c.id)) return;
      warming.add(c.id);
      void this.framesFor(c.media)
        .then((frames) => {
          if (my !== this.token || streams.has(c.id)) return;
          streams.set(c.id, clipStream(frames, c, clipSrc(c, 0)));
        })
        .catch(() => {})
        .finally(() => warming.delete(c.id));
    };
    // looping: the next round's decoders, opened a moment before the round ends (opening them at the
    // seam held the picture for about 0.6 s at 4K, every round)
    const round: { ahead: Map<number, Stream> | null } = { ahead: null };
    const openAhead = () => {
      const next = new Map<number, Stream>();
      round.ahead = next;
      for (const L of layersAt(p, from).layers) {
        void this.framesFor(L.clip.media)
          .then((frames) => {
            const s = clipStream(frames, L.clip, L.src);
            if (my !== this.token || round.ahead !== next) s.shut();
            else next.set(L.clip.id, s);
          })
          .catch(() => {});
      }
    };
    try {
      while (my === this.token) {
        const t = clock();
        if (stretch.loop && !round.ahead && to - t < 0.75) openAhead();
        if (t >= to) {
          if (!stretch.loop) {
            this.t = to;
            this.opts.onTime(to);
            break;
          }
          // round again, from the start of the stretch, on the decoders already opened there
          for (const s of streams.values()) s.shut();
          streams.clear();
          if (round.ahead) for (const [id, s] of round.ahead) streams.set(id, s);
          round.ahead = null;
          clock = pageClock(from);
          continue;
        }
        const { layers, mix } = layersAt(p, t);
        if (!layers.length) break;
        const overs = p.overlays.filter((o) => showing(o, t));
        const upcoming = p.clips[layers[layers.length - 1].index + 1];
        const soon = upcoming && starts[layers[layers.length - 1].index + 1] - t < 0.75 && starts[layers[layers.length - 1].index + 1] < to ? upcoming : null;
        for (const [id, s] of streams) {
          if (id === soon?.id || (id > 0 ? layers.some((L) => L.clip.id === id) : overs.some((o) => o.id === -id))) continue;
          s.shut();
          streams.delete(id);
        }
        if (soon) warm(soon);
        // bring each decoder up to now, skipping frames that are already late
        const want: { id: number; media: string; src: number; open: (frames: Frames) => Stream }[] = [
          ...layers.map((L) => ({ id: L.clip.id, media: L.clip.media, src: L.src, open: (frames: Frames) => clipStream(frames, L.clip, L.src) })),
          ...overs.map((o) => ({ id: -o.id, media: o.media as string, src: overSrc(o, t), open: (frames: Frames) => forward(frames, overSrc(o, t), o.in + (o.end - o.start)) })),
        ];
        for (const w of want) {
          let s = streams.get(w.id);
          if (!s) {
            const frames = await this.framesFor(w.media);
            if (my !== this.token) break;
            s = streams.get(w.id) ?? w.open(frames);
            streams.set(w.id, s);
          }
          if (s.first) {
            await s.first.catch(() => {});
            s.first = null;
            if (my !== this.token) break;
          }
          await s.to(w.src, alive);
          if (my !== this.token) break;
        }
        if (my !== this.token) break;
        // then draw them together: a frame's picture must be used at once
        const videos = new Map<number, Picture>();
        for (const o of overs) {
          const pic = streams.get(-o.id)?.image();
          if (pic) videos.set(o.id, pic);
        }
        this.paint(
          layers.map((L) => {
            const pic = streams.get(L.clip.id)?.image();
            return pic ? { ...pic, clip: L.clip, local: L.local, duration: L.duration, src: L.src } : null;
          }),
          mix,
          t,
          videos,
        );
        this.t = t;
        this.opts.onTime(t);
        await nextFrame();
      }
    } catch (e) {
      // frames closed under the loop by a newer seek, resize or close: that work takes over
      if (my === this.token) console.warn("The editor's preview stopped.", e);
    } finally {
      for (const s of streams.values()) s.shut();
      if (round.ahead) for (const s of round.ahead.values()) s.shut();
    }
  }

  pause() {
    if (!this.playing) return;
    this.token++;
    this.stopSound();
    this.playing = false;
    this.opts.onPlaying(false);
    this.reportBoxes();
  }

  dispose() {
    this.disposed = true;
    this.real = null;
    this.pause();
    dropScratch();
    this.token++;
    for (const pic of this.pictures.values()) pic.image.close();
    this.pictures.clear();
    this.want = null;
    this.held = [];
    this.heldOver.clear();
    this.closeFrames();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  /** A recording's frames for the paused preview, large enough for a clip that fills the frame or zooms. */
  private framesFor(key: string): Promise<Frames> {
    const info = this.project.media[key];
    const W = this.canvas.width, H = this.canvas.height;
    const width = info?.kind === "video" ? Math.min(info.width, Math.round(fitCover(info.width, info.height, W, H).w * MOTION_SCALE)) : W;
    const id = `${key}@${width}`;
    let f = this.frames.get(id);
    if (!f) {
      f = this.opts.media(key).then((b) => {
        if (!b) throw new Error("A recording is missing from this computer.");
        return openFrames(b, width);
      });
      this.frames.set(id, f);
      f.catch(() => this.frames.delete(id));
    }
    return f;
  }

  private closeFrames() {
    for (const f of this.frames.values()) void f.then((x) => x.dispose()).catch(() => {});
    this.frames.clear();
  }

  /**
   * Start the music and every other sound from `t0` (when there are any) and return the clock to
   * play by: the audio device's when something sounds (it keeps time; the picture follows), the
   * page's otherwise. Each sound starts at its own place, at its volume, with its fades (`soundParts`,
   * which the export mixes from too).
   */
  private async startSound(p: EditProject, t0: number, total: number, my: number): Promise<() => number> {
    // the page's clock, started when it is handed back (not before the sounds have been read)
    const page = () => pageClock(t0);
    const parts = soundParts(p, total).filter((s) => s.at + s.length > t0 + 1e-3);
    if (!parts.length) return page();
    const buffers = await Promise.all(
      parts.map(async (s) => {
        try {
          const blob = await this.opts.media(s.media);
          return blob ? await decodeSong(s.media, blob) : null;
        } catch {
          return null;
        }
      }),
    );
    if (my !== this.token || !buffers.some(Boolean)) return page();
    const ctx = (this.ctx ??= new AudioContext());
    // a browser may hold sound until the page has been clicked: wait a moment, then play the picture without it
    await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
    if (my !== this.token || ctx.state !== "running") return page();
    const when = ctx.currentTime + 0.06;
    parts.forEach((s, i) => {
      const buffer = buffers[i];
      if (!buffer) return;
      const gain = ctx.createGain();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(gain).connect(ctx.destination);
      // how far into this sound the playhead is (below 0: it starts later)
      const into = t0 - s.at;
      const start = when + Math.max(0, -into);
      const local = Math.max(0, into);
      gain.gain.setValueAtTime(gainAt(s.curve, local), start);
      for (const pt of s.curve) if (pt.t > local) gain.gain.linearRampToValueAtTime(pt.v, start + (pt.t - local));
      src.start(start, s.offset + local);
      src.stop(start + (s.length - local));
      this.sound.push({ src, gain });
    });
    return () => t0 + Math.max(0, ctx.currentTime - when);
  }

  private stopSound() {
    const all = this.sound;
    this.sound = [];
    for (const s of all) {
      try {
        s.src.stop();
      } catch {
        /* already stopped */
      }
      s.src.disconnect();
      s.gain.disconnect();
    }
  }
}
