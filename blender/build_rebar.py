"""Reinforcement for the structural model, from the footing, column, beam, plank and slab detail sheets.

    blender --background --factory-startup --python build_rebar.py

Builds the concrete model (build_structure.py), adds the bars, checks them, renders and saves
saengdao_structure_rebar.blend / .glb.

Taken from the sheets: bar sizes, counts, spacings, extra-bar cut-offs (L/4 top, L/5 bottom).
Assumed (not on the sheets): cover (footing 20, beam/column 25, slab 15-25 mm), 0.50 column lap,
hook lengths, extra top bars carried to the end of the two cantilevers. Not modelled: pile
prestressing, stirrup hooks, bend radii, beam anchorage/lap lengths, concrete steps/trough/ledge bars.
"""
import math
import os

import bpy
from mathutils import Vector

here = os.path.dirname(os.path.abspath(__file__))
path = os.path.join(here, "build_structure.py")
S = {"__file__": path, "__name__": "structure", "NO_EXPORT": True}
exec(compile(open(path, encoding="utf-8").read(), path, "exec"), S)
COLL, XY, ROOT, material, at_column, on_segment = (S[k] for k in ("COLL", "XY", "ROOT", "material", "at_column", "on_segment"))

for key in ("R1 Footing bars", "R2 Column bars", "R3 Ground beam bars", "R4 Upper beam bars", "R5 Ground slab bars",
            "R6 Upper slab bars"):
    COLL[key] = bpy.data.collections.new("S " + key)
    ROOT.children.link(COLL[key])

MAT = {16: material("R DB16", "7B2FBF", 0.4, 0.5), 12: material("R DB12", "C81E1E", 0.4, 0.5),
       9: material("R RB9", "1769C2", 0.4, 0.5), 6: material("R RB6", "E8A200", 0.4, 0.5),
       4: material("R PC wire 4", "1B1B1B", 0.4, 0.5)}

BARS = {}      # (collection, object name, diameter in mm) -> list of polylines


def bar(coll, name, dia, *pts):
    BARS.setdefault((coll, name, dia), []).append([Vector(p) for p in pts])


def spaced(a, b, s):
    """Positions from a to b inclusive, no further apart than s."""
    n = max(1, math.ceil((b - a) / s - 1e-6))
    return [a + (b - a) * i / n for i in range(n + 1)]


def loop(coll, name, dia, corners):
    bar(coll, name, dia, *corners, corners[0])


# ---------------------------------------------------------------- footings F1A: 3-DB12 each way, 2-RB9 around
for k, (x, y) in XY.items():
    R, n = "R1 Footing bars", f"F1A {k}"
    for off in (-0.15, 0.0, 0.15):
        for z, along_x in ((-0.045, True), (-0.058, False)):          # inverted U with inward hooks
            pts = [(-0.125, -0.365), (-0.165, -0.365), (-0.165, z), (0.165, z), (0.165, -0.365), (0.125, -0.365)]
            bar(R, n, 12, *[(x + u, y + off, w) if along_x else (x + off, y + u, w) for u, w in pts])
    for z in (-0.14, -0.35):
        a = 0.1755
        loop(R, n, 9, [(x - a, y - a, z), (x + a, y - a, z), (x + a, y + a, z), (x - a, y + a, z)])

# ---------------------------------------------------------------- columns C1: 4-DB12, ties RB6 @ 0.15
for k, (x, y) in XY.items():
    R, n = "R2 Column bars", f"C1 {k}"
    two = k[0] != "D"
    for sx in (-1, 1):
        for sy in (-1, 1):
            a = 0.063
            bar(R, n, 12, (x + sx * 0.153, y + sy * a, -0.15), (x + sx * a, y + sy * a, -0.15), (x + sx * a, y + sy * a, 3.62))
            if two:
                b = 0.038
                bar(R, n, 12, (x + sx * b, y + sy * b, 3.15), (x + sx * b, y + sy * b, 6.59))
    levels = [(-0.10 + 0.15 * i, 0.072) for i in range(25)]            # -0.10 ... 3.50
    levels += [(3.62, 0.072)]
    if two:
        levels += [(z, 0.047) for z in spaced(3.70, 6.58, 0.15)]
    for z, a in levels:
        loop(R, n, 6, [(x - a, y - a, z), (x + a, y - a, z), (x + a, y + a, z), (x - a, y + a, z)])

