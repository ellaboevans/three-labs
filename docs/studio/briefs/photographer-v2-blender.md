# Brief: build the photographer v2 in Blender (spike, step 1 of 2)

For the owner's other machine. It can be followed by hand, or handed to an assistant that drives Blender through an MCP server (one that can click through panels or run Python inside Blender). **No Blender skill is assumed.** Decisions and reasons: ADR-005 "Photographer v2"; product side: PRD-004 "Photographer v2"; definition of done: PHASES "Phase 12".

**What you make:** one human character, an adult man about 1.77 m tall, built with MPFB2 (the MakeHuman add-on for Blender, CC0), rigged, with face shapes for blinking, exported as one `.glb` with no animation. Animation, the studio code and all measurements on the real GPU happen on the studio's machine afterwards.

**What you send back** (section 9): the `.glb`, a report the script writes, four screenshots, and a list of the asset packs you used.

**Time:** about an hour the first time, most of it downloads.

---

## Rules for this job (please read once)

1. **CC0 assets only.** Use only the packs named below. Every one of them is listed as CC0 on MakeHuman's asset packs page (checked 2026-12-01). Do **not** use packs listed as CC-BY (Shirts 02/03, Pants 02/03, Shoes 02/03, Hair 02/03 and others): they need a credit line, which has not been agreed.
2. **Nothing from Mixamo, MetaHuman, Daz, Renderpeople, Sketchfab or any marketplace,** and no online auto-rig or AI service. Their licences do not allow a downloadable file.
3. **No real person's likeness.** Use MPFB's sliders; do not model the face on anyone.
4. **No logos or text** on the clothes.
5. **Keep the `.blend` file** on your machine. It is not sent and not committed.

---

## 1. Install (once)

1. **Blender 4.2 or later.** MPFB2 needs at least 4.2.0. Note the exact version (Help → About).
2. **MPFB2:** Edit → Preferences → **Get Extensions**, search **"MPFB"**, click **Install**. A new **MPFB** tab appears in the side panel of the 3D view (press **N** if the side panel is hidden).
3. **Download these asset packs** (zip files) from <https://static.makehumancommunity.org/assets/assetpacks.html>. Each is CC0 on that page:

   | Pack | What it gives |
   | --- | --- |
   | **MakeHuman system assets** | The body, eyes, teeth, low-poly body topologies ("proxies") |
   | **Skins 02** | Natural male skins, including `mindfront_skin_male_african_middleage` |
   | **Shirts 01** | T-shirts and a polo shirt |
   | **Pants 01** | Trousers |
   | **Shoes 01** | Shoes |
   | **Hair 01** | Short and low-poly hair styles |
   | **Eyebrows 01**, **Eyelashes 01** | Brows and lashes |
   | **Faceunits 01** | The ARKit face shapes (blinks, brows, smile) |

4. **Install each pack:** MPFB tab → **Apply assets → Library settings → "Load pack from zip file"**, then pick the zip. Do all of them, then **restart Blender**.

## 2. Settings before creating the human (important)

MPFB tab → **Apply assets → Library settings → Material**:

- **Skin / material model: GameEngine.** MPFB's own docs call this "the most likely to translate in an export". The other models are Blender-only node setups that export as plain grey.
- **Untick "material instances".** MPFB's export docs ask for this.

## 3. Create the human

MPFB tab → **New human → From scratch**:

