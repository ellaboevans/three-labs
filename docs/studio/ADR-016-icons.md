# ADR-016: One icon set, Phosphor, built into the site

Status: **Proposed** (2026-12-03). Asked for by the owner: "I've noticed that sometimes you basically use literal icons … I want you to try to outsource icons from Iconify React or [Phosphor] icons … so that the icons that we are using across the entire application is very uniformed".

## Context

Before this decision, the app's icons came from four sources:
- `lucide-react` (the editor and the checkbox's tick);
- seven icons drawn by hand in `Dock.tsx`;
- characters standing in for icons: ✕ on every close button, ✓ and ★ in Play, ▶ ♪ ✦ in the editor's track names, ◆ and ⧓ in the editor;
- arrows typed into labels ("← Camera left").

They differed in stroke, size and style.

## Decision

1. **Phosphor Icons, through `@phosphor-icons/react` 2.1.10 (MIT), pinned.**
   - It has 1,512 icons in six weights, drawn on one grid, so one family covers everything the app needs.
   - Licence and checksum: ASSETS.md "The app's icons".
2. **Not Iconify's React component.** `@iconify/react` fetches each icon from Iconify's servers the first time it is drawn, unless every set is bundled by hand. A request leaving the site breaks RULES 2's network-panel check. Iconify's "ph" set is Phosphor itself, so nothing is lost.
3. **One file names them all: `src/components/ui/icons.ts`.**
   - Every icon in the app is imported from there.
   - `optimizePackageImports` bundles only those (45 in the editor's chunk, 1 to 14 in the others).
   - Each icon carries its six weights, about 0.6 KB gzipped.
   - shadcn's `components.json` names Phosphor too, so a component added later uses the same set.
4. **One look:**
   - "regular" weight, with "fill" only for a state that is on (playing, a keyframe here, the chosen library tab, an earned star) and "bold" for small ticks;
   - sizes 12 in dense rows, 14 beside words, 16 for icon-only buttons, 20 in the dock.
5. **No character is drawn as an icon.**
   - `×` between numbers and key names (⌘, ⇧, ←, →) are words and stay.
   - The in-canvas pictures on the tether desk's monitor (`workstation/textures.ts`) are part of the 3D set, not the app's interface, and stay.
6. **Tested** (`src/studio/icons.test.ts`):
   - no other icon package, and no Phosphor import outside `icons.ts`;
   - every name exists in the package;
   - no icon character in any TSX file;
   - the dock uses the set;
   - the register lists it.

## Consequences

- The icons look alike across the studio, its dialogs, the data-viz page and the editor.
- One dependency is added and one removed.
- A new icon is one line in `icons.ts`.
- Not checked: Safari and Firefox (Phosphor's icons are plain SVG).
