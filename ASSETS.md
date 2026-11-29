# Assets register

Every third-party asset used by the studio (models, animations, textures, fonts, sounds) is recorded here with its source, author, licence and the date it was added, **before** it is used (RULES 39, ADR-003 §9). Work made in this repository is listed too, so it is clear what is ours.

This file was started on 2026-11-29 (Phase 7). Assets added before then were not audited into it; a full audit is still to do.

## Characters and animation

| Asset | Source | Author | Licence | Added | Notes |
| --- | --- | --- | --- | --- | --- |
| The photographer: body, skeleton (22 bones) and clothes colours | Built in code: `src/studio/crew/rig.ts` | This project | The project's own | 2026-11-29 | No third-party model, texture or likeness. Stylised, no face (PRD-004). |
| The photographer's motion: walk, turn, reach, carry, release | Built in code: `src/studio/crew/body.ts`, `fsm.ts` | This project | The project's own | 2026-11-29 | Procedural: a footstep planner and two-bone IK, no recorded clips. No third-party animation, motion capture or runtime. |

## Third-party assets

None recorded yet. Before adding one, read its licence (RULES 38) and add a row here: source URL, author, licence, date, and what it is used for.
