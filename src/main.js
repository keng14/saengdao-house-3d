import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { CONCRETE, ELEVATIONS, MODELS, NIGHT_LAMPS, PLANS, REBAR_FILE, SECTIONS, crosses } from './layers.js';
import { applyRoofTiles } from './roofTiles.js';
import { createSectionCut } from './sectionCut.js';
import { apply, getLang, setLang, tr } from './i18n.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const panel = $('panel');
const phone = matchMedia('(max-width: 820px)')  // phones and tablets in portrait: bottom sheet;

// ---------------------------------------------------------------- scene
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true }); // stencil: section fill
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
view.append(renderer.domElement);
const labelRenderer = new CSS2DRenderer(); // room names as HTML over the canvas
labelRenderer.domElement.className = 'labels';
view.append(labelRenderer.domElement);

const scene = new THREE.Scene();
const hemi = new THREE.HemisphereLight(0xffffff, 0x6b6f66, 1.8);
scene.add(hemi);
const suns = [];
for (const [x, y, z, power] of [[6, 10, 8, 1.8], [-8, 5, -4, 0.6]]) {
  const sun = new THREE.DirectionalLight(0xffffff, power);
  sun.position.set(x, y, z);
  suns.push(sun);
  scene.add(sun);
}
// night (dark theme): warm lamps in the rooms that are lit and glowing windows; off in day
const lamps = MODELS.house.rooms.filter((r) => NIGHT_LAMPS.includes(r.name)).map((r) => {
  const lamp = new THREE.PointLight(0xffc98a, 0, 10, 1.5);
  lamp.position.set(r.at[0], r.at[2] + 2.2, -r.at[1]);
  scene.add(lamp);
  return lamp;
});
let night = false;
function applyNight() {
  hemi.intensity = night ? 0.4 : 1.8;
  suns.forEach((sun, i) => { sun.intensity = night ? 0.1 : [1.8, 0.6][i]; });
  for (const lamp of lamps) lamp.intensity = night ? 7 : 0;
  for (const mesh of Object.values(meshes)) {
    mesh.traverse((o) => {
      if (o.material?.name !== 'Glass') return;
      o.material.emissive.set(night ? 0xffb35c : 0x000000);
      o.material.emissiveIntensity = night ? 0.7 : 0;
    });
  }
  render();
}
const perspective = new THREE.PerspectiveCamera(40, 1, 0.05, 500);
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 500); // elevations and sections, true to scale
let camera = perspective;
let flatHalfHeight = 10; // metres from the middle to the top edge of the flat view
const sectionCut = createSectionCut(scene, renderer);
const planCutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0); // keeps everything below the height
const planCut = (height) => { planCutPlane.constant = height; return planCutPlane; };
const controls = new OrbitControls(camera, renderer.domElement);
const render = () => { // draw only when something changes
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
};
controls.addEventListener('change', render);

// orbit camera: circles the building (one turn in 30 s) until switched off; dragging still works
controls.autoRotateSpeed = 2;
let lastFrame;
function setOrbit(on) {
  controls.autoRotate = on;
  lastFrame = undefined;
  renderer.setAnimationLoop(on ? (time) => {
    controls.update((time - (lastFrame ?? time)) / 1000);
    lastFrame = time;
  } : null);
  const label = tr(on ? 'หยุดหมุนรอบอาคาร' : 'หมุนรอบอาคาร');
  Object.assign($('orbit'), { ariaPressed: String(on), ariaLabel: label, title: label });
}

const rooms = MODELS.house.rooms.map((room) => {
  const el = document.createElement('div');
  el.className = 'room';
  el.textContent = tr(room.name);
  const label = new CSS2DObject(el);
  const [x, y, level] = room.at;
  label.position.set(x, level + 1, -y); // Blender z-up to glTF y-up, 1 m above the floor
  label.visible = false;
  scene.add(label);
  return { ...room, label };
});

