// Low-poly furniture for each room, built in code (like the car) so no extra model file is needed.
// Positions are plan metres (x east, y towards the rear, z up from the room's floor), as in layers.js;
// glTF is y-up with z = -plan y. Pieces sit against
// the walls clear of the doors listed in DOOR_ZONES. Sizes are typical Thai furniture sizes.
import * as THREE from 'three';

// double-sided so tall pieces cut by the plan view still show their outline instead of vanishing
const mat = (color, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, flatShading: true, side: THREE.DoubleSide });
const M = {
  wood: mat(0x9a7350), darkWood: mat(0x6b4f38), fabric: mat(0x6d7b8a, 0.9), cushion: mat(0x8a98a6, 0.9),
  bed: mat(0xe8e4da, 0.9), pillow: mat(0xfbfaf6, 0.9), throw: mat(0x7a8f7e, 0.9), rug: mat(0xb7a58a, 1),
  white: mat(0xf2f0ea, 0.35), counter: mat(0x55595e, 0.6), top: mat(0xd8d4cc, 0.4), metal: mat(0xb8c0c8, 0.35),
  screen: mat(0x22272c, 0.3), glass: new THREE.MeshStandardMaterial({ color: 0xcfe3ea, roughness: 0.1, transparent: true, opacity: 0.35 }),
  plant: mat(0x4f7a46, 0.9), pot: mat(0xb0704d, 0.8),
};

// [plan x, plan y, z bottom, width along x, depth along y, height, material]
const box = (x, y, z, w, d, h, m) => ({ x, y, z, w, d, h, m });

const table = (x, y, w, d, h = 0.75, m = M.wood) => [
  box(x, y, h - 0.04, w, d, 0.04, m),
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => box(x + sx * (w / 2 - 0.05), y + sy * (d / 2 - 0.05), 0, 0.05, 0.05, h - 0.04, m)),
];
const chair = (x, y, facing) => { // facing: direction the person looks, [dx, dy]
  const [dx, dy] = facing;
  return [box(x, y, 0.43, 0.42, 0.42, 0.04, M.wood), box(x, y, 0, 0.36, 0.36, 0.43, M.darkWood),
    box(x - dx * 0.19, y - dy * 0.19, 0.47, dx ? 0.04 : 0.42, dy ? 0.04 : 0.42, 0.45, M.wood)];
};
const bed = (x, head, length, width, dir) => { // headboard against the wall at y = head, bed runs dir (+1 / -1) along y
  const at = (k) => head + dir * k;
  return [
    box(x, at(length / 2), 0, width, length, 0.3, M.wood),
    box(x, at(length / 2), 0.3, width - 0.04, length - 0.04, 0.22, M.bed),
    box(x, at(length * 0.72), 0.52, width, length * 0.5, 0.03, M.throw),
    ...(width > 1.6 ? [x - width / 4, x + width / 4] : [x]).map((px) => box(px, at(0.25), 0.52, width > 1.6 ? 0.7 : 0.9, 0.35, 0.12, M.pillow)),
    box(x, at(0.03), 0, width + 0.1, 0.06, 1.1, M.darkWood),
  ];
};
const nightstand = (x, y) => [box(x, y, 0, 0.4, 0.4, 0.5, M.wood), box(x, y, 0.5, 0.12, 0.12, 0.3, M.white)];
const plant = (x, y) => [box(x, y, 0, 0.3, 0.3, 0.35, M.pot), box(x, y, 0.35, 0.45, 0.45, 0.7, M.plant)];
const bathroom = (x0, x1, y0, y1) => [
  box(x0 + 0.2, y0 + 0.55, 0, 0.4, 0.38, 0.4, M.white), box(x0 + 0.08, y0 + 0.55, 0.4, 0.16, 0.38, 0.35, M.white), // toilet and tank
  box(x0 + 0.25, y1 - 0.6, 0.8, 0.45, 0.55, 0.12, M.white), box(x0 + 0.25, y1 - 0.6, 0, 0.3, 0.3, 0.8, M.counter), // basin
  box(x1 - 0.5, y1 - 0.5, 0, 0.9, 0.9, 0.05, M.white), box(x1 - 0.95, y1 - 0.5, 0, 0.02, 0.9, 1.9, M.glass), // shower
];
const outdoorSet = (x, y) => [...table(x, y, 0.6, 0.6, 0.6), ...chair(x - 0.55, y, [1, 0]), ...chair(x + 0.55, y, [-1, 0]), ...plant(x + 1.1, y)];

// Doors from blender/build_house.py, as the clear zone a person needs in front of each one
// (0.8 m deep, both sides, because the swing side is not in the model): [x0, x1, y0, y1] in plan metres.
export const DOOR_ZONES = {
  house_floor1: {
    'main door': [5.5, 7.9, 1.2, 2.8], 'side entry': [2.2, 3.8, 5.07, 5.97], kitchen: [2.2, 3.8, 6.15, 7.05],
    laundry: [2.0, 2.9, 7.2, 8.8], 'bathroom 1': [4.25, 5.05, 6.4, 8.0],
  },
  house_floor2: {
    'bedroom 3': [2.2, 3.8, 4.0, 4.9], 'bedroom 2': [2.2, 3.8, 5.07, 5.97], master: [4.4, 6.0, 5.07, 5.97],
    balcony: [5.9, 7.5, 1.2, 2.8], 'bathroom 2': [4.25, 5.05, 6.4, 8.0],
  },
};

