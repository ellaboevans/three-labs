/**
 * The watch strap's leather (PHASES "Phase 9", PRD-005), drawn into one canvas texture that runs
 * the whole length of the strap and across its width, from two close-up photographs of the real
 * strap: a rich, slightly reddish brown with soft patches of lighter and darker colour where the
 * hide has taken a patina; a fine pebbled grain with tiny dark pores; edges burnished darker; a
 * faint scuffing along the length; and a row of hand stitches near each edge, dark thread in short
 * slanted dashes. The same picture serves as the bump map, so the pebbles, pores and stitches are
 * felt by the light. The material is described as a horse-hide leather because that is what the
 * owner said it is; nothing here identifies the real hide beyond the photographs.
 *
 * Deterministic (seeded). Browser only (a canvas).
 */
import { CanvasTexture, SRGBColorSpace } from "three";
import { mulberry32 } from "../../dataviz/rng";
import { strapPoint, WATCH_MM } from "./shapes";

/** Pixels per millimetre in the texture. */
export const LEATHER_PX_PER_MM = 14;
/** Where the stitch rows sit, as a share of the strap's width from each edge, and their rhythm (mm). */
export const STITCH = { inset: 0.085, pitch: 3.3, dash: 2.2, thread: 0.42 } as const;

/** The strap's centre-line length round its loop, in millimetres. */
export function strapLengthMM(): number {
  let len = 0, prev = strapPoint(0);
  for (let i = 1; i <= 400; i++) {
    const p = strapPoint(i / 400);
    len += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
  }
  return len;
}

function parse(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (c: [number, number, number], f: number, warm = 0): string =>
  `rgb(${Math.max(0, Math.min(255, Math.round(c[0] * f + warm * 10)))},${Math.max(0, Math.min(255, Math.round(c[1] * f + warm * 2)))},${Math.max(0, Math.min(255, Math.round(c[2] * f - warm * 6)))})`;

/** The leather's texture for a base colour: `u` runs across the strap, `v` along it. */
export function strapLeatherTexture(base: string): CanvasTexture {
  const k = LEATHER_PX_PER_MM;
  const W = Math.round(WATCH_MM.strapW * k);
  const H = Math.min(4096, Math.round(strapLengthMM() * k));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const rnd = mulberry32(2026);
  const col = parse(base);

  // the hide: the colour, with soft patches of lighter and darker patina
  g.fillStyle = mix(col, 1);
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * W, y = rnd() * H, r = 40 + rnd() * 160;
    const light = rnd() < 0.5;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, light ? `rgba(255,170,110,${0.05 + rnd() * 0.1})` : `rgba(20,6,2,${0.07 + rnd() * 0.12})`);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // across the strap: a little lighter where it is raised in the middle, burnished darker at the edges
  const across = g.createLinearGradient(0, 0, W, 0);
  across.addColorStop(0, "rgba(10,3,1,0.55)");
  across.addColorStop(0.06, "rgba(10,3,1,0.3)");
  across.addColorStop(0.2, "rgba(10,3,1,0.04)");
  across.addColorStop(0.5, "rgba(255,190,130,0.07)");
  across.addColorStop(0.8, "rgba(10,3,1,0.04)");
  across.addColorStop(0.94, "rgba(10,3,1,0.3)");
  across.addColorStop(1, "rgba(10,3,1,0.55)");
  g.fillStyle = across;
  g.fillRect(0, 0, W, H);
  // faint scuffs along the length, lighter where the hide has been rubbed
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W, y = rnd() * H, len = 30 + rnd() * 170;
    g.strokeStyle = `rgba(240,160,100,${0.03 + rnd() * 0.06})`;
    g.lineWidth = 0.8 + rnd() * 2.2;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 10, y + len);
    g.stroke();
  }

  // the pebbled grain: a jittered grid of small raised cells, each lighter in the middle, with dark pores between
  const cell = 5.2;
  for (let gy = 0; gy < H; gy += cell) {
    for (let gx = 0; gx < W; gx += cell) {
      const x = gx + (rnd() - 0.5) * cell * 1.1, y = gy + (rnd() - 0.5) * cell * 1.1;
      const r = cell * (0.45 + rnd() * 0.25);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(255,185,125,${0.1 + rnd() * 0.1})`);
      gr.addColorStop(0.7, "rgba(0,0,0,0)");
      gr.addColorStop(1, `rgba(8,2,1,${0.22 + rnd() * 0.16})`);
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
      if (rnd() < 0.2) {
        g.fillStyle = "rgba(10,3,1,0.5)";
        g.beginPath();
        g.arc(x + (rnd() - 0.5) * cell, y + (rnd() - 0.5) * cell, 0.7 + rnd() * 0.5, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // the burnished edge line, just inside each edge
  g.strokeStyle = "rgba(8,2,1,0.55)";
  g.lineWidth = 2.5;
  for (const x of [W * 0.018, W * (1 - 0.018)]) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }

  // hand stitching: a row near each edge, short slanted dashes of dark thread with a lit side
  const dashes = Math.floor(H / (STITCH.pitch * k));
  for (const side of [STITCH.inset, 1 - STITCH.inset]) {
    const x = W * side;
    for (let i = 0; i < dashes; i++) {
      const y = (i + 0.5) * STITCH.pitch * k + (rnd() - 0.5) * 2;
      const len = STITCH.dash * k * (0.9 + rnd() * 0.2);
      const slant = (side < 0.5 ? 1 : -1) * 0.18 * k;
      g.lineCap = "round";
      g.strokeStyle = "rgba(255,200,150,0.35)"; // the lit side of the thread
      g.lineWidth = STITCH.thread * k * 0.9;
      g.beginPath();
      g.moveTo(x + 0.7 + slant * 0.5, y - len / 2);
      g.lineTo(x + 0.7 - slant * 0.5, y + len / 2);
      g.stroke();
      g.strokeStyle = "#1b0a05";
      g.lineWidth = STITCH.thread * k;
      g.beginPath();
      g.moveTo(x + slant * 0.5, y - len / 2);
      g.lineTo(x - slant * 0.5, y + len / 2);
      g.stroke();
    }
    // the groove the thread sits in
    g.strokeStyle = "rgba(8,2,1,0.35)";
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }

  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
