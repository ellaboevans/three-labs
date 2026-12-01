"""
Photographer v2 spike: export the MPFB character and measure what is in it.
(ADR-005 "Photographer v2"; the step-by-step brief is docs/studio/briefs/photographer-v2-blender.md.)

Run inside Blender 4.2 or later: Scripting workspace -> open this file -> Run Script, or have an
assistant run it through an MCP server that executes Python in Blender. Save the .blend first.

It writes, in a folder "photographer-v2-out" next to the .blend:
  photographer-v2.glb           the character: mesh, skeleton, face shape keys, WebP textures; no animation
  photographer-v2-report.json   triangles, bones, shape keys, materials, images, height, versions, size, SHA-256

It changes nothing in the scene except which objects are selected. It does not install, download or
upload anything. Export options this Blender does not have are skipped and listed in the report.
"""
import hashlib
import json
import os

import bpy
from mathutils import Vector

# The export copy's collection (MPFB names it after the character, ending in "_export_copy").
# None: every visible mesh and armature in the view layer.
COLLECTION = None

OUT_NAME = "photographer-v2-out"
GLB_NAME = "photographer-v2.glb"
REPORT_NAME = "photographer-v2-report.json"

# The proposed budget (ADR-005 "Photographer v2" §8), only to flag the report; nothing is enforced here.
BUDGET = {"triangles": 35_000, "bones": 90, "draw_calls": 5, "texture_px": 2048}


def fail(msg):
    raise RuntimeError("photographer-v2-report: " + msg)


def objects_to_export():
    if COLLECTION:
        col = bpy.data.collections.get(COLLECTION)
        if col is None:
            fail(f'no collection called "{COLLECTION}" (see the Outliner)')
        obs = list(col.all_objects)
    else:
        obs = [o for o in bpy.context.view_layer.objects if o.visible_get()]
    obs = [o for o in obs if o.type in {"MESH", "ARMATURE"}]
    if not any(o.type == "MESH" for o in obs):
        fail("nothing to export: no mesh found")
    return obs


def material_info(mat):
    """The Principled BSDF's inputs that are driven by an image, and the images used."""
    info = {"name": mat.name, "principled": False, "textured_inputs": {}, "blend_method": getattr(mat, "blend_method", None)}
    if not mat.use_nodes or not mat.node_tree:
        return info
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            info["principled"] = True
            for inp in node.inputs:
                for link in inp.links:
                    src = link.from_node
                    # an image directly, or through one normal-map / separate node
                    if src.type != "TEX_IMAGE" and src.inputs:
                        for i2 in src.inputs:
                            for l2 in i2.links:
                                if l2.from_node.type == "TEX_IMAGE":
                                    src = l2.from_node
                    if src.type == "TEX_IMAGE" and src.image:
                        info["textured_inputs"][inp.name] = src.image.name
    return info


