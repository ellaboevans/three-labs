/**
 * The gallery's tests (PRD-006 step 5, ADR-013). Run with `npm test`. Node's built-in runner.
 *
 * What they hold in place: every work has a source at its holder, a licence as read and checksums
 * that match the files on disk; the served pictures are small and are the originals scaled, not
 * cropped; the frames hang on the front wall, clear of each other, the floor trim and both flags;
 * they read the front wall's light and stay out of the bake; the Gallery view shows them all; and
 * the photographers are named in one file, so the gallery comes down in one edit.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { CHARTS, chartAt, chartUv } from "../bake/atlas";
import { FLAG_CENTRE, US_FLAG_CENTRE } from "../flagGeometry";
import { ROOM, VIEWS, viewPoint } from "../shots";
import { BAND, WALL_BAND } from "../walk/proxies";
import { FACE_D, FRAME_GAP, framePlaces, GALLERY_AT, GALLERY_GROUP, galleryExtent, hang, lightUv, MAT, MOULD, PLAQUE, TITLE_PLATE, titlePlace, toWorld } from "./layout";
import { creditOf, GALLERY, GALLERY_DISCLAIMER, GALLERY_LIMITS, GALLERY_NAME, GALLERY_RESPECT, galleryUrl, HISTORICAL, MAKER, makerDeclaration, plaqueLines } from "./works";

const root = process.cwd();
const sha256 = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
const HOLDER_HOSTS = /(^|\.)(metmuseum\.org|loc\.gov|getty\.edu)$/;

/** Width and height from a lossy WebP file's header. */
function webpSize(buf: Buffer): { w: number; h: number } {
  assert.equal(buf.toString("ascii", 0, 4), "RIFF");
  assert.equal(buf.toString("ascii", 8, 12), "WEBP");
  assert.equal(buf.toString("ascii", 12, 16), "VP8 ", "a plain lossy WebP");
  assert.deepEqual([buf[23], buf[24], buf[25]], [0x9d, 0x01, 0x2a], "VP8 start code");
  return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
}

