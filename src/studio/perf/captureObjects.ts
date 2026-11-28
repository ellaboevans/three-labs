/**
 * Development only. Objects for the Phase 3 picture test set (ADR-006 §10): rendered in the
 * studio's light to transparent PNGs, they stand in for product photos. Round things, flat things
 * and deliberately awkward ones. All printed names are made up (RULES 10).
 *
 * Units are the set's: about 1–1.8 tall, base at y = 0, front facing +z. Plain three.js.
 */
import {
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
} from "three";

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
function canvasTex(w: number, h: number, draw: Draw): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial(o);
const phys = (o: ConstructorParameters<typeof MeshPhysicalMaterial>[0]) => new MeshPhysicalMaterial(o);
const mesh = (g: BufferGeometry, m: Material | Material[], f?: (x: Mesh) => void) => {
  const x = new Mesh(g, m);
  f?.(x);
  return x;
};
const lathe = (pts: [number, number][], seg = 96) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg);
const group = (...kids: Mesh[]) => {
  const g = new Group();
  kids.forEach((k) => g.add(k));
  return g;
};
/** A label band round a cylinder, facing the front. */
function band(r: number, y: number, h: number, arc: number, tex: CanvasTexture, rough = 0.6) {
  return mesh(new CylinderGeometry(r, r, h, 96, 1, true, -arc / 2, arc), std({ map: tex, roughness: rough }), (m) => (m.position.y = y));
}
const text = (g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, colour: string, font = "Georgia, serif", weight = "600") => {
  g.fillStyle = colour;
  g.font = `${weight} ${size}px ${font}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(s, x, y);
};

export const CAPTURE_OBJECTS: Record<string, () => Group> = {
  /* ---------------- round things ---------------- */
  jar: () => {
    const glass = phys({ color: "#c77a1c", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
    const body = mesh(lathe([[0.001, 0], [0.44, 0], [0.5, 0.06], [0.52, 0.2], [0.52, 0.78], [0.47, 0.9], [0.36, 0.95], [0.36, 1.0], [0.001, 1.0]]), glass);
    const lid = mesh(lathe([[0.001, 0.98], [0.4, 0.98], [0.41, 1.0], [0.41, 1.16], [0.39, 1.19], [0.001, 1.19]]), std({ color: "#b59545", metalness: 1, roughness: 0.3 }));
    const label = band(0.525, 0.5, 0.42, 2.6, canvasTex(1024, 400, (g, w, h) => {
      g.fillStyle = "#f3ead6";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#3a2a14";
      g.lineWidth = 8;
      g.strokeRect(30, 30, w - 60, h - 60);
      text(g, "MEADOWBEE", w / 2, h * 0.42, 110, "#3a2a14");
      text(g, "wildflower honey", w / 2, h * 0.7, 54, "#7a5a24", "Georgia, serif", "400");
    }));
    return group(body, lid, label);
  },
  can: () => {
    const tex = canvasTex(1024, 512, (g, w, h) => {
      g.fillStyle = "#1c6fb6";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? "#ffffff" : "#f6c445";
        g.fillRect(0, 70 + i * 14, w, 7);
      }
      text(g, "FIZZLO", w / 2, h * 0.55, 150, "#ffffff", "Arial Black, Arial, sans-serif", "900");
      text(g, "lemon & lime", w / 2, h * 0.78, 48, "#f6c445", "Arial, sans-serif", "700");
    });
    const body = mesh(new CylinderGeometry(0.33, 0.33, 1.02, 96, 1, true), std({ map: tex, metalness: 0.55, roughness: 0.32 }), (m) => (m.position.y = 0.6));
    const ends = mesh(lathe([[0.001, 0], [0.26, 0], [0.3, 0.02], [0.33, 0.09], [0.33, 0.09], [0.001, 0.09]]), std({ color: "#c9ccd1", metalness: 1, roughness: 0.25 }));
    const top = mesh(lathe([[0.33, 1.1], [0.31, 1.14], [0.28, 1.16], [0.26, 1.13], [0.001, 1.13]]), std({ color: "#c9ccd1", metalness: 1, roughness: 0.25 }));
    return group(body, ends, top);
  },
  candle: () => {
    const wax = phys({ color: "#efe6d2", roughness: 0.55, sheen: 0.4 });
    const body = mesh(lathe([[0.001, 0], [0.4, 0], [0.41, 0.02], [0.41, 0.96], [0.39, 1.0], [0.3, 0.97], [0.12, 0.95], [0.001, 0.95]]), wax);
    const wick = mesh(new CylinderGeometry(0.012, 0.012, 0.12, 12), std({ color: "#1a1a1a", roughness: 0.9 }), (m) => (m.position.y = 1.0));
    const stripe = band(0.412, 0.25, 0.08, Math.PI * 2, canvasTex(512, 32, (g, w, h) => {
      g.fillStyle = "#a8462c";
      g.fillRect(0, 0, w, h);
    }), 0.6);
    return group(body, wick, stripe);
  },
  vase: () => {
    const pts: [number, number][] = [[0.001, 0]];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      pts.push([0.22 + 0.24 * Math.sin(t * Math.PI * 1.05) + 0.07 * Math.sin(t * Math.PI * 3.2 + 0.4), t * 1.5]);
    }
    pts.push([0.17, 1.52], [0.001, 1.52]);
    return group(mesh(lathe(pts), phys({ color: "#2f7d7a", roughness: 0.22, clearcoat: 0.8 })));
  },
  goblet: () => {
    const pts: [number, number][] = [[0.001, 0], [0.32, 0], [0.33, 0.03], [0.1, 0.06], [0.05, 0.12], [0.04, 0.55], [0.08, 0.66], [0.25, 0.78], [0.36, 1.0], [0.38, 1.2], [0.37, 1.32], [0.001, 1.32]];
    return group(mesh(lathe(pts), phys({ color: "#e9eef0", roughness: 0.32, clearcoat: 0.6 })));
  },
  lipstick: () => {
    const gold = std({ color: "#c9a45c", metalness: 1, roughness: 0.2 });
    const tube = mesh(lathe([[0.001, 0], [0.17, 0], [0.18, 0.02], [0.18, 0.78], [0.16, 0.8], [0.001, 0.8]]), gold);
    const inner = mesh(lathe([[0.13, 0.8], [0.14, 0.8], [0.14, 0.95], [0.001, 0.95]]), std({ color: "#20201f", metalness: 0.6, roughness: 0.3 }));
    const bullet = mesh(lathe([[0.001, 0.95], [0.12, 0.95], [0.12, 1.22], [0.1, 1.32], [0.06, 1.38], [0.001, 1.4]]), phys({ color: "#a3122e", roughness: 0.25, clearcoat: 0.7 }));
    return group(tube, inner, bullet);
  },
  spray: () => {
    const tex = canvasTex(1024, 512, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "#f2f4f6");
      gr.addColorStop(1, "#c9d6e4");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      text(g, "AIRLUME", w / 2, h * 0.4, 110, "#203a5c", "Arial, sans-serif", "800");
      text(g, "fresh linen", w / 2, h * 0.62, 50, "#4b6a8f", "Arial, sans-serif", "400");
    });
    const body = mesh(new CylinderGeometry(0.3, 0.3, 1.0, 96, 1, true), std({ map: tex, metalness: 0.3, roughness: 0.35 }), (m) => (m.position.y = 0.52));
    const base = mesh(lathe([[0.001, 0], [0.27, 0], [0.3, 0.02], [0.3, 0.03], [0.001, 0.03]]), std({ color: "#b8bec6", metalness: 1, roughness: 0.3 }));
    const shoulder = mesh(lathe([[0.3, 1.02], [0.29, 1.08], [0.22, 1.14], [0.12, 1.17], [0.001, 1.17]]), std({ color: "#b8bec6", metalness: 1, roughness: 0.3 }));
    const cap = mesh(lathe([[0.001, 1.14], [0.2, 1.14], [0.21, 1.2], [0.2, 1.38], [0.16, 1.43], [0.001, 1.44]]), phys({ color: "#203a5c", roughness: 0.3, clearcoat: 0.6 }));
    return group(body, base, shoulder, cap);
  },
  ornament: () => {
    const ball = mesh(new SphereGeometry(0.55, 96, 64), phys({ color: "#b1122a", metalness: 0.6, roughness: 0.18, clearcoat: 1 }), (m) => (m.position.y = 0.55));
    const cap = mesh(new CylinderGeometry(0.12, 0.13, 0.12, 48), std({ color: "#c9a45c", metalness: 1, roughness: 0.25 }), (m) => (m.position.y = 1.13));
    const knob = mesh(new SphereGeometry(0.05, 24, 16), std({ color: "#c9a45c", metalness: 1, roughness: 0.25 }), (m) => (m.position.y = 1.22));
    return group(ball, cap, knob);
  },
  cup: () => {
    const paper = std({ color: "#f4f1ea", roughness: 0.8 });
    const body = mesh(lathe([[0.001, 0], [0.3, 0], [0.31, 0.02], [0.42, 1.0], [0.001, 1.0]]), paper);
    const sleeveTex = canvasTex(1024, 256, (g, w, h) => {
      g.fillStyle = "#9a6b3e";
      g.fillRect(0, 0, w, h);
      text(g, "DAILY GRIND", w / 2, h / 2, 90, "#f4e7d3", "Arial, sans-serif", "800");
    });
    const sleeve = mesh(new CylinderGeometry(0.39, 0.345, 0.36, 96, 1, true, -1.3, 2.6), std({ map: sleeveTex, roughness: 0.85 }), (m) => (m.position.y = 0.52));
    const sleeveBack = mesh(new CylinderGeometry(0.389, 0.344, 0.36, 96, 1, true, 1.3, Math.PI * 2 - 2.6), std({ color: "#9a6b3e", roughness: 0.85 }), (m) => (m.position.y = 0.52));
    const lid = mesh(lathe([[0.001, 0.99], [0.44, 0.99], [0.45, 1.03], [0.43, 1.06], [0.4, 1.06], [0.38, 1.1], [0.001, 1.11]]), std({ color: "#232326", roughness: 0.4 }));
    return group(body, sleeve, sleeveBack, lid);
  },
  top: () => {
    const tex = canvasTex(1024, 256, (g, w, h) => {
      const c = ["#d7263d", "#f4d35e", "#1b998b", "#3a3a8c"];
      for (let i = 0; i < 16; i++) {
        g.fillStyle = c[i % 4];
        g.fillRect((i * w) / 16, 0, w / 16 + 1, h);
      }
    });
    const pts: [number, number][] = [[0.001, 0], [0.04, 0.02], [0.5, 0.62], [0.55, 0.7], [0.5, 0.76], [0.08, 0.84], [0.06, 1.15], [0.04, 1.2], [0.001, 1.2]];
    return group(mesh(lathe(pts), std({ map: tex, roughness: 0.35 })));
  },
  flask: () => {
    // a tall bottle with square shoulders, shot straight on (no top or base showing)
    const glass = phys({ color: "#2f5d3a", roughness: 0.1, clearcoat: 1 });
    const body = mesh(lathe([[0.001, 0], [0.36, 0], [0.38, 0.03], [0.38, 1.25], [0.33, 1.32], [0.13, 1.36], [0.12, 1.4], [0.12, 1.6], [0.001, 1.6]]), glass);
    const cap = mesh(lathe([[0.001, 1.58], [0.13, 1.58], [0.135, 1.6], [0.135, 1.74], [0.001, 1.74]]), std({ color: "#111", roughness: 0.4 }));
    const label = band(0.385, 0.65, 0.5, 2.2, canvasTex(1024, 512, (g, w, h) => {
      g.fillStyle = "#f6f1e3";
      g.fillRect(0, 0, w, h);
      text(g, "OLD HOLLOW", w / 2, h * 0.38, 96, "#2f2a20");
      text(g, "small batch", w / 2, h * 0.65, 50, "#6a5b3a", "Georgia, serif", "400");
    }));
    return group(body, cap, label);
  },
  jug: () => {
    const ceramic = phys({ color: "#d9cdb6", roughness: 0.35, clearcoat: 0.5 });
    const body = mesh(lathe([[0.001, 0], [0.4, 0], [0.45, 0.1], [0.48, 0.5], [0.4, 0.9], [0.22, 1.05], [0.2, 1.2], [0.001, 1.2]]), ceramic);
    const handle = mesh(new TorusGeometry(0.26, 0.05, 16, 48, Math.PI * 1.25), ceramic, (m) => {
      m.position.set(0.52, 0.7, 0);
      m.rotation.z = -Math.PI * 0.62;
    });
    return group(body, handle);
  },

  /* ---------------- flat things ---------------- */
  ticket: () => {
    const tex = canvasTex(1024, 512, (g, w, h) => {
      g.fillStyle = "#fbf3e4";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#e4572e";
      g.fillRect(0, 0, w * 0.3, h);
      text(g, "ADMIT", w * 0.15, h * 0.35, 64, "#fff", "Arial, sans-serif", "900");
      text(g, "ONE", w * 0.15, h * 0.55, 64, "#fff", "Arial, sans-serif", "900");
      text(g, "NIGHT ORCHESTRA", w * 0.65, h * 0.3, 54, "#29335c", "Arial, sans-serif", "800");
      text(g, "row F · seat 12", w * 0.65, h * 0.5, 40, "#29335c", "Arial, sans-serif", "400");
      for (let i = 0; i < 42; i++) {
        g.fillStyle = "#222";
        g.fillRect(w * 0.42 + i * 11, h * 0.68, (i * 7) % 3 + 2, h * 0.2);
      }
    });
    return group(mesh(new BoxGeometry(1.4, 0.7, 0.01), [std({ color: "#eee" }), std({ color: "#eee" }), std({ color: "#eee" }), std({ color: "#eee" }), std({ map: tex, roughness: 0.7 }), std({ color: "#ddd" })], (m) => (m.position.y = 0.35)));
  },
  book: () => {
    const tex = canvasTex(512, 720, (g, w, h) => {
      g.fillStyle = "#121212";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#d8c08a";
      g.fillRect(28, 28, w - 56, h - 56);
      g.fillStyle = "#1e3d59";
      g.fillRect(44, 44, w - 88, h - 88);
      text(g, "THE", w / 2, h * 0.3, 54, "#d8c08a");
      text(g, "LIGHTHOUSE", w / 2, h * 0.4, 62, "#d8c08a");
      text(g, "KEEPER", w / 2, h * 0.5, 62, "#d8c08a");
      text(g, "A. N. Author", w / 2, h * 0.82, 34, "#d8c08a", "Georgia, serif", "400");
    });
    const pages = std({ color: "#efe9da", roughness: 0.9 });
    return group(mesh(new BoxGeometry(1.0, 1.4, 0.22), [pages, std({ color: "#111" }), pages, pages, std({ map: tex, roughness: 0.6 }), std({ color: "#111" })], (m) => (m.position.y = 0.7)));
  },
  coin: () => {
    const gold = std({ color: "#c9a45c", metalness: 1, roughness: 0.32 });
    const disc = mesh(new CylinderGeometry(0.6, 0.6, 0.07, 96), gold, (m) => {
      m.rotation.x = Math.PI / 2;
      m.position.y = 0.6;
    });
    const rim = mesh(new TorusGeometry(0.55, 0.025, 12, 96), gold, (m) => m.position.set(0, 0.6, 0.035));
    const star = new Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 ? 0.12 : 0.3;
      if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const motif = mesh(new ExtrudeGeometry(star, { depth: 0.02, bevelEnabled: false }), gold, (m) => m.position.set(0, 0.6, 0.035));
    return group(disc, rim, motif);
  },
  badge: () => {
    const s = new Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.35, 0.15, 0.55, 0.45, 0.55, 0.95);
    s.lineTo(0.55, 1.3);
    s.quadraticCurveTo(0.3, 1.38, 0, 1.45);
    s.quadraticCurveTo(-0.3, 1.38, -0.55, 1.3);
    s.lineTo(-0.55, 0.95);
    s.bezierCurveTo(-0.55, 0.45, -0.35, 0.15, 0, 0);
    const tex = canvasTex(512, 640, (g, w, h) => {
      g.fillStyle = "#7a1f2b";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#e9c46a";
      g.fillRect(0, h * 0.42, w, h * 0.12);
      text(g, "HARBOUR", w / 2, h * 0.3, 60, "#e9c46a", "Arial, sans-serif", "800");
      text(g, "ROWING CLUB", w / 2, h * 0.7, 44, "#e9c46a", "Arial, sans-serif", "700");
    });
    const geo = new ExtrudeGeometry(s, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.012,
      bevelSegments: 2,
      UVGenerator: {
        generateTopUV: (_g, v, a, b, c) => [a, b, c].map((k) => new Vector2((v[k * 3] + 0.55) / 1.1, v[k * 3 + 1] / 1.45)),
        generateSideWallUV: () => [new Vector2(), new Vector2(), new Vector2(), new Vector2()],
      },
    });
    return group(mesh(geo, [std({ map: tex, roughness: 0.3, metalness: 0.2 }), std({ color: "#c9a45c", metalness: 1, roughness: 0.3 })]));
  },
  star: () => {
    const s = new Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 ? 0.28 : 0.7;
      const x = Math.cos(a) * r, y = Math.sin(a) * r + 0.62;
      if (i) s.lineTo(x, y);
      else s.moveTo(x, y);
    }
    return group(mesh(new ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), std({ color: "#e0b03a", metalness: 0.9, roughness: 0.35 })));
  },
  mug: () => {
    const glaze = phys({ color: "#2c4a7a", roughness: 0.25, clearcoat: 0.8 });
    const body = mesh(lathe([[0.001, 0], [0.4, 0], [0.42, 0.04], [0.42, 0.9], [0.38, 0.9], [0.38, 0.12], [0.001, 0.12]]), glaze);
    const handle = mesh(new TorusGeometry(0.24, 0.055, 16, 48, Math.PI), glaze, (m) => {
      m.position.set(0.42, 0.48, 0);
      m.rotation.z = -Math.PI / 2;
    });
    return group(body, handle);
  },
  banana: () => {
    const curve = new CatmullRomCurve3([new Vector3(-0.6, 0.55, 0), new Vector3(-0.3, 0.2, 0), new Vector3(0.1, 0.12, 0), new Vector3(0.45, 0.3, 0), new Vector3(0.65, 0.75, 0)]);
    const tube = new TubeGeometry(curve, 80, 0.13, 16, false);
    const peel = std({ color: "#e8c547", roughness: 0.55 });
    const tip = std({ color: "#4a3a1c", roughness: 0.8 });
    return group(
      mesh(tube, peel, (m) => (m.position.y = -0.02)),
      mesh(new SphereGeometry(0.13, 16, 12), peel, (m) => m.position.set(-0.6, 0.53, 0)),
      mesh(new CylinderGeometry(0.04, 0.06, 0.16, 12), tip, (m) => {
        m.position.set(0.7, 0.86, 0);
        m.rotation.z = -0.4;
      }),
    );
  },
};

/** Expected best rung for each capture (ADR-006 §10), and why it is there. */
export const CAPTURE_PLAN: { file: string; object: string; expected: "revolve" | "card"; az: number; elev: number; preset?: string; product?: string; tiltDeg?: number; note: string }[] = [
  // round, upright, seen from the side: Revolve
  { file: "01-bottle", object: "product", product: "bottle", expected: "revolve", az: 0, elev: 10, note: "the studio's bottle, glass neck partly transparent" },
  { file: "02-bottle-rimlit", object: "product", product: "bottle", preset: "rimlit", expected: "revolve", az: 0, elev: 10, note: "awkward: dark glass lit only at the edges" },
  { file: "03-flask-straight-on", object: "flask", expected: "revolve", az: 0, elev: 0, note: "awkward: straight on, so no top or base ellipse" },
  { file: "04-jar", object: "jar", expected: "revolve", az: 0, elev: 14, note: "squat, with a label and a metal lid" },
  { file: "05-can", object: "can", expected: "revolve", az: 0, elev: 10, note: "printed metal cylinder" },
  { file: "06-candle", object: "candle", expected: "revolve", az: 0, elev: 16, note: "matte, nearly white" },
  { file: "07-vase", object: "vase", expected: "revolve", az: 0, elev: 8, note: "curvy profile" },
  { file: "08-goblet", object: "goblet", expected: "revolve", az: 0, elev: 8, note: "awkward: a thin stem" },
  { file: "09-lipstick", object: "lipstick", expected: "revolve", az: 0, elev: 10, note: "narrow, three parts stacked" },
  { file: "10-spray", object: "spray", expected: "revolve", az: 0, elev: 10, note: "printed can with a cap" },
  { file: "11-ornament", object: "ornament", expected: "revolve", az: 0, elev: 6, note: "a sphere" },
  { file: "12-cup", object: "cup", expected: "revolve", az: 0, elev: 16, note: "tapered, with a sleeve and lid" },
  { file: "13-top", object: "top", expected: "revolve", az: 0, elev: 10, note: "awkward: a cone on a point, striped" },
  // flat, asymmetric, holed, leaning or several: Card
  { file: "14-ticket", object: "ticket", expected: "card", az: 0, elev: 4, note: "a printed card facing the camera" },
  { file: "15-book", object: "book", expected: "card", az: 0, elev: 8, note: "awkward: a dark border round the cover" },
  { file: "16-coin", object: "coin", expected: "card", az: 0, elev: 0, note: "awkward: a disc face-on, perfectly round outline" },
  { file: "17-badge", object: "badge", expected: "card", az: 0, elev: 4, note: "awkward: a symmetric flat shield" },
  { file: "18-star", object: "star", expected: "card", az: 0, elev: 4, note: "awkward: a symmetric flat star" },
  { file: "19-mug", object: "mug", expected: "card", az: 0, elev: 14, note: "round body, but a handle" },
  { file: "20-jug", object: "jug", expected: "card", az: 0, elev: 10, note: "round body, but a handle" },
  { file: "21-watch", object: "product", product: "watch", expected: "card", az: 0, elev: 6, note: "awkward: nearly symmetric face-on" },
  { file: "22-ring", object: "product", product: "ring", expected: "card", az: 0, elev: 4, note: "a hole through it" },
  { file: "23-bottle-leaning", object: "product", product: "bottle", expected: "card", az: 0, elev: 10, tiltDeg: 14, note: "awkward: a round thing photographed leaning" },
  { file: "24-banana", object: "banana", expected: "card", az: 0, elev: 6, note: "irregular" },
];

/** Not used to set any threshold: other angles and lighting for the same kinds of object. */
export const HOLDOUT_PLAN: typeof CAPTURE_PLAN = [
  { file: "h01-jar-butterfly", object: "jar", preset: "butterfly", expected: "revolve", az: 30, elev: 22, note: "" },
  { file: "h02-can-highkey", object: "can", preset: "highkey", expected: "revolve", az: 0, elev: 0, note: "straight on, bright and even" },
  { file: "h03-vase-rimlit", object: "vase", preset: "rimlit", expected: "revolve", az: 0, elev: 15, note: "" },
  { file: "h04-candle-clamshell", object: "candle", preset: "clamshell", expected: "revolve", az: 0, elev: 25, note: "" },
  { file: "h05-cup-stripedge", object: "cup", preset: "stripedge", expected: "revolve", az: 0, elev: 10, note: "" },
  { file: "h06-goblet-highkey", object: "goblet", preset: "highkey", expected: "revolve", az: 0, elev: 15, note: "" },
  { file: "h07-lipstick-rimlit", object: "lipstick", preset: "rimlit", expected: "revolve", az: 0, elev: 5, note: "" },
  { file: "h08-ornament-butterfly", object: "ornament", preset: "butterfly", expected: "revolve", az: 0, elev: 15, note: "" },
  { file: "h09-bottle-highkey", object: "product", product: "bottle", preset: "highkey", expected: "revolve", az: 0, elev: 12, note: "" },
  { file: "h10-ticket-turned", object: "ticket", preset: "highkey", expected: "card", az: 25, elev: 6, note: "turned 25°" },
  { file: "h11-book-turned", object: "book", preset: "butterfly", expected: "card", az: -20, elev: 10, note: "turned 20°" },
  { file: "h12-coin-clamshell", object: "coin", preset: "clamshell", expected: "card", az: 0, elev: 0, note: "" },
  { file: "h13-badge-highkey", object: "badge", preset: "highkey", expected: "card", az: 0, elev: 5, note: "" },
  { file: "h14-mug-left", object: "mug", preset: "butterfly", expected: "card", az: 180, elev: 15, note: "handle on the left" },
  { file: "h15-star-rimlit", object: "star", preset: "rimlit", expected: "card", az: 0, elev: 5, note: "" },
  { file: "h16-watch-turned", object: "product", product: "watch", preset: "clamshell", expected: "card", az: 30, elev: 8, note: "" },
];

/**
 * Captured after the rule in silhouette.ts was frozen, and classified once: the clean check of how
 * the rule does on pictures it was not tuned on. (The first hold-out was seen while tuning.)
 */
export const FRESH_PLAN: typeof CAPTURE_PLAN = [
  { file: "f01-vase-clamshell-level", object: "vase", preset: "clamshell", expected: "revolve", az: 0, elev: 0, note: "level camera" },
  { file: "f02-jar-highkey", object: "jar", preset: "highkey", expected: "revolve", az: -40, elev: 5, note: "" },
  { file: "f03-spray-rimlit", object: "spray", preset: "rimlit", expected: "revolve", az: 0, elev: 12, note: "" },
  { file: "f04-cup-butterfly", object: "cup", preset: "butterfly", expected: "revolve", az: 0, elev: 25, note: "" },
  { file: "f05-top-highkey", object: "top", preset: "highkey", expected: "revolve", az: 0, elev: 8, note: "" },
  { file: "f06-flask-butterfly", object: "flask", preset: "butterfly", expected: "revolve", az: 0, elev: 12, note: "" },
  { file: "f07-lipstick-clamshell", object: "lipstick", preset: "clamshell", expected: "revolve", az: 0, elev: 18, note: "" },
  { file: "f08-candle-rimlit", object: "candle", preset: "rimlit", expected: "revolve", az: 0, elev: 10, note: "" },
  { file: "f09-can-stripedge", object: "can", preset: "stripedge", expected: "revolve", az: 0, elev: 15, note: "" },
  { file: "f10-ticket-rimlit", object: "ticket", preset: "rimlit", expected: "card", az: -15, elev: 8, note: "" },
  { file: "f11-book-highkey", object: "book", preset: "highkey", expected: "card", az: 0, elev: 3, note: "" },
  { file: "f12-coin-butterfly", object: "coin", preset: "butterfly", expected: "card", az: 0, elev: 10, note: "" },
  { file: "f13-star-clamshell", object: "star", preset: "clamshell", expected: "card", az: 0, elev: 0, note: "" },
  { file: "f14-badge-butterfly", object: "badge", preset: "butterfly", expected: "card", az: 15, elev: 6, note: "" },
  { file: "f15-jug-highkey", object: "jug", preset: "highkey", expected: "card", az: 0, elev: 8, note: "" },
  { file: "f16-ring-clamshell", object: "product", product: "ring", preset: "clamshell", expected: "card", az: 20, elev: 6, note: "" },
  { file: "f17-banana-highkey", object: "banana", preset: "highkey", expected: "card", az: 0, elev: 20, note: "" },
  { file: "f18-mug-butterfly", object: "mug", preset: "butterfly", expected: "card", az: 30, elev: 10, note: "" },
];
