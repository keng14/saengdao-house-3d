// Layer ids are the mesh names written by tools/export_web.py.
const FRONT = [0.75, 0.45, 1]; // camera direction in glTF axes: +x right, +y up, +z front
const ABOVE = [0.3, 1.1, 0.75];

export const MODELS = {
  house: {
    label: 'บ้าน',
    file: 'house.glb',
    layers: [
      { id: 'house_roof', label: 'หลังคา' },
      { id: 'house_floor2', label: 'ชั้น 2' },
      { id: 'house_floor1', label: 'ชั้น 1' },
      { id: 'house_site', label: 'พื้นดินและที่จอดรถ', noFit: true },
    ],
    presets: [
      { label: 'ทั้งหลัง', show: ['house_roof', 'house_floor2', 'house_floor1', 'house_site'], view: FRONT },
      { label: 'ชั้น 1', show: ['house_floor1', 'house_site'], view: ABOVE },
      { label: 'ชั้น 2', show: ['house_floor2', 'house_floor1', 'house_site'], view: ABOVE },
      { label: 'หลังคา', show: ['house_roof'], view: ABOVE },
    ],
    // room names from the floor plans. at = [x grid 1→4, y grid D→A, floor level] in metres, as in blender/.
    // outside: also readable from the front of the closed house
    rooms: [
      { name: 'ที่จอดรถ', at: [1.5, 1.8, 0.12], span: [0, 3, -0.6, 5], layer: 'house_floor1', outside: true },
      { name: 'เฉลียง', at: [6.7, 0.9, 0.4], span: [5.2, 8.2, -0.1, 2], layer: 'house_floor1', outside: true },
      { name: 'ห้องรับแขก', at: [6.7, 3.5, 0.5], span: [5.2, 8.2, 2, 5], layer: 'house_floor1' },
      { name: 'ห้องอาหาร', at: [6.7, 6.6, 0.5], span: [5.2, 8.2, 5, 8], layer: 'house_floor1' },
      { name: 'บันได', at: [4.1, 3.4, 1.3], span: [3, 5.2, 2, 5], layer: 'house_floor1' },
      { name: 'โถง', at: [4.1, 6.0, 0.5], span: [3, 5.2, 5, 7.2], layer: 'house_floor1' },
      { name: 'ห้องน้ำ 1', at: [4.1, 8.2, 0.4], span: [3, 5.2, 7.2, 9.1], layer: 'house_floor1' },
      { name: 'ห้องครัว', at: [1.5, 7.0, 0.45], span: [0, 3, 6, 8], layer: 'house_floor1' },
      { name: 'ลานซักล้าง', at: [1.3, 9.0, 0.1], span: [0, 3, 8, 9.6], layer: 'house_floor1' },
      { name: 'ระเบียง', at: [6.7, 0.8, 3.65], span: [5.2, 8.2, 0, 2], layer: 'house_floor2', outside: true },
      { name: 'ห้องนอนใหญ่', at: [6.7, 5.0, 3.75], span: [5.2, 8.2, 2, 8], layer: 'house_floor2' },
      { name: 'ห้องนอน 2', at: [1.5, 6.5, 3.75], span: [0, 3, 5, 8], layer: 'house_floor2' },
      { name: 'ห้องนอน 3', at: [1.5, 3.5, 3.75], span: [0, 3, 2, 5], layer: 'house_floor2' },
      { name: 'โถงชั้น 2', at: [4.1, 6.0, 3.75], span: [3, 5.2, 5, 7.2], layer: 'house_floor2' },
      { name: 'ห้องน้ำ 2', at: [4.1, 8.2, 3.65], span: [3, 5.2, 7.2, 9.1], layer: 'house_floor2' },
    ],
  },
  structure: {
    label: 'โครงสร้าง',
    file: 'structure.glb',
    layers: [
      { id: 's_roof', group: 'หลังคา', label: 'โครงเหล็กหลังคา' },
      { id: 's_purlins', group: 'หลังคา', label: 'แปเหล็ก' },
      { id: 's_eaves', group: 'หลังคา', label: 'ไม้เชิงชาย / ปั้นลม' },
      { id: 's_columns2', group: 'ชั้น 2', label: 'เสาชั้น 2', rebar: 'r_columns2' },
      { id: 's_topping2', group: 'ชั้น 2', label: 'คอนกรีตทับหน้าชั้น 2' },
      { id: 's_slabs2', group: 'ชั้น 2', label: 'พื้นชั้น 2', rebar: 'r_slabs2' },
      { id: 's_beams2', group: 'ชั้น 2', label: 'คานชั้น 2', rebar: 'r_beams2' },
      { id: 's_stair', group: 'ชั้น 1', label: 'บันไดไม้' },
      { id: 's_columns1', group: 'ชั้น 1', label: 'เสาชั้น 1', rebar: 'r_columns1' },
      { id: 's_topping1', group: 'ชั้น 1', label: 'คอนกรีตทับหน้าชั้น 1' },
      { id: 's_slabs1', group: 'ชั้น 1', label: 'พื้นชั้น 1', rebar: 'r_slabs1' },
      { id: 's_beams1', group: 'ชั้น 1', label: 'คานชั้น 1', rebar: 'r_beams1' },
      { id: 's_footings', group: 'ฐานราก', label: 'ฐานราก', rebar: 'r_footings' },
      { id: 's_piles', group: 'ฐานราก', label: 'เสาเข็ม (ย่อเหลือ 5 ม.)' },
    ],
    // toppings stay off so the precast plank layout shows
    presets: [
      {
        label: 'ทั้งหมด',
        show: ['s_roof', 's_purlins', 's_eaves', 's_columns2', 's_slabs2', 's_beams2', 's_stair', 's_columns1',
          's_slabs1', 's_beams1', 's_footings', 's_piles'],
        view: FRONT,
      },
      { label: 'ฐานราก', show: ['s_footings', 's_piles'], view: FRONT },
      { label: 'ชั้น 1', show: ['s_footings', 's_columns1', 's_slabs1', 's_beams1', 's_stair'], view: ABOVE },
      { label: 'ชั้น 2', show: ['s_columns2', 's_slabs2', 's_beams2'], view: ABOVE },
      { label: 'โครงหลังคา', show: ['s_roof', 's_purlins', 's_eaves'], view: ABOVE },
    ],
  },
};

