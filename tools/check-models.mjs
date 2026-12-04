// npm test: every layer the app lists must exist as a mesh in its GLB, and presets must name real layers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { CONCRETE, MODELS, NIGHT_LAMPS, PLANS, REBAR_FILE, SECTIONS, crosses } from '../src/layers.js';
import { ROOF_MATERIAL, roofUV } from '../src/roofTiles.js';
import { cutPlane } from '../src/sectionCut.js';
import { line, sum, toCsv } from '../src/boqMath.js';
import { DOOR_ZONES, FURNISHED, buildInterior } from '../src/interior.js';

// furniture: every furnished room exists, and every piece stays inside its room's plan span
for (const name of FURNISHED) assert.ok(MODELS.house.rooms.some((r) => r.name === name), `interior: no room ${name}`);
for (const [layer, group] of Object.entries(buildInterior(MODELS.house.rooms))) {
  for (const mesh of group.children) {
    const x = mesh.position.x, y = -mesh.position.z, w = mesh.scale.x / 2, d = mesh.scale.z / 2;
    const room = MODELS.house.rooms.find((r) => r.layer === layer && r.span[0] <= x && x <= r.span[1] && r.span[2] <= y && y <= r.span[3]);
    assert.ok(room && x - w >= room.span[0] + 0.08 && x + w <= room.span[1] - 0.08 && y - d >= room.span[2] + 0.08 && y + d <= room.span[3] - 0.08,
      `interior: piece at ${x.toFixed(2)}, ${y.toFixed(2)} on ${layer} pokes into a wall (keep 8 cm clear of the room edge)`);
    if (mesh.scale.y < 0.02) continue; // rugs may run under a door
    for (const [door, [x0, x1, y0, y1]] of Object.entries(DOOR_ZONES[layer])) {
      assert.ok(x + w <= x0 + 0.01 || x - w >= x1 - 0.01 || y + d <= y0 + 0.01 || y - d >= y1 - 0.01,
        `interior: piece at ${x.toFixed(2)}, ${y.toFixed(2)} on ${layer} blocks the ${door} door`);
    }
  }
}

function gltf(file) {
  const data = readFileSync(new URL(`../public/models/${file}`, import.meta.url));
  assert.equal(data.toString('ascii', 0, 4), 'glTF', `${file} is not a GLB`);
  return JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
}

function hasLayers(file, ids) {
  const names = new Set(gltf(file).nodes.filter((n) => n.mesh !== undefined).map((n) => n.name));
  for (const id of ids) assert.ok(names.has(id), `${file}: missing layer ${id}`);
  assert.equal(names.size, ids.length, `${file}: has layers the app does not list`);
}

for (const model of Object.values(MODELS)) {
  const ids = model.layers.map((l) => l.id);
  hasLayers(model.file, ids);
  const grouped = model.layers.filter((l) => l.group).length;
  assert.ok(grouped === 0 || grouped === ids.length, `${model.file}: group all layers or none`);
  for (const room of model.rooms ?? []) {
    assert.ok(ids.includes(room.layer) && room.at.length === 3, `room ${room.name}: bad layer or position`);
  }
  for (const preset of model.presets) {
    for (const id of preset.show) assert.ok(ids.includes(id), `preset ${preset.label}: unknown layer ${id}`);
  }
}
hasLayers(REBAR_FILE, MODELS.structure.layers.flatMap((l) => l.rebar ?? []));
assert.ok(gltf(MODELS.structure.file).materials.some((m) => CONCRETE.test(m.name)), 'no concrete material to fade');

// roof texture: the material must exist, and UVs must follow the slope
assert.ok(gltf(MODELS.house.file).materials.some((m) => m.name === ROOF_MATERIAL), 'no roof tile material');
const pitch = (35 * Math.PI) / 180;
const normal = new Vector3(0, Math.cos(pitch), Math.sin(pitch)); // front slope
const onSlope = (x, run) => roofUV(new Vector3(x, 6.06 + run * Math.tan(pitch), 1 - run), normal);
assert.deepEqual(onSlope(0, 0).map(Math.abs), [0, 0]);
assert.ok(Math.abs(onSlope(0.6, 0)[0] - 1) < 1e-9, 'two 0.30 m tiles along the eave = one repeat');
assert.ok(Math.abs(onSlope(0, 0.64 * Math.cos(pitch))[1] - 1) < 1e-9, 'two 0.32 m courses up the slope = one repeat');

