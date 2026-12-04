# PRD-001 — A real studio

Status: Proposed · Owner: you · Depends on: ADR-002, ADR-003 · The two moods and the entry screen were built in Phase 4 (2026-11-28, accepted); see "Built so far".

## Problem

The studio is convincing in screenshots but is built from boxes and cylinders. Up close, props read as placeholders, materials are flat, and the room is lit by a handful of lights standing in for a whole building. "Real" here means: a photographer would recognise it and a viewer would believe it.

## Goals

1. Props that look like specific, real objects at the distance people actually view them.
2. Materials with believable wear, reflections and scale: concrete, brick, steel, nylon, paper, wood, glass.
3. Light that behaves like a studio: soft falloff, bounce off walls and floor, flags that really block, reflections that match what is in the room.
4. A studio that feels used: cables, tape, a coffee mug, a half-open case.

## Non-goals

- Photoreal live path tracing (see README, T5).
- Multiple rooms or a building.
- Real brand logos or real product models without licence.

## Users and jobs

- **Explorer:** walks the studio and looks around. Wants atmosphere.
- **Shooter:** lights a product and takes a picture. Wants predictable, photographic light.
- **Builder (you):** extends the studio. Wants props that drop in without custom code.

## Requirements

### Room
- R1. Room shell authored in Blender, exported as one glTF with a baked lightmap (ADR-002).
- R2. Believable proportions checked against real studios (cyc 9 m wide is plausible; ceiling heights 5–7 m; walkway clearance behind the cyc).
- R3. Window light that reads as daylight. Option to close blinds for a controlled shoot.
- R4. A visible lighting grid that carries real, movable fixtures.

### Props (priority order)
| Priority | Prop | Why it matters |
| --- | --- | --- |
| P0 | Softboxes, strips, octa, beauty dish, grid, snoot | The core craft. Already partly built |
| P0 | **Ghana flag with rod and picture light** | Studio identity; small and procedural (ADR-007) |
| P0 | C-stands, light stands, sandbags, boom arm | Rigging is what makes a studio look real |
| P0 | Flags, V-flats, scrims, reflector discs | Light shaping tools; each must change the light |
| P1 | Seamless paper roll with autopole | Backdrop swaps become a real action |
| P1 | Tether station, camera on tripod, cables | Tells the workflow story |
| P1 | Apple boxes, tables, stools, road cases | Scale cues |
| P2 | Lounge, plants, shelves, signage | Atmosphere |
| P2 | Products library (bottle, watch, shoe, jewellery) | Proves generality |

Props are **procedural code for now** (no Blender). Where a prop is later authored as a glTF, it has: named pivot, real-world scale in metres, collision proxy, optional "interaction points" (grip, handle, mount), and an LOD or a polygon budget (see PRD-002).

### Lighting realism
- R5. Softboxes show their construction (already done) and cast believable gradients on the cyc.
- R6. Modifiers (grid, snoot, barn doors, diffusion) change the light shape, not only the picture of the box.
- R7. Flags and cards block light in the live lights, not only in the reflection map. Shadows from key lights only; area lights approximated.
- R8. Reflections on glass, chrome and the mirror turntable match the room and the setup.

### Cinematography
- R9. Shot library (done: 6 shots) plus saved custom shots.
- R10. Lens model: focal length, aperture, focus pull. Add breathing and a rack-focus control later.
- R11. Camera moves: slow dolly, push-in, arc. Used for both marketing captures and gameplay.

## Success measures

- A blind A/B of "today" vs "after P0 props" screenshots: photographers pick the newer one as more real. (Small informal test, 5+ people.)
- No prop in the set is visibly a primitive from the default Studio view distance.
- Frame budget met (PRD-002) with the full P0 and P1 prop set loaded.

## Risks

- **Asset sourcing is the bottleneck, not code.** See ADR-003 and README question 4.
- **Baked light and movable lights conflict.** Anything that moves must not carry baked shadow. See ADR-002.
- **Scope creep in props.** Mitigation: the P0 list is the only thing that blocks Phase 2.

## Identity: the Ghana flag (decided)

The studio carries the **Ghana flag on its back wall**, as a permanent part of the room (ADR-007, SPEC §9).

- R15. A 3.0 × 2.0 m (2:3) hanging cloth flag, left of the cyc, balancing the studio sign on the right.
- R16. Correct design: red, gold and green horizontal bands in equal thirds, red on top, with a black five-pointed star centred in the gold band.
- R17. Present in both Noir and Daylight, lit by the room and a slim picture light, never glaring under the set lights.
- R18. Shown respectfully: never mirrored, recoloured, covered, on the floor, or used as a prop or backdrop colour.
- R19. Procedural and cheap: one mesh, one texture, no animation, no simulation.

Success: someone looking at the Wide view recognises the flag instantly and the star is legible, in both moods.

A second national flag, the **flag of the United States**, hangs on the right wall at the same height and hoist, built the same way (ADR-008, SPEC §9a). The studio's sign reads **SMALL GOD’S STUDIO** (renamed by the owner, 2026-11-28).

## Mood: Noir and Daylight (decided)

The user picks the look. We ship two moods of the same room:

| Mood | Feel | Room light |
| --- | --- | --- |
| **Noir** | Dark, moody, controlled. What we have now | Dim work lights, windows blacked out or night, strong contrast on the set |
| **Daylight** | Bright commercial studio | Windows open with daylight, light walls and floor bounce, high-key friendly |

- R12. Each mood has its own baked light (ADR-002) and its own work-light and window state. Only the chosen mood is loaded, to save memory.
- R13. The choice is made **once on entry** and remembered for next time. Changing it returns to the entry screen and reloads the room; the current setup is preserved (ADR-004). No live switching, so there is no mid-session performance cost.
- R14. Backdrops and presets must look good in both moods; the lighting presets are tested in each.

## Built so far (Phase 4, 2026-11-28)

| Requirement | State |
| --- | --- |
| R1 Room shell from Blender with a baked lightmap | **Built differently, as decided:** the shell stays procedural and its lightmap is baked from code (ADR-002) |
| R3 Window light that reads as daylight; blinds | **Built** in Daylight: glowing windows and baked window light across the floor and walls. **Blinds: not built** |
| R4 A lighting grid that carries real, movable fixtures | Not built (the grid is set dressing) |
| R5–R8 Lighting realism | Unchanged by Phase 4. R8: reflections now show the mood's windows and wall brightness |
| R12 Each mood has its own baked light; only the chosen one is loaded | **Built and checked:** one lightmap per mood; the browser requests only the chosen mood's |
| R13 Chosen once on entry, remembered; changing returns to the entry screen and keeps the setup | **Built and checked:** entry screen on the first visit; later visits go straight in; "Change mood…" saves the setup, reloads and returns to the entry screen. With storage blocked, the entry screen shows every visit and a change of mood starts from the default setup (the panel says so) |

*Owner's change, 2026-12-03: the entry screen now carries four small pictures taken from the studio itself (ASSETS.md "Entry screen pictures"): a preview of each room on its card and a dimmed backdrop that follows the mood in front of the pointer or focus. It was picture-free before. Still no 3D and nothing of either room is built before the choice; the pictures total about 95 KB.*
| R14 Backdrops and presets look good in both moods | **Checked by screenshot:** all six presets in both moods, Camera view and Set view |
| R15–R19 The Ghana flag, in both moods | **Checked in both moods** (ADR-007 "Phase 4") |
| Props (P0–P2) | **No new props in Phase 4.** All props remain procedural |

## Open questions

- Should the user be able to rearrange room furniture, or only the lights and flags?
