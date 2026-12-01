"""Bill of quantities worked out from the build scripts (used by export_web.py).

Net quantities from the modelled geometry: no waste, laps or prices. Concrete is not counted twice where
beams meet columns or other beams. house_items() and structure_items() each return a list of rows.
"""
import math
from collections import Counter

import bmesh
from mathutils import Vector

STEEL_KG = {"2C125": 2 * 4.51, "C100": 4.06}   # kg/m, lipped channels 125/100 x 50 x 20 x 2.3 (section tables)

# Unit prices in baht, excluding VAT: (material, labour, note). Material from the yotathai Bangkok list for
# August 2569 where the note says so; labour from the Comptroller General circular 480 (via yotathai) where
# noted. Everything else is an estimate. Replace with supplier and contractor quotes before bidding.
YT = "yotathai กทม. ส.ค. 2569"
PRICES = {
    "pile": (206 * 18, 900, f"วัสดุ {YT} 206 บาท/ม. x 18 ม.; ค่าตอกประมาณการ"),
    "footing-concrete": (2990, 350, f"คอนกรีต 240 ksc {YT}; ค่าแรงเทประมาณการ"),
    "footing-form": (110, 150, "ประมาณการ (ไม้แบบใช้ซ้ำ)"),
    "lean": (1500, 300, "ประมาณการ (ผสมหน้างาน 1:3:5)"),
    "footing-sand": (400, 100, "ประมาณการ"),
    "column-concrete": (2990, 400, f"คอนกรีต 240 ksc {YT}; ค่าแรงประมาณการ"),
    "column-form": (110, 150, "ประมาณการ (ไม้แบบใช้ซ้ำ)"),
    "beam-concrete": (2990, 350, f"คอนกรีต 240 ksc {YT}; ค่าแรงประมาณการ"),
    "beam-form": (110, 150, "ประมาณการ (ไม้แบบใช้ซ้ำ)"),
    "s1": (2990, 350, f"คอนกรีต 240 ksc {YT}; ค่าแรงประมาณการ"),
    "s1-form": (110, 150, "ประมาณการ (ไม้แบบใช้ซ้ำ)"),
    "s0": (2870, 350, f"คอนกรีต 180 ksc {YT}; ค่าแรงประมาณการ"),
    "s0-sand": (400, 100, "ประมาณการ"),
    "plank": (550, 120, "ประมาณการ (แผ่นพื้นสำเร็จรูป)"),
    "topping": (2990, 350, f"คอนกรีต 240 ksc {YT}; ค่าแรงประมาณการ"),
    "rc-misc": (2990, 400, f"คอนกรีต 240 ksc {YT}; ค่าแรงประมาณการ"),
    "rebar-RB6": (19.95, 8, f"เหล็ก SR24 {YT} ต่อกก.; ค่าตัดดัดผูกประมาณการ"),
    "rebar-RB9": (19.20, 8, f"เหล็ก SR24 {YT} ต่อกก.; ค่าตัดดัดผูกประมาณการ"),
    "rebar-DB12": (19.30, 8, f"เหล็ก SD40 {YT} ต่อกก.; ค่าตัดดัดผูกประมาณการ"),
    "rebar-DB16": (19.10, 8, f"เหล็ก SD40 {YT} ต่อกก.; ค่าตัดดัดผูกประมาณการ"),
    "steel-2C125": (30, 12, "ประมาณการ (ไม่พบราคาเหล็กตัวซีต่อกก.)"),
    "steel-C100": (30, 12, "ประมาณการ (ไม่พบราคาเหล็กตัวซีต่อกก.)"),
    "plate": (150, 80, "ประมาณการ"),
    "purlin": (75, 25, "ประมาณการ"),
    "eave-1x8": (130, 40, "ประมาณการ (ไม้เนื้อแข็ง)"),
    "eave-1x6": (95, 35, "ประมาณการ (ไม้เนื้อแข็ง)"),
    "stair-timber": (25000, 8000, "ประมาณการ (ไม้เนื้อแข็ง ต่อ ลบ.ม.)"),
    "roof-tile": (210, 150, "กระเบื้อง CPAC ราว 16 บาท/แผ่น x 10.5 แผ่น/ตร.ม. + ไม้ระแนงประมาณการ; ค่าแรงประมาณการ"),
    "ridge": (150, 60, "ประมาณการ"),
    "wall-half": (270, 104, "วัสดุประมาณการ; ค่าแรงก่ออิฐมอญครึ่งแผ่น กรมบัญชีกลาง ว.480"),
    "wall-full": (500, 124, "วัสดุประมาณการ; ค่าแรงก่ออิฐมอญ กรมบัญชีกลาง ว.480"),
    "plaster": (35, 96, "วัสดุประมาณการ; ค่าแรงฉาบผนังภายใน กรมบัญชีกลาง ว.480"),
    "paint": (40, 35, "ประมาณการ (สีน้ำ 2 เที่ยว)"),
    "floor-finish": (350, 130, "ประมาณการ (กระเบื้องเซรามิกระดับกลาง)"),
    "floor-bath": (450, 150, "ประมาณการ (กระเบื้องกันลื่น)"),
    "open-D1": (18000, 1500, "ประมาณการ รวมวงกบ บาน กระจก และค่าติดตั้ง"),
    "open-D2": (11000, 1000, "ประมาณการ รวมวงกบ บาน กระจก และค่าติดตั้ง"),
    "open-D3": (6500, 800, "ประมาณการ รวมวงกบ บาน และค่าติดตั้ง"),
    "open-D4": (5500, 800, "ประมาณการ รวมวงกบ บาน และค่าติดตั้ง"),
    "open-W1": (6500, 1000, "ประมาณการ รวมวงกบ กระจก และค่าติดตั้ง"),
    "open-W2": (4500, 800, "ประมาณการ รวมวงกบ กระจก และค่าติดตั้ง"),
    "open-W3": (1800, 400, "ประมาณการ รวมวงกบ กระจก และค่าติดตั้ง"),
    "open-W4": (3500, 600, "ประมาณการ รวมวงกบ กระจก และค่าติดตั้ง"),
    "open-W5": (8000, 1200, "ประมาณการ รวมวงกบ กระจกโค้ง และค่าติดตั้ง"),
}


