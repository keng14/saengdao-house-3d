import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CONCRETE, MODELS, REBAR_FILE } from './layers.js';

const $ = (id) => document.getElementById(id);
const view = $('view');

// ---------------------------------------------------------------- scene
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
view.append(renderer.domElement);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x6b6f66, 1.8));
for (const [x, y, z, power] of [[6, 10, 8, 1.8], [-8, 5, -4, 0.6]]) {
  const sun = new THREE.DirectionalLight(0xffffff, power);
  sun.position.set(x, y, z);
  scene.add(sun);
}
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 500);
const controls = new OrbitControls(camera, renderer.domElement);
const render = () => renderer.render(scene, camera); // draw only when something changes
controls.addEventListener('change', render);

new ResizeObserver(() => {
  const { clientWidth: w, clientHeight: h } = view;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  render();
}).observe(view);

// ---------------------------------------------------------------- state and loading
const state = {
  model: 'house',
  rebar: false,
  preset: { house: 0, structure: 0 }, // null once the user changes a checkbox
  shown: Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, new Set(m.presets[0].show)])),
};
const meshes = {}; // layer id -> Object3D, filled as files load
const files = {}; // file -> promise
const loader = new GLTFLoader();

function load(file, ids) {
  files[file] ??= loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}`).then((gltf) => {
    for (const id of ids) {
      const object = gltf.scene.getObjectByName(id);
      if (!object) throw new Error(`${file}: layer ${id} is missing`);
      object.visible = false;
      meshes[id] = object;
    }
    scene.add(gltf.scene);
  }).catch((error) => {
    delete files[file]; // allow a retry
    throw error;
  });
  return files[file];
}

function needed() {
  const model = MODELS[state.model];
  const list = [load(model.file, model.layers.map((l) => l.id))];
  if (state.model === 'structure' && state.rebar) {
    list.push(load(REBAR_FILE, model.layers.flatMap((l) => l.rebar ?? [])));
  }
  return list;
}

// ---------------------------------------------------------------- visibility and camera
function applyVisibility() {
  for (const [key, model] of Object.entries(MODELS)) {
    for (const layer of model.layers) {
      const on = key === state.model && state.shown[key].has(layer.id);
      if (meshes[layer.id]) meshes[layer.id].visible = on;
      if (meshes[layer.rebar]) meshes[layer.rebar].visible = on && state.rebar;
    }
  }
  for (const layer of MODELS.structure.layers) {
    meshes[layer.id]?.traverse(({ material }) => {
      if (!material || !CONCRETE.test(material.name)) return;
      if (material.transparent !== state.rebar) material.needsUpdate = true;
      material.transparent = state.rebar;
      material.opacity = state.rebar ? 0.12 : 1;
      material.depthWrite = !state.rebar;
    });
  }
  render();
}

function fit(direction) {
  const box = new THREE.Box3();
  for (const layer of MODELS[state.model].layers) {
    if (!layer.noFit && meshes[layer.id]?.visible) box.expandByObject(meshes[layer.id]);
  }
  if (box.isEmpty()) return;
  const { center, radius } = box.getBoundingSphere(new THREE.Sphere());
  const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
  const narrowest = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect));
  const distance = radius / Math.sin(narrowest);
  camera.position.copy(new THREE.Vector3(...direction).normalize().multiplyScalar(distance).add(center));
  controls.target.copy(center);
  controls.update();
  render();
}

const currentDirection = () => MODELS[state.model].presets[state.preset[state.model] ?? 0].view;

let request = 0;
async function refresh(direction) {
  const mine = ++request;
  buildPanel();
  applyVisibility();
  $('status').textContent = 'กำลังโหลดโมเดล…';
  try {
    await Promise.all(needed());
  } catch (error) {
    console.error(error);
    if (mine === request) $('status').textContent = 'โหลดโมเดลไม่สำเร็จ กดปุ่มเลือกโมเดลอีกครั้งเพื่อลองใหม่';
    return;
  }
  if (mine !== request) return; // a newer choice is already loading
  $('status').textContent = '';
  applyVisibility();
  if (direction) fit(direction);
}

// ---------------------------------------------------------------- panel
function button(label, pressed, onClick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  el.setAttribute('aria-pressed', pressed);
  el.addEventListener('click', onClick);
  return el;
}

function buildPanel() {
  const key = state.model;
  const model = MODELS[key];
  const focused = document.activeElement?.dataset.key; // keep keyboard focus across the rebuild

  const tabs = Object.entries(MODELS).map(([k, m]) => button(m.label, k === key, () => {
    state.model = k;
    refresh(currentDirection());
  }));
  const presets = model.presets.map((p, i) => button(p.label, state.preset[key] === i, () => {
    state.preset[key] = i;
    state.shown[key] = new Set(p.show);
    refresh(p.view);
  }));
  const checks = model.layers.map((layer) => {
    const label = document.createElement('label');
    label.className = 'check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = state.shown[key].has(layer.id);
    input.addEventListener('change', () => {
      state.shown[key][input.checked ? 'add' : 'delete'](layer.id);
      state.preset[key] = null;
      refresh(); // keep the camera where the user put it
    });
    label.append(input, layer.label);
    return label;
  });

  for (const [id, items] of [['tabs', tabs], ['presets', presets], ['layers', checks]]) {
    items.forEach((item, i) => { (item.querySelector('input') ?? item).dataset.key = `${id}${i}`; });
    $(id).replaceChildren(...items);
  }
  $('rebar-box').hidden = key !== 'structure';
  $('legend').hidden = !state.rebar;
  $('rebar').checked = state.rebar;
  if (focused) document.querySelector(`[data-key="${focused}"]`)?.focus();
}

$('rebar').addEventListener('change', (event) => {
  state.rebar = event.target.checked;
  refresh();
});
$('reset').addEventListener('click', () => fit(currentDirection()));
$('top').addEventListener('click', () => fit([0, 1, 0.001]));

refresh(currentDirection());