// elevations as numbered on the drawings; dir = from the building towards the viewer (glTF axes)
export const ELEVATIONS = [
  { label: '1 หน้า', dir: [0, 0, 1] },
  { label: '2 ขวา', dir: [1, 0, 0] },
  { label: '3 หลัง', dir: [0, 0, -1] },
  { label: '4 ซ้าย', dir: [-1, 0, 0] },
];

// plans as on the drawings. floor = the layer whose rooms are named; cut = height of the horizontal cut
// (1 m above the floor slab; the floor's own level is 0.5 m or 3.75 m).
export const PLANS = [
  { label: 'แปลนชั้น 1', floor: 'house_floor1', show: ['house_floor1', 'house_site'], cut: 1.5 },
  { label: 'แปลนชั้น 2', floor: 'house_floor2', show: ['house_floor2', 'house_floor1', 'house_site'], cut: 4.75 },
];

// sections A-A and B-B. axis/at = cut plane in plan coordinates (as rooms.at); the part below `at` is kept.
// A-A keeps the front part, B-B the part towards grid 4; each is viewed from the removed side.
export const SECTIONS = {
  A: { label: 'A-A', axis: 'y', at: 6.5, min: 0.1, max: 9, keep: -1, dir: [0, 0, -1], dir3d: [0.55, 0.5, -1] },
  B: { label: 'B-B', axis: 'x', at: 3.6, min: 0.1, max: 8.1, keep: 1, dir: [-1, 0, 0], dir3d: [-1, 0.5, 0.55] },
};

/** Does the cut at `at` pass through a room's plan rectangle [x0, x1, y0, y1]? */
export function crosses([x0, x1, y0, y1], section, at) {
  const [a, b] = section.axis === 'x' ? [x0, x1] : [y0, y1];
  return a < at && at < b;
}

// rooms with a warm lamp at night (dark theme); names as in MODELS.house.rooms
export const NIGHT_LAMPS = ['ห้องรับแขก', 'ห้องอาหาร', 'โถง', 'ห้องครัว', 'เฉลียง', 'โถงชั้น 2', 'ห้องนอนใหญ่', 'ห้องนอน 2'];

export const REBAR_FILE = 'rebar.glb';

// materials faded when rebar is on (steel and timber stay solid)
export const CONCRETE = /^S (Pile|Footing|Lean|Sand|Column|Beam|Precast|Cast|Topping)/;
