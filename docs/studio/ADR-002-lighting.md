# ADR-002 — Lighting: a baked room, a few live lights on the set

Status: **Proposed**

## Context

A real studio has two kinds of light:

1. **The room**: windows, ceiling lights, and bounce off walls and floor. It is static.
2. **The set**: softboxes, strips and reflectors the photographer moves. It is dynamic and is what the player cares about.

Today both are done live: three area lights, one spotlight, five point lights, a hemisphere light, and a reflection map rebuilt from a stand-in scene. It looks decent but costs per-pixel work everywhere and cannot do real bounce light (a white cyc lighting the bottle from behind) or soft contact shadow from everything.

three.js offers: baked lightmaps (static, cheap, high quality), light probes (diffuse only; probe volumes can be baked offline and loaded), and live lights. Our searches found community lightmap and probe tooling but no settled Blender-to-three.js bake workflow.

## Decision

1. **Bake the room.** Light the room shell and static props in Blender (or a baking tool), export lightmaps and, where useful, irradiance probes. Apply them as `lightMap` and baked textures. The five point lights and hemisphere light are removed at runtime.
2. **Keep at most 3–4 live lights on the set** (the softboxes), plus one shadow-casting light for the key. Area lights remain `RectAreaLight`.
3. **Reflections stay data-driven.** Keep the PMREM reflection map built from the real setup, but: lower resolution while dragging, full resolution on release, and add static room reflections from the baked room (windows visible on glass). *Built in Phase 1 (2026-11-28): 64 px while dragging or during a burst of changes, one full-size rebuild on release or after 250 ms of quiet (SPEC §7, ADR-009). Room reflections from a bake wait for the spike.*
4. **Separate static from dynamic.** Anything that can move (lights, stands, flags, products) carries no baked shadow or light. Anything that cannot move can. Props are tagged `static` or `dynamic` in the scene document (ADR-004).
5. **Fake bounce for the set.** A cheap "bounce card" approximation: a low-intensity coloured fill from the cyc direction, scaled by backdrop colour and live power. Revisit with probes if it looks wrong.
6. **Optional Cinema render** (Phase 8): progressive path tracing for stills, using a library such as `three-gpu-pathtracer`. Not yet evaluated.

## Procedural-only consequence (decided: no Blender for now)

The owner is keeping everything procedural, so the room cannot be baked in Blender. Options for baking a **code-built** room:

1. **Script or in-browser bake.** Use three.js lightmap tooling (for example a progressive lightmap pass over the room), render once per mood, and save the textures with the project. Needs a spike to confirm quality, UV needs and time.
2. **No lightmaps.** Cut the live work lights, keep a hemisphere light, and add **baked ambient occlusion only** to ground contact areas. Cheaper, less realistic.
3. **Hybrid.** Bake only the cyc and floor (where bounce matters most) and leave walls simple.

Recommendation: spike option 1 on the cyc and floor first (option 3), measure the benefit, then decide. The room's look must not depend on a decision that has not been tested.

The ADR remains Proposed until the spike reports.

## Moods (decided): Noir and Daylight

Users choose a dark or bright studio (PRD-001). That multiplies the baking work, so:

- Bake **two variants** of the room: *Noir* and *Daylight*. Each has its own lightmap set and window and work-light state.
- **Pick once on entry (decided).** The user chooses at the door; only that variant is downloaded and loaded. No live switching, so no second set in memory and no mid-session stall.
- Geometry, UVs and props are shared; only lightmap textures, window material and a few light parameters differ.
- Changing mood later means going back through the entry choice and reloading the room. The scene document (ADR-004) preserves the setup across that reload.
- Dynamic set lights are the same in both moods; their balance against room light is tested in each.

## Consequences

- Big drop in per-pixel cost and a more convincing room.
- The room's look is fixed once baked; changing wall colour or window state needs a re-bake or a small set of pre-baked variants (for example blinds open or closed, lights on or off).
- Adds a tool step to the workflow (bake and export). Needs a documented, scripted pipeline (ADR-003).
- Baked light does not react to the user's exposure slider unless we scale the lightmap intensity; we will do that.
- Flags only block the live lights, not baked light. That is correct, since baked light is the room, not the set.

## Alternatives considered

| Option | Why not (as the main plan) |
| --- | --- |
| Everything live | Cost grows with every light and prop; no real bounce |
| Everything baked | Kills the core interaction (moving lights) |
| Screen-space GI or reflections | Artefacts on glass and bottles, extra cost, hard to tune |
| Live path tracing | Not feasible at interactive rates in the browser |

## Open questions

- Beyond Noir and Daylight, do we also bake blinds-open and blinds-closed, or just two moods?
- Lightmap vs probe volume for dynamic props that walk through the room (the character)?
- Which bake route survives the spike (script, in-browser, or none)?
- The Ghana flag (ADR-007) is a static prop: it can be baked into the room or lit live by its picture light only. Decide after the spike; either way its colours must be checked in both moods.