def item(group, key, name, unit, qty, basis=""):
    assert qty > 0, key
    material, labour, note = PRICES[key]
    return {"group": group, "id": key, "name": name, "unit": unit, "qty": round(qty, 3), "basis": basis,
            "material": material, "labour": labour, "priceNote": note}


def volume(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    v = abs(bm.calc_volume())
    bm.free()
    return v


def top_area(obj, material=None, steepest=0.3):
    """Area of upward faces (optionally of one material)."""
    return sum(p.area for p in obj.data.polygons
               if p.normal.z > steepest and (material is None or obj.data.materials[p.material_index].name == material))


def area_of(profile):
    return abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(profile, profile[1:] + profile[:1]))) / 2


# ---------------------------------------------------------------- structure
def structure_items(ns):
    """ns = namespace of build_rebar.py (which holds the structure namespace in ns['S'])."""
    S, coll = ns["S"], ns["COLL"]
    xy, rows = S["XY"], []
    objs = lambda key, *prefix: [o for o in coll[key].objects
                                 if o.type == "MESH" and (not prefix or o.name.startswith(prefix))]
    total = lambda key, *prefix: sum(volume(o) for o in objs(key, *prefix))
    columns_up = [k for k in xy if k[0] != "D"]

    g = "1. ฐานรากและเสาเข็ม"
    rows += [
        item(g, "pile", "เสาเข็มคอนกรีตอัดแรง I 0.22x0.22 ยาว 18 ม. (2 ท่อนต่อเชื่อม)", "ต้น", len(xy), "ผังฐานราก"),
        item(g, "footing-concrete", "คอนกรีตฐานราก F1A", "ลบ.ม.", len(xy) * 0.4 ** 3, "0.40x0.40x0.40"),
        item(g, "footing-form", "ไม้แบบฐานราก", "ตร.ม.", len(xy) * 4 * 0.4 * 0.4, "ด้านข้าง"),
        item(g, "lean", "คอนกรีตหยาบ 1:3:5 ใต้ฐานราก", "ลบ.ม.", total("02 Footings", "Lean"), "แผ่น 0.60x0.60 (สมมติ) หนา 0.05"),
        item(g, "footing-sand", "ทรายหยาบอัดแน่นใต้ฐานราก", "ลบ.ม.", total("02 Footings", "Sand"), "หนา 0.10"),
    ]

    # beams: clear length between column faces; where a beam bears on a beam, count the joint once
    beam_volume = beam_form = 0.0
    for beams in (S["GROUND_BEAMS"], S["UPPER_BEAMS"]):
        for mark, top, a, b in beams:
            k = 0 if a[1] == b[1] else 1
            u0, u1 = sorted((a[k], b[k]))
            c = a[1 - k]
            on_line = [p[k] for p in xy.values() if abs(p[1 - k] - c) < 1e-6 and u0 - 1e-6 <= p[k] <= u1 + 1e-6]
            length = u1 - u0
            for end in (a, b):
                if S["at_column"](end):
                    length -= 0.1
                elif any(S["on_segment"](end, o[2], o[3]) and o[2:] != (a, b) for o in beams):
                    length -= 0.075
            length -= 0.2 * sum(u0 + 1e-6 < p < u1 - 1e-6 for p in on_line)
            depth = 0.30 if mark == "B1'" else 0.40
            beam_volume += length * 0.15 * depth
            beam_form += length * (2 * depth + 0.15)

    g = "2. งานคอนกรีตโครงสร้าง"
    rows += [
        item(g, "column-concrete", "คอนกรีตเสา C1", "ลบ.ม.",
             len(xy) * 0.2 ** 2 * 3.65 + len(columns_up) * 0.15 ** 2 * (6.619 - 3.65), "0.20 ชั้นล่าง, 0.15 ชั้นบน"),
        item(g, "column-form", "ไม้แบบเสา", "ตร.ม.",
             len(xy) * 0.8 * 3.65 + len(columns_up) * 0.6 * (6.619 - 3.65)),
        item(g, "beam-concrete", "คอนกรีตคาน B1-B4, B1'", "ลบ.ม.", beam_volume, "ความยาวสุทธิระหว่างหน้าเสา"),
        item(g, "beam-form", "ไม้แบบคาน", "ตร.ม.", beam_form, "ข้างและท้องคาน"),
        item(g, "s1", "คอนกรีตพื้นหล่อในที่ S1 หนา 0.10", "ลบ.ม.",
             total("05 Ground slabs", "S1 ") + total("08 Upper slabs", "S1 ")),
        item(g, "s1-form", "ไม้แบบท้องพื้น S1", "ตร.ม.",
             sum(top_area(o) for o in objs("05 Ground slabs", "S1 ") + objs("08 Upper slabs", "S1 "))),
        item(g, "s0", "คอนกรีตพื้นวางบนดิน S0 หนา 0.10", "ลบ.ม.",
             sum(volume(o) for o in objs("05 Ground slabs", "S0 ") if not o.name.endswith("sand"))),
        item(g, "s0-sand", "ทรายหยาบอัดแน่นใต้พื้น S0", "ลบ.ม.",
             sum(volume(o) for o in objs("05 Ground slabs", "S0 ") if o.name.endswith("sand"))),
        item(g, "plank", "แผ่นพื้นสำเร็จรูปท้องเรียบ หนา 0.05", "ตร.ม.",
             sum(top_area(o) for o in objs("05 Ground slabs", "Plank") + objs("08 Upper slabs", "Plank"))),
        item(g, "topping", "คอนกรีตทับหน้า หนา 0.05", "ลบ.ม.",
             total("06 Ground slab topping") + total("09 Upper slab topping")),
        item(g, "rc-misc", "คอนกรีตบันไดย่อย กระบะต้นไม้ และกันสาดย่อย (โดยประมาณ)", "ลบ.ม.",
             total("05 Ground slabs", "RC ", "Carport") + total("08 Upper slabs", "RC ")),
    ]

    # reinforcement: modelled bar length x d^2/162.2; plank prestressing wire comes with the plank
    g = "3. เหล็กเสริมคอนกรีต (ไม่รวมระยะทาบและของอ)"
    metres = Counter()
    for (_, _, dia), lines in ns["BARS"].items():
        metres[dia] += sum((b - a).length for line in lines for a, b in zip(line, line[1:]))
    for dia, grade in ((6, "RB6"), (9, "RB9"), (12, "DB12"), (16, "DB16")):
        rows.append(item(g, f"rebar-{grade}", f"เหล็กเส้น {grade}", "กก.", metres[dia] * dia ** 2 / 162.2,
                         f"ความยาว {metres[dia]:.0f} ม."))

    g = "4. โครงหลังคาเหล็กและงานไม้"
    area = {"2C125": 2 * area_of(S["lipped_c"](0.125)), "C100": area_of(S["lipped_c"](0.1))}
    steel = objs("11 Roof steel")
    plates = [o for o in steel if o.name.startswith("Steel base plate")]
    for key, members, name in (
            ("2C125", [o for o in steel if "2C125" in o.name or o.name.startswith("Gable")],
             "เหล็ก 2C 125x50x20x2.3 (อะเส ขื่อ ดั้ง อกไก่ ตะเข้)"),
            ("C100", [o for o in steel if o.name.startswith("Rafter")], "จันทันเหล็ก C 100x50x20x2.3")):
        length = sum(volume(o) for o in members) / area[key]
        rows.append(item(g, f"steel-{key}", name, "กก.", length * STEEL_KG[key], f"ความยาว {length:.1f} ม."))
    rows += [
        item(g, "plate", "เหล็กแผ่นหัวเสา 0.20x0.20 หนา 6 มม. (สมมติ)", "แผ่น", len(plates)),
        item(g, "purlin", "แปเหล็กชุบสังกะสี", "ม.", sum(volume(o) for o in objs("12 Purlins")) / (0.04 * 0.03),
             "ระยะห่าง 0.35 ม. วัดจากแบบ"),
        item(g, "eave-1x8", "เชิงชาย / ปั้นลมไม้ 1\"x8\"", "ม.",
             sum(volume(o) for o in objs("13 Eave boards", "Eave board 1x8")) / (0.025 * 0.2)),
        item(g, "eave-1x6", "ไม้ทับเชิงชาย 1\"x6\"", "ม.",
             sum(volume(o) for o in objs("13 Eave boards", "Eave board 1x6")) / (0.045 * 0.15)),
        item(g, "stair-timber", "ไม้โครงสร้างบันได (แม่บันได ลูกนอน ตง เสา)", "ลบ.ม.", total("10 Timber stair")),
    ]
    return rows


