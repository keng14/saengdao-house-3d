"""Structural model of house "แสงดาว", from 003-แสงดาว.pdf (foundation, floor and roof framing plans,
footing / column / beam / slab details, sections, stair sheet).

Metres, same origin as build_house.py: X = grid 1->4, Y = grid D->A, Z = 0 at original ground.
Run inside Blender; rebuilds the "Structure" collection. Rebar is not modelled.
"""
import math

import bmesh
import bpy
from mathutils import Vector

GX = {"1": 0.0, "2": 3.0, "3": 5.2, "4": 8.2}
GY = {"A": 8.0, "B": 5.0, "C": 2.0, "D": 0.0}
COLUMNS = [g + n for g in "ABC" for n in "1234"] + ["D3", "D4"]
XY = {k: (GX[k[1]], GY[k[0]]) for k in COLUMNS}
T35 = math.tan(math.radians(35))
PLATE_TOP = 6.75

# ---------------------------------------------------------------- scene
old = bpy.data.collections.get("Structure")
if old:
    for o in list(old.all_objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for c in list(old.children):
        bpy.data.collections.remove(c)
    bpy.data.collections.remove(old)
ROOT = bpy.data.collections.new("Structure")
bpy.context.scene.collection.children.link(ROOT)
COLL = {}
for key in ("01 Piles", "02 Footings", "03 Columns", "04 Ground beams", "05 Ground slabs", "06 Ground slab topping",
            "07 Upper beams", "08 Upper slabs", "09 Upper slab topping", "10 Timber stair", "11 Roof steel",
            "12 Purlins", "13 Eave boards", "Camera and light"):
    COLL[key] = bpy.data.collections.new("S " + key)
    ROOT.children.link(COLL[key])


def material(name, hexcol, rough=0.8, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    srgb = [int(hexcol[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*lin, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*lin, 1)
    return m


PILE = material("S Pile", "8D8A84")
FOOT = material("S Footing", "A39E95")
LEAN = material("S Lean concrete", "C4BFB4")
SAND = material("S Sand", "D6B56E", 1.0)
COL = material("S Column C1", "7F8790")
BEAM = {"B1": material("S Beam B1", "5B8DB8"), "B2": material("S Beam B2", "6FA96B"),
        "B3": material("S Beam B3", "D08A3E"), "B4": material("S Beam B4", "B85450"),
        "B1'": material("S Beam B1 cantilever", "8E6BB0")}
PLANK = material("S Precast plank", "CFCBC2")
CAST = material("S Cast slab", "AFAAA0")
TOP = material("S Topping", "BDB8AE")
STEEL = material("S Steel red oxide", "9B3B2E", 0.45, 0.4)
RAFTER = material("S Steel rafter", "C0553D", 0.45, 0.4)
ZINC = material("S Galvanised purlin", "C9D1D6", 0.35, 0.7)
TIMBER = material("S Hardwood", "8A5330", 0.6)

# ---------------------------------------------------------------- primitives


def prisms(name, shells, mat, coll):
    """One mesh made of closed extrusions; shells = [(polygon points, offset vector), ...]."""
    verts, faces = [], []
    for pts, off in shells:
        n, b = len(pts), len(verts)
        verts += [Vector(p) for p in pts] + [Vector(p) + Vector(off) for p in pts]
        faces += [tuple(range(b, b + n)), tuple(range(b + 2 * n - 1, b + n - 1, -1))]
        faces += [(b + i, b + i + n, b + (i + 1) % n + n, b + (i + 1) % n) for i in range(n)]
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
    x0, x1 = sorted((x0, x1))
    y0, y1 = sorted((y0, y1))
    return prisms(name, [([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, z1 - z0))], mat, coll)


def frame_of(p0, p1):
    d = (Vector(p1) - Vector(p0)).normalized()
    side = d.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
    return side, side.cross(d).normalized()


def extrude(name, p0, p1, profiles, mat, coll):
    """Extrude 2D (side, up) profiles from p0 to p1."""
    p0, p1 = Vector(p0), Vector(p1)
    side, up = frame_of(p0, p1)
    return prisms(name, [([p0 + side * s + up * u for s, u in pr], p1 - p0) for pr in profiles], mat, coll)


def bar(name, p0, p1, w, h, mat, coll):
    """Rectangular member whose top centre runs from p0 to p1."""
    return extrude(name, p0, p1, [[(-w / 2, -h), (w / 2, -h), (w / 2, 0), (-w / 2, 0)]], mat, coll)


# ---------------------------------------------------------------- cold-formed steel: C d x 50 x 20 x 2.3
def lipped_c(d, b=0.05, lip=0.02, t=0.0023):
    return [(0, 0), (b, 0), (b, -lip), (b - t, -lip), (b - t, -t), (t, -t), (t, -d + t), (b - t, -d + t),
            (b - t, -d + lip), (b, -d + lip), (b, -d), (0, -d)]


def steel_2c(name, p0, p1):
    """2C 125x50x20x2.3 welded toe to toe (box). p0/p1 = top centre, or the axis for a post."""
    vertical = (Vector(p1) - Vector(p0)).to_2d().length < 1e-6
    lift = 0.0625 if vertical else 0.0
    c = lipped_c(0.125)
    left = [(s - 0.05, u + lift) for s, u in c]
    right = [(0.05 - s, u + lift) for s, u in c]
    return extrude(name, p0, p1, [left, right], STEEL, "11 Roof steel")


def rafter(name, p0, p1):
    """C 100x50x20x2.3, p0/p1 = top centre."""
    if (Vector(p1) - Vector(p0)).length > 0.15:
        extrude(name, p0, p1, [[(s - 0.025, u) for s, u in lipped_c(0.1)]], RAFTER, "11 Roof steel")


# ---------------------------------------------------------------- piles and footings (F1A, 14 No.)
def i_section(x, y, z):
    a, f, w = 0.11, 0.06, 0.04          # 0.22 x 0.22; flange and web thickness are assumed
    pts = [(-a, -a), (a, -a), (a, -a + f), (w, -a + f), (w, a - f), (a, a - f), (a, a), (-a, a),
           (-a, a - f), (-w, a - f), (-w, -a + f), (-a, -a + f)]
    return [(x + px, y + py, z) for px, py in pts]


for k, (x, y) in XY.items():
    for i, (z0, z1) in enumerate(((-18.2, -9.2), (-9.2, -0.2))):          # two 9 m lengths, 18 m total
        prisms(f"Pile I-0.22 {k} part {i + 1}", [(i_section(x, y, z0), (0, 0, z1 - z0))], PILE, "01 Piles")
    box(f"Pile splice {k}", x - 0.118, x + 0.118, y - 0.118, y + 0.118, -9.26, -9.14, STEEL, "01 Piles")
    # footing 0.40 x 0.40 x 0.40, pile head embedded 0.20
    box(f"Footing F1A {k}", x - 0.2, x + 0.2, y - 0.2, y + 0.2, -0.4, 0.0, FOOT, "02 Footings")
    for nm, z0, z1, mat in (("Lean concrete", -0.45, -0.4, LEAN), ("Sand bed", -0.55, -0.45, SAND)):
        # ring around the pile
        for j, (ax0, ax1, ay0, ay1) in enumerate(((-0.3, 0.3, -0.3, -0.11), (-0.3, 0.3, 0.11, 0.3),
                                                  (-0.3, -0.11, -0.11, 0.11), (0.11, 0.3, -0.11, 0.11))):
            box(f"{nm} {k}.{j}", x + ax0, x + ax1, y + ay0, y + ay1, z0, z1, mat, "02 Footings")

# ---------------------------------------------------------------- columns C1: 0.20 to +3.65, 0.15 above
for k, (x, y) in XY.items():
    box(f"C1 {k} floor 1 (0.20x0.20)", x - 0.1, x + 0.1, y - 0.1, y + 0.1, 0.0, 3.651, COL, "03 Columns")
    if k[0] != "D":
        box(f"C1 {k} floor 2 (0.15x0.15)", x - 0.075, x + 0.075, y - 0.075, y + 0.075, 3.651, 6.619, COL, "03 Columns")
        box(f"Steel base plate {k}", x - 0.1, x + 0.1, y - 0.1, y + 0.1, 6.619, 6.625, STEEL, "11 Roof steel")

# ---------------------------------------------------------------- beams: 0.15 x 0.40 (B1' 0.15 x 0.30)
GROUND_BEAMS = [  # mark, top level, start (x, y), end (x, y)
    ("B1", .35, (0, 8), (3, 8)), ("B1", .35, (0, 6), (3, 6)), ("B2", .35, (0, 5), (0, 8)),
    ("B3", .40, (3, 5), (3, 9.1)), ("B3", .40, (5.2, 5), (5.2, 9.1)),
    ("B1", .40, (3, 9.1), (5.2, 9.1)), ("B1", .40, (3, 7.2), (5.2, 7.2)), ("B1", .40, (5.2, 8), (8.2, 8)),
    ("B2", .40, (8.2, 5), (8.2, 8)), ("B2", .40, (8.2, 2), (8.2, 5)), ("B1", .40, (5.2, 5), (8.2, 5)),
    ("B2", .40, (3, 4.45), (5.2, 4.45)), ("B3", .40, (3, 2), (3, 5)), ("B3", .40, (5.2, 2), (5.2, 5)),
    ("B1", .40, (3, 2), (5.2, 2)), ("B1", .40, (5.2, 2), (8.2, 2)), ("B2", 2.10, (3, 2), (5.2, 2)),
    ("B1", .30, (5.2, 0), (5.2, 2)), ("B1", .30, (8.2, 0), (8.2, 2)), ("B1", .30, (5.2, 0), (8.2, 0)),
    ("B1'", .30, (5.2, .4), (5.6, .4)), ("B1'", .30, (8.2, .4), (7.8, .4)), ("B1'", .40, (3, 8.6), (3.2, 8.6)),
]
UPPER_BEAMS = [(m, 3.65, a, b) for m, a, b in (
    ("B1", (0, 8), (3, 8)), ("B1", (5.2, 8), (8.2, 8)), ("B2", (0, 5), (0, 8)), ("B1", (0, 2), (0, 5)),
    ("B2", (8.2, 5), (8.2, 8)), ("B2", (8.2, 2), (8.2, 5)), ("B2", (0, 5), (3, 5)), ("B2", (3, 5), (5.2, 5)),
    ("B1", (5.2, 5), (8.2, 5)), ("B2", (0, 2), (3, 2)), ("B2", (5.2, 2), (8.2, 2)),
    ("B4", (3, 5), (3, 9.1)), ("B4", (5.2, 5), (5.2, 9.1)), ("B2", (3, 2), (3, 5)), ("B2", (5.2, 2), (5.2, 5)),
    ("B1", (3, 9.1), (5.2, 9.1)), ("B1", (3, 7.2), (5.2, 7.2)),
    ("B1", (5.2, 0), (5.2, 2)), ("B1", (8.2, 0), (8.2, 2)), ("B1", (5.2, 0), (8.2, 0)),
    ("B1'", (4.1, 5), (4.1, 3.85)), ("B1'", (3, 3.85), (4.1, 3.85)))]


def at_column(p):
    return any(math.dist(p, q) < 1e-6 for q in XY.values())


def on_segment(p, a, b):
    return abs(math.dist(a, p) + math.dist(p, b) - math.dist(a, b)) < 1e-6


for beams, coll in ((GROUND_BEAMS, "04 Ground beams"), (UPPER_BEAMS, "07 Upper beams")):
    for i, (mark, top, a, b) in enumerate(beams):
        # every end must bear on a column or another beam; a cantilever may have one free end
        held = [at_column(p) or any(j != i and on_segment(p, o[2], o[3]) for j, o in enumerate(beams)) for p in (a, b)]
        assert all(held) or (mark == "B1'" and any(held)), ("unsupported beam end", mark, a, b)
        depth = 0.30 if mark == "B1'" else 0.40
        along_x = a[1] == b[1]
        (u0, p0), (u1, p1) = sorted(((p[0] if along_x else p[1], p) for p in (a, b)))
        u0 -= 0 if at_column(p0) else 0.075       # close the corners where no column fills them
        u1 += 0 if at_column(p1) else 0.075
        c = a[1] if along_x else a[0]
        xs, ys = ((u0, u1), (c - .075, c + .075)) if along_x else ((c - .075, c + .075), (u0, u1))
        # shortcut: members overlap at joints; trim them before using volumes for quantity take-off
        box(f"{mark} ({top:+.2f}) {a}-{b}", *xs, *ys, top - depth, top, BEAM[mark], coll)

# ---------------------------------------------------------------- slabs


def planks(name, x0, x1, y0, y1, top, span, level):
    """Precast planks 0.05 x 0.35 laid along `span`, plus 0.05 topping."""
    a0, a1 = (y0, y1) if span == "x" else (x0, x1)
    i, a = 0, a0
    while a < a1 - 0.02:
        b = min(a + 0.35, a1)
        r = (x0 + .005, x1 - .005, a + .004, b - .004) if span == "x" else (a + .004, b - .004, y0 + .005, y1 - .005)
        box(f"Plank {name} {i:02d}", *r, top - 0.10, top - 0.05, PLANK, f"{level} slabs")
        i, a = i + 1, b
    box(f"Topping {name} ({top:+.2f})", x0, x1, y0, y1, top - 0.05, top, TOP,
        "06 Ground slab topping" if level == "05 Ground" else "09 Upper slab topping")


for args in (("kitchen", 0, 3, 6, 8, .45, "y"), ("hall", 3, 5.2, 4.45, 7.2, .50, "x"),
             ("stair bay", 3, 5.2, 2, 4.45, .50, "x"), ("dining", 5.2, 8.2, 5, 8, .50, "x"),
             ("living", 5.2, 8.2, 2, 5, .50, "x"), ("porch", 5.2, 8.2, 0, 2, .40, "x")):
    planks(*args, "05 Ground")
for args in (("bed 2", 0, 3, 5, 8, 3.75, "x"), ("bed 3", 0, 3, 2, 5, 3.75, "y"),
             ("upper hall", 3, 5.2, 5, 7.2, 3.75, "x"), ("master rear", 5.2, 8.2, 5, 8, 3.75, "x"),
             ("master front", 5.2, 8.2, 2, 5, 3.75, "x")):
    planks(*args, "08 Upper")
# S1: 0.10 cast-in-place, inside the beam faces
G, U = "05 Ground slabs", "08 Upper slabs"
# bath 1 leaves the pipe shaft (x 3.0-3.2, y 8.6-9.1) open
box("S1 bath 1 (+0.40) a", 3.075, 5.125, 7.275, 8.525, .30, .40, CAST, G)
box("S1 bath 1 (+0.40) b", 3.2, 5.125, 8.525, 9.025, .30, .40, CAST, G)
box("S1 bath 2 (+3.65)", 3.075, 5.125, 7.275, 9.025, 3.55, 3.65, CAST, U)
box("S1 balcony (+3.65)", 5.275, 8.125, 0.075, 1.925, 3.55, 3.65, CAST, U)
box("S1 stair gallery (+3.75)", 3, 4.175, 3.775, 5, 3.65, 3.75, CAST, U)
# S0: 0.10 slab on 0.10 compacted sand
for name, x0, x1, y0, y1, top in (("laundry", 0, 2.925, 8.075, 9.6, .10), ("back porch", 0, 2.925, 5.0, 5.925, .30),
                                  ("carport", 0, 2.925, -0.6, 4.95, .10)):
    box(f"S0 {name} ({top:+.2f})", x0, x1, y0, y1, top - .1, top, CAST, G)
    box(f"S0 {name} sand", x0 + .08, x1, y0 + .08, y1, top - .2, top - .1, SAND, G)
box("Carport B0 pad (+0.10)", 0.1, 0.4, 2.1, 2.4, 0.0, 0.101, CAST, G)
# section 1: concrete steps; section 2: porch flower trough; section 3: bed 3 planter ledge
box("RC step laundry (+0.275)", 1.9, 2.925, 8.075, 8.35, .10, .275, CAST, G)
box("RC step side door (+0.40)", 2.65, 2.925, 5.0, 5.925, .30, .40, CAST, G)
box("RC step porch (+0.25)", 4.9, 5.125, 0.4, 1.925, .15, .25, CAST, G)
box("RC trough base", 5.1, 8.3, -0.6, -0.075, 0.0, 0.1, CAST, G)
box("RC trough front", 5.1, 8.3, -0.6, -0.5, 0.1, 0.4, CAST, G)
for x0 in (5.1, 8.2):
    box("RC trough end", x0, x0 + 0.1, -0.5, -0.075, 0.1, 0.4, CAST, G)
box("RC planter ledge bed 3", 0.95, 2.05, 1.6, 1.925, 4.10, 4.20, CAST, U)
box("RC planter ledge lip", 0.95, 2.05, 1.6, 1.7, 4.20, 4.45, CAST, U)
box("RC planter ledge stiffener", 0.95, 2.05, 1.925, 2.075, 3.65, 4.20, CAST, U)

# ---------------------------------------------------------------- timber stair (18 risers of 180.55)
RISE = (3.75 - 0.5) / 18
S = "10 Timber stair"


def tread(n, pts):
    z = 0.5 + n * RISE
    prisms(f"Tread {n:02d}", [([(x, y, z - 0.038) for x, y in pts], (0, 0, 0.038))], TIMBER, S)


def rect(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


for n in range(1, 7):
    y1 = 4.45 - (n - 1) * 0.225
    tread(n, rect(3.1, 4.1, y1 - 0.225, y1 + 0.02))
tread(7, [(3.1, 3.1), (4.1, 3.1), (3.1, 2.075)])
tread(8, [(3.1, 2.075), (4.1, 3.1), (4.1, 2.075)])
tread(9, rect(4.1, 5.125, 2.075, 3.1))
for n in range(10, 18):
    y0 = 3.1 + (n - 10) * 0.225
    tread(n, rect(4.1, 5.125, y0 - 0.02, y0 + 0.225))
for x in (3.125, 4.075):
    bar("Stringer 2x8 lower", (x, 4.45, 0.62), (x, 3.1, 0.62 + 6 * RISE), 0.05, 0.2, TIMBER, S)
for x in (4.125, 5.1):
    bar("Stringer 2x8 upper", (x, 3.1, 0.5 + 9 * RISE - 0.06), (x, 4.95, 3.60), 0.05, 0.2, TIMBER, S)
LAND = 0.5 + 9 * RISE - 0.038
box("Landing beam 1.5x8", 3.1, 5.125, 3.062, 3.1, LAND - 0.35, LAND - 0.15, TIMBER, S)
box("Landing ledger 1.5x8", 3.1, 5.125, 2.075, 2.113, LAND - 0.35, LAND - 0.15, TIMBER, S)
for i in range(5):
    x = 3.1 + i * 0.49675
    box("Landing joist 1.5x6 @0.50", x, x + 0.038, 2.075, 3.1, LAND - 0.15, LAND, TIMBER, S)
box("Stair post 4x4", 4.05, 4.15, 3.0, 3.1, 0.5, LAND - 0.35, TIMBER, S)

# ---------------------------------------------------------------- roof steel
# top of rafters: 6.784 at the wall line, rising 35 degrees; ridge steel +8.885 (sections A, B)
Z0 = PLATE_TOP + 0.034
ZR = Z0 + 3.0 * T35
ZG = 7.555
assert abs(ZR - 8.885) < 0.002, ZR


def z_main(inward):
    return Z0 + inward * T35


def z_gable(x):
    return ZG - abs(x - 6.7) * T35


PLATES = [((0, y), (8.2, y)) for y in (2, 8)] + [((x, 2), (x, 8)) for x in (0, 3, 5.2, 8.2)] + \
         [((0, 5), (5.2, 5)), ((5.2, 6.5), (8.2, 6.5)), ((5.2, 3.1), (8.2, 3.1))]
for a, b in PLATES:
    steel_2c(f"Tie / plate 2C125 {a}-{b}", (*a, PLATE_TOP), (*b, PLATE_TOP))
GP = 6.68                                  # gable plates sit just under the lower gable slope
for x in (5.5, 7.9):
    steel_2c(f"Gable plate 2C125 x={x}", (x, 0.5, GP), (x, 2.0, GP))
steel_2c("Gable tie 2C125", (5.5, 1.6, GP), (7.9, 1.6, GP))

# posts (king posts) from a tie to the underside of ridge / hip
for x, y, base, top in ((3.0, 5.0, PLATE_TOP, ZR), (5.2, 5.0, PLATE_TOP, ZR),
                        (6.7, 6.5, PLATE_TOP, z_main(1.5) - 0.03), (6.7, 3.1, PLATE_TOP, ZG),
                        (6.7, 1.6, GP, ZG)):
    on_tie = any(on_segment((x, y), a, b) for a, b in PLATES) or (y == 1.6 and 5.5 <= x <= 7.9)
    assert on_tie, ("post without a tie below", x, y)
    steel_2c(f"Post 2C125 ({x}, {y})", (x, y, base), (x, y, top - 0.125))

RW, RE = (3.0, 5.0, ZR), (5.2, 5.0, ZR)
ze = z_main(-1.1)                          # eave
steel_2c("Ridge 2C125", RW, RE)
for corner, end in (((-1.1, 0.9), RW), ((-1.1, 9.1), RW), ((9.3, 9.1), RE), ((9.3, 0.9), RE)):
    steel_2c(f"Hip 2C125 {corner}", (*corner, ze), end)
steel_2c("Gable ridge 2C125", (6.7, 0.5, ZG), (6.7, 3.1, ZG))
for x in (4.5, 8.9):
    assert abs(z_gable(x) - ze) < 0.01
    steel_2c(f"Valley 2C125 x={x}", (x, 0.9, ze), (6.7, 3.1, ZG))

# rafters C100 @ 1.00
for x in range(0, 10):                      # front and back slopes run in y
    reach = min(5.0, x + 2.0, 10.2 - x)     # y where the front rafter meets a hip or the ridge
    start = 0.9 + max(0.0, 2.2 - abs(x - 6.7))
    if reach > start:
        rafter(f"Rafter front x={x}", (x, start, z_main(start - 2)), (x, reach, z_main(reach - 2)))
    top = max(5.0, 8.0 - x, x - 0.2)
    eave = 9.7 if 2.6 <= x <= 5.6 else 9.1
    rafter(f"Rafter back x={x}", (x, eave, z_main(8 - eave)), (x, top, z_main(8 - top)))
for x in (2.65, 5.55):
    rafter(f"Rafter bath edge x={x}", (x, 9.7, z_main(-1.7)), (x, 9.1, z_main(-1.1)))
for y in range(2, 9):                       # hip ends run in x
    reach = min(3.0, y - 2.0, 8.0 - y)
    rafter(f"Rafter left y={y}", (-1.1, y, ze), (reach, y, z_main(reach)))
    reach = max(5.2, 10.2 - y, y + 0.2)
    rafter(f"Rafter right y={y}", (9.3, y, ze), (reach, y, z_main(8.2 - reach)))
for y in (0.8, 1.8):
    edge = 4.5 + max(0.0, y - 0.9)
    for a, b in ((edge, 6.7), (13.4 - edge, 6.7)):
        rafter(f"Rafter gable y={y}", (a, y, z_gable(a)), (b, y, z_gable(b)))

# galvanised purlins, 0.35 on plan, sitting on the rafters
P, PH = "12 Purlins", 0.03


def purlin(a, b):
    if math.dist(a[:2], b[:2]) > 0.2:
        bar("Purlin", (a[0], a[1], a[2] + PH), (b[0], b[1], b[2] + PH), 0.04, PH, ZINC, P)


def steps(a, b, s=0.35):
    v = a
    while (v < b - 0.05) if s > 0 else (v > b + 0.05):
        yield v
        v += s


for y in steps(0.93, 5.0):                  # front, broken by the gable
    x0, x1, z = y - 2.0, 10.2 - y, z_main(y - 2)
    spans = [(x0, 4.5 + (y - 0.9)), (8.9 - (y - 0.9), x1)] if y < 3.1 else [(x0, x1)]
    for a, b in spans:
        purlin((a, y, z), (b, y, z))
for y in steps(9.07, 5.0, -0.35):           # back
    z = z_main(8 - y)
    purlin((8.0 - y, y, z), (y + 0.2, y, z))
for y in (9.68, 9.38):                      # over bath 2
    purlin((2.6, y, z_main(8 - y)), (5.6, y, z_main(8 - y)))
for x in steps(-1.07, 3.0):                 # left and right hip ends
    z = z_main(x)
    purlin((x, x + 2.0, z), (x, 8.0 - x, z))
    xr = 8.2 - x
    purlin((xr, 10.2 - xr, z), (xr, xr - 0.2, z))
for x in steps(4.53, 6.7):                  # gable
    for xx in (x, 13.4 - x):
        z = z_gable(xx)
        purlin((xx, 0.5, z), (xx, 0.9 + (x - 4.5), z))

# eave and barge boards: hardwood 1x8 over 1x6
EAVES = [(4.5, .5), (4.5, .9), (-1.1, .9), (-1.1, 9.1), (2.6, 9.1), (2.6, 9.7), (5.6, 9.7), (5.6, 9.1),
         (9.3, 9.1), (9.3, .9), (8.9, .9), (8.9, .5)]
pts = [(x, y, z_main(-1.7) if y == 9.7 else ze) for x, y in EAVES]
runs = list(zip(pts, pts[1:])) + [((4.5, .5, ze), (6.7, .5, ZG)), ((6.7, .5, ZG), (8.9, .5, ze))]
for a, b in runs:
    bar("Eave board 1x8", (a[0], a[1], a[2] + 0.02), (b[0], b[1], b[2] + 0.02), 0.025, 0.2, TIMBER, "13 Eave boards")
    bar("Eave board 1x6", (a[0], a[1], a[2] - 0.06), (b[0], b[1], b[2] - 0.06), 0.045, 0.15, TIMBER, "13 Eave boards")

# ---------------------------------------------------------------- camera and lights
scene = bpy.context.scene
cam = bpy.data.cameras.new("S Cam")
cam.type = "ORTHO"
cam_ob = bpy.data.objects.new("S Camera", cam)
COLL["Camera and light"].objects.link(cam_ob)
scene.camera = cam_ob
for name, energy, rot in (("S Sun", 2.5, (45, 0, 30)), ("S Fill", 0.8, (60, 0, -70))):
    light = bpy.data.lights.new(name, "SUN")
    light.energy = energy
    ob = bpy.data.objects.new(name, light)
    ob.rotation_euler = [math.radians(v) for v in rot]
    COLL["Camera and light"].objects.link(ob)
bpy.context.view_layer.update()

# ---------------------------------------------------------------- self-check
objs = list(ROOT.all_objects)
bad = []
for o in objs:
    if o.type == "MESH":
        bm = bmesh.new()
        bm.from_mesh(o.data)
        if any(not e.is_manifold for e in bm.edges) or bm.calc_volume() <= 0:
            bad.append(o.name)
        bm.free()
assert not bad, bad[:10]
assert sum(o.name.startswith("Footing F1A") for o in objs) == 14
print("objects", len(objs), "| footings 14, piles 14 | beams", len(GROUND_BEAMS), "ground,", len(UPPER_BEAMS),
      "upper | ridge %.3f gable %.3f | all meshes closed" % (ZR, ZG))

# ---------------------------------------------------------------- headless: render, save, export
# blender --background --factory-startup --python build_structure.py   (never run on an open working file)
import os

out = os.path.dirname(os.path.abspath(__file__))


def render_setup():
    """Strip the factory scene and set up a flat Workbench render (headless only)."""
    for o in list(bpy.data.objects):
        if o.name not in ROOT.all_objects:
            bpy.data.objects.remove(o, do_unlink=True)
    scene.render.engine = "BLENDER_WORKBENCH"
    shading = scene.display.shading
    shading.light, shading.color_type = "STUDIO", "MATERIAL"
    shading.show_cavity = shading.show_object_outline = shading.show_shadows = True
    shading.shadow_intensity = 0.25
    scene.view_settings.view_transform = "Standard"
    scene.world = scene.world or bpy.data.worlds.new("S World")
    scene.world.color = (0.85, 0.87, 0.9)


def shot(file, direction, width, hide=(), frame=None):
    """Orthographic render. `frame` = (min corner, max corner) to zoom to; default: everything shown."""
    shown = []
    for key, coll in COLL.items():
        coll.hide_render = key in hide
    for key, coll in COLL.items():
        if key not in hide:
            shown += [o for o in coll.objects if o.type == "MESH" and not o.hide_render]
    if frame:
        corners = [Vector((x, y, z)) for x in (frame[0][0], frame[1][0]) for y in (frame[0][1], frame[1][1])
                   for z in (frame[0][2], frame[1][2])]
    else:
        corners = [o.matrix_world @ Vector(c) for o in shown for c in o.bound_box]
    d = Vector(direction).normalized()
    rot = (-d).to_track_quat("-Z", "Y")
    if d.z > 0.999:                     # plan view: grid A at the top, like the drawing
        rot.identity()
    axes = [rot @ Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]
    lo, hi = [[f(c.dot(a) for c in corners) for a in axes] for f in (min, max)]
    centre = sum((a * (l + h) / 2 for a, l, h in zip(axes, lo, hi)), Vector())
    w, h = (hi[0] - lo[0]) * 1.06, (hi[1] - lo[1]) * 1.06
    scene.render.resolution_x, scene.render.resolution_y = width, int(width * h / w)
    cam.sensor_fit = "HORIZONTAL"
    cam.ortho_scale = w
    cam_ob.location = centre + d * 80
    cam_ob.rotation_euler = rot.to_euler()
    scene.render.filepath = os.path.join(out, file)
    bpy.ops.render.render(write_still=True)


if bpy.app.background and not globals().get("NO_EXPORT"):
    render_setup()
    topping = ("06 Ground slab topping", "09 Upper slab topping")
    shot("structure_full.png", (1, -1.25, 0.55), 1400, topping)
    shot("structure_frame.png", (1, -1.25, 0.8), 2000, topping + ("01 Piles",))
    shot("structure_roof_plan.png", (0, 0, 1), 1600,
         [k for k in COLL if k not in ("11 Roof steel", "13 Eave boards")])
    for key, coll in COLL.items():
        coll.hide_render = False
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, "saengdao_structure.glb"), export_format="GLB")
    # saved with topping hidden so the plank layout shows
    for key in topping:
        COLL[key].hide_viewport = COLL[key].hide_render = True
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "saengdao_structure.blend"))
    print("saved to", out)
