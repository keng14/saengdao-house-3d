"""Two-storey house "แสงดาว" (BMA Smile Home, type S), built from 003-แสงดาว.pdf.

Units: metres. X = grid 1->4 (0, 3.0, 5.2, 8.2). Y = grid D->A (0, 2, 5, 8), front faces -Y.
Z = 0 at original ground level. Run inside Blender; rebuilds the "House" collection.
"""
import math

import bmesh
import bpy
from mathutils import Vector

X1, X2, X3, X4 = 0.0, 3.0, 5.2, 8.2
YD, YC, YB, YA, YBATH = 0.0, 2.0, 5.0, 8.0, 9.1
F1, F2, EAVE_WALL = 0.5, 3.75, 6.73
PITCH = math.tan(math.radians(35))
WALLS, OPENINGS = [], []  # quantities for tools/boq.py: wall panels, and one code per door / window

# ---------------------------------------------------------------- scene, materials
old = bpy.data.collections.get("House")
if old:
    for o in list(old.all_objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for c in list(old.children):
        bpy.data.collections.remove(c)
    bpy.data.collections.remove(old)

ROOT = bpy.data.collections.new("House")
bpy.context.scene.collection.children.link(ROOT)
COLL = {}
for key in ("Site", "Ground floor", "Stair", "Upper floor", "Roof", "Camera and light"):
    COLL[key] = bpy.data.collections.new(key)
    ROOT.children.link(COLL[key])


def material(name, hexcol, rough=0.8, alpha=1.0, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    srgb = [int(hexcol[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*lin, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Alpha"].default_value = alpha
    m.diffuse_color = (*lin, alpha)
    if alpha < 1:
        try:
            m.surface_render_method = "BLENDED"
        except (AttributeError, TypeError):
            pass
    return m


WALL = material("Wall cream", "EFE3C6")
INNER = material("Wall interior", "F4F1EA")
STONE = material("Washed stone band", "B7A68C", 0.95)
TRIM = material("Trim white", "F7F5EF", 0.6)
GROOVE = material("Groove", "B9AA8A")
ROOF = material("Roof tile", "7A3426", 0.65)
RIDGE = material("Roof ridge", "5E261C", 0.65)
WOOD = material("Wood dark", "5A3A24", 0.55)
STAIRW = material("Wood stair", "8A5330", 0.45)
GLASS = material("Glass", "7FA9BC", 0.08, 0.35)
FLOOR = material("Floor tile", "CDBFA8", 0.4)
BATHF = material("Bath tile", "A9BDC2", 0.35)
CONC = material("Concrete", "A8A6A0", 0.9)
GRASS = material("Grass", "5D7F3A", 1.0)

# ---------------------------------------------------------------- primitives


def solid(name, pts, offset, mat, coll):
    """Extrude a planar polygon (3D points) by an offset vector into a closed solid."""
    n = len(pts)
    off = Vector(offset)
    verts = [Vector(p) for p in pts] + [Vector(p) + off for p in pts]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    COLL[coll].objects.link(ob)
    return ob


def box(name, x0, x1, y0, y1, z0, z1, mat, coll):
    return solid(name, [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, z1 - z0), mat, coll)


def uv_point(axis, c, u, z):
    """Point on a vertical plane: axis 'x' runs along X at y=c, axis 'y' runs along Y at x=c."""
    return (u, c, z) if axis == "x" else (c, u, z)


def ubox(name, axis, c, u0, u1, d0, d1, z0, z1, mat, coll):
    """Box described along a wall: u along the wall, d offset across it."""
    if axis == "x":
        return box(name, u0, u1, c + d0, c + d1, z0, z1, mat, coll)
    return box(name, c + d0, c + d1, u0, u1, z0, z1, mat, coll)


def panel(name, axis, c, uz, t, mat, coll):
    """Vertical polygon (list of (u, z)) with thickness t, centred on the plane."""
    pts = [uv_point(axis, c - t / 2, u, z) for u, z in uz]
    return solid(name, pts, (0, t, 0) if axis == "x" else (t, 0, 0), mat, coll)


def wall(name, axis, c, u0, u1, z0, z1, holes=(), t=0.12, mat=WALL, coll="Ground floor"):
    """Wall split into boxes around rectangular holes (hu0, hu1, hz0, hz1)."""
    WALLS.append((axis, c, u0, u1, z0, z1, list(holes), t))
    for h in holes:
        assert u0 - 1e-6 <= h[0] < h[1] <= u1 + 1e-6 and z0 - 1e-6 <= h[2] < h[3] <= z1 + 1e-6, (name, h)
    cuts = sorted({u0, u1, *[h[0] for h in holes], *[h[1] for h in holes]})
    for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
        z = z0
        for h in sorted((h for h in holes if h[0] < b - 1e-6 and h[1] > a + 1e-6), key=lambda h: h[2]):
            if h[2] > z + 1e-6:
                ubox(f"{name}.{i}", axis, c, a, b, -t / 2, t / 2, z, h[2], mat, coll)
            z = max(z, h[3])
        if z1 > z + 1e-6:
            ubox(f"{name}.{i}", axis, c, a, b, -t / 2, t / 2, z, z1, mat, coll)


def arch_fill(name, axis, c, u0, u1, spring, apex, top, t, mat, coll, seg=24):
    """Spandrel above an elliptical/segmental arch opening, up to `top`."""
    mid, half = (u0 + u1) / 2, (u1 - u0) / 2
    arc = [(mid - half * math.cos(math.pi * i / seg), spring + (apex - spring) * math.sin(math.pi * i / seg))
           for i in range(seg + 1)]
    top = max(top, apex + 0.02)
    panel(name, axis, c, arc + [(u1, top), (u0, top)], t, mat, coll)


def bar(name, p0, p1, w, h, mat, coll):
    """Rectangular beam between two points (rails, fascia boards, ridge caps)."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).normalized()
    side = d.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))  # vertical bar
    up = side.cross(d).normalized()
    pts = [p0 + side * sx * w / 2 + up * sz * h / 2 for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return solid(name, pts, p1 - p0, mat, coll)


# ---------------------------------------------------------------- windows and doors (sheet "door-window")
FR = 0.05


def frame(name, axis, c, u0, u1, z0, z1, coll):
    for a, b, za, zb in ((u0, u0 + FR, z0, z1), (u1 - FR, u1, z0, z1),
                         (u0 + FR, u1 - FR, z0, z0 + FR), (u0 + FR, u1 - FR, z1 - FR, z1)):
        ubox(name + ".frame", axis, c, a, b, -0.07, 0.07, za, zb, WOOD, coll)


def glazed(name, axis, c, u0, u1, z0, z1, widths, rows, coll):
    """Framed glass: `widths` are relative column widths, `rows` equal-height lights."""
    frame(name, axis, c, u0, u1, z0, z1, coll)
    ubox(name + ".glass", axis, c, u0 + FR, u1 - FR, -0.006, 0.006, z0 + FR, z1 - FR, GLASS, coll)
    u = u0 + FR
    for w in widths[:-1]:
        u += (u1 - u0 - 2 * FR) * w / sum(widths)
        ubox(name + ".mullion", axis, c, u - 0.025, u + 0.025, -0.04, 0.04, z0 + FR, z1 - FR, WOOD, coll)
    for r in range(1, rows):
        z = z0 + FR + (z1 - z0 - 2 * FR) * r / rows
        ubox(name + ".transom", axis, c, u0 + FR, u1 - FR, -0.025, 0.025, z - 0.018, z + 0.018, WOOD, coll)


def window(kind, name, axis, c, centre, floor, coll, out=0):
    """kind 1..4 = window types in the schedule. out = +1/-1 adds a head moulding on that face."""
    w, sill, head, cols, rows = {
        1: (2.0, 0.85, 2.05, [4, 5, 5, 4], 3),
        2: (1.1, 0.85, 2.05, [1, 1], 3),
        3: (0.6, 1.65, 2.15, [1], 1),
        4: (1.4, None, None, [1, 1, 1], 1),
    }[kind]
    OPENINGS.append(f"W{kind}")
    u0, u1 = centre - w / 2, centre + w / 2
    z0, z1 = (2.55, 3.25) if kind == 4 else (floor + sill, floor + head)
    glazed(name, axis, c, u0, u1, z0, z1, cols, rows, coll)
    if out:
        ubox(name + ".head", axis, c, u0 - 0.08, u1 + 0.08, *sorted((out * 0.05, out * 0.13)),
             z1, z1 + 0.09, TRIM, coll)
    return (u0, u1, z0, z1)


def glass_door(name, axis, c, u0, floor, side, leaves, leaf, coll):
    """Types 1 and 2: fixed side lights around glazed leaves with solid lower panels."""
    OPENINGS.append("D1" if leaves == 2 else "D2")
    u = u0
    z1 = floor + 2.05
    glazed(name + ".sideL", axis, c, u, u + side, floor, z1, [1], 5, coll)
    u += side
    for i in range(leaves):
        frame(f"{name}.leaf{i}", axis, c, u, u + leaf, floor, z1, coll)
        ubox(f"{name}.panel{i}", axis, c, u + FR, u + leaf - FR, -0.025, 0.025, floor + FR, floor + 0.85, WOOD, coll)
        glazed(f"{name}.light{i}", axis, c, u + FR, u + leaf - FR, floor + 0.85, z1 - FR, [1], 3, coll)
        u += leaf
    glazed(name + ".sideR", axis, c, u, u + side, floor, z1, [1], 5, coll)
    return (u0, u + side, floor, z1)


def solid_door(name, axis, c, u0, width, floor, coll, louvre=False):
    """Types 3 (panelled, 0.9) and 4 (louvred, 0.8)."""
    OPENINGS.append("D4" if louvre else "D3")
    u1, z1 = u0 + width, floor + 2.05
    for a, b in ((u0, u0 + FR), (u1 - FR, u1)):
        ubox(name + ".jamb", axis, c, a, b, -0.07, 0.07, floor, z1, WOOD, coll)
    ubox(name + ".head", axis, c, u0 + FR, u1 - FR, -0.07, 0.07, z1 - FR, z1, WOOD, coll)
    ubox(name + ".leaf", axis, c, u0 + FR, u1 - FR, -0.02, 0.02, floor, z1 - FR, STAIRW, coll)
    if louvre:
        z = floor + 0.15
        while z < z1 - 0.18:
            ubox(name + ".slat", axis, c, u0 + 0.12, u1 - 0.12, -0.032, 0.032, z, z + 0.025, WOOD, coll)
            z += 0.07
    else:
        for za, zb in ((0.15, 0.8), (0.95, 1.85)):
            ubox(name + ".raised", axis, c, u0 + 0.17, u1 - 0.17, -0.03, 0.03, floor + za, floor + zb, WOOD, coll)
    return (u0, u1, floor, z1)


# ---------------------------------------------------------------- site and slabs
box("Ground", -4, 12.5, -5, 13, -0.15, 0.0, GRASS, "Site")
box("Carport slab", X1 - 0.1, X2, -2.2, YB, 0.0, 0.12, CONC, "Site")
box("Laundry slab", X1, X2, YA, 9.6, 0.0, 0.1, CONC, "Ground floor")
box("Back porch +300", X1, X2, YB, 6.0, 0.0, 0.3, CONC, "Ground floor")
box("Kitchen +450", X1, X2, 6.0, YA, 0.0, 0.45, FLOOR, "Ground floor")
box("Hall and stair +500", X2, X3, YC, 7.2, 0.0, F1, FLOOR, "Ground floor")
box("Living and dining +500", X3, X4, YC, YA, 0.0, F1, FLOOR, "Ground floor")
box("Bath1 +400", X2, X3, 7.2, YBATH, 0.0, 0.4, BATHF, "Ground floor")
box("Front porch +400", X3, X4, -0.1, YC, 0.0, 0.4, FLOOR, "Ground floor")
box("Porch step +250", 4.9, X3, 0.4, YC, 0.0, 0.25, FLOOR, "Ground floor")
box("Kitchen back step +275", 1.9, X2, YA, 8.35, 0.1, 0.275, CONC, "Ground floor")

# ---------------------------------------------------------------- ground floor walls
G = "Ground floor"
H = 3.65
wall("G kitchen back", "x", YA, X1, X2, 0, H, [
    window(2, "G W2 kitchen back", "x", YA, 0.95, 0.45, G, out=1),
    solid_door("G D3 laundry", "x", YA, 2.0, 0.9, 0.45, G)])
wall("G kitchen front", "x", 6.0, X1, X2, 0, H, [window(2, "G W2 kitchen front", "x", 6.0, 0.95, 0.45, G, out=-1)])
wall("G left", "y", X1, YB, YA, 0, H)
wall("G hall-kitchen", "y", X2, YB, YA, 0, H, [
    solid_door("G D3 side entry", "y", X2, 5.07, 0.9, F1, G),
    solid_door("G D3 kitchen", "y", X2, 6.15, 0.9, 0.45, G)])
wall("G stair left", "y", X2, YC, YB, 0, H, t=0.2)
wall("G bath left", "y", X2, YA, YBATH, 0, H, t=0.2)
wall("G bath right", "y", X3, 7.2, YBATH, 0, H, t=0.2)
wall("G bath back", "x", YBATH, X2, X3, 0, H, [
    window(3, "G W3 a", "x", YBATH, 3.65, 0.4, G, out=1),
    window(3, "G W3 b", "x", YBATH, 4.55, 0.4, G, out=1)])
wall("G bath front", "x", 7.2, X2, X3, 0.4, H,
     [solid_door("G D4 bath", "x", 7.2, 4.25, 0.8, 0.4, G, louvre=True)], mat=INNER)
wall("G dining back", "x", YA, X3, X4, 0, H, [window(2, "G W2 dining", "x", YA, 6.7, F1, G, out=1)])
wall("G right", "y", X4, YC, YA, 0, H, [window(1, f"G W1 {y}", "y", X4, y, F1, G, out=1) for y in (3.5, 6.5)])
wall("G living front", "x", YC, X3, X4, 0, H,
     [glass_door("G D1 main", "x", YC, 5.5, F1, 0.45, 2, 0.75, G)])
wall("G stair front", "x", YC, X2, X3, 0, H, [window(4, "G W4 stair", "x", YC, 4.1, F1, G, out=-1)])
wall("G stair-living", "y", X3, YC, YB, F1, H, mat=INNER)
box("W4 sill moulding", 3.3, 4.9, 1.8, 1.95, 2.45, 2.55, TRIM, G)
for x in (3.38, 3.85, 4.27, 4.74):
    box("W4 sill bracket", x, x + 0.08, 1.85, 1.95, 2.3, 2.45, TRIM, G)

for x, y in [(x, y) for x in (X1, X2, X3, X4) for y in (YB, YA)] + [(X2, YC), (X3, YC), (X4, YC)]:
    box("G column", x - 0.1, x + 0.1, y - 0.1, y + 0.1, 0, H, WALL, G)
box("Shaft", 3.05, 3.35, 8.65, 9.05, 0.4, H, INNER, G)

# carport: pier on grid C/1, arched beam to grid 2, open side beam
box("Carport pier", -0.1, 0.4, 1.9, 2.4, 0, H, WALL, G)
arch_fill("Carport arch", "x", YC, 0.4, 2.9, 2.5, 3.0, H, 0.16, WALL, G)
box("Carport side beam", -0.08, 0.08, 2.4, 4.9, 3.25, H, WALL, G)
box("Back porch beam", 0.1, 2.9, 4.92, 5.08, 3.25, H, WALL, G)

# front porch: two piers, three arches, low parapets, flower box
for x0 in (X3 - 0.1, 7.8):
    box("Porch pier", x0, x0 + 0.5, -0.12, 0.4, 0, 3.55, WALL, G)
arch_fill("Porch arch front", "x", 0.14, 5.6, 7.8, 2.75, 3.07, 3.55, 0.24, WALL, G)
for x in (5.24, 8.16):
    arch_fill("Porch arch side", "y", x, 0.4, 1.9, 2.75, 3.05, 3.55, 0.16, WALL, G)
    box("Porch pilaster", x - 0.08, x + 0.08, 1.9, 1.94, 0, 3.55, WALL, G)


def parapet(axis, c, u0, u1):
    ubox("Porch parapet base", axis, c, u0, u1, -0.1, 0.1, 0.0, 0.45, WALL, G)
    ubox("Porch parapet cap", axis, c, u0, u1, -0.14, 0.14, 0.78, 0.85, TRIM, G)
    n = int((u1 - u0) / 0.3)
    for i in range(n + 1):
        u = u0 + (u1 - u0 - 0.1) * i / n
        ubox("Porch parapet block", axis, c, u, u + 0.1, -0.07, 0.07, 0.45, 0.78, TRIM, G)


parapet("x", 0.1, 5.6, 7.8)
parapet("y", 8.15, 0.4, 1.9)
for args in ((5.1, 8.3, -0.62, -0.54), (5.1, 5.18, -0.54, -0.12), (8.22, 8.3, -0.54, -0.12)):
    box("Flower box", *args, 0, 0.42, TRIM, G)
box("Flower box soil", 5.18, 8.22, -0.54, -0.12, 0, 0.34, WOOD, G)

# plaster grooves at 600 spacing and the two mouldings around the first-floor beam
OUTLINE = [  # axis, plane, from, to, outward sign
    ("y", X4, YC, YA, 1), ("x", YA, X3, X4, 1), ("y", X3, YA, YBATH, 1), ("x", YBATH, X2, X3, 1),
    ("y", X2, YA, YBATH, -1), ("x", YA, X1, X2, 1), ("y", X1, YB, YA, -1)]
for axis, c, u0, u1, s in OUTLINE + [("x", YC, X2, 4.9, -1)]:
    face = 0.1 if axis == "y" and u0 >= 7.2 or (axis == "y" and c == X2 and u0 == YA) else 0.06
    for z in (0.75, 1.35, 1.95, 2.55):
        gaps = []
        if axis == "y" and c == X4 and 1.35 <= z <= 2.55:
            gaps = [(2.42, 4.58), (5.42, 7.58)]
        if axis == "x" and c == YA and u0 == X1:
            gaps = ([(0.32, 1.58)] if 1.3 <= z <= 2.55 else []) + ([(2.0, 2.9)] if z < 2.5 else [])
        if axis == "x" and c == YA and u0 == X3 and 1.35 <= z <= 2.55:
            gaps = [(6.07, 7.33)]
        if axis == "x" and c == YC and z == 2.55:
            gaps = [(3.4, 4.8)]
        edges = [u0] + [v for g in gaps for v in g] + [u1]
        for a, b in zip(edges[::2], edges[1::2]):
            ubox("Groove", axis, c, a, b, *sorted((s * (face - 0.001), s * (face + 0.004))), z, z + 0.015, GROOVE, G)
for z in (3.27, 3.55):
    for axis, c, u0, u1, s in OUTLINE + [("x", YC, X1, X3, -1), ("y", X1, YC, YB, -1)]:
        ubox("Moulding", axis, c, u0 - 0.1, u1 + 0.1, *sorted((s * 0.05, s * 0.17)), z, z + 0.1, TRIM, G)
    box("Moulding porch front", 5.02, 8.36, -0.2, -0.1, z, z + 0.1, TRIM, G)
    box("Moulding porch left", 5.02, 5.12, -0.2, YC, z, z + 0.1, TRIM, G)
    box("Moulding porch right", 8.28, 8.38, -0.2, YC, z, z + 0.1, TRIM, G)

# ---------------------------------------------------------------- stair: 18 risers of 180.55
RISE = (F2 - F1) / 18


def tread(n, pts):
    z = F1 + n * RISE
    solid(f"Step {n:02d}", [(x, y, z - 0.05) for x, y in pts], (0, 0, 0.05), STAIRW, "Stair")


def rect(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


for n in range(1, 7):
    y1 = 4.45 - (n - 1) * 0.225
    tread(n, rect(3.1, 4.1, y1 - 0.225, y1 + 0.02))
    box("Riser", 3.1, 4.1, y1 - 0.025, y1, F1 + (n - 1) * RISE, F1 + n * RISE - 0.05, STAIRW, "Stair")
tread(7, [(3.1, 3.1), (4.1, 3.1), (3.1, 2.06)])
tread(8, [(3.1, 2.06), (4.1, 3.1), (4.1, 2.06)])
tread(9, rect(4.1, 5.14, 2.06, 3.1))
for n in range(10, 18):
    y0 = 3.1 + (n - 10) * 0.225
    tread(n, rect(4.1, 5.14, y0 - 0.02, y0 + 0.225))
    box("Riser", 4.1, 5.14, y0, y0 + 0.025, F1 + (n - 1) * RISE, F1 + n * RISE - 0.05, STAIRW, "Stair")
box("Riser", 4.1, 5.14, 4.9, 4.925, F1 + 17 * RISE, F2 - 0.1, STAIRW, "Stair")
for x, y0, z0, y1, z1 in ((4.04, 4.45, F1, 3.1, F1 + 7 * RISE), (4.16, 3.1, F1 + 9 * RISE, 4.9, F2)):
    bar("Handrail", (x, y0, z0 + 0.9), (x, y1, z1 + 0.9), 0.07, 0.06, STAIRW, "Stair")
    bar("Stringer", (x, y0, z0 - 0.15), (x, y1, z1 - 0.15), 0.05, 0.2, STAIRW, "Stair")
    for i in range(10):
        f = i / 9
        y, z = y0 + (y1 - y0) * f, z0 + (z1 - z0) * f
        s = 0.05 if i in (0, 9) else 0.022
        box("Stair baluster", x - s, x + s, y - s, y + s, z - 0.15, z + (1.0 if i in (0, 9) else 0.9), STAIRW, "Stair")
for p0, p1 in (((3.06, 3.85), (4.1, 3.85)), ((4.1, 3.85), (4.1, 4.9))):
    bar("Landing rail", (*p0, F2 + 0.9), (*p1, F2 + 0.9), 0.07, 0.06, STAIRW, "Stair")
    for i in range(9):
        x, y = (p0[k] + (p1[k] - p0[k]) * i / 8 for k in (0, 1))
        box("Landing baluster", x - 0.022, x + 0.022, y - 0.022, y + 0.022, F2, F2 + 0.88, STAIRW, "Stair")

# ---------------------------------------------------------------- upper floor
U = "Upper floor"
for name, x0, x1, y0, y1 in (("Bed 2 and 3", X1, X2, YC, YA), ("Master", X3, X4, YC, YA),
                             ("Upper hall", X2, X3, YB, 7.2), ("Stair gallery", X2, 4.1, 3.85, YB)):
    box(f"{name} +3750", x0, x1, y0, y1, 3.65, F2, FLOOR, U)
box("Stair beam", 4.1, X3, 4.92, YB, 3.4, 3.65, INNER, U)
box("Bath2 +3650", X2, X3, 7.2, YBATH, 3.55, 3.65, BATHF, U)
box("Balcony +3650", 5.0, 8.32, -0.14, YC, 3.55, 3.65, FLOOR, U)

T = EAVE_WALL
wall("U bed3 front", "x", YC, X1, X2, 3.65, T, [window(1, "U W1 bed3", "x", YC, 1.5, F2, U, out=-1)], coll=U)
# type 5 arched window over the stair
AX0, AX1, ASP = 3.4, 4.8, 5.15
OPENINGS.append("W5")
wall("U stair front", "x", YC, X2, X3, 3.65, T, [(AX0, AX1, F2, 5.87)], coll=U)
arch_fill("U arch spandrel", "x", YC, AX0, AX1, ASP, 5.85, 5.87, 0.12, WALL, U)
arc = [(4.1 - 0.7 * math.cos(math.pi * i / 24), ASP + 0.7 * math.sin(math.pi * i / 24)) for i in range(25)]
panel("U W5 glass", "x", YC, [(AX0, F2)] + arc + [(AX1, F2)], 0.012, GLASS, U)
for i in range(24):
    bar("U W5 arch frame", (arc[i][0], YC, arc[i][1]), (arc[i + 1][0], YC, arc[i + 1][1]), 0.14, 0.06, WOOD, U)
    r = 1.13
    bar("U W5 arch moulding", (4.1 + (arc[i][0] - 4.1) * r, YC - 0.08, ASP + (arc[i][1] - ASP) * r),
        (4.1 + (arc[i + 1][0] - 4.1) * r, YC - 0.08, ASP + (arc[i + 1][1] - ASP) * r), 0.08, 0.09, TRIM, U)
for u in (AX0 + 0.03, 3.87, 4.33, AX1 - 0.03):
    ubox("U W5 mullion", "x", YC, u - 0.025, u + 0.025, -0.05, 0.05, F2, ASP if u in (AX0 + 0.03, AX1 - 0.03) else 5.4, WOOD, U)
for z in (F2 + 0.03, 4.22, 4.68, ASP):
    ubox("U W5 transom", "x", YC, AX0, AX1, -0.04, 0.04, z - 0.025, z + 0.025, WOOD, U)
for a in (45, 90, 135):
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    bar("U W5 spoke", (4.1 + 0.25 * c, YC, ASP + 0.25 * s), (4.1 + 0.7 * c, YC, ASP + 0.7 * s), 0.08, 0.04, WOOD, U)
for i in range(12):
    a, b = math.pi * i / 12, math.pi * (i + 1) / 12
    bar("U W5 hub", (4.1 + 0.25 * math.cos(a), YC, ASP + 0.25 * math.sin(a)),
        (4.1 + 0.25 * math.cos(b), YC, ASP + 0.25 * math.sin(b)), 0.08, 0.04, WOOD, U)

wall("U master front", "x", YC, X3, X4, 3.65, T, [glass_door("U D2 balcony", "x", YC, 5.9, F2, 0.35, 1, 0.9, U)], coll=U)
for x, s in ((X1, -1), (X4, 1)):
    wall(f"U side {x}", "y", x, YC, YA, 3.65, T,
         [window(2, f"U W2 {x} {y}", "y", x, y, F2, U, out=s) for y in (3.5, 6.5)], coll=U)
wall("U bed2 back", "x", YA, X1, X2, 3.65, T, [window(2, "U W2 bed2 back", "x", YA, 1.45, F2, U, out=1)], coll=U)
wall("U master back", "x", YA, X3, X4, 3.65, T, coll=U)
wall("U bed2-bed3", "x", YB, X1, X2, F2, T, mat=INNER, coll=U)
wall("U bed-hall", "y", X2, YC, YA, 3.65, T, [
    solid_door("U D3 bed3", "y", X2, 4.0, 0.9, F2, U),
    solid_door("U D3 bed2", "y", X2, 5.07, 0.9, F2, U)], mat=INNER, coll=U)
wall("U master-hall", "y", X3, YC, YA, 3.65, T,
     [solid_door("U D3 master", "y", X3, 5.07, 0.9, F2, U)], mat=INNER, coll=U)
# bath 2 projects under the long back slope, so its side walls follow the roof
for x in (X2, X3):
    panel("U bath side", "y", x, [(YA, 3.65), (YBATH, 3.65), (YBATH, 5.9), (YA, T)], 0.2, WALL, U)
    WALLS.append(("y", x, YA, YBATH, 3.65, (T + 5.9) / 2, [], 0.2))  # sloped top: average height
wall("U bath back", "x", YBATH, X2, X3, 3.55, 5.9, [
    window(3, "U W3 a", "x", YBATH, 3.65, 3.65, U),
    window(3, "U W3 b", "x", YBATH, 4.55, 3.65, U)], coll=U)
wall("U bath front", "x", 7.2, X2, X3, 3.65, T,
     [solid_door("U D4 bath", "x", 7.2, 4.25, 0.8, 3.65, U, louvre=True)], mat=INNER, coll=U)

for x, y in [(x, y) for x in (X1, X2, X3, X4) for y in (YC, YB, YA)]:
    box("U column", x - 0.08, x + 0.08, y - 0.08, y + 0.08, 3.65, T, WALL, U)

# washed-stone dado up to the window sills
for axis, c, u0, u1, s in (("x", YC, X1, 3.36, -1), ("y", X1, YC, YA, -1), ("y", X4, YC, YA, 1),
                           ("x", YA, X1, X2, 1), ("x", YA, X3, X4, 1)):
    ubox("Stone band", axis, c, u0, u1, *sorted((s * 0.06, s * 0.09)), F2, 4.6, STONE, U)
    ubox("Dado moulding", axis, c, u0, u1, *sorted((s * 0.05, s * 0.11)), 4.56, 4.6, TRIM, U)
box("Bed3 flower box", 0.95, 2.05, 1.62, 1.91, 4.2, 4.5, TRIM, U)
for x in (1.05, 1.9):
    box("Flower box bracket", x, x + 0.08, 1.75, 1.91, 4.05, 4.2, TRIM, U)

# balcony balustrade: turned balusters share one mesh
profile = [(0.055, 0), (0.055, 0.05), (0.028, 0.09), (0.062, 0.24), (0.026, 0.55), (0.038, 0.62), (0.055, 0.68), (0.055, 0.72)]
SEG = 12
verts = [(r * math.cos(2 * math.pi * i / SEG), r * math.sin(2 * math.pi * i / SEG), z) for r, z in profile for i in range(SEG)]
faces = [(k * SEG + i, k * SEG + (i + 1) % SEG, (k + 1) * SEG + (i + 1) % SEG, (k + 1) * SEG + i)
         for k in range(len(profile) - 1) for i in range(SEG)]
faces += [tuple(range(SEG - 1, -1, -1)), tuple(range((len(profile) - 1) * SEG, len(profile) * SEG))]
baluster = bpy.data.meshes.new("Baluster")
baluster.from_pydata(verts, [], faces)
baluster.materials.append(TRIM)
for axis, c, u0, u1 in (("x", -0.04, 5.08, 8.24), ("y", 5.1, -0.04, 1.94), ("y", 8.22, -0.04, 1.94)):
    ubox("Balcony plinth", axis, c, u0 - 0.08, u1 + 0.08, -0.08, 0.08, 3.65, 3.73, TRIM, U)
    ubox("Balcony rail", axis, c, u0 - 0.1, u1 + 0.1, -0.1, 0.1, 4.45, 4.55, TRIM, U)
    n = int((u1 - u0) / 0.19)
    for i in range(1, n):
        ob = bpy.data.objects.new("Baluster", baluster)
        ob.location = uv_point(axis, c, u0 + (u1 - u0) * i / n, 3.73)
        COLL[U].objects.link(ob)
for x, y in ((5.1, -0.04), (8.22, -0.04)):
    box("Balcony post", x - 0.09, x + 0.09, y - 0.09, y + 0.09, 3.65, 4.55, TRIM, U)

# ---------------------------------------------------------------- roof: 35 degree hip + front gable
R = "Roof"
EX0, EX1, EY0, EY1 = -1.1, 9.3, 0.9, 9.1
ZE = 6.06                                   # top of tiles at the eave
ZR = ZE + (EY1 - EY0) / 2 * PITCH           # main ridge
GX0, GX1, GY0 = 4.5, 8.9, 0.5               # front gable
GXM = (GX0 + GX1) / 2
ZG = ZE + (GX1 - GX0) / 2 * PITCH
GYV = EY0 + (ZG - ZE) / PITCH               # where the gable ridge dies into the front slope
BY1 = 9.7                                   # tongue over bath 2
ZT = ZE - (BY1 - EY1) * PITCH
assert abs(ZR - 8.885) < 0.1 and abs(ZG - 7.555) < 0.1, (ZR, ZG)   # section drawings
assert abs((EX1 - EX0) - (EY1 - EY0) - (X3 - X2)) < 1e-6            # ridge spans grid 2-3


def e(x, y, z=ZE):
    return (x, y, z)


RIDGE_W, RIDGE_E = (X2, YB, ZR), (X3, YB, ZR)
SLOPES = {
    "Roof front": [e(EX0, EY0), e(GX0, EY0), (GXM, GYV, ZG), e(GX1, EY0), e(EX1, EY0), RIDGE_E, RIDGE_W],
    "Roof back": [e(EX1, EY1), e(5.6, EY1), (5.6, BY1, ZT), (2.6, BY1, ZT), e(2.6, EY1), e(EX0, EY1), RIDGE_W, RIDGE_E],
    "Roof left": [e(EX0, EY1), e(EX0, EY0), RIDGE_W],
    "Roof right": [e(EX1, EY0), e(EX1, EY1), RIDGE_E],
    "Gable left": [e(GX0, GY0), (GXM, GY0, ZG), (GXM, GYV, ZG), e(GX0, EY0)],
    "Gable right": [(GXM, GY0, ZG), e(GX1, GY0), e(GX1, EY0), (GXM, GYV, ZG)],
}
for name, pts in SLOPES.items():
    solid(name, pts, (0, 0, -0.1), ROOF, R)


def ridge_cap(p0, p1, radius=0.12, length=0.42, steps=16):
    """Half-round ridge tiles from p0 (lower end) to p1, each lapping over the one below."""
    p0, p1 = Vector(p0), Vector(p1)
    run = p1 - p0
    side = run.cross(Vector((0, 0, 1))).normalized()
    up = side.cross(run).normalized()
    angles = [math.radians(-105 + 210 * k / steps) for k in range(steps + 1)]
    profile = [side * (radius * math.sin(a)) + up * (radius * math.cos(a) - 0.045) for a in angles]
    count = max(1, round(run.length / length))
    for i in range(count):
        a = p0 + run * (i / count) + up * 0.02          # lifted lower end
        b = p0 + run * ((i + 1) / count)
        solid("Ridge cap", [a + o for o in profile], b - a, RIDGE, R)


RIDGE_LINES = ((e(EX0, EY0), RIDGE_W), (e(EX0, EY1), RIDGE_W), (e(EX1, EY1), RIDGE_E),
               # front-right hip: only the 8 tiles at the ridge (8 of 15), the lower half is left bare on request
               (tuple(a + (b - a) * 7 / 15 for a, b in zip(e(EX1, EY0), RIDGE_E)), RIDGE_E),
               (RIDGE_W, RIDGE_E), ((GXM, GY0, ZG), (GXM, GYV, ZG)))
for p0, p1 in RIDGE_LINES:
    ridge_cap(p0, p1)
EAVES = [e(GX0, GY0), e(GX0, EY0), e(EX0, EY0), e(EX0, EY1), e(2.6, EY1), (2.6, BY1, ZT), (5.6, BY1, ZT),
         e(5.6, EY1), e(EX1, EY1), e(EX1, EY0), e(GX1, EY0), e(GX1, GY0), (GXM, GY0, ZG), e(GX0, GY0)]
for p0, p1 in zip(EAVES, EAVES[1:]):
    bar("Fascia", (p0[0], p0[1], p0[2] - 0.12), (p1[0], p1[1], p1[2] - 0.12), 0.05, 0.2, TRIM, R)

# portico frame carrying the front gable: pilasters, arched head, pediment, vent
for x0 in (5.41, 7.45):
    box("Gable pilaster", x0, x0 + 0.42, 1.5, 1.94, 3.65, 5.9, WALL, U)
    box("Gable pilaster cap", x0 - 0.05, x0 + 0.47, 1.45, 1.94, 5.82, 5.9, TRIM, R)
under = lambda x: ZE + ((GX1 - GX0) / 2 - abs(x - GXM)) * PITCH - 0.1
head = [(5.83 + (7.45 - 5.83) * i / 24, 5.9 + 0.28 * math.sin(math.pi * i / 24)) for i in range(25)]
panel("Pediment", "x", 1.58, [(5.41, 5.9)] + head + [(7.87, 5.9), (7.87, under(7.87)), (GXM, under(GXM)), (5.41, under(5.41))],
      0.16, WALL, R)
for x in (5.49, 7.79):
    panel("Gable cheek", "y", x, [(1.66, 5.9), (1.94, 5.9), (1.94, under(x)), (1.66, under(x))], 0.16, WALL, R)
box("Vent frame", 6.35, 7.05, 1.47, 1.5, 6.55, 7.07, TRIM, R)
for i in range(5):
    box("Vent slat", 6.4, 7.0, 1.44, 1.48, 6.6 + i * 0.09, 6.65 + i * 0.09, WOOD, R)
box("Pediment sill", 6.28, 7.12, 1.4, 1.5, 6.48, 6.55, TRIM, R)

# ---------------------------------------------------------------- camera, light
scene = bpy.context.scene
cam = bpy.data.cameras.new("Cam")
cam.lens = 45
cam_ob = bpy.data.objects.new("Camera front-right", cam)
cam_ob.location = (17.5, -13.5, 6.5)
cam_ob.rotation_euler = (Vector((4.0, 4.0, 3.6)) - cam_ob.location).to_track_quat("-Z", "Y").to_euler()
COLL["Camera and light"].objects.link(cam_ob)
scene.camera = cam_ob
sun = bpy.data.lights.new("Sun", "SUN")
sun.energy = 3.0
sun.angle = math.radians(2)
sun_ob = bpy.data.objects.new("Sun", sun)
sun_ob.rotation_euler = (math.radians(48), 0, math.radians(18))
COLL["Camera and light"].objects.link(sun_ob)
world = scene.world or bpy.data.worlds.new("Sky")
scene.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Color"].default_value = (0.55, 0.7, 0.9, 1)
bg.inputs["Strength"].default_value = 0.7
scene.render.resolution_x, scene.render.resolution_y = 1920, 1280
bpy.context.view_layer.update()
print("objects:", len(ROOT.all_objects), "main ridge %.3f gable ridge %.3f" % (ZR, ZG))