# ---------------------------------------------------------------- architecture
def house_items(ns, columns):
    """ns = namespace of build_house.py; columns = {grid name: (x, y)} from the structure."""
    house, rows = ns["COLL"], []
    meshes = [o for c in house.values() for o in c.objects if o.type == "MESH"]

    g = "5. หลังคา"
    rows += [
        item(g, "roof-tile", "กระเบื้องหลังคาคอนกรีต (พื้นที่ตามแนวลาด)", "ตร.ม.",
             sum(top_area(o, "Roof tile") for o in house["Roof"].objects if o.type == "MESH"), "ลาด 35 องศา"),
        item(g, "ridge", "ครอบสันหลังคาและตะเข้", "ม.",
             sum((Vector(b) - Vector(a)).length for a, b in ns["RIDGE_LINES"])),
    ]

    half, full = 0.0, 0.0
    for axis, c, u0, u1, z0, z1, holes, t in ns["WALLS"]:
        upper = z0 >= 3.0
        lo, hi = max(z0, 3.75 if upper else 0.5), min(z1, 6.73 if upper else 3.25)   # floor to beam
        area = (u1 - u0) * max(0.0, hi - lo)
        for h0, h1, hz0, hz1 in holes:
            area -= (h1 - h0) * max(0.0, min(hz1, hi) - max(hz0, lo))
        k = 0 if axis == "x" else 1
        inside = [p for n, p in columns.items() if abs(p[1 - k] - c) < 1e-6 and u0 - 1e-6 <= p[k] <= u1 + 1e-6
                  and not (upper and n[0] == "D")]
        width = 0.15 if upper else 0.2
        for p in inside:                                       # take out the part of each column in this wall
            area -= max(0.0, min(u1, p[k] + width / 2) - max(u0, p[k] - width / 2)) * max(0.0, hi - lo)
        if t > 0.15:
            full += area
        else:
            half += area

    g = "6. งานผนังและพื้นผิว (โดยประมาณ)"
    floors = [o for o in meshes if o.name.startswith(("Kitchen +", "Hall and stair", "Living and dining", "Bath1 +",
                                                      "Front porch +", "Bed 2 and 3", "Master +", "Upper hall",
                                                      "Stair gallery", "Bath2 +", "Balcony +"))]
    bath = sum(top_area(o) for o in floors if o.name.startswith("Bath"))
    rows += [
        item(g, "wall-half", "ผนังก่ออิฐครึ่งแผ่น", "ตร.ม.", half, "หักช่องเปิดและเสา ไม่รวมหน้าจั่วและซุ้มโค้ง"),
        item(g, "wall-full", "ผนังก่ออิฐเต็มแผ่น", "ตร.ม.", full, "หักช่องเปิดและเสา"),
        item(g, "plaster", "ฉาบปูนผนัง 2 ด้าน", "ตร.ม.", 2 * (half + full)),
        item(g, "paint", "ทาสีผนัง 2 ด้าน", "ตร.ม.", 2 * (half + full), "ห้องน้ำยังไม่แยกเป็นผนังกรุกระเบื้อง"),
        item(g, "floor-finish", "วัสดุปูพื้น (ไม่รวมห้องน้ำ)", "ตร.ม.", sum(top_area(o) for o in floors) - bath,
             "วัดตามแนวกึ่งกลางเสา"),
        item(g, "floor-bath", "กระเบื้องพื้นห้องน้ำ", "ตร.ม.", bath),
    ]

    g = "7. ประตูและหน้าต่าง"
    names = {"D1": "ประตู 1 บานคู่พร้อมช่องแสง 2.40x2.05", "D2": "ประตู 2 บานเดี่ยวพร้อมช่องแสง 1.60x2.05",
             "D3": "ประตู 3 บานทึบ 0.90x2.05", "D4": "ประตู 4 บานเกล็ดไม้ 0.80x2.05",
             "W1": "หน้าต่าง 1 ขนาด 2.00x1.20", "W2": "หน้าต่าง 2 ขนาด 1.10x1.20",
             "W3": "หน้าต่าง 3 ขนาด 0.60x0.50", "W4": "หน้าต่าง 4 ขนาด 1.40x0.70",
             "W5": "หน้าต่าง 5 โค้ง 1.40x2.10"}
    count = Counter(ns["OPENINGS"])
    assert set(count) == set(names), count
    rows += [item(g, f"open-{code}", names[code], "ชุด", count[code], "รวมวงกบและกระจกตามแบบขยาย") for code in names]
    return rows