# ---------------------------------------------------------------- beams
LONG = {}      # beam id -> [(u0, u1, 'top'|'bot', dia)] for the section check
for beams, R in ((S["GROUND_BEAMS"], "R3 Ground beam bars"), (S["UPPER_BEAMS"], "R4 Upper beam bars")):
    for i, (mark, top, a, b) in enumerate(beams):
        along_x = a[1] == b[1]
        k = 0 if along_x else 1
        p0, p1 = sorted((a, b), key=lambda p: p[k])
        u0, u1, c = p0[k], p1[k], a[1 - k]
        depth = 0.30 if mark == "B1'" else 0.40
        name = f"{mark} ({top:+.2f}) {a}-{b}"
        P = lambda u, v, z: (u, c + v, z) if along_x else (c + v, u, z)
        # bar ends: anchored past a column centre, or 30 mm inside the concrete end
        e0 = u0 - (0.04 if at_column(p0) else 0.045)
        e1 = u1 + (0.04 if at_column(p1) else 0.045)
        zt, zb = top - 0.037, top - depth + 0.037
        longs = LONG.setdefault((R, name), [])

        def run(ua, ub, v, z, dia, face, hooks=(False, False)):
            tick = -0.05 if face == "top" else 0.05
            pts = [P(ua, v, z), P(ub, v, z)]
            if hooks[0]:
                pts.insert(0, P(ua, v, z + tick))
            if hooks[1]:
                pts.append(P(ub, v, z + tick))
            bar(R, name, dia, *pts)
            longs.append((ua, ub, face, dia))

        cantilever = mark == "B1'"
        for v in (-0.038, 0.038):
            run(e0, e1, v, zt, 12, "top", (cantilever, cantilever))
            run(e0, e1, v, zb, 12, "bot", (cantilever, cantilever))
        # split at columns inside the beam (B3 / B4 over grid A)
        inner = sorted(q[k] for q in XY.values() if abs(q[1 - k] - c) < 1e-6 and u0 + 1e-6 < q[k] < u1 - 1e-6)
        stations = [u0, *inner, u1]
        for j, (s0, s1) in enumerate(zip(stations, stations[1:])):
            q0, q1 = P(s0, 0, 0)[:2], P(s1, 0, 0)[:2]
            free_end = bool(inner) and j == len(stations) - 2 and not at_column(q1)
            h0 = 0.1 if at_column(q0) else 0.075                       # half width of the support
            h1 = 0.1 if at_column(q1) else (0.0 if free_end or (cantilever and s1 in (5.6,)) else 0.075)
            if cantilever and 7.8 in (s0, s1):                          # the stub drawn from grid 4 inwards
                h0, h1 = 0.0, 0.075
            for u in spaced(s0 + h0 + 0.05, s1 - h1 - (0.05 if h1 else 0.0), 0.20):
                loop(R, name, 6, [P(u, -0.047, top - 0.028), P(u, 0.047, top - 0.028),
                                  P(u, 0.047, top - depth + 0.028), P(u, -0.047, top - depth + 0.028)])
            if mark in ("B1", "B1'"):
                continue
            offs, dia, drop = {"B2": ((0.0,), 12, 0.0), "B3": ((-0.038, 0.038), 12, 0.035),
                               "B4": ((-0.036, 0.036), 16, 0.040)}[mark]
            L = s1 - s0
            lo = e0 if j == 0 else s0
            hi = e1 if j == len(stations) - 2 else s1
            for v in offs:
                if free_end:
                    run(lo, hi, v, zt - drop, dia, "top", (False, True))
                    continue
                run(lo, s0 + L / 4, v, zt - drop, dia, "top", (False, True))
                run(s1 - L / 4, hi, v, zt - drop, dia, "top", (True, False))
                run(s0 + L / 5, s1 - L / 5, v, zb + drop, dia, "bot", (True, True))

# ---------------------------------------------------------------- precast planks, topping and dowels
PLANK_BAYS = [  # name, x0, x1, y0, y1, level, span, collection
    ("kitchen", 0, 3, 6, 8, .45, "y"), ("hall", 3, 5.2, 4.45, 7.2, .50, "x"), ("stair bay", 3, 5.2, 2, 4.45, .50, "x"),
    ("dining", 5.2, 8.2, 5, 8, .50, "x"), ("living", 5.2, 8.2, 2, 5, .50, "x"), ("porch", 5.2, 8.2, 0, 2, .40, "x"),
    ("bed 2", 0, 3, 5, 8, 3.75, "x"), ("bed 3", 0, 3, 2, 5, 3.75, "y"), ("upper hall", 3, 5.2, 5, 7.2, 3.75, "x"),
    ("master rear", 5.2, 8.2, 5, 8, 3.75, "x"), ("master front", 5.2, 8.2, 2, 5, 3.75, "x")]