describe("the gallery's works", () => {
  it("are few, and each has its own id", () => {
    assert.ok(GALLERY.length >= 1 && GALLERY.length <= GALLERY_LIMITS.maxWorks);
    assert.equal(new Set(GALLERY.map((w) => w.id)).size, GALLERY.length);
  });

  it("each historical photograph names its maker, its holder, a licence as read and where it was read", () => {
    assert.ok(HISTORICAL.length >= 1);
    for (const w of HISTORICAL) {
      for (const k of ["name", "title", "year", "medium", "holder", "accession", "creditLine", "licence", "licenceSource"] as const) {
        assert.ok(w[k].trim().length > 2, `${w.id}: ${k}`);
      }
      assert.match(w.read, /^\d{4}-\d{2}-\d{2}$/, `${w.id}: the date it was read`);
      assert.match(w.licence, /public domain|no known restrictions|CC0/i, `${w.id}: only public-domain or unrestricted works (ADR-003 §9)`);
      assert.ok(w.alt.length >= 60, `${w.id}: says what the picture shows`);
    }
  });

  it("each historical photograph comes from the institution that holds it, never from a copy", () => {
    for (const w of HISTORICAL) {
      for (const k of ["page", "record", "image"] as const) {
        const u = new URL(w[k]);
        assert.equal(u.protocol, "https:", `${w.id}: ${k}`);
        assert.match(u.hostname, HOLDER_HOSTS, `${w.id}: ${k} is at ${u.hostname}`);
        assert.doesNotMatch(u.hostname, /wikimedia|wikipedia|google/, `${w.id}: ${k}`);
      }
    }
  });

  // The originals are kept on the machine that made the served files, not in git (the owner's
  // decision, 2026-12-01: 40 MB). Where the folder is present, every original must be there, unchanged.
  const originals = path.join(root, "gallery-originals");
  it("the originals, where they are kept, are unchanged since they were recorded", { skip: existsSync(originals) ? false : "gallery-originals/ is not in this checkout (it is not committed)" }, () => {
    for (const w of GALLERY) {
      const file = path.join(originals, w.original.file);
      assert.ok(existsSync(file), w.original.file);
      assert.equal(statSync(file).size, w.original.bytes, `${w.id}: bytes`);
      assert.equal(sha256(file), w.original.sha256, `${w.id}: SHA-256`);
    }
  });

  it("the served pictures match their checksums, are small, and are the originals scaled, not cropped", () => {
    for (const w of GALLERY) {
      const file = path.join(root, "public", galleryUrl(w));
      assert.ok(existsSync(file), w.file.name);
      const buf = readFileSync(file);
      assert.equal(buf.length, w.file.bytes, `${w.id}: bytes`);
      assert.ok(buf.length <= GALLERY_LIMITS.maxBytes, `${w.id}: ${buf.length} bytes is over the cap`);
      assert.equal(createHash("sha256").update(buf).digest("hex"), w.file.sha256, `${w.id}: SHA-256`);
      assert.deepEqual(webpSize(buf), { w: w.file.w, h: w.file.h }, `${w.id}: pixel size`);
      assert.ok(Math.max(w.file.w, w.file.h) <= GALLERY_LIMITS.maxSidePx, `${w.id}: longest side`);
      // the same proportion as the original, to within a pixel of rounding
      const scaled = (w.original.h * w.file.w) / w.original.w;
      assert.ok(Math.abs(scaled - w.file.h) <= 1, `${w.id}: ${w.file.w} × ${w.file.h} is not ${w.original.w} × ${w.original.h} scaled`);
    }
  });

  it("nothing else is served from the gallery's folder", () => {
    const dir = path.join(root, "public", "studio", "gallery");
    assert.deepEqual(readdirSync(dir).sort(), GALLERY.map((w) => w.file.name).sort());
  });

  it("every file is in the assets register, by checksum (RULES 39)", () => {
    const register = readFileSync(path.join(root, "ASSETS.md"), "utf8");
    for (const w of GALLERY) {
      assert.ok(register.includes(w.original.sha256), `${w.id}: the original is not in ASSETS.md`);
      assert.ok(register.includes(w.file.sha256), `${w.id}: the served file is not in ASSETS.md`);
    }
  });

  it("a plaque carries the name and the picture's title and year", () => {
    for (const w of GALLERY) {
      const [name, caption] = plaqueLines(w);
      assert.equal(name, w.name.toUpperCase());
      assert.ok(caption.includes(w.title) && caption.includes(w.year));
    }
    for (const w of HISTORICAL) assert.ok(creditOf(w).includes(w.holder) && creditOf(w).includes(w.accession));
  });

  it("the declaration says they are reproductions, unofficial, and whose statement the licence is", () => {
    assert.match(GALLERY_DISCLAIMER, /reproductions/);
    assert.match(GALLERY_DISCLAIMER, /not connected to, approved by or endorsed by/);
    assert.match(GALLERY_DISCLAIMER, /nothing cropped or retouched/);
    assert.match(GALLERY_DISCLAIMER, /United States law/);
    assert.match(GALLERY_DISCLAIMER, /never sent anywhere/);
    assert.match(GALLERY_RESPECT, /not named/);
  });
});