// canvas hidden by controls: left of the panel on desktop; toolbar and bottom sheet on phones
function covered() {
  if (phone.matches) {
    const toolbar = $('toolbar');
    return { left: 0, top: toolbar.offsetTop + toolbar.offsetHeight, bottom: panel.offsetHeight };
  }
  const open = !panel.classList.contains('closed');
  return { left: open ? panel.offsetLeft + panel.offsetWidth : 0, top: 0, bottom: 0 };
}

// keep the model centred in the uncovered area
function resize() {
  const { clientWidth: w, clientHeight: h } = view;
  const { left, top, bottom } = covered();
  renderer.setSize(w, h, false);
  labelRenderer.setSize(w, h);
  perspective.aspect = w / h;
  Object.assign(flat, {
    left: -flatHalfHeight * (w / h), right: flatHalfHeight * (w / h), top: flatHalfHeight, bottom: -flatHalfHeight,
  });
  for (const each of [perspective, flat]) {
    each.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h); // also updates the projection
  }
  render();
}
const observer = new ResizeObserver(resize);
observer.observe(view);
observer.observe(panel);

// ---------------------------------------------------------------- state and loading
const state = {
  model: 'house',
  rebar: false,
  names: true,
  preset: { house: 0, structure: 0 }, // null once the user changes a checkbox
  shown: Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, new Set(m.presets[0].show)])),
  openGroups: new Set(),
  drawing: null, // { elevation: index } or { section: 'A' | 'B', at }; null = free 3D view
  section3d: true, // sections open as a 3D cutaway; false = flat drawing
};
const isFlat = () => Boolean(state.drawing && !(state.drawing.section && state.section3d));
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
    if (ids.includes('house_roof')) applyRoofTiles(meshes.house_roof, renderer);
    applyNight();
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
  const section = SECTIONS[state.drawing?.section];
  const layers = MODELS[state.model].layers.flatMap((l) => [meshes[l.id], meshes[l.rebar]]).filter(Boolean);
  // with rebar on, a solid fill would hide the bars
  sectionCut.show(section ?? null, state.drawing?.at, state.rebar && state.model === 'structure' ? [] : layers);
  if (state.drawing?.plan !== undefined) renderer.clippingPlanes = [planCut(PLANS[state.drawing.plan].cut)];
  // 3D: a room is named when nothing above hides it; outside areas are also named on the closed house.
  // section: the rooms the cut passes through. elevation: none.
  const has = (id) => state.shown.house.has(id);
  for (const { at, span, layer, outside, label } of rooms) {
    const open = !has('house_roof') && (layer === 'house_floor2' || !has('house_floor2'));
    const closed = outside && has('house_roof') && has('house_floor2') && has('house_floor1');
    const plan = state.drawing?.plan;
    const named = section ? crosses(span, section, state.drawing.at)
      : plan !== undefined ? layer === PLANS[plan].floor : !state.drawing && (open || closed);
    const [x, y] = [section?.axis === 'x' ? state.drawing.at : at[0], section?.axis === 'y' ? state.drawing.at : at[1]];
    label.position.set(x, at[2] + 1, -y);
    // CSS2DRenderer hides only on exactly `false`
    label.visible = Boolean(state.names && state.model === 'house' && has(layer) && meshes[layer] && named);
  }
  render();
}

// flat camera for elevations and 2D sections, perspective otherwise
function useCamera() {
  camera = isFlat() ? flat : perspective;
  controls.object = camera;
  flat.up.set(...(state.drawing?.plan !== undefined ? [0, 0, -1] : [0, 1, 0])); // plans: grid A at the top
  controls.enableRotate = !isFlat(); // drawings stay square
  controls.mouseButtons.LEFT = isFlat() ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  controls.touches.ONE = isFlat() ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
}