joints = []    # in-situ concrete between plank ends, used by the containment check
for name, x0, x1, y0, y1, top, span in PLANK_BAYS:
    ground = top < 1
    R = "R5 Ground slab bars" if ground else "R6 Upper slab bars"
    a0, a1, w0, w1 = (x0, x1, y0, y1) if span == "x" else (y0, y1, x0, x1)
    P = (lambda a, w, z: (a, w, z)) if span == "x" else (lambda a, w, z: (w, a, z))
    # PC wires dia 4: number from the load table, by clear span
    clear = a1 - a0 - 0.15
    wires = 4 if clear <= 2.80 else 5
    assert clear <= 3.80, (name, clear)
    for o in COLL["05 Ground slabs" if ground else "08 Upper slabs"].objects:
        if not o.name.startswith(f"Plank {name} "):
            continue
        vs = [v.co[1 if span == "x" else 0] for v in o.data.vertices]
        n = max(2, round(wires * (max(vs) - min(vs)) / 0.342))
        for w in spaced(min(vs) + 0.025, max(vs) - 0.025, 1)[:1] if n < 2 else \
                [min(vs) + 0.025 + (max(vs) - min(vs) - 0.05) * i / (n - 1) for i in range(n)]:
            bar(R, f"PC wires {name}", 4, P(a0 + 0.025, w, top - 0.08), P(a1 - 0.025, w, top - 0.08))
    for w in spaced(w0 + 0.025, w1 - 0.025, 0.20):                    # topping mesh RB6 @ 0.20 both ways
        bar(R, f"Topping mesh {name}", 6, P(a0 + 0.02, w, top - 0.028), P(a1 - 0.02, w, top - 0.028))
    for a in spaced(a0 + 0.025, a1 - 0.025, 0.20):
        bar(R, f"Topping mesh {name}", 6, P(a, w0 + 0.02, top - 0.035), P(a, w1 - 0.02, top - 0.035))
    for s, into in ((a0, 1), (a1, -1)):                                # both bearing beams
        corner = (P(s - 0.075, w0, top - 0.10), P(s + 0.075, w1, top))
        joints.append(corner)
        for w in spaced(w0 + 0.09, w1 - 0.09, 0.20):
            bar(R, f"Dowels {name}", 6, P(s + into * 0.03, w, top - 0.34), P(s, w, top - 0.37),
                P(s, w, top - 0.018), P(s + into * 0.50, w, top - 0.018), P(s + into * 0.50, w, top - 0.032))

# ---------------------------------------------------------------- cast slabs S1: bottom mesh + support top steel
for name, x0, x1, y0, y1, z0, z1, hole, R in (
        ("bath 1", 3, 5.2, 7.2, 9.1, .30, .40, (3.2, 8.525), "R5 Ground slab bars"),
        ("bath 2", 3, 5.2, 7.2, 9.1, 3.55, 3.65, None, "R6 Upper slab bars"),
        ("balcony", 5.2, 8.2, 0, 2, 3.55, 3.65, None, "R6 Upper slab bars"),
        ("stair gallery", 3.0, 4.15, 3.8, 4.975, 3.65, 3.75, None, "R6 Upper slab bars")):
    n = f"S1 {name}"
    for along_x, dz in ((True, 0.025), (False, 0.035)):
        w0, w1 = (y0, y1) if along_x else (x0, x1)
        for w in spaced(w0 + 0.025, w1 - 0.025, 0.20):
            a, b = (x0, x1) if along_x else (y0, y1)
            a, b = a + 0.025, b - 0.025
            if hole and along_x and w > hole[1] - 0.02:
                a = hole[0] + 0.02
            if hole and not along_x and w < hole[0] + 0.02:
                b = hole[1] - 0.02
            pts = [(a, w), (b, w)] if along_x else [(w, a), (w, b)]
            bar(R, n, 9, *[(px, py, z0 + dz) for px, py in pts])
    for edge, into, along_x in ((x0, 1, True), (x1, -1, True), (y0, 1, False), (y1, -1, False)):
        w0, w1 = (y0, y1) if along_x else (x0, x1)
        far = edge + into * 0.575                                      # 0.50 past the beam face
        for w in spaced(w0 + 0.025, w1 - 0.025, 0.20):
            s = edge + into * 0.025
            if hole and ((along_x and edge == x0 and w > hole[1] - 0.02) or
                         (not along_x and edge == y1 and w < hole[0] + 0.02)):
                continue
            pts = [(s, w), (far, w)] if along_x else [(w, s), (w, far)]
            bar(R, n, 9, *[(px, py, z1 - 0.022) for px, py in pts])
        for u in spaced(0.05, 0.55, 0.20):                             # distribution bars in the top strip
            s = edge + into * u
            a, b = w0 + 0.025, w1 - 0.025
            if hole and along_x and s < hole[0] + 0.02:
                b = hole[1] - 0.02
            if hole and not along_x and s > hole[1] - 0.02:
                a = hole[0] + 0.02
            pts = [(s, a), (s, b)] if along_x else [(a, s), (b, s)]
            bar(R, n, 9, *[(px, py, z1 - 0.032) for px, py in pts])