// what goes in each room, keyed by the room name in layers.js
const FURNITURE = {
  'ห้องรับแขก': () => [ // x 5.2-8.2, y 2-5; open to the stair on the west, so a 0.8 m walkway is kept there
    box(6.45, 3.9, 0, 0.85, 1.8, 0.42, M.fabric), box(6.1, 3.9, 0.42, 0.2, 1.8, 0.4, M.cushion), // sofa facing the TV
    box(6.45, 2.92, 0, 0.85, 0.15, 0.6, M.fabric), box(6.45, 4.83, 0, 0.85, 0.15, 0.6, M.fabric),
    box(7.0, 3.9, 0, 1.8, 2.0, 0.01, M.rug), ...table(7.2, 3.9, 0.6, 1.1, 0.42),
    box(7.88, 3.9, 0, 0.4, 1.6, 0.5, M.darkWood), box(7.88, 3.9, 0.95, 0.06, 1.2, 0.68, M.screen),
  ],
  'ห้องอาหาร': () => [ // x 5.2-8.2, y 5-8
    ...table(6.7, 6.5, 0.9, 1.6),
    ...[5.95, 6.5, 7.05].flatMap((y) => [...chair(6.1, y, [1, 0]), ...chair(7.3, y, [-1, 0])]),
    box(7.88, 7.45, 0, 0.4, 0.9, 0.85, M.darkWood),
  ],
  'ห้องครัว': () => [ // x 0-3, y 6-8; doors on the east wall and at the back right stay clear
    box(1.0, 7.55, 0, 1.8, 0.6, 0.85, M.counter), box(1.0, 7.55, 0.85, 1.8, 0.62, 0.04, M.top),
    box(0.95, 7.55, 0.89, 0.6, 0.45, 0.02, M.metal), box(0.45, 6.85, 0, 0.7, 0.7, 1.75, M.metal), // sink under the window, fridge
  ],
  'ห้องน้ำ 1': () => bathroom(3.1, 5.1, 7.3, 9.0),
  'ห้องน้ำ 2': () => bathroom(3.1, 5.1, 7.3, 9.0),
  'ลานซักล้าง': () => [ // x 0-3, y 8-9.6
    box(0.5, 9.2, 0, 0.6, 0.6, 0.85, M.white), box(0.5, 9.2, 0.85, 0.5, 0.5, 0.02, M.screen),
    box(1.4, 9.25, 0, 0.6, 0.5, 0.8, M.counter), box(1.4, 9.25, 0.8, 0.6, 0.5, 0.05, M.metal),
  ],
  'เฉลียง': () => outdoorSet(6.4, 0.55), // front edge, so the walk from the step to the door stays open
  'ระเบียง': () => outdoorSet(6.4, 0.55),
  'ห้องนอนใหญ่': () => [ // x 5.2-8.2, y 2-8; door on the west wall at y 5.1-6, balcony door at the front
    ...bed(6.85, 7.92, 1.9, 1.8, -1), ...nightstand(5.73, 7.7), ...nightstand(7.91, 7.7),
    box(6.85, 6.6, 0, 2.4, 2.6, 0.01, M.rug),
    box(5.62, 3.85, 0, 0.6, 2.0, 2.1, M.wood), box(5.62, 3.85, 2.1, 0.64, 2.04, 0.05, M.darkWood), // wardrobe on the west wall
    box(7.88, 3.5, 0, 0.45, 1.0, 0.75, M.wood), ...chair(7.4, 3.5, [1, 0]), // desk under the east window
  ],
  'ห้องนอน 2': () => [ // x 0-3, y 5-8; door on the east wall at y 5.1-6
    ...bed(0.9, 5.08, 2.0, 1.5, 1), ...nightstand(1.9, 5.3),
    box(2.6, 7.0, 0, 0.6, 1.6, 2.1, M.wood), box(2.6, 7.0, 2.1, 0.64, 1.64, 0.05, M.darkWood),
  ],
  'ห้องนอน 3': () => [ // x 0-3, y 2-5; door on the east wall at y 4-4.9
    ...bed(0.9, 4.92, 1.9, 1.5, -1), ...nightstand(1.85, 4.7),
    box(1.4, 2.35, 0, 1.0, 0.5, 0.75, M.wood), ...chair(1.4, 2.8, [0, -1]), // desk under the front window
    box(2.6, 2.85, 0, 0.55, 1.2, 2.1, M.wood), box(2.6, 2.85, 2.1, 0.59, 1.24, 0.05, M.darkWood),
  ],
};

/** One group per floor layer, so the furniture shows and hides with its floor. */
export function buildInterior(rooms) {
  const groups = {};
  const geometry = new THREE.BoxGeometry(1, 1, 1); // one shared unit box, scaled per piece
  for (const room of rooms) {
    const pieces = FURNITURE[room.name]?.();
    if (!pieces) continue;
    const group = (groups[room.layer] ??= Object.assign(new THREE.Group(), { name: `interior-${room.layer}` }));
    const level = room.at[2];
    for (const { x, y, z, w, d, h, m } of pieces) {
      const mesh = new THREE.Mesh(geometry, m);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, level + z + h / 2 + 0.004, -y); // lifted off the floor so cut pieces show their base in the plan views
      mesh.receiveShadow = true; // no casting: the rooms are inside, the sun hardly reaches them
      group.add(mesh);
    }
  }
  return groups;
}

export const FURNISHED = Object.keys(FURNITURE); // for the self-check in tools/