function fitFlat(direction) {
  const box = visibleBox();
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const { clientWidth: w, clientHeight: h } = view;
  const { left, top, bottom } = covered();
  const fromAbove = direction[1] > 0.9; // a plan: depth runs up the screen
  const across = fromAbove ? size.x : direction[0] ? size.z : size.x;
  const forHeight = ((fromAbove ? size.z : size.y) / 2) * (h / (h - top - bottom));
  const forWidth = (across / 2) * (w / (w - left)) / (w / h);
  flatHalfHeight = Math.max(forHeight, forWidth) * 1.1;
  flat.zoom = 1;
  flat.position.copy(new THREE.Vector3(...direction).multiplyScalar(100).add(center));
  controls.target.copy(center);
  resize();
  controls.update();
  render();
}

function drawingDirection() {
  if (state.drawing.plan !== undefined) return [0, 1, 0.0001]; // seen from above
  const section = SECTIONS[state.drawing.section];
  if (!section) return ELEVATIONS[state.drawing.elevation].dir;
  return state.section3d ? section.dir3d : section.dir;
}

function openDrawing(drawing) {
  setOrbit(false);
  state.drawing = drawing;
  state.preset[state.model] = 0; // drawings start from the whole building
  state.shown[state.model] = new Set(drawing.plan !== undefined ? PLANS[drawing.plan].show : MODELS[state.model].presets[0].show);
  useCamera();
  refresh(drawingDirection());
}

function closeDrawing() {
  if (!state.drawing) return;
  state.drawing = null;
  useCamera();
}

function setSection3d(on) {
  setOrbit(false);
  state.section3d = on;
  useCamera();
  refresh(drawingDirection());
}

/** Back to the 3D camera, looking from `direction`. */
function view3d(direction) {
  closeDrawing();
  buildPanel();
  applyVisibility();
  fit(direction);
}

function visibleBox() {
  const box = new THREE.Box3();
  for (const layer of MODELS[state.model].layers) {
    if (!layer.noFit && meshes[layer.id]?.visible) box.expandByObject(meshes[layer.id]);
  }
  return box;
}

function fit(direction) {
  if (isFlat()) {
    fitFlat(direction);
    return;
  }
  const box = visibleBox();
  if (box.isEmpty()) return;
  const { center, radius } = box.getBoundingSphere(new THREE.Sphere());
  const { clientWidth: w, clientHeight: h } = view;
  const { left, top, bottom } = covered();
  const tan = Math.tan(THREE.MathUtils.degToRad(perspective.fov / 2));
  const narrowest = Math.atan(Math.min(tan * (h - top - bottom) / h, tan * perspective.aspect * (w - left) / w));
  const distance = radius / Math.sin(narrowest);
  camera.position.copy(new THREE.Vector3(...direction).normalize().multiplyScalar(distance).add(center));
  controls.target.copy(center);
  controls.update();
  render();
}

const currentDirection = () =>
  state.drawing ? drawingDirection() : MODELS[state.model].presets[state.preset[state.model] ?? 0].view;

function showStatus(text, busy = false) {
  $('status').textContent = text;
  $('status').classList.toggle('busy', busy);
}

let request = 0;
async function refresh(direction) {
  const mine = ++request;
  buildPanel();
  resize();
  applyVisibility();
  showStatus(tr('กำลังโหลดโมเดล…'), true);
  try {
    await Promise.all(needed());
  } catch (error) {
    console.error(error);
    if (mine === request) showStatus(tr('โหลดโมเดลไม่สำเร็จ กดปุ่มเลือกโมเดลอีกครั้งเพื่อลองใหม่'));
    return;
  }
  if (mine !== request) return; // a newer choice is already loading
  showStatus('');
  applyVisibility();
  if (direction) fit(direction);
}