// plans: each shows its floor, and the floor is one of the house layers
const houseLayers = new Set(MODELS.house.layers.map((l) => l.id));
assert.equal(PLANS.length, 2);
for (const plan of PLANS) {
  assert.ok(houseLayers.has(plan.floor) && plan.show.includes(plan.floor), `plan ${plan.label}: bad floor`);
  assert.ok(plan.show.every((id) => houseLayers.has(id)), `plan ${plan.label}: unknown layer`);
}

// night lamps: every name must be a room, so a renamed room cannot silently lose its lamp
const roomNames = new Set(MODELS.house.rooms.map((r) => r.name));
for (const name of NIGHT_LAMPS) assert.ok(roomNames.has(name), `night lamp for unknown room ${name}`);

// sections: the default cuts name the same rooms as drawings A-A and B-B, and keep the right side
const cutRooms = (s) => MODELS.house.rooms.filter((r) => crosses(r.span, s, s.at)).map((r) => r.name).sort();
assert.deepEqual(cutRooms(SECTIONS.A),
  ['ห้องครัว', 'ห้องนอน 2', 'ห้องนอนใหญ่', 'ห้องอาหาร', 'โถง', 'โถงชั้น 2'].sort());
assert.deepEqual(cutRooms(SECTIONS.B), ['ห้องน้ำ 1', 'ห้องน้ำ 2', 'บันได', 'โถง', 'โถงชั้น 2'].sort());
const keeps = (s, x, y) => cutPlane(s, s.at).distanceToPoint(new Vector3(x, 1, -y)) > 0;
assert.ok(keeps(SECTIONS.A, 4, 1) && !keeps(SECTIONS.A, 4, 8), 'A-A keeps the front');
assert.ok(keeps(SECTIONS.B, 7, 4) && !keeps(SECTIONS.B, 1, 4), 'B-B keeps the grid 4 side');

// BOQ: quantities that follow directly from the drawings, and the page arithmetic
const boq = JSON.parse(readFileSync(new URL('../public/boq.json', import.meta.url), 'utf8'));
const qty = Object.fromEntries(boq.map((i) => [i.id, i.qty]));
assert.equal(Object.keys(qty).length, boq.length, 'duplicate BOQ id');
assert.ok(boq.every((i) => i.qty > 0 && i.name && i.unit && i.group), 'incomplete BOQ row');
assert.ok(boq.every((i) => i.material > 0 && i.labour > 0 && i.priceNote), 'BOQ row without price');
assert.equal(qty.pile, 14);
assert.equal(qty['footing-concrete'], 0.896); // 14 x 0.4^3
assert.equal(qty['column-concrete'], 2.846); // 14 x 0.04 x 3.65 + 12 x 0.0225 x 2.969
assert.deepEqual(['D1', 'D2', 'D3', 'D4', 'W1', 'W2', 'W3', 'W4', 'W5'].map((c) => qty[`open-${c}`]),
  [1, 1, 6, 2, 3, 8, 4, 1, 1]);
assert.ok(qty['roof-tile'] > 105 && qty['roof-tile'] < 112, 'roof area'); // about 89 m2 on plan at 35 degrees
const row = { id: 'x', group: 'g', name: 'a "b"', unit: 'u', qty: 10, basis: '' };
assert.deepEqual(line(row, { waste: '10', material: '5', labour: '2' }), { quantity: 11, amount: 77 });
assert.equal(line(row, { waste: '', material: '-3', labour: 'abc' }).amount, 0);
assert.equal(sum([row], { x: { material: '2' } }), 20);
assert.equal(line({ ...row, material: 3, labour: 4 }, undefined).amount, 70); // untouched price uses the estimate
assert.equal(line({ ...row, material: 3 }, { material: '' }).amount, 0); // cleared price counts as 0, not the estimate
assert.ok(toCsv([row], {}).startsWith('﻿') && toCsv([row], {}).includes('"a ""b"""'));

console.log('models OK');
