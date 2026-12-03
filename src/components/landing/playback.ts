/**
 * The landing page's video player, the parts with no DOM in them (MediaPlayer.tsx draws it): how a time is written,
 * which key does what, and the speeds it offers. Plain TypeScript so `npm test` can check it
 * (src/studio/landing/playback.test.ts).
 */

/** The playback speeds offered, slowest first. */
export const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/** How far one press moves: arrows and J/L, in seconds, and the volume arrows, as a fraction. */
export const SEEK_STEP = 5;
export const SEEK_STEP_LONG = 10;
export const VOLUME_STEP = 0.05;

/** `m:ss`, or `h:mm:ss` when the clip (`total`) runs an hour or more, so the readout does not change width as it plays. Anything not a finite, non-negative number reads `0:00`. */
export function formatTime(seconds: number, total = seconds): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  const long = Number.isFinite(total) && total >= 3600;
  return long ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${h * 60 + m}:${ss}`;
}

/** Words for a screen reader: "2 seconds of 6 seconds". */
export function spokenTime(seconds: number, total: number): string {
  const say = (t: number) => {
    const s = Number.isFinite(t) && t > 0 ? Math.floor(t) : 0;
    const m = Math.floor(s / 60);
    const r = s % 60;
    const parts = [m ? `${m} minute${m === 1 ? "" : "s"}` : "", r || !m ? `${r} second${r === 1 ? "" : "s"}` : ""].filter(Boolean);
    return parts.join(" ");
  };
  return `${say(seconds)} of ${say(total)}`;
}

/** The next speed up (`dir` 1) or down (-1) from `current`, staying at the ends. A speed not in the list moves to its nearest neighbour in that direction. */
export function nextRate(current: number, dir: 1 | -1): number {
  if (dir > 0) return RATES.find((r) => r > current + 1e-9) ?? RATES[RATES.length - 1];
  return [...RATES].reverse().find((r) => r < current - 1e-9) ?? RATES[0];
}

/** How the speed is written in the menu and on its button. */
export const rateLabel = (r: number) => (r === 1 ? "Normal" : `${r}×`);

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** What a key asks the player to do. */
export type PlayerAction =
  | { type: "toggle" }
  | { type: "seekBy"; seconds: number }
  | { type: "seekTo"; fraction: number }
  | { type: "seekByFraction"; fraction: number }
  | { type: "step"; frames: number }
  | { type: "volumeBy"; delta: number }
  | { type: "mute" }
  | { type: "rate"; dir: 1 | -1 }
  | { type: "loop" }
  | { type: "fullscreen" }
  | { type: "pip" };

/** The keys, YouTube's where it has one, so they are the ones people already know. Listed for the help text and the tests. */
export const SHORTCUTS: readonly { keys: string; does: string }[] = [
  { keys: "Space or K", does: "Play or pause" },
  { keys: "Left or Right", does: "Back or forward 5 seconds" },
  { keys: "J or L", does: "Back or forward 10 seconds" },
  { keys: ", or .", does: "One frame back or forward (paused)" },
  { keys: "Home, End, 0 to 9", does: "Go to the start, the end, or a tenth of the way" },
  { keys: "< or >", does: "Slower or faster" },
  { keys: "Up or Down, M", does: "Volume, mute" },
  { keys: "R", does: "Loop on or off" },
  { keys: "F, P", does: "Full screen, picture in picture" },
];

/**
 * The action for a key press, or null when the key is not the player's (it is left to the browser). Keys with Ctrl,
 * Cmd or Alt held are never taken, so the browser's own shortcuts keep working.
 */
export function keyAction(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): PlayerAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  switch (k) {
    case " ":
    case "k":
      return { type: "toggle" };
    case "ArrowLeft":
      return { type: "seekBy", seconds: -SEEK_STEP };
    case "ArrowRight":
      return { type: "seekBy", seconds: SEEK_STEP };
    case "j":
      return { type: "seekBy", seconds: -SEEK_STEP_LONG };
    case "l":
      return { type: "seekBy", seconds: SEEK_STEP_LONG };
    case "PageDown":
      return { type: "seekByFraction", fraction: -0.1 };
    case "PageUp":
      return { type: "seekByFraction", fraction: 0.1 };
    case ",":
      return { type: "step", frames: -1 };
    case ".":
      return { type: "step", frames: 1 };
    case "Home":
      return { type: "seekTo", fraction: 0 };
    case "End":
      return { type: "seekTo", fraction: 1 };
    case "<":
      return { type: "rate", dir: -1 };
    case ">":
      return { type: "rate", dir: 1 };
    case "ArrowUp":
      return { type: "volumeBy", delta: VOLUME_STEP };
    case "ArrowDown":
      return { type: "volumeBy", delta: -VOLUME_STEP };
    case "m":
      return { type: "mute" };
    case "r":
      return { type: "loop" };
    case "f":
      return { type: "fullscreen" };
    case "p":
      return { type: "pip" };
    default:
      if (/^[0-9]$/.test(k)) return { type: "seekTo", fraction: Number(k) / 10 };
      return null;
  }
}
