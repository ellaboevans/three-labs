# ADR-004 — One serialisable scene document

Status: **Proposed**. Built in Phase 1 (2026-11-28), awaiting the owner's acceptance; see "Implementation notes". **Share links built in Phase 5 (2026-11-29), awaiting acceptance**; see "Share links as built".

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

## Implementation notes (Phase 1, 2026-11-28)

Built in `src/studio/doc.ts` and `src/studio/store.ts`; schema in SPEC §5. Where the build differs from the decision above, and why:

- **Custom store, not zustand.** About 150 lines over `useSyncExternalStore`; nothing a library would add was needed, and no dependency was added. (Answers the first open question.)
- **Hand-written validation, not zod.** Strict per-field checks with messages naming the field, a 32 KB limit before parsing, and no exceptions escaping. No dependency.
- **Schema v1 holds only what exists.** `subject`, `set` (props, black cards) and `preset` instead of `props: PropInstance[]`, `shots` and products, which do not exist yet. `mood` accepts only "noir".
- **History is whole documents** (they are about 1 KB), 100 steps, with slider streams coalesced. Quality is in the document (SPEC §5) but treated as a device setting: changing it is not an undo step, and undo keeps the current value.
- **Drags bypass the document until release** (as decided): a preview overlay, then one `moveLight` command.
- **Persistence: local storage only so far.** Autosave and load on start. File export and import and share links are not built. *(Share links: built in Phase 5, below.)*
- **Systems reading slices:** not yet. The scene still receives the document from `StudioScene` as props; splitting it into slice subscribers is left until a second writer (the character, briefs) exists.

## Share links as built (Phase 5, 2026-11-29)

Built in `src/studio/share.ts` (encode, decode, validation; unit-tested in `share.test.ts`), opened by `StudioApp.tsx` and the store (`openShared`). Proposed until the owner accepts it.

- **Where the setup goes.** In the address's fragment, `/studio#s=<code>`, as decided in §5. Browsers do not send the fragment with the request for the page, so a shared setup reaches no server (RULES 2). Checked in the browser: of 512 requests while sharing and opening links, none carried a share code, none had a body, and all went to the studio's own origin.
- **Format.** `1.` then the setup as JSON, compressed (deflate-raw, the browser's `CompressionStream`), then base64url without padding. `0.` is the same JSON uncompressed, for browsers without `CompressionStream`; both are read. The same setup always gives the same link.
- **What is in it: the scene document, and only that.** Lights, camera (mode, view, pose, shot, aspect, exposure), backdrop, set, the lighting preset, the product with its parameters, and the mood it was made in. **Not quality** (a setting of each device; the recipient's own is kept). **Never pictures or models:** the document only ever holds a reference to them (content key, name, size), and a link carries that reference only when that product is on the turntable. The recipient sees it as **missing** (an outline of its size on the turntable, labelled, and "Missing … Import to restore…" in the panel) until they import the same file; a file with the same content key restores it exactly, at the link's size and settings, and any other file is put in its place at those settings, with a note saying it is not the same file.
- **Size.** A typical link is about 620 characters (660 for the busy setup tested; 750 with a picture product and an 80-character name). Limits: **4,096 characters** for the code, checked before anything is decoded, and **16 KB** of JSON after decompression, enforced while decompressing so a short link cannot inflate into a large one (tested with a 2,760-character link holding 2 MB). No short-link service: links stay well under any practical limit, and a service would be a server holding user setups (answers the open question below).
- **Reading strictly.** In order: length; the exact alphabet and format; canonical base64url; decompression with the cap; strict UTF-8; JSON; an object whose version is exactly the current one (links are new, so there is nothing older to migrate); no `quality`; the document's full field-by-field validation (`validateDoc`, the same as saved setups); **no field anywhere that the document does not have**; a product reference only for the product on the turntable; no control, line-separator or bidirectional-override characters in a product's name. Anything else is refused with a reason ("the link was cut short or changed", "…larger than 16 KB", "…a field a studio setup does not have (extra)") and the studio carries on with the user's own setup unchanged. Unit tests cover 38 kinds of bad link, the decompression bomb and 3,000 randomly damaged links (none throws; deflate has no checksum, so some damaged links still decode, and those are then ordinary valid setups).
- **Opening, and the mood (RULES 9).** A link made in the device's remembered mood opens straight away. Otherwise (a first visit, or a link from the other room) the entry screen comes first, says which room the link was made in and marks it ("Shared in this room"); the setup opens in whichever room the user picks. The session's room is never changed by a link: opened in the other room, a notice says so and points to "Change mood…". The fragment is removed from the address once read, so a reload does not open the link again over later changes; a link pasted into an open tab reloads the studio and opens it.
- **Nothing is lost.** Opening a link replaces the setup as one undo step, and the user's own setup is also kept aside on the device (`three-lab.studio.doc.before-share`) until they choose "Put my setup back" or "Forget it". Products that setup uses are not tidied away while it is kept. A second link does not replace what was kept.
- **Sharing.** "Copy share link" in the panel copies it (or shows it to copy by hand if the clipboard is refused) and says what the link holds and does not hold.

## Open questions

- ~~zustand vs Jotai vs a custom store?~~ Custom (above).
- ~~URL size: do we need compression plus a short-link service for large setups?~~ Compression yes, a short-link service no (Phase 5, above).
