# ADR-004 — One serialisable scene document

Status: **Proposed**

## Context

Studio state lives in React `useState` inside `StudioScene.tsx`: lights, backdrop, flags, camera pose, quality. That was fine for a demo. The roadmap needs state to be:

- **Saved and shared** (a setup URL).
- **Scored** (the game layer reproduces a setup from a capture).
- **Driven by more than the UI**: a character acting on commands, a brief loading a preset, an undo stack.
- **Rendered by systems** that should not know about the UI.

## Decision

1. **Scene document:** a single, versioned, JSON-serialisable object, the source of truth.

   ```ts
   interface StudioDoc {
     v: number;                 // schema version, migrations on load
     mood: "noir" | "daylight";         // picked once on entry
     identity: { flag: { country: "GH"; visible: true } }; // always on in v1 (ADR-007)
     backdrop: { color: string; kind: "cyc" | "paper" };
     subject: { id: string; spin: boolean };
     lights: Record<string, LightCfg>;    // pos, rot, size, shape, modifier, power, temp, on
     props: PropInstance[];               // id, asset, transform, flags
     camera: CamPose;                     // plus lens, aperture, focus
     shots: SavedShot[];
   }
   ```
2. **Store:** a small store (zustand or similar) holds the document and exposes actions (`moveLight`, `setBackdrop`, …). Components subscribe to slices. React state stays only for ephemeral UI (hover, open panels).
3. **Commands, not mutations:** every change is a command object (`{type, args}`) applied by one reducer. This gives undo and redo, a log for the game layer, and a clean boundary for the character: the character *visualises* a command, the document applies it at once or at the end of the animation (PRD-004 R5).
4. **Systems read the document:** lighting, camera, character, game and renderer sync are separate modules reading slices; none own the data.
5. **Persistence:** local storage autosave; export or import as a file; share as a compressed URL fragment (`#s=…`). Briefs and presets are the same schema.
6. **Schema validation** (for example zod) on load. Reject or migrate unknown versions; never trust shared URLs.
7. **Determinism:** the same document renders the same image (seeded randomness only), which the scoring (PRD-003) depends on.

## Consequences

- Saving, sharing, undo and the game layer come almost free.
- A refactor of `StudioScene.tsx` is the first step (split engine from UI).
- Slight overhead of commands for trivial changes; acceptable.
- Transient high-frequency state (dragging a light at 60 Hz) bypasses the document until release, then commits one command. Needs care.
- Shared URLs are untrusted input and need validation and size limits.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Keep `useState` and prop drilling | Does not scale to character, undo and game layer |
| A full ECS (for example Miniplex, bitECS) | More structure than one room needs; revisit if the character grows complex |
| Server-held state | Not needed; no accounts |

## Open questions

- zustand vs Jotai vs a custom store? (Any is fine; choose one.)
- URL size: do we need compression plus a short-link service for large setups?