# ---------------------------------------------------------------- slab-on-grade S0: RB9 @ 0.20 both ways
for name, x0, x1, y0, y1, top in (("laundry", 0, 2.925, 8.075, 9.6, .10), ("back porch", 0, 2.925, 5.0, 5.925, .30),
                                  ("carport", 0, 2.925, -0.6, 4.95, .10)):
    R, n = "R5 Ground slab bars", f"S0 {name}"
    for y in spaced(y0 + 0.025, y1 - 0.025, 0.20):
        z = top - 0.028
        bar(R, n, 9, (x0 + .025, y, z - .05), (x0 + .025, y, z), (x1 - .025, y, z), (x1 - .025, y, z - .05))
    for x in spaced(x0 + 0.025, x1 - 0.025, 0.20):
        z = top - 0.037
        bar(R, n, 9, (x, y0 + .025, z - .05), (x, y0 + .025, z), (x, y1 - .025, z), (x, y1 - .025, z - .05))

# ---------------------------------------------------------------- checks (before meshing)
# 1. bar schedule: bars crossing a section near each support and at midspan must match the beam sheet
EXPECT = {"B1": ({12: 2}, {12: 2}, {12: 2}, {12: 2}), "B1'": ({12: 2}, {12: 2}, {12: 2}, {12: 2}),
          "B2": ({12: 3}, {12: 2}, {12: 2}, {12: 3}), "B3": ({12: 4}, {12: 2}, {12: 2}, {12: 4}),
          "B4": ({12: 2, 16: 2}, {12: 2}, {12: 2}, {12: 2, 16: 2})}   # support top, bottom, mid top, bottom
checked = 0
for beams, R in ((S["GROUND_BEAMS"], "R3 Ground beam bars"), (S["UPPER_BEAMS"], "R4 Upper beam bars")):
    for mark, top, a, b in beams:
        k = 0 if a[1] == b[1] else 1
        u0, u1 = sorted((a[k], b[k]))
        if k == 1 and mark in ("B3", "B4") and u1 == 9.1:
            u1 = 8.0                                                   # check the supported span
        L = u1 - u0
        got = []
        for u, face in ((u0 + 0.1 * L, "top"), (u0 + 0.1 * L, "bot"), (u0 + 0.5 * L, "top"), (u0 + 0.5 * L, "bot")):
            count = {}
            for s0, s1, f, dia in LONG[(R, f"{mark} ({top:+.2f}) {a}-{b}")]:
                if f == face and s0 < u < s1:
                    count[dia] = count.get(dia, 0) + 1
            got.append(count)
        assert tuple(got) == EXPECT[mark], (mark, a, b, got)
        checked += 1

# 2. every bar stays inside concrete, at least 8 mm from an outside face
boxes = list(joints)
for key in ("02 Footings", "03 Columns", "04 Ground beams", "05 Ground slabs", "06 Ground slab topping",
            "07 Upper beams", "08 Upper slabs", "09 Upper slab topping"):
    for o in COLL[key].objects:
        if "sand" in o.name.lower() or o.name.startswith("Lean"):
            continue
        cs = [v.co for v in o.data.vertices]
        boxes.append((tuple(min(c[i] for c in cs) for i in range(3)), tuple(max(c[i] for c in cs) for i in range(3))))
