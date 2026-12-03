/**
 * One icon set across the app (ADR-016): every icon is a Phosphor icon, imported through
 * `src/components/ui/icons.ts`, built into the site, and none is drawn as a character. Run with
 * `npm test`. These read the source as text (the components are TSX, which the test build does not
 * compile).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (...p: string[]) => readFileSync(path.join(root, ...p), "utf8");

function sources(dir: string, ext = /\.tsx?$/): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) out.push(...sources(p, ext));
    else if (ext.test(f) && !f.endsWith(".test.ts")) out.push(p);
  }
  return out;
}

const ICONS = path.join("src", "components", "ui", "icons.ts");
const all = sources(path.join(root, "src")).map((f) => path.relative(root, f));

describe("icons: one set", () => {
  it("imports icons only through the one file, and only from Phosphor", () => {
    for (const f of all) {
      const src = read(f);
      assert.doesNotMatch(src, /from\s+["']lucide-react["']/, `${f} uses lucide-react`);
      assert.doesNotMatch(src, /from\s+["'](?:@iconify|react-icons|@heroicons|@tabler\/icons|@radix-ui\/react-icons)[^"']*["']/, `${f} uses another icon set`);
      if (f !== ICONS) assert.doesNotMatch(src, /from\s+["']@phosphor-icons\/react[^"']*["']/, `${f} imports Phosphor directly: add the icon to ${ICONS} and import it from there`);
    }
    const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
    assert.equal(pkg.dependencies["lucide-react"], undefined, "lucide-react is gone");
    assert.match(pkg.dependencies["@phosphor-icons/react"], /^\d+\.\d+\.\d+$/, "Phosphor's version is pinned");
    // anything shadcn adds later uses the same set
    assert.equal((JSON.parse(read("components.json")) as { iconLibrary: string }).iconLibrary, "phosphor");
  });

  it("names only icons that exist, and bundles only those", () => {
    const names = [...read(ICONS).matchAll(/^\s+([A-Z][A-Za-z]+Icon),$/gm)].map((m) => m[1]);
    assert.ok(names.length >= 40, `${names.length} icons`);
    assert.equal(new Set(names).size, names.length, "each once");
    for (const n of names) {
      const file = path.join(root, "node_modules", "@phosphor-icons", "react", "dist", "csr", `${n.replace(/Icon$/, "")}.d.ts`);
      assert.ok(existsSync(file) && new RegExp(`\\bas ${n}\\b`).test(readFileSync(file, "utf8")), `${n} is a Phosphor icon`);
    }
    assert.match(read("next.config.ts"), /optimizePackageImports: \["@phosphor-icons\/react"\]/);
  });

  it("draws no icon as a character", () => {
    // marks people use as icons; × between numbers ("1920 × 1080") and key names (⌘, ⇧, ←, →) are words, not icons
    const glyphs = /[✕✖✗✘✓✔★☆▶◀►◄▸◂⏵⏴⏸⏯⏹♪♫♬✦✧◆◇⧓⟲⟳↻↺⚙☰⋮⋯]/u;
    for (const f of all.filter((f) => f.endsWith(".tsx"))) {
      read(f)
        .split("\n")
        .forEach((line, i) => assert.doesNotMatch(line, glyphs, `${f}:${i + 1} draws an icon as a character: use one from ${ICONS}`));
    }
    // and the dock's icons are the set's, not drawn by hand
    const dock = read("src/components/Dock.tsx");
    assert.doesNotMatch(dock, /<svg/);
    for (const n of ["PackageIcon", "LightbulbIcon", "StackSimpleIcon", "CameraIcon", "PersonSimpleWalkIcon", "PlayCircleIcon", "ShareNetworkIcon"]) assert.ok(dock.includes(`I(${n})`), n);
  });

  it("is recorded in the assets register, with its licence as read", () => {
    const assets = read("ASSETS.md");
    assert.match(assets, /`@phosphor-icons\/react` \| 2\.1\.10 \|[^|\n]*\| MIT/);
    assert.doesNotMatch(assets, /\| `lucide-react` \|/, "the old set is no longer listed as in use");
  });
});