describe("the maker's portrait", () => {
  it("is at most one, hangs last, and is the only picture that is not a historical photograph", () => {
    const makers = GALLERY.filter((w) => w.kind === "maker");
    assert.ok(makers.length <= 1);
    assert.equal(HISTORICAL.length + makers.length, GALLERY.length);
    if (MAKER) assert.equal(GALLERY[GALLERY.length - 1], MAKER);
  });

  it("is never passed off as a historical print: its card and the declaration say what it is and what was done to it", () => {
    if (!MAKER) return;
    assert.match(MAKER.treatment, /present-day photograph, not a historical print/);
    assert.match(MAKER.treatment, /toned in sepia/);
    assert.match(MAKER.treatment, /own request/);
    assert.match(MAKER.medium, /toned/);
    assert.match(MAKER.alt, /toned/);
    assert.match(MAKER.rights, /not recorded/);
    const said = makerDeclaration(MAKER);
    assert.ok(said.includes(MAKER.treatment) && said.includes(MAKER.rights) && said.includes(MAKER.name));
    assert.match(said, /published here by choice/);
  });

  it("claims no holder, licence or outside address, and says something of the maker", () => {
    if (!MAKER) return;
    for (const k of ["holder", "accession", "licence", "page", "record", "image"]) assert.ok(!(k in MAKER), k);
    assert.doesNotMatch(JSON.stringify(MAKER), /https?:|slack/i, "the portrait's own address is private and is not kept in the code");
    assert.ok(MAKER.about.length >= 3 && MAKER.about.every((a) => a.label.length > 2 && a.text.length > 10));
    assert.ok(MAKER.role.length > 10 && MAKER.quote.length > 10);
  });

  it("names the year the maker began, and is still hung last by date", () => {
    if (!MAKER) return;
    assert.match(MAKER.year, /^2020/);
    assert.match(MAKER.rights, /commissioned/);
  });

  it("only the maker's portrait is toned: the script tones no historical picture (RULES 28h)", () => {
    const script = readFileSync(path.join(root, "scripts", "gallery-images.mjs"), "utf8");
    const toned = script.split("\n").filter((l) => /^\s*\{ id: "/.test(l) && /tone: \{/.test(l));
    assert.equal(toned.length, MAKER ? 1 : 0);
    if (MAKER) assert.ok(toned[0].includes(`id: "${MAKER.id}"`) && toned[0].includes(MAKER.original.sha256));
    for (const w of HISTORICAL) assert.ok(script.includes(w.original.sha256), `${w.id}: the script checks the original`);
  });
});

describe("the gallery's place on the wall", () => {
  const places = framePlaces();
  const ext = galleryExtent(places)!;

  it("hangs the works left to right in date order", () => {
    const years = GALLERY.map((w) => Number(w.year.match(/\d{4}/)![0]));
    assert.deepEqual(years, [...years].sort((a, b) => a - b));
    for (let i = 1; i < places.length; i++) assert.ok(places[i].u > places[i - 1].u);
    // a viewer facing the front wall has room +x on their left
    assert.ok(toWorld(places[0].u, 0)[0] > toWorld(places[places.length - 1].u, 0)[0]);
  });

  it("shows each picture in its own proportion, on one centre line", () => {
    places.forEach((p, i) => {
      const w = GALLERY[i];
      assert.ok(Math.abs(p.pic.w / p.pic.h - w.file.w / w.file.h) < 1e-9, `${w.id}: stretched`);
      assert.equal(p.y, GALLERY_AT.y);
      assert.ok(Math.abs(p.outer.w - (p.pic.w + 2 * (MAT + MOULD.face))) < 1e-9);
      assert.ok(Math.abs(p.outer.h - (p.pic.h + 2 * (MAT + MOULD.face))) < 1e-9);
    });
  });

  it("keeps the frames clear of each other, the floor trim and the ceiling, and centred", () => {
    for (let i = 1; i < places.length; i++) {
      const gap = places[i].u - places[i].outer.w / 2 - (places[i - 1].u + places[i - 1].outer.w / 2);
      assert.ok(Math.abs(gap - FRAME_GAP) < 1e-9, `gap ${gap}`);
    }
    assert.ok(Math.abs(ext.u0 + ext.u1) < 1e-9, "centred on the wall's middle");
    assert.ok(ext.y0 > 0.24 + 0.5, "well above the baseboard");
    assert.ok(ext.y1 < 2.4, "within reach of the eye");
    for (const p of places) assert.ok(p.plaque.y + PLAQUE.h / 2 < p.y - p.outer.h / 2, "the plaque is under its frame");
  });

  it("is on the front wall, inside it, and far from both flags (ADR-007 §8, ADR-008)", () => {
    assert.equal(GALLERY_GROUP.position[2], ROOM.z1);
    for (const p of places) {
      for (const u of [p.u - p.outer.w / 2, p.u + p.outer.w / 2]) {
        const [x, , z] = toWorld(u, p.y);
        assert.ok(x > ROOM.x0 + 2 && x < ROOM.x1 - 2);
        assert.equal(z, ROOM.z1);
        assert.ok(Math.hypot(x - FLAG_CENTRE[0], z - FLAG_CENTRE[2]) > 10, "the Ghana flag");
        assert.ok(Math.hypot(x - US_FLAG_CENTRE[0], z - US_FLAG_CENTRE[2]) > 10, "the US flag");
      }
    }
  });

  it("starts with the title plate: at the left end, on the centre line, clear of the first frame and of both flags", () => {
    const t = titlePlace()!;
    assert.ok(t);
    assert.equal(t.y, GALLERY_AT.y);
    const first = places[0];
    const gap = first.u - first.outer.w / 2 - (t.u + TITLE_PLATE.w / 2);
    assert.ok(Math.abs(gap - TITLE_PLATE.gap) < 1e-9, `gap ${gap}`);
    assert.ok(gap > FRAME_GAP, "set a little apart from the pictures, as a title");
    assert.ok(Math.abs(TITLE_PLATE.w / TITLE_PLATE.h - PLAQUE.w / PLAQUE.h) < 1e-9, "the plaques' proportion, so it shares their texture's rows");
    assert.ok(TITLE_PLATE.w > PLAQUE.w);
    // a viewer facing the wall reads it first: it is the furthest toward room +x
    for (const p of places) assert.ok(toWorld(t.u, t.y)[0] > toWorld(p.u, p.y)[0]);
    const [x, , z] = toWorld(t.u - TITLE_PLATE.w / 2, t.y);
    assert.ok(x < ROOM.x1 - 2);
    assert.ok(Math.hypot(x - FLAG_CENTRE[0], z - FLAG_CENTRE[2]) > 10 && Math.hypot(x - US_FLAG_CENTRE[0], z - US_FLAG_CENTRE[2]) > 10);
    assert.equal(ext.u0, t.u - TITLE_PLATE.w / 2, "the gallery's extent starts at the title plate");
  });

  it("stands out from the wall less than a step, so it needs no collision proxy (RULES 25c)", () => {
    for (const d of [MOULD.depth, FACE_D, PLAQUE.d, TITLE_PLATE.d]) {
      assert.ok(d > 0 && d < BAND.low, `${d} m`);
      assert.ok(d < WALL_BAND);
    }
    assert.ok(FACE_D < MOULD.depth, "the picture sits inside the moulding");
  });

  it("an emptied gallery hangs nothing", () => {
    assert.deepEqual(framePlaces([]), []);
    assert.deepEqual(hang([]), { title: null, frames: [] }, "the title plate goes with the works");
    assert.equal(galleryExtent([]), null);
  });
});

describe("the gallery's light", () => {
  it("reads the front wall's lightmap at the place each part hangs", () => {
    // the wall's own coordinate: 0 at room x1, 1 at room x0; 0 at the floor, 1 at the ceiling
    assert.deepEqual(lightUv(GALLERY_AT.x - ROOM.x1, 0), [0, 0]);
    assert.deepEqual(lightUv(GALLERY_AT.x - ROOM.x0, ROOM.h), [1, 1]);
    const ext = galleryExtent()!;
    for (const [u, y] of [[ext.u0, ext.y0], [ext.u1, ext.y0], [ext.u0, ext.y1], [ext.u1, ext.y1]] as const) {
      const [a, b] = lightUv(u, y);
      assert.ok(a > 0 && a < 1 && b > 0 && b < 1);
      const at = chartUv("wallFront", [a, b]);
      assert.equal(chartAt(at[0], at[1]), "wallFront");
    }
    assert.equal(CHARTS.wallFront.w, ROOM.x1 - ROOM.x0);
  });

  it("is borrowed, not baked: every material is marked, and the bake leaves marked materials out", () => {
    const src = readFileSync(path.join(root, "src", "studio", "gallery", "Gallery.tsx"), "utf8");
    const materials = src.match(/<meshStandardMaterial /g) ?? [];
    const marked = src.match(/<meshStandardMaterial [^>]*userData=\{BORROWS\}[^>]*\{\.\.\.baked\}/g) ?? [];
    assert.ok(materials.length >= 4);
    assert.equal(marked.length, materials.length, "a gallery material without the mark would be baked as a surface");
    assert.match(readFileSync(path.join(root, "src", "studio", "bake", "BakeProbe.tsx"), "utf8"), /userData\.borrowsLight\) return;/);
  });
});

describe("the Gallery view", () => {
  const view = VIEWS.find((v) => v.key === "gallery")!;
  it("exists, carries the gallery's name, and stands in the room facing the front wall", () => {
    assert.ok(view);
    assert.equal(view.label, GALLERY_NAME.name);
    assert.equal(view.target[2], ROOM.z1);
    assert.ok(view.pos[2] < ROOM.z1 - 2 && view.pos[2] > 0);
  });
  it("shows the title plate and every frame and plaque whole, in a wide window and in a 5:4 one", () => {
    const ext = galleryExtent()!;
    for (const aspect of [1.6, 1.25]) {
      for (const [u, y] of [[ext.u0, ext.y0], [ext.u1, ext.y0], [ext.u0, ext.y1], [ext.u1, ext.y1]] as const) {
        const p = viewPoint(view, toWorld(u, y, 0), aspect);
        assert.ok(p.depth > 0);
        assert.ok(Math.abs(p.x) < 0.95, `x ${p.x} at aspect ${aspect}`);
        assert.ok(Math.abs(p.y) < 0.9, `y ${p.y} at aspect ${aspect}`);
      }
    }
  });
});

describe("the gallery in the code", () => {
  const read = (dir: string, test: (text: string, file: string) => boolean): string[] => {
    const hits: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = path.join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|js|mjs|css|json)$/.test(f) && !/\.test\.ts$/.test(f) && test(readFileSync(p, "utf8"), p)) hits.push(path.relative(root, p));
      }
    };
    if (existsSync(dir)) walk(dir);
    return hits.sort();
  };

  it("names the photographers, their sitters and the maker in one source file, so it comes down in one edit", () => {
    const named = /cameron|muybridge|lutterodt|herschel|\bhine\b|elabo/i;
    const hits = [...read(path.join(root, "src"), (t) => named.test(t)), ...read(path.join(root, "scripts"), (t) => named.test(t))];
    // works.ts is the list; the script that makes the served files reads the originals by their file names
    assert.deepEqual([...hits].sort(), [path.join("src", "studio", "gallery", "works.ts"), path.join("scripts", "gallery-images.mjs")].sort());
  });

  it("is named in one place: the name and its meaning are written only in works.ts", () => {
    assert.equal(GALLERY_NAME.name, "Sankofa");
    assert.ok(GALLERY_NAME.line.length > 10 && GALLERY_NAME.short.includes(GALLERY_NAME.name));
    for (const k of ["Akan", "go back and get it", "Se wo were fi na wosankofa a yenkyi", "Adinkra"]) assert.ok(GALLERY_NAME.meaning.includes(k), k);
    assert.deepEqual(read(path.join(root, "src"), (t) => /sankofa/i.test(t)), [path.join("src", "studio", "gallery", "works.ts")]);
  });

  it("shows its name in the Walk card and in Privacy and credits", () => {
    const scene = readFileSync(path.join(root, "src", "components", "StudioScene.tsx"), "utf8");
    for (const k of ["{GALLERY_NAME.name} · on the front wall", "{GALLERY_NAME.line}", "{GALLERY_NAME.short}"]) assert.ok(scene.includes(k), k);
    const note = readFileSync(path.join(root, "src", "components", "PrivacyNote.tsx"), "utf8");
    for (const k of ["{GALLERY_NAME.name}: the pictures on the wall", "{GALLERY_NAME.meaning}"]) assert.ok(note.includes(k), k);
  });

  it("is never part of a Render: nothing in render/ reaches the gallery (RULES 28g)", () => {
    assert.deepEqual(read(path.join(root, "src", "studio", "render"), (t) => /gallery/i.test(t)), []);
  });

  it("is declared in Privacy and credits from the same list", () => {
    const note = readFileSync(path.join(root, "src", "components", "PrivacyNote.tsx"), "utf8");
    for (const k of ["HISTORICAL.map", "GALLERY_DISCLAIMER", "GALLERY_RESPECT", "creditOf(w)", "w.licence", "makerDeclaration(MAKER)"]) assert.ok(note.includes(k), k);
    assert.match(note, /\(HISTORICAL\.length > 0 \|\| MAKER\) &&/, "the section goes when the list is emptied");
    assert.match(note, /\{MAKER && /, "the maker's paragraph goes with the maker's entry");
  });
});