def main():
    if not bpy.data.filepath:
        fail("save the .blend first (File > Save As); the output goes next to it")
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")

    out_dir = os.path.join(os.path.dirname(bpy.data.filepath), OUT_NAME)
    os.makedirs(out_dir, exist_ok=True)
    glb = os.path.join(out_dir, GLB_NAME)

    obs = objects_to_export()
    dg = bpy.context.evaluated_depsgraph_get()

    meshes, armatures = [], []
    z_min, z_max = float("inf"), float("-inf")
    draw_calls = 0
    for ob in obs:
        if ob.type == "ARMATURE":
            bones = ob.data.bones
            armatures.append({
                "name": ob.name,
                "bones": len(bones),
                "deform_bones": sum(1 for b in bones if b.use_deform),
                "bone_tree": [[b.name, b.parent.name if b.parent else None, bool(b.use_deform)] for b in bones],
                "rest_head_height_m": max(((ob.matrix_world @ b.head_local).z for b in bones), default=None),
            })
            continue
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        tris = len(me.loop_triangles)
        verts = len(me.vertices)
        used = sorted({p.material_index for p in me.polygons})
        ev.to_mesh_clear()
        for c in ob.bound_box:
            z = (ob.matrix_world @ Vector(c)).z
            z_min, z_max = min(z_min, z), max(z_max, z)
        mats = [ob.material_slots[i].material for i in used if i < len(ob.material_slots) and ob.material_slots[i].material]
        draw_calls += max(1, len(mats))
        keys = ob.data.shape_keys.key_blocks if ob.data.shape_keys else []
        meshes.append({
            "name": ob.name,
            "triangles": tris,
            "vertices": verts,
            "materials": [m.name for m in mats],
            "shape_keys": [k.name for k in keys if k.name != "Basis"],
            "armature": next((m.object.name for m in ob.modifiers if m.type == "ARMATURE" and m.object), None),
            "modifiers": [f"{m.type}:{m.name}" for m in ob.modifiers],
            "uv_layers": [u.name for u in ob.data.uv_layers],
        })

    mats_seen = {}
    for ob in obs:
        if ob.type == "MESH":
            for slot in ob.material_slots:
                if slot.material and slot.material.name not in mats_seen:
                    mats_seen[slot.material.name] = material_info(slot.material)
    image_names = {n for m in mats_seen.values() for n in m["textured_inputs"].values()}
    images = []
    for name in sorted(image_names):
        img = bpy.data.images.get(name)
        if img:
            images.append({
                "name": img.name,
                "size": list(img.size),
                "colorspace": img.colorspace_settings.name,
                "packed": img.packed_file is not None,
                "file": os.path.basename(bpy.path.abspath(img.filepath)) if img.filepath else None,
            })

    # export: the character only, no animation, WebP textures, face shape keys kept
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = next(o for o in obs if o.type == "ARMATURE") if any(o.type == "ARMATURE" for o in obs) else obs[0]
    wanted = dict(
        filepath=glb,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_skins=True,
        export_def_bones=True,
        export_morph=True,
        export_morph_normal=True,
        export_morph_tangent=False,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_draco_mesh_compression_enable=False,
    )
    have = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    kw = {k: v for k, v in wanted.items() if k in have}
    skipped = sorted(k for k in wanted if k not in have)
    result = bpy.ops.export_scene.gltf(**kw)
    if "FINISHED" not in result or not os.path.exists(glb):
        fail(f"the glTF export did not finish ({result})")

    with open(glb, "rb") as f:
        data = f.read()

    mpfb = None
    try:
        import addon_utils
        for mod in addon_utils.modules():
            if "mpfb" in mod.__name__.lower():
                v = addon_utils.module_bl_info(mod).get("version")
                mpfb = {"module": mod.__name__, "version": ".".join(map(str, v)) if isinstance(v, (tuple, list)) else v}
                break
    except Exception as e:  # the report still matters more than this field
        mpfb = {"error": str(e)}

    total_tris = sum(m["triangles"] for m in meshes)
    total_bones = sum(a["bones"] for a in armatures)
    deform_bones = sum(a["deform_bones"] for a in armatures)
    biggest = max((max(i["size"]) for i in images), default=0)
    report = {
        "what": "Photographer v2 spike: the MPFB character as exported (ADR-005 'Photographer v2')",
        "blend_file": os.path.basename(bpy.data.filepath),
        "blender": bpy.app.version_string,
        "mpfb": mpfb,
        "collection": COLLECTION,
        "glb": {"file": GLB_NAME, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()},
        "export_options_used": {k: v for k, v in kw.items() if k != "filepath"},
        "export_options_skipped": skipped,
        "totals": {
            "triangles": total_tris,
            "bones": total_bones,
            "deform_bones": deform_bones,
            "draw_calls_estimate": draw_calls,
            "largest_texture_px": biggest,
            "height_m": round(z_max - z_min, 3) if meshes else None,
            "face_shape_keys": sorted({k for m in meshes for k in m["shape_keys"]}),
        },
        "over_proposed_budget": {
            "triangles": total_tris > BUDGET["triangles"],
            "deform_bones": deform_bones > BUDGET["bones"],
            "draw_calls": draw_calls > BUDGET["draw_calls"],
            "textures": biggest > BUDGET["texture_px"],
        },
        "meshes": meshes,
        "armatures": armatures,
        "materials": list(mats_seen.values()),
        "images": images,
    }
    with open(os.path.join(out_dir, REPORT_NAME), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=1)

    t = report["totals"]
    print(f"photographer-v2-report: wrote {out_dir}")
    print(f"  {t['triangles']} triangles, {t['deform_bones']} deform bones of {t['bones']}, ~{t['draw_calls_estimate']} draw calls, "
          f"{len(t['face_shape_keys'])} face shapes, height {t['height_m']} m, glb {len(data) / 1e6:.1f} MB")
    if skipped:
        print(f"  export options this Blender does not have (skipped): {', '.join(skipped)}")


main()
