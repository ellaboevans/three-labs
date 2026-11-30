/**
 * The real equipment the tether workstation is modelled on (PHASES "Phase 9", RULES 10 as amended
 * 2026-11-30, ADR-012).
 *
 * The owner asked for the monitor, the laptop and the other equipment to look as close to the real
 * products as possible, names and logos included, in a non-commercial learning project, with a
 * privacy and credits note on the entry screen saying so. So, as with the watch (RULES 6), the
 * brand names and their marks live in THIS ONE FILE: to take them down, empty `EQUIPMENT` and set
 * `MARKS` to false, and nothing else changes (a test checks that no other source file names them).
 * The marks are drawn by hand from pictures of the products, not copied from the makers' artwork or
 * files, so they are close, not exact.
 *
 * What carries a mark, and what does not: the monitor and its hood (wordmark), the laptop (the
 * logo on the lid), the tether cable's in-line extender (a label), the apple boxes (the maker's name
 * stencilled on the side). The task chair has no maker's name on it in the reference picture and
 * none is drawn; the keyboard and the hotkey puck show no mark from above.
 */
export interface Equipment {
  /** The company whose product it is modelled on. */
  brand: string;
  /** What in the studio is modelled on it. */
  what: string;
}

export const EQUIPMENT: Equipment[] = [
  { brand: "BenQ", what: "the PhotoVue photo-editing monitor, its shading hood and its wireless hotkey puck, on the tether desk" },
  { brand: "Apple", what: "the 14-inch MacBook Pro in Space Black and the Magic Keyboard on the tether desk" },
  { brand: "Tether Tools", what: "the high-visibility orange TetherPro tether cable and its in-line extender" },
  { brand: "Matthews", what: "the lettering on the apple boxes beside the desk" },
];

/** What the privacy and credits note says about every one of them. */
export const EQUIPMENT_DISCLAIMER =
  "These are unofficial models made by hand for realism in a non-commercial learning project. Every name, logo and design belongs to its owner. Nothing here is made, approved, sponsored or endorsed by any of these companies, and the models are not their products, drawings or files.";

/** The chair has no maker's mark; it is modelled on a retail listing for a black mesh high-back office chair. */
export const CHAIR_NOTE = "The task chair is modelled on a black mesh high-back office chair from a retail listing. It carries no maker's name here.";

/** Switch the drawn marks off in one place (the shapes stay; only the lettering and logos go). */
export const MARKS = { monitor: true, laptop: true, tether: true, boxes: true } as const;

/** The lettering stencilled on the apple boxes, and on the tether extender's label. */
export const BOX_MAKER = "MATTHEWS";
export const TETHER_LABEL = "TETHER TOOLS";

/** The wordmark on the monitor: bold rounded capitals-and-lowercase, with the Q's tail. */
export function drawMonitorWordmark(g: CanvasRenderingContext2D, w: number, h: number, color: string): void {
  if (!MARKS.monitor) return;
  g.clearRect(0, 0, w, h);
  g.fillStyle = color;
  g.font = `700 ${h * 0.82}px "Arial Rounded MT Bold", "Trebuchet MS", Arial, sans-serif`;
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const text = "BenQ";
  const tw = g.measureText(text).width;
  g.save();
  g.translate((w - tw * 0.96) / 2, h * 0.78);
  g.scale(0.96, 1);
  g.fillText(text, 0, 0);
  g.restore();
  // the Q's little tail
  g.strokeStyle = color;
  g.lineWidth = h * 0.07;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo((w + tw * 0.96) / 2 - h * 0.1, h * 0.7);
  g.lineTo((w + tw * 0.96) / 2 + h * 0.02, h * 0.92);
  g.stroke();
}

/** The laptop's lid mark: a simple silhouette of a bitten fruit with a leaf, centred in the box. */
export function drawLaptopMark(g: CanvasRenderingContext2D, w: number, h: number, color: string): void {
  if (!MARKS.laptop) return;
  g.clearRect(0, 0, w, h);
  g.fillStyle = color;
  const cx = w / 2, s = Math.min(w, h * 0.92);
  const P = (x: number, y: number) => [cx + x * s, h * 0.5 + y * s] as const;
  g.beginPath();
  // body: two lobes meeting at a notch at the top, a bite out of the right
  g.moveTo(...P(0, -0.3));
  g.bezierCurveTo(...P(-0.12, -0.42), ...P(-0.46, -0.34), ...P(-0.46, -0.02));
  g.bezierCurveTo(...P(-0.46, 0.26), ...P(-0.3, 0.5), ...P(-0.17, 0.5));
  g.bezierCurveTo(...P(-0.08, 0.5), ...P(-0.04, 0.46), ...P(0, 0.46));
  g.bezierCurveTo(...P(0.04, 0.46), ...P(0.09, 0.5), ...P(0.18, 0.5));
  g.bezierCurveTo(...P(0.32, 0.5), ...P(0.46, 0.26), ...P(0.46, 0.06));
  g.bezierCurveTo(...P(0.34, 0.0), ...P(0.3, -0.12), ...P(0.4, -0.2));
  g.bezierCurveTo(...P(0.32, -0.34), ...P(0.1, -0.4), ...P(0, -0.3));
  g.fill();
  // the leaf
  g.beginPath();
  g.moveTo(...P(0.02, -0.34));
  g.bezierCurveTo(...P(0.02, -0.46), ...P(0.12, -0.54), ...P(0.24, -0.55));
  g.bezierCurveTo(...P(0.24, -0.43), ...P(0.14, -0.33), ...P(0.02, -0.34));
  g.fill();
}