**He should look good** (the owner's words). That means fit and well-proportioned, well-groomed and neatly dressed, with a pleasant, ordinary face. Not a model, not a caricature, and nobody in particular.

- Male, adult, about 30 years old.
- Height about **1.77 m**.
- **Build: fit.** Muscle a little above the middle, weight a little below it. Athletic, not a bodybuilder.
- **Create human.** Then use **Model → Phenotype** for the build, and **Model → Torso / Arms / Legs** only if something looks off. Avoid extremes on every slider.
- **Face:** small changes only. Even features, a straight nose, a defined jaw. If a slider makes him look odd from the side, put it back.
- **Posture** is set by the animation later. Ignore the default A-pose.

## 4. Rig — before any clothes

MPFB tab → **Rigging → Add rig**:

- Choose **GameEngine** (the one *without* breasts), then **Add standard rig**.
- Do **not** add IK helpers.
- MPFB adds rigging only to assets loaded *after* the rig, so this must come first.

## 5. Low-poly body, skin, clothes, hair

In **Apply assets**:

1. **Topologies / proxies:** choose a male low-poly proxy from the system assets. MPFB's docs show one called **"male1591"** (1,591 faces). If several exist, take the lowest one that still has a clean face. Write down which you used.
2. **Skin library:** **`mindfront_skin_male_african_middleage`** (Skins 02).
3. **Eyes:** a brown pair from the system assets.
4. **Eyebrows** (Eyebrows 01) and **Eyelashes** (Eyelashes 01): one each, the simplest.
5. **Clothes** (one of each):
   - **Shirt (Shirts 01):** `namuhekam_male_polo_shirt` first (it reads neater). Use `elvs_crude_t-shirt_male` only if the polo sits badly. Dark grey or navy if a colour choice exists.
   - **Trousers:** from Pants 01, plain and dark, the best-fitting pair.
   - **Shoes:** from Shoes 01, plain and dark.
6. **Hair** (Hair 01): short and close to the head, for example `cortu_short_messy_hair`. If nothing looks right for short dark hair, choose the shortest and write that down. Hair is a known weak point and will be revisited.

Look at him from the front and the side. Nothing should poke through the clothes; if skin shows through, that is fixed by the next step's "mask" setting.

### Does he look good? (check before going on)

- [ ] The face is even and pleasant from the front and in profile; nothing exaggerated.
- [ ] The build reads as fit: shoulders a little broader than the hips, no belly, arms not thin.
- [ ] The clothes sit cleanly: no skin through the shirt, no floating hems, the trousers reach the shoes.
- [ ] The hair covers the scalp with no gaps, and its hairline sits naturally.
- [ ] No logos or text anywhere.

If you are not sure about the face, make **up to three variations** (step 3's face sliders only) and take a `face-a.png`, `face-b.png` and `face-c.png` of each. Export the one you like best, and send the others too: the owner picks, and a change is cheap now and costly later.

## 6. Make the export copy (adds the face shapes)

MPFB tab → **Operations → Export copy**:

| Setting | Value |
| --- | --- |
| Bake modelling shapekeys | **on** |
| Mask modifiers | **Bake** |
| Subdiv modifiers | **Remove** |
| Delete helpers | **on** |
| Remove basemesh | **on** if a proxy is used (step 5.1) |
| Load ARKit-style faceunits | **on** (needs Faceunits 01) |
| Load visemes (both kinds) | **off** (he will not talk) |
| Interpolate visemes and faceunits | **on** (so the face shapes reach the brows and lashes) |
| Create collection | **on** |
| Suffix | leave `_export_copy` |

Click **Create export copy**. MPFB warns this can take a while when it keeps shape keys. Wait for it.

**Then save the `.blend`** (File → Save As), for example `photographer-v2.blend`. The script in the next step needs the file saved, and writes its output next to it.

## 7. Export and measure (one script)

The script is in the studio's repository at `scripts/blender/photographer-v2-report.py`. Copy it to the other machine, or paste it.

1. Open Blender's **Scripting** workspace, open or paste the script, and set `COLLECTION` at the top to the export copy's collection name (Outliner; it ends in `_export_copy`).
2. Click **Run Script**. An assistant driving Blender can run the file's contents directly.
3. It writes a folder **`photographer-v2-out`** next to the `.blend`, holding:
   - `photographer-v2.glb`, the character: mesh, skeleton, face shapes, textures as WebP, no animation;
   - `photographer-v2-report.json`, what is in it: triangles per mesh, bones, shape keys, materials, image sizes, height, Blender and MPFB versions, file size and SHA-256.

It changes nothing in the scene except which objects are selected. If the export fails, send the error text from Window → Toggle System Console (Windows) or the terminal (macOS, Linux). Do not change settings to make it pass.

## 8. Four screenshots

In the 3D view, **Material Preview** shading (the third sphere icon, top right), plain background. Name them `front.png`, `side.png`, `three-quarter.png` and `face.png` (head and shoulders, filling most of the frame). Add `face-a/b/c.png` if you made variations. An MCP server's viewport-screenshot tool is fine.

## 9. Send back

Copy these into the studio repository's **`crew-incoming/`** folder at its root. Git ignores that folder, so nothing is committed by accident. Or put them anywhere on the studio's machine and say where:

- `photographer-v2-out/photographer-v2.glb`
- `photographer-v2-out/photographer-v2-report.json`
- `front.png`, `side.png`, `three-quarter.png`, `face.png` (and `face-a/b/c.png` if made)
- **`assets-used.txt`**, one line per thing used:
  - pack name, asset name (for example `Skins 02 · mindfront_skin_male_african_middleage`);
  - the proxy's name (step 5.1);
  - Blender version, MPFB version (Edit → Preferences → Add-ons/Extensions → MPFB);
  - the date the packs were downloaded;
  - any licence or readme file found inside the pack zips.

**Not sent:** the `.blend`, the pack zips.

---

## What happens next (on the studio's machine; nothing for you to do)

1. The files are checked:
   - triangles, bones and face shapes against the proposed budget (≤ 35,000 triangles, ≤ 90 bones);
   - that the skin is textured and not grey;
   - that he faces the right way at the right scale.
2. Each asset is recorded in `ASSETS.md` with its licence and SHA-256 **before** it is used.
3. Quaternius's Universal Animation Library (CC0) is downloaded there. Its idle and walk are retargeted onto his skeleton by a build-time script.
4. He is shown in the studio behind a development switch, with the feet still placed by the existing footstep planner. He is measured on the real GPU and photographed in both moods at 1, 5 and 12 m beside the current photographer.
5. You get a go or no-go, with pictures.

If the retargeting does not come out well, a **second, shorter brief** may ask you to do it in Blender instead.

## If something goes wrong

| Problem | Do this |
| --- | --- |
| No MPFB tab | Press **N** in the 3D view; check the extension is enabled in Preferences |
| A pack does not show up | Restart Blender after loading packs; check you loaded the zip, not an unpacked folder |
| Clothes are not rigged (stay still when the rig moves) | They were added before the rig: remove them, add the rig, add them again |
| Skin is grey in the export | The GameEngine material was not set before creating the human (step 2): start a new human with it set |
| No face shapes in the report | Faceunits 01 was not installed, or "Load ARKit-style faceunits" was off: redo step 6 |
| Export copy takes very long | Expected when keeping shape keys; wait. If it fails, send the error and stop |
| A step asks for a CC-BY pack | Do not use it; say which step |
