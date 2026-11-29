# ADR-008 — The flag of the United States on the right wall

Status: **Accepted by the project owner** (requested directly, 2026-11-28); implementation details Proposed.

## Context

The owner asked for the flag of the United States on the wall to the right of the backdrop, pointing at a screenshot of the spot ([`reference/brick-wall-screenshot.png`](./reference/brick-wall-screenshot.png)). The screenshot matches the **right wall's back section**: the blank brick between the back corner (z −3.0) and the roll-up door's frame (z 2.85), lit by the room light at (10, 4.8, 1). This was confirmed by rendering the same view.

ADR-007 makes the Ghana flag the studio's permanent identity and noted "one hero flag is cleaner" for a second *Ghana* flag. A second national flag is a separate decision, recorded here. It does not change the back wall's composition (Ghana flag left of the cyc, studio sign right), which SPEC §3 asks to keep.

Facts, from the sources listed at the end:

- Proportions are set by **Executive Order 10834** (1959), as fractions of the hoist: fly 1.9; union 7/13 of the hoist tall and 0.76 wide; star diameter 0.0616; 13 stripes of 1/13. The order prints the star spacing rounded (0.054 and 0.063); those are the union divided evenly (7/13 ÷ 10 and 0.76 ÷ 12).
- **Thirteen stripes**, seven red and six white, red at top and bottom. **Fifty stars** in nine rows alternating six and five, starting with six.
- **4 U.S.C. §7(i):** against a wall, "the union should be uppermost and to the flag's own right, that is, to the observer's left."
- **4 U.S.C. §7(g):** flags of two or more nations are flown at the same height and should be of approximately equal size.
- **Colours** are cloth standards (Old Glory Red, Old Glory Blue), so every RGB value is a conversion. The US Department of State's 2017 design guide is reported to use `#B31942 / #FFFFFF / #0A3161`. **Weak source:** found second-hand (Wikimedia Commons and a flag vendor), not read at the source. The common web values `#B22234 / #3C3B6E` are also widely credited to the State Department, apparently wrongly.
- The Flag Code is advisory.

## Decision

1. **Placement:** right wall, centred in the bay between the back corner and the roll-up door (centre z −0.075), facing into the room. Cloth plane 7 cm off the brick, as the Ghana flag's is.
2. **Size and height: equal to the Ghana flag's hoist.** 2.0 m tall, so 3.8 m wide at 1.9:1. Same centre height (4.3 m) and bottom edge (3.3 m). This satisfies "same height, approximately equal size" by matching the hoist. The alternative, matching area (about 3.38 × 1.78 m), was not chosen.
3. **Orientation:** union at the observer's left (toward the back corner). Not mirrored, not upside down. Both are unit-tested.
4. **Construction:** exactly as the Ghana flag (ADR-007 decisions 3, 4, 9): cloth with static folds (8 swags across the wider cloth), canvas-drawn vector face (2470 × 1300 px, 13 whole-pixel stripes), weave bump, dark wooden rod with two finials, two cords, emissive picture light (not a real light). Same 4-mesh budget, no shadows, no per-frame work. Both flags share one builder (`src/studio/flag.tsx`), so they are treated alike.
5. **Colours:** one constants object, `US_FLAG` in `src/studio/identity.ts`, documented as one reference's choice. Change that object only.
6. **Respect rules** (RULES.md §1.5a): correct proportion, colours and orientation; nothing drawn over it; never on the floor, as a rug, backdrop or on products.
7. **Accessibility:** described in the panel's screen-reader scene note.

## Phase 4 (2026-11-28): the flag's light is baked

As for the Ghana flag (ADR-007 "Phase 4"): the cloth is a baked surface lit by the room and by its picture light; its hardware casts no baked shadow. Checked straight on in both moods under all six presets: red stripe (222, 2, 57) in Noir and (209, 0, 65) in Daylight, white stripe (237, 232, 224) and (232, 231, 230), union (38, 54, 81) and (39, 61, 106); no pixel reaches white; at most 2 levels of change across the presets. Proposed until the owner accepts it.

## Consequences

- Cost (PRD-002 "Flag cost"): Walk +7 to +8 draw calls and +5,636 triangles, because the glass's transmission pass draws it a second time; nothing in Set or Shoot. +2 textures (by calculation about 17 MB for the face with mipmaps; not measured).
- **Visibility is uneven.** The Wide view shows the US flag in full, while the Ghana flag is only a sliver at the frame's left edge (the open item in ADR-007 and PHASES Phase 0b). The studio's own identity flag is currently the less visible of the two.
- **Changed 2026-11-29: the Wide view no longer shows the US flag.** The owner had the Wide view reframed so the whole Ghana flag is in it (ADR-007 "Wide view reframed"). With the control panel open, no camera position in the room shows both flags whole, so this flag left the Wide view. It was not moved or changed. **No named view now shows it whole:** the Tether view shows its lower part and cuts off the top (checked by projecting it through each view's camera); it is seen whole by orbiting or walking. Visibility is still uneven, now the other way round.
- **Position of honour.** In flag protocol the position of honour is the flag's own right (the observer's left). Here the flags are on different walls, at the same height and size, so neither is in a superior position. Stated so it is not mistaken for a choice.
- The flag sits in the right wall's existing bright patch from the room light at (10, 4.8, 1): its upper stripes read lighter than its lower ones. Nothing clips (peak white 236/255) and the six lighting presets do not affect it.
- Not reflected in glossy products (not part of the reflection map), like the Ghana flag.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Right half of the back wall (mirror of the Ghana flag) | Occupied by the studio sign and paper rolls; the owner's screenshot shows the side wall |
| Crossed staffs with the Ghana flag | Moves the permanent Ghana flag (ADR-007), and the owner asked for a different wall |
| Area-matched size (3.38 × 1.78 m) | Different hoist and height from the Ghana flag; same-hoist reads as "same size" on a wall |

## Open questions

- ~~Should the Wide view be reframed so both flags read (see ADR-007)? That changes the Phase 0 Walk scene and needs its baseline re-measured.~~ *Reframed 2026-11-29 for the Ghana flag; both flags whole in one view is not possible with the panel open (above).*
- **Open for the owner (2026-11-29):** no named view shows this flag whole any more. Options: raise the Tether view's aim so it does, or add a view of the right wall. Not done in the framing pass, which was asked only to reframe the Wide view.

## Sources

- [Executive Order 10834 (Wikisource)](https://en.wikisource.org/wiki/Executive_Order_10834); [ushistory.org copy](https://www.ushistory.org/betsy/more/10834.htm); [4 U.S.C. §1 notes, Cornell LII](https://www.law.cornell.edu/uscode/text/4/1); [US flag specification notes, yost.com](https://yost.com/USFlagArtwork/index.html) (star spacing as union divisions)
- [4 U.S.C. §7, Cornell LII](https://www.law.cornell.edu/uscode/text/4/7); [govinfo](https://www.govinfo.gov/content/pkg/USCODE-2011-title4/html/USCODE-2011-title4-chap1-sec7.htm)
- Colours, weak: [Wikimedia Commons, Flag of the United States.svg](https://commons.wikimedia.org/wiki/File:Flag_of_the_United_States.svg) (cites the State Department's 2017 ECA design guide); [Custom Flag Company](https://www.customflagcompany.com/2022/04/13/meaning-of-the-american-flag-colors/)
