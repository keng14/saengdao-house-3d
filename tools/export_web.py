"""Rebuild public/models/*.glb: one named mesh per layer shown in the web app.

    blender --background --factory-startup --python-exit-code 1 --python tools/export_web.py
"""
import json
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "models")
sys.path.insert(0, HERE)
import boq  # noqa: E402


def run(script):
    """Run a build script without its own render/save step."""
    path = os.path.join(HERE, "..", "blender", script)
    ns = {"__file__": path, "__name__": "web", "NO_EXPORT": True}
    exec(compile(open(path, encoding="utf-8").read(), path, "exec"), ns)
    bpy.context.view_layer.update()
    return ns


def merge(layer, objs, keep=lambda z: True):
    """Join objects into one mesh named `layer`; keep(z) filters faces by their centre height."""
    verts, faces, mats, face_mat = [], [], [], []
    for o in objs:
        base = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        for p in o.data.polygons:
            if not keep(sum(verts[base + i].z for i in p.vertices) / len(p.vertices)):
                continue
            m = o.data.materials[p.material_index]
            if m not in mats:
                mats.append(m)
            faces.append([base + i for i in p.vertices])
            face_mat.append(mats.index(m))
    assert faces, f"layer {layer} is empty"
    me = bpy.data.meshes.new(layer)
    me.from_pydata(verts, [], faces)
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set("material_index", face_mat)
    ob = bpy.data.objects.new(layer, me)
    assert ob.name == layer, f"name {layer} already taken"
    bpy.context.scene.collection.objects.link(ob)
    return ob


def export(file, merged):
    bpy.ops.object.select_all(action="DESELECT")
    for o in merged:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, file), export_format="GLB", use_selection=True)


def meshes(coll):
    return [o for o in coll.objects if o.type == "MESH"]


# ---------------------------------------------------------------- house
house_ns = run("build_house.py")
house = house_ns["COLL"]
grid = {r + n: (x, y) for r, y in zip("ABCD", (8.0, 5.0, 2.0, 0.0)) for n, x in zip("1234", (0.0, 3.0, 5.2, 8.2))
        if r != "D" or n in "34"}
architecture = boq.house_items(house_ns, grid)           # before the layers are merged
upper_rail = lambda o: o.name.startswith(("Landing rail", "Landing baluster"))   # belongs to floor 2
export("house.glb", [
    merge("house_site", meshes(house["Site"])),
    merge("house_floor1", meshes(house["Ground floor"]) + [o for o in meshes(house["Stair"]) if not upper_rail(o)]),
    merge("house_floor2", meshes(house["Upper floor"]) + [o for o in meshes(house["Stair"]) if upper_rail(o)]),
    merge("house_roof", meshes(house["Roof"])),
])

# ---------------------------------------------------------------- structure and rebar
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
rebar_ns = run("build_rebar.py")
S = rebar_ns["COLL"]
structure = boq.structure_items(rebar_ns)
with open(os.path.join(HERE, "..", "public", "boq.json"), "w", encoding="utf-8") as f:
    json.dump(structure + architecture, f, ensure_ascii=False, indent=1)
first = lambda z: z < 3.651                      # floor 1 / floor 2 split for columns
second = lambda z: z >= 3.651


def group(*keys):
    return [o for k in keys for o in meshes(S[k])]


export("structure.glb", [
    merge("s_piles", group("01 Piles")),
    merge("s_footings", group("02 Footings")),
    merge("s_columns1", group("03 Columns"), first),
    merge("s_columns2", group("03 Columns"), second),
    merge("s_beams1", group("04 Ground beams")),
    merge("s_slabs1", group("05 Ground slabs")),
    merge("s_topping1", group("06 Ground slab topping")),
    merge("s_beams2", group("07 Upper beams")),
    merge("s_slabs2", group("08 Upper slabs")),
    merge("s_topping2", group("09 Upper slab topping")),
    merge("s_stair", group("10 Timber stair")),
    merge("s_roof", group("11 Roof steel")),
    merge("s_purlins", group("12 Purlins")),
    merge("s_eaves", group("13 Eave boards")),
])
export("rebar.glb", [
    merge("r_footings", group("R1 Footing bars")),
    merge("r_columns1", group("R2 Column bars"), first),
    merge("r_columns2", group("R2 Column bars"), second),
    merge("r_beams1", group("R3 Ground beam bars")),
    merge("r_slabs1", group("R5 Ground slab bars")),
    merge("r_beams2", group("R4 Upper beam bars")),
    merge("r_slabs2", group("R6 Upper slab bars")),
])
for f in sorted(os.listdir(OUT)):
    print("exported", f, os.path.getsize(os.path.join(OUT, f)))