// ---------------------------------------------------------------- panel
// `key` lets keyboard focus survive a rebuild
function element(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

function button(key, label, pressed, onClick) {
  const el = element('button', { type: 'button', onclick: onClick }, label);
  el.dataset.key = key;
  el.setAttribute('aria-pressed', pressed);
  return el;
}

function checkbox(key, checked, onChange) {
  const el = element('input', { type: 'checkbox', checked });
  el.dataset.key = key;
  el.addEventListener('change', () => onChange(el.checked));
  return el;
}

function setShown(layers, on) {
  for (const { id } of layers) state.shown[state.model][on ? 'add' : 'delete'](id);
  state.preset[state.model] = null;
  refresh(); // keep the camera where the user put it
}

const layerRow = (layer) => element('label', { className: 'check' },
  checkbox(layer.id, state.shown[state.model].has(layer.id), (on) => setShown([layer], on)), tr(layer.label));

function layerGroup(name, layers) {
  const on = layers.filter((l) => state.shown[state.model].has(l.id)).length;
  const all = checkbox(`all-${name}`, on === layers.length, (checked) => setShown(layers, checked));
  all.indeterminate = on > 0 && on < layers.length;
  all.setAttribute('aria-label', `${tr('แสดงทั้งกลุ่ม')} ${tr(name)}`);
  const open = state.openGroups.has(name);
  const toggle = element('button', {
    type: 'button',
    className: 'disclosure',
    onclick: () => {
      state.openGroups[open ? 'delete' : 'add'](name);
      buildPanel();
    },
  }, tr(name), element('small', {}, `${on}/${layers.length}`));
  toggle.dataset.key = `open-${name}`;
  toggle.setAttribute('aria-expanded', open);
  return element('div', { className: 'group' },
    element('div', { className: 'group-head' }, all, toggle),
    element('div', { className: 'group-body', hidden: !open }, ...layers.map(layerRow)));
}

function buildPanel() {
  const key = state.model;
  const model = MODELS[key];
  const focused = document.activeElement?.dataset.key;

  $('tabs').replaceChildren(...Object.entries(MODELS).map(([k, m]) => button(`tab-${k}`, tr(m.label), k === key, () => {
    state.model = k;
    refresh(currentDirection());
  })));
  $('presets').replaceChildren(...model.presets.map((p, i) => button(`preset-${i}`, tr(p.label), state.preset[key] === i, () => {
    closeDrawing();
    state.preset[key] = i;
    state.shown[key] = new Set(p.show);
    refresh(p.view);
  })));
  const { drawing } = state;
  $('plans').replaceChildren(...PLANS.map((p, i) => button(`plan-${i}`, tr(p.label), drawing?.plan === i, () => openDrawing({ plan: i }))));
  $('plans-box').hidden = key !== 'house';
  $('elevations').replaceChildren(...ELEVATIONS.map((e, i) =>
    button(`elevation-${i}`, tr(e.label), drawing?.elevation === i, () => openDrawing({ elevation: i }))));
  $('sections').replaceChildren(...Object.entries(SECTIONS).map(([id, s]) =>
    button(`section-${id}`, s.label, drawing?.section === id, () => openDrawing({ section: id, at: s.at }))));
  const section = SECTIONS[drawing?.section];
  $('cut-box').hidden = !section;
  $('section-mode').replaceChildren(...[['mode-3d', 'ตัด 3 มิติ', true], ['mode-2d', 'รูปตัด 2 มิติ', false]]
    .map(([id, label, on]) => button(id, tr(label), state.section3d === on, () => setSection3d(on))));
  if (section) {
    Object.assign($('cut'), { min: section.min, max: section.max, value: drawing.at });
    $('cut-value').textContent = `${drawing.at.toFixed(1)} ${tr('ม.')}`;
  }
  const groups = [...new Set(model.layers.map((l) => l.group))];
  $('layers').replaceChildren(...groups.flatMap((name) => {
    const layers = model.layers.filter((l) => l.group === name);
    return name ? layerGroup(name, layers) : layers.map(layerRow);
  }));

  $('names-box').hidden = key !== 'house';
  $('rebar-box').hidden = key !== 'structure';
  $('legend').hidden = !state.rebar;
  $('rebar').checked = state.rebar;
  if (focused) document.querySelector(`[data-key="${focused}"]`)?.focus();
}

function setPanel(open) {
  panel.classList.toggle('closed', !open);
  const label = tr(open ? 'ย่อแผงควบคุม' : 'ขยายแผงควบคุม');
  Object.assign($('collapse'), { ariaExpanded: String(open), ariaLabel: label, title: label });
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  night = theme === 'dark';
  applyNight();
  const label = tr(theme === 'dark' ? 'เปลี่ยนเป็นธีมสว่าง' : 'เปลี่ยนเป็นธีมมืด');
  Object.assign($('theme'), { ariaLabel: label, title: label });
}

$('rebar').addEventListener('change', (event) => {
  state.rebar = event.target.checked;
  refresh();
});
$('names').addEventListener('change', (event) => {
  state.names = event.target.checked;
  applyVisibility();
});
$('orbit').addEventListener('click', () => {
  const on = !controls.autoRotate;
  if (on && isFlat()) view3d(MODELS[state.model].presets[0].view); // a 3D cutaway keeps its cut while circling
  setOrbit(on);
});
$('cut').addEventListener('input', (event) => {
  state.drawing.at = Number(event.target.value);
  $('cut-value').textContent = `${state.drawing.at.toFixed(1)} ${tr('ม.')}`;
  applyVisibility(); // moves the cut; the camera stays
});
$('collapse').addEventListener('click', () => setPanel(panel.classList.contains('closed')));
$('reset').addEventListener('click', () => fit(currentDirection()));
$('top').addEventListener('click', () => view3d([0, 1, 0.001]));
$('theme').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(theme);
  try { localStorage.setItem('theme', theme); } catch {} // private window: just not remembered
});
$('about').addEventListener('click', () => $('cover').showModal());
phone.addEventListener('change', () => setPanel(!phone.matches));

