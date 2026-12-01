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
  },
  structure: {
    label: 'โครงสร้าง',
    file: 'structure.glb',
    layers: [
      { id: 's_roof', label: 'โครงเหล็กหลังคา' },
      { id: 's_purlins', label: 'แปเหล็ก' },
      { id: 's_eaves', label: 'ไม้เชิงชาย / ปั้นลม' },
      { id: 's_columns2', label: 'เสาชั้น 2', rebar: 'r_columns2' },
      { id: 's_topping2', label: 'คอนกรีตทับหน้าชั้น 2' },
      { id: 's_slabs2', label: 'พื้นชั้น 2', rebar: 'r_slabs2' },
      { id: 's_beams2', label: 'คานชั้น 2', rebar: 'r_beams2' },
      { id: 's_stair', label: 'บันไดไม้' },
      { id: 's_columns1', label: 'เสาชั้น 1', rebar: 'r_columns1' },
      { id: 's_topping1', label: 'คอนกรีตทับหน้าชั้น 1' },
      { id: 's_slabs1', label: 'พื้นชั้น 1', rebar: 'r_slabs1' },
      { id: 's_beams1', label: 'คานชั้น 1', rebar: 'r_beams1' },
      { id: 's_footings', label: 'ฐานราก', rebar: 'r_footings' },
      { id: 's_piles', label: 'เสาเข็ม 18 ม.' },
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

export const REBAR_FILE = 'rebar.glb';

// materials faded when rebar is on (steel and timber stay solid)
export const CONCRETE = /^S (Pile|Footing|Lean|Sand|Column|Beam|Precast|Cast|Topping)/;