cells = {}
for lo, hi in boxes:
    for i in range(int(math.floor(lo[0])), int(math.floor(hi[0])) + 1):
        for j in range(int(math.floor(lo[1])), int(math.floor(hi[1])) + 1):
            cells.setdefault((i, j), []).append((lo, hi))


def in_concrete(p):
    return any(all(lo[i] - 1e-5 <= p[i] <= hi[i] + 1e-5 for i in range(3))
               for lo, hi in cells.get((int(math.floor(p[0])), int(math.floor(p[1]))), ()))


outside = {}
for (coll, name, dia), lines in BARS.items():
    for line in lines:
        for a, b in zip(line, line[1:]):
            steps = max(1, int((b - a).length / 0.04))
            for i in range(steps + 1):
                p = a.lerp(b, i / steps)
                for axis in range(3):
                    for s in (-0.008, 0.008):
                        q = p.copy()
                        q[axis] += s
                        if not in_concrete(q):
                            outside.setdefault((name, dia), tuple(round(v, 3) for v in p))
assert not outside, (len(outside), list(outside.items())[:12])

# ---------------------------------------------------------------- meshes: 6-sided tube per straight length
SIDES = 6
total = {}
for (coll, name, dia), lines in BARS.items():
    r = dia / 2000
    verts, faces = [], []
    for line in lines:
        for a, b in zip(line, line[1:]):
            d = (b - a)
            if d.length < 1e-5:
                continue
            total[dia] = total.get(dia, 0) + d.length
            d.normalize()
            s = d.orthogonal().normalized()
            t = d.cross(s)
            base = len(verts)
            for end in (a - d * r * 0.8, b + d * r * 0.8):
                verts += [end + (s * math.cos(2 * math.pi * i / SIDES) + t * math.sin(2 * math.pi * i / SIDES)) * r
                          for i in range(SIDES)]
            faces += [tuple(base + i for i in range(SIDES - 1, -1, -1)), tuple(base + SIDES + i for i in range(SIDES))]
            faces += [(base + i, base + (i + 1) % SIDES, base + SIDES + (i + 1) % SIDES, base + SIDES + i) for i in range(SIDES)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(MAT[dia])
    COLL[coll].objects.link(bpy.data.objects.new(f"{name} - {'DB' if dia >= 12 else 'PC' if dia == 4 else 'RB'}{dia}", me))
print("beam sections checked:", checked, "| all bars inside concrete")
print("modelled bar length (m, no laps/hooks allowance):", {f"{d} mm": round(v) for d, v in sorted(total.items())})

# ---------------------------------------------------------------- ghost the concrete, render, save, export
if bpy.app.background and not globals().get("NO_EXPORT"):
    S["render_setup"]()
    shot, scene = S["shot"], bpy.context.scene
    for m in bpy.data.materials:
        if m.name.startswith(("S Pile", "S Footing", "S Lean", "S Sand", "S Column", "S Beam", "S Precast", "S Cast",
                              "S Topping")):
            m.diffuse_color = (*m.diffuse_color[:3], 0.12)
            next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Alpha"].default_value = 0.15
            m.surface_render_method = "BLENDED"
    shading = scene.display.shading
    shading.show_shadows = shading.show_cavity = shading.show_object_outline = False
    concrete = [k for k in COLL if k[:2] in ("01", "02", "03", "04", "05", "06", "07", "08", "09")]
    other = ["10 Timber stair", "11 Roof steel", "12 Purlins", "13 Eave boards", "01 Piles"]
    shot("rebar_overview.png", (1, -1.25, 0.8), 2400, hide=concrete + other)

    def only(prefixes):
        for key, coll in COLL.items():
            for o in coll.objects:
                o.hide_render = not o.name.startswith(prefixes)

    only(("F1A D4", "C1 D4", "Footing F1A D4", "Pile I-0.22 D4"))
    shot("rebar_footing.png", (0.55, -1, 0.4), 1400, frame=((7.9, -0.3, -0.55), (8.5, 0.3, 0.75)))
    only(("B4 (+3.65) (3, 5)",))
    shot("rebar_beam_B4.png", (-1, 0, 0), 2400, frame=((3, 4.9, 3.18), (3, 9.25, 3.72)))
    for coll in COLL.values():
        coll.hide_render = False
        for o in coll.objects:
            o.hide_render = False
    bpy.ops.export_scene.gltf(filepath=os.path.join(here, "saengdao_structure_rebar.glb"), export_format="GLB")
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(here, "saengdao_structure_rebar.blend"))
    print("saved to", here)
