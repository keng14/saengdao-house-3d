// npm test: every layer the app lists must exist as a mesh in its GLB, and presets must name real layers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONCRETE, MODELS, REBAR_FILE } from '../src/layers.js';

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
  for (const preset of model.presets) {
    for (const id of preset.show) assert.ok(ids.includes(id), `preset ${preset.label}: unknown layer ${id}`);
  }
}
hasLayers(REBAR_FILE, MODELS.structure.layers.flatMap((l) => l.rebar ?? []));
assert.ok(gltf(MODELS.structure.file).materials.some((m) => CONCRETE.test(m.name)), 'no concrete material to fade');
console.log('models OK');
