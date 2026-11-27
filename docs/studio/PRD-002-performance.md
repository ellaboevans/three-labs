# PRD-002 — Performance

Status: Proposed · Depends on: ADR-001, ADR-002, ADR-003

**Scope decision: desktop only.** No phone or tablet support. Targets assume laptops and desktops with a mouse and keyboard. Touch is out of scope.

## Problem

We render a large scene in the browser, and every feature we have planned (more props, a character, more lights) adds cost. Today we have **zero real measurements**: the only renderer we have run is software GL at about 0.5–1 fps, which says nothing about real hardware. Performance has to become a feature with numbers, not a hope.

## Goals

1. Know where the frame time goes, on real devices, with a repeatable test.
2. Hold a frame-rate target per quality tier.
3. Degrade gracefully and automatically; never let the page freeze.
4. Keep first load acceptable on ordinary connections.

## Non-goals

- Matching native engines.
- Phones and tablets (out of scope).

## Proposed targets (to be set after Phase 0 baselines)

Starting points only. The sources we found disagree on exact numbers, so these are to be replaced with our own measurements.

| Tier | Device class | Frame rate | Draw calls | Triangles | Texture memory |
| --- | --- | --- | --- | --- | --- |
| Low | integrated GPU laptop | 30 fps | ≤ 120 | ≤ 250k | ≤ 200 MB |
| Medium | mainstream laptop with a modest GPU | 60 fps | ≤ 200 | ≤ 400k | ≤ 300 MB |
| High | discrete GPU | 60 fps | ≤ 350 | ≤ 1M | ≤ 500 MB |
| Cinema | any, on demand | no target | n/a | n/a | n/a |

Load: first interactive under 5 s on a fast connection, under 15 s on slow 4G, with the room shown progressively.

## What costs what in this scene

| Feature | Cost | Mitigation |
| --- | --- | --- |
| Many small meshes and materials | Draw calls (CPU) | Merge static meshes by material; instance repeats; bake the room |
| Many dynamic lights | Per-pixel shading | Bake the room; keep 3–4 live lights; drop point lights |
| `RectAreaLight` | Per-pixel LTC lookups per light | Cap the count; disable off-screen or off lights |
| Transmission glass | Extra scene pass | Only in Camera view; fall back to a cheaper glass in Walk view |
| Mirror turntable | Extra scene pass | Camera view and High tier only; reduce resolution |
| Depth of field, bloom | Full-screen passes | Camera view only; half-resolution bloom |
| Reflection map rebuild | One cube render on every light move | Debounce; lower resolution while dragging; rebuild on release |
| Shadows (VSM) | Shadow pass and blur | Key light only; smaller map in lower tiers; static shadows baked |
| Character (later) | Skinning, CPU animation | One character, shared skeleton, simple clips |
| Ghana flag | One small mesh, one 2048 texture | Budget: ≤ 4 draw calls, ≤ 2k triangles, no per-frame work |

## Requirements

- R1. **Stats overlay** (dev only): fps, frame time, draw calls, triangles, textures, geometries, JS heap. Toggle with a key.
- R2. **Perf harness:** a scripted camera path and a fixed scene state, run on real hardware, outputting JSON. Software GL runs do not count.
- R3. **Quality tiers** (Low / Medium / High / Cinema) with the table above as acceptance.
- R4. **Adaptive quality:** monitor frame time; step resolution first, then effects, then tier. Hysteresis so it does not oscillate. Show the current tier; the user can pin one.
- R5. **Mode-aware cost (and product-aware):** Walk mode never pays for DOF, mirror or transmission.
- R6. **Idle is cheap:** when nothing moves and the user is not interacting, render on demand (`frameloop="demand"` or lower rate), especially on laptops on battery.
- R7. **Budgets enforced in CI** where possible: asset size, triangle and draw-call ceilings per prop, checked by script.
- R8. **Progressive loading:** room shell first, props streamed in by priority, textures at low resolution first.

## Measurement plan (Phase 0)

1. Add the overlay and a `window.__perf` hook.
2. Define three scenes: Walk (wide view), Set (close view), Shoot (Camera view with all effects).
3. Run on: a recent MacBook, a mid Windows laptop with integrated GPU, a desktop with a discrete GPU. Record frame time percentiles (p50, p95, p99), not just averages.
4. Record the numbers back into this file.

## Success measures

- Medium tier holds the target in all three scenes with the full P0 and P1 prop set.
- p99 frame time is no worse than 2× p50 (no stutter).
- Auto-tier settles within 3 seconds of load and does not flip-flop.
- Total transfer for first interactive stays under budget.

## Risks

- **Real-device access.** Without a weak integrated-GPU laptop to test on, the Low tier stays a guess.
- **Product variety.** User-imported models can blow the budget. Import validation (ADR-003, ADR-006) enforces caps, and the stats overlay shows when a product is the cause.
- **Baking reduces flexibility.** See ADR-002.
- **WebGPU would help, but isn't free.** See ADR-001.
