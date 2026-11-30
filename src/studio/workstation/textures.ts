/**
 * Canvas drawings for the workstation's equipment (PHASES "Phase 9", ADR-012): the laptop's
 * keyboard deck, a wireless keyboard, the chair's patterned mesh back, and brand lettering. Drawn
 * in code from pictures of the real products; deterministic (seeded). Browser only (a canvas).
 *
 * Marks and names come from `brands.ts`, the one file that has them.
 */
import { CanvasTexture, SRGBColorSpace } from "three";
import { mulberry32 } from "@/dataviz/rng";
import { CAMERA, CAMERA_LCD } from "../camera/spec";
import { BOX_MAKER, CAMERA_TEXT, drawCameraWordmark, drawLaptopMark, drawMonitorWordmark, MARKS, TETHER_LABEL } from "./brands";

function make(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}
function tex(c: HTMLCanvasElement, aniso = 8) {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/* ------------------------------------------------------------------ */
/* Keys                                                                 */
/* ------------------------------------------------------------------ */

interface Key {
  /** Width in key units. */
  u: number;
  /** The legend: main (centre) and an optional small one under it or beside it. */
  main?: string;
  top?: string;
  /** Shape: a round key (Touch ID), a half-height pair (arrows). */
  kind?: "round" | "arrow-lr" | "arrow-ud";
}
const k = (main: string, top?: string): Key => ({ u: 1, main, top });
const wide = (u: number, main: string): Key => ({ u, main });

/** The rows of a Mac keyboard in key units: 15 across. The function row is a little shorter. */
const ROWS: { h: number; keys: Key[] }[] = [
  {
    h: 0.88,
    keys: [wide(1.5, "esc"), ...["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"].map((f) => k(f)), { u: 1, kind: "round" }],
  },
  {
    h: 1,
    keys: [
      k("`", "~"), k("1", "!"), k("2", "@"), k("3", "#"), k("4", "$"), k("5", "%"), k("6", "^"), k("7", "&"), k("8", "*"), k("9", "("), k("0", ")"), k("-", "_"), k("=", "+"),
      wide(2, "delete"),
    ],
  },
  { h: 1, keys: [wide(1.5, "tab"), ..."QWERTYUIOP".split("").map((c) => k(c)), k("[", "{"), k("]", "}"), wide(1.5, "\\")] },
  { h: 1, keys: [wide(1.75, "caps lock"), ..."ASDFGHJKL".split("").map((c) => k(c)), k(";", ":"), k("'", '"'), wide(2.25, "return")] },
  { h: 1, keys: [wide(2.25, "shift"), ..."ZXCVBNM".split("").map((c) => k(c)), k(",", "<"), k(".", ">"), k("/", "?"), wide(2.75, "shift")] },
  {
    h: 1,
    keys: [k("fn"), k("control"), wide(1.25, "option"), wide(1.25, "command"), wide(5, ""), wide(1.25, "command"), wide(1.25, "option"), { u: 1, kind: "arrow-lr", main: "◄" }, { u: 1, kind: "arrow-ud" }, { u: 1, kind: "arrow-lr", main: "►" }],
  },
];

/** Draw a Mac keyboard's keys into the rectangle (x, y, w, h). Keys are black with pale legends. */
export function drawKeys(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, keyColor: string, legend: string): void {
  const totalH = ROWS.reduce((s, r) => s + r.h, 0);
  const u = w / 15;
  const pitchY = h / totalH;
  const gap = u * 0.07;
  let cy = y;
  for (const row of ROWS) {
    let cx = x;
    const kh = row.h * pitchY;
    for (const key of row.keys) {
      const kw = key.u * u;
      if (key.kind === "arrow-ud") {
        for (const half of [0, 1]) {
          g.fillStyle = keyColor;
          rr(g, cx + gap, cy + gap + half * (kh / 2), kw - gap * 2, kh / 2 - gap * 1.2, u * 0.08);
          g.fill();
          g.fillStyle = legend;
          g.font = `${u * 0.2}px Helvetica, Arial, sans-serif`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(half ? "▼" : "▲", cx + kw / 2, cy + (half ? kh * 0.75 : kh * 0.25));
        }
      } else if (key.kind === "arrow-lr") {
        g.fillStyle = keyColor;
        rr(g, cx + gap, cy + kh / 2 + gap * 0.3, kw - gap * 2, kh / 2 - gap * 1.3, u * 0.08);
        g.fill();
        g.fillStyle = legend;
        g.font = `${u * 0.2}px Helvetica, Arial, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(key.main ?? "", cx + kw / 2, cy + kh * 0.75);
      } else if (key.kind === "round") {
        g.fillStyle = keyColor;
        rr(g, cx + gap, cy + gap, kw - gap * 2, kh - gap * 2, u * 0.08);
        g.fill();
        g.strokeStyle = "rgba(200,200,205,0.45)";
        g.lineWidth = u * 0.03;
        g.beginPath();
        g.arc(cx + kw / 2, cy + kh / 2, Math.min(kw, kh) * 0.27, 0, Math.PI * 2);
        g.stroke();
      } else {
        g.fillStyle = keyColor;
        rr(g, cx + gap, cy + gap, kw - gap * 2, kh - gap * 2, u * 0.08);
        g.fill();
        g.fillStyle = legend;
        g.textAlign = "center";
        g.textBaseline = "middle";
        const main = key.main ?? "";
        if (main.length > 1) {
          // a word: small, at the bottom of a wide key, or centred on a standard one
          g.font = `${u * 0.17}px Helvetica, Arial, sans-serif`;
          const bottom = key.u >= 1.4 ? cy + kh * 0.7 : cy + kh * 0.62;
          g.textAlign = key.u >= 1.4 && !/^F\d+$/.test(main) ? "left" : "center";
          g.fillText(main, g.textAlign === "left" ? cx + gap * 3 : cx + kw / 2, bottom);
        } else if (key.top) {
          g.font = `${u * 0.2}px Helvetica, Arial, sans-serif`;
          g.fillText(key.top, cx + kw / 2, cy + kh * 0.33);
          g.fillText(main, cx + kw / 2, cy + kh * 0.66);
        } else {
          g.font = `${u * 0.27}px Helvetica, Arial, sans-serif`;
          g.fillText(main, cx + kw / 2, cy + kh * 0.52);
        }
      }
      cx += kw;
    }
    cy += kh;
  }
}

/* ------------------------------------------------------------------ */
/* The laptop's deck                                                    */
/* ------------------------------------------------------------------ */

const PX_PER_M = 3200;

/**
 * The laptop's top surface, `w` by `d` metres: Space Black aluminium with the keyboard in its well,
 * a speaker grille down each side of it, the large trackpad, and a round Touch ID key. Proportions
 * are measured off a top-down picture of the 14-inch model.
 */
export function deckTexture(w: number, d: number): CanvasTexture {
  const W = Math.round(w * PX_PER_M), H = Math.round(d * PX_PER_M);
  const { c, g } = make(W, H);
  const rnd = mulberry32(14);
  g.fillStyle = "#303135";
  g.fillRect(0, 0, W, H);
  // a fine grain in the anodised metal
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < W * H; i++) {
    const n = (rnd() - 0.5) * 7;
    img.data[i * 4] += n;
    img.data[i * 4 + 1] += n;
    img.data[i * 4 + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const sx = (v: number) => (v / 875) * W; // positions below are in pixels of an 875-wide picture of the deck
  const sy = (v: number) => (v / 617) * H;
  // the keyboard well
  g.fillStyle = "#0e0e10";
  rr(g, sx(47), sy(47), sx(782), sy(318), sx(7));
  g.fill();
  drawKeys(g, sx(55), sy(55), sx(766), sy(302), "#1b1c1f", "#c9cacd");
  // speaker grilles either side of the keys
  g.fillStyle = "#17181a";
  for (const gx of [8, 846]) {
    for (let y = 60; y < 360; y += 5) {
      for (let x = 0; x < 3; x++) {
        g.beginPath();
        g.arc(sx(gx + x * 6), sy(y), sx(1.5), 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // the trackpad: a shade off the deck, with a soft edge
  g.fillStyle = "#2c2d31";
  rr(g, sx(256), sy(377), sx(363), sy(225), sx(8));
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.07)";
  g.lineWidth = sx(1.5);
  g.stroke();
  // the notch at the front edge, where the lid is opened from
  g.fillStyle = "#222327";
  rr(g, sx(340), sy(609), sx(195), sy(8), sx(4));
  g.fill();
  return tex(c);
}

/** A wireless keyboard's top: black keys on a black aluminium body, the number-pad-free layout. */
export function wirelessKeyboardTexture(w: number, d: number): CanvasTexture {
  const W = Math.round(w * PX_PER_M), H = Math.round(d * PX_PER_M);
  const { c, g } = make(W, H);
  g.fillStyle = "#1c1d20";
  g.fillRect(0, 0, W, H);
  drawKeys(g, W * 0.012, H * 0.03, W * 0.976, H * 0.94, "#0c0c0d", "#b9babe");
  return tex(c);
}

/* ------------------------------------------------------------------ */
/* The chair's mesh back and headrest                                   */
/* ------------------------------------------------------------------ */

/**
 * The backrest's mesh: black, with rows of pale-grey chevron bars, the way the reference picture's
 * back is patterned, and a fine weave over all of it.
 */
export function chairMeshTexture(): CanvasTexture {
  const W = 512, H = 640;
  const { c, g } = make(W, H);
  g.fillStyle = "#0d0d0f";
  g.fillRect(0, 0, W, H);
  // chevron bars: ^-shaped, a pale grey with a darker lower edge
  const bars = 13;
  for (let i = 0; i < bars; i++) {
    const y = 30 + i * 46;
    // the bars narrow toward the waist and widen again below it
    const waist = 1 - 0.18 * Math.exp(-((i - 7) ** 2) / 10);
    const half = 200 * waist;
    g.lineJoin = "round";
    g.lineCap = "round";
    g.strokeStyle = "#4a4c52";
    g.lineWidth = 17;
    g.beginPath();
    g.moveTo(W / 2 - half, y + 22);
    g.lineTo(W / 2, y);
    g.lineTo(W / 2 + half, y + 22);
    g.stroke();
    g.strokeStyle = "#2c2d31";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(W / 2 - half, y + 29);
    g.lineTo(W / 2, y + 7);
    g.lineTo(W / 2 + half, y + 29);
    g.stroke();
  }
  // the weave
  g.fillStyle = "rgba(0,0,0,0.5)";
  for (let y = 0; y < H; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < W; x += 4) g.fillRect(x, y, 1.4, 1.4);
  return tex(c);
}

/* ------------------------------------------------------------------ */
/* Brand lettering                                                      */
/* ------------------------------------------------------------------ */

/** The monitor's wordmark on a transparent canvas, `color` on nothing. */
export function monitorWordmarkTexture(color: string): CanvasTexture | null {
  if (!MARKS.monitor) return null;
  const { c, g } = make(512, 128);
  drawMonitorWordmark(g, 512, 128, color);
  return tex(c);
}

/** The lid logo, on a transparent canvas. */
export function laptopMarkTexture(color: string): CanvasTexture | null {
  if (!MARKS.laptop) return null;
  const { c, g } = make(256, 256);
  drawLaptopMark(g, 256, 256, color);
  return tex(c);
}

/** Stencilled capitals on a transparent canvas (the size on an apple box, the maker's name on its side). */
export function stencilTexture(word: string, w = 512, h = 256, size = 150): CanvasTexture {
  const { c, g } = make(w, h);
  g.fillStyle = "#14110d";
  g.font = `900 ${size}px Arial Black, Impact, Helvetica, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(word, w / 2, h * 0.52, w * 0.92);
  g.globalCompositeOperation = "destination-out";
  for (let x = 40; x < w - 30; x += Math.max(40, Math.round(w / 8))) g.fillRect(x, h * 0.15, Math.max(2, w / 170), h * 0.7);
  return tex(c);
}

/** The maker's name stencilled on an apple box's side, or null when marks are off. */
export function boxMakerTexture(): CanvasTexture | null {
  return MARKS.boxes ? stencilTexture(BOX_MAKER, 640, 128, 100) : null;
}

/** The label on the tether extender, white capitals on its dark case. */
export function tetherLabelTexture(): CanvasTexture | null {
  if (!MARKS.tether) return null;
  const { c, g } = make(256, 128);
  g.fillStyle = "#e8731a";
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#111";
  g.font = "700 30px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(TETHER_LABEL, 128, 50, 230);
  g.font = "600 20px Arial, Helvetica, sans-serif";
  g.fillText("ACTIVE EXTENSION", 128, 88, 230);
  return tex(c);
}

/** The maker's name for the front of the camera body, on a transparent canvas. */
export function cameraMakerTexture(): CanvasTexture | null {
  if (!MARKS.camera) return null;
  const { c, g } = make(256, 64);
  drawCameraWordmark(g, 256, 64, "#e4e4e6");
  return tex(c);
}

/** The model name for the grip, and the lens's own line of lettering for its barrel. Each on a transparent canvas. */
export function cameraModelTexture(): CanvasTexture | null {
  if (!MARKS.camera) return null;
  const { c, g } = make(256, 64);
  g.fillStyle = "#c6c6ca";
  g.font = "700 40px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(CAMERA_TEXT.model, 128, 34, 230);
  return tex(c);
}
export function lensTextTexture(): CanvasTexture | null {
  if (!MARKS.camera) return null;
  const { c, g } = make(1024, 64);
  g.fillStyle = "#e9e9eb";
  g.font = "600 38px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(CAMERA_TEXT.lens, 512, 34, 980);
  return tex(c);
}

/* ------------------------------------------------------------------ */
/* The camera's back: the rubber, the buttons and the rear screen       */
/* ------------------------------------------------------------------ */

/**
 * The back plate of the camera body: textured black rubber with the buttons, their legends, the big
 * dial with its centre button, and the maker's name under the screen. The screen's own picture is a
 * separate texture on top. 10 px per millimetre.
 */
export function cameraBackTexture(): CanvasTexture {
  const W = Math.round(CAMERA.body.w * 10000), H = Math.round(CAMERA.core.h * 10000);
  const { c, g } = make(W, H);
  const rnd = mulberry32(55);
  g.fillStyle = "#121214";
  g.fillRect(0, 0, W, H);
  // pebbled rubber
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "0,0,0"},${0.025 + rnd() * 0.05})`;
    g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 2, 2 + rnd() * 2);
  }
  const X = (xm: number) => (xm + CAMERA.body.w / 2) * 10000;
  const Y = (ym: number) => (CAMERA.core.h / 2 - ym) * 10000;
  const R = (rm: number) => rm * 10000;
  const button = (xm: number, ym: number, rm: number, legend?: string, legendAt: "above" | "below" | "right" = "above", fill = "#1d1e21") => {
    g.fillStyle = "rgba(0,0,0,0.5)";
    g.beginPath();
    g.arc(X(xm), Y(ym) + 2, R(rm) + 2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = fill;
    g.beginPath();
    g.arc(X(xm), Y(ym), R(rm), 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.14)";
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(X(xm), Y(ym), R(rm) - 1, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
    if (legend) {
      g.fillStyle = "rgba(235,235,238,0.88)";
      g.font = "600 17px Arial, Helvetica, sans-serif";
      g.textAlign = legendAt === "right" ? "left" : "center";
      g.textBaseline = "middle";
      const lx = legendAt === "right" ? X(xm) + R(rm) + 6 : X(xm);
      const ly = legendAt === "above" ? Y(ym) - R(rm) - 12 : legendAt === "below" ? Y(ym) + R(rm) + 12 : Y(ym);
      g.fillText(legend, lx, ly);
    }
  };
  const icon = (xm: number, ym: number, draw: (g: CanvasRenderingContext2D) => void) => {
    g.save();
    g.translate(X(xm), Y(ym));
    g.strokeStyle = "#d8d8dc";
    g.fillStyle = "#d8d8dc";
    g.lineWidth = 2.2;
    draw(g);
    g.restore();
  };
  // the screen's bezel: a slightly raised dark frame the screen sits in
  g.fillStyle = "#050506";
  rr(g, X(CAMERA_LCD.x) - R(CAMERA_LCD.w / 2 + 0.003), Y(CAMERA_LCD.y) - R(CAMERA_LCD.h / 2 + 0.003), R(CAMERA_LCD.w + 0.006), R(CAMERA_LCD.h + 0.006), 8);
  g.fill();
  // the maker's name under the screen
  const wm = make(240, 56);
  drawCameraWordmark(wm.g, 240, 56, "#e6e6e8");
  g.drawImage(wm.c, X(CAMERA_LCD.x) - 70, Y(CAMERA_LCD.y - CAMERA_LCD.h / 2) + 16, 140, 33);
  // top row, left of the viewfinder: the menu and info buttons
  button(-0.053, 0.0285, 0.0046, "MENU", "below");
  button(-0.04, 0.0285, 0.0046, "INFO.", "below");
  // right of the viewfinder: the live-view button, and the focus buttons
  button(0.022, 0.0265, 0.0072, "START/STOP", "below", "#222428");
  button(0.0405, 0.0305, 0.0046, "AF-ON", "above");
  button(0.0505, 0.0305, 0.0046);
  button(0.06, 0.0305, 0.0046);
  // the column right of the screen: zoom, playback; and the trash button below
  button(0.0285, 0.009, 0.0046);
  icon(0.0285, 0.009, (q) => {
    q.beginPath();
    q.arc(-1, -1, 4.5, 0, Math.PI * 2);
    q.moveTo(2.4, 2.4);
    q.lineTo(6, 6);
    q.stroke();
  });
  button(0.0285, -0.0015, 0.0046);
  icon(0.0285, -0.0015, (q) => {
    q.beginPath();
    q.moveTo(-3, -4);
    q.lineTo(5, 0);
    q.lineTo(-3, 4);
    q.closePath();
    q.fill();
  });
  button(0.0385, 0.0045, 0.0046);
  icon(0.0385, 0.0045, (q) => {
    q.strokeRect(-4.5, -4.5, 9, 9);
  });
  button(0.0285, -0.0285, 0.0046);
  icon(0.0285, -0.0285, (q) => {
    q.strokeRect(-3.5, -3, 7, 8);
    q.beginPath();
    q.moveTo(-5, -3.5);
    q.lineTo(5, -3.5);
    q.stroke();
  });
  // the big dial: a toothed ring with its centre button
  const dx = X(0.0475), dy = Y(-0.0115);
  g.fillStyle = "#17181b";
  g.beginPath();
  g.arc(dx, dy, R(0.0185), 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#26272b";
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    g.fillRect(dx + Math.cos(a) * R(0.0165) - 2, dy + Math.sin(a) * R(0.0165) - 4, 4, 8);
  }
  g.fillStyle = "#1c1d20";
  g.beginPath();
  g.arc(dx, dy, R(0.0118), 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.18)";
  g.lineWidth = 2;
  g.beginPath();
  g.arc(dx, dy, R(0.0118), 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#e4e4e8";
  g.font = "700 22px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("SET", dx, dy);
  // the lock switch's legend, bottom right
  g.fillStyle = "rgba(235,235,238,0.8)";
  g.font = "600 17px Arial, Helvetica, sans-serif";
  g.textAlign = "left";
  g.fillText("LOCK\u25B8", X(0.0295), Y(-0.0345));
  return tex(c);
}

/** The camera's rear screen (3:2): the latest picture, with the shooting details over it. */
export function createCameraLcd() {
  const W = 660, H = 440;
  const { c, g } = make(W, H);
  const texture = tex(c);
  const draw = (photo: HTMLCanvasElement | null) => {
    g.fillStyle = "#050507";
    g.fillRect(0, 0, W, H);
    if (photo) {
      const ar = photo.width / photo.height;
      let dh = H - 12, dw = dh * ar;
      if (dw > W - 12) {
        dw = W - 12;
        dh = dw / ar;
      }
      g.drawImage(photo, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
    // the playback overlay
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fillRect(0, 0, W, 34);
    g.fillRect(0, H - 34, W, 34);
    g.fillStyle = "#ececef";
    g.font = "600 21px Arial, Helvetica, sans-serif";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText("1/125   F5.6   ISO 100", 14, 17);
    g.textAlign = "right";
    g.fillText("\u25B6   1/1", W - 14, 17);
    g.textAlign = "left";
    g.fillText("IMG_0001.CR3", 14, H - 17);
    g.textAlign = "right";
    g.fillText("RAW   45.0M", W - 14, H - 17);
    texture.needsUpdate = true;
  };
  draw(null);
  return { texture, draw, dispose: () => texture.dispose() };
}