// ---------------------------------------------------------------- language, welcome and how-to
// everything the language touches is rebuilt from the Thai source text through tr()
function relabel() {
  $('lang').firstElementChild.textContent = getLang() === 'th' ? 'EN' : 'ไทย'; // the language you would switch to
  for (const { label, name } of rooms) label.element.textContent = tr(name);
  setOrbit(controls.autoRotate);
  setPanel(!panel.classList.contains('closed'));
  setTheme(document.documentElement.dataset.theme);
  buildPanel();
  if (state.drawing?.section) $('cut-value').textContent = `${state.drawing.at.toFixed(1)} ${tr('ม.')}`;
  render();
}
function chooseLang(next) {
  setLang(next);
  relabel();
}
$('lang').addEventListener('click', () => chooseLang(getLang() === 'th' ? 'en' : 'th'));

const welcome = $('welcome');
function showWelcome(step) {
  $('step-lang').hidden = step !== 1;
  $('step-help').hidden = step !== 2;
  for (const b of welcome.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === getLang());
  welcome.showModal();
}
welcome.addEventListener('click', (event) => {
  const choice = event.target.closest('[data-lang]');
  if (!choice) return;
  chooseLang(choice.dataset.lang);
  showWelcome(2);
});
$('back').addEventListener('click', () => showWelcome(1));
$('howto').addEventListener('click', () => { $('cover').close(); showWelcome(2); });
welcome.addEventListener('close', () => {
  try { sessionStorage.setItem('welcomed', '1'); } catch {} // asked once per visit, not on every return from the BOQ page
});

apply();
setTheme(document.documentElement.dataset.theme);
setOrbit(false);
setPanel(!phone.matches); // phones start with the sheet folded so the model is visible
$('lang').firstElementChild.textContent = getLang() === 'th' ? 'EN' : 'ไทย';
let welcomed = false;
try { welcomed = sessionStorage.getItem('welcomed') === '1'; } catch {}
if (!welcomed) showWelcome(1);
refresh(currentDirection());
