import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { CONCRETE, ELEVATIONS, MODELS, NIGHT_LAMPS, PLANS, REBAR_FILE, SECTIONS, crosses } from './layers.js';
import { applyRoofTiles, setTileType } from './roofTiles.js';
import { CAR_ICON, buildBay, buildCar } from './car.js';
import { buildInterior } from './interior.js';
import { createSectionCut } from './sectionCut.js';
import { apply, getLang, setLang, tr } from './i18n.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const panel = $('panel');
const phone = matchMedia('(max-width: 820px)')  // phones and tablets in portrait: bottom sheet;

// ---------------------------------------------------------------- scene
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true }); // stencil: section fill
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; // soft shadows from the sun onto the house and ground
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; // keeps brick and roof colours closer to the model

view.append(renderer.domElement);
const labelRenderer = new CSS2DRenderer(); // room names as HTML over the canvas
labelRenderer.domElement.className = 'labels';
view.append(labelRenderer.domElement);

const scene = new THREE.Scene();
// soft image-based fill so faces turned away from the sun keep their shape instead of going flat grey
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const hemi = new THREE.HemisphereLight(0xeaf2ff, 0x5d6650, 0.6); // cool sky, grass-tinted bounce
scene.add(hemi);
const suns = [];
const SUN = [2.8, 0.5];
for (const [x, y, z, power, color] of [[-7, 10, 6, SUN[0], 0xfff1dc], [8, 5, -4, SUN[1], 0xd8e4ff]]) {
  const sun = new THREE.DirectionalLight(color, power); // warm key sun, cool fill from the opposite side
  sun.position.set(x, y, z);
  sun.castShadow = x < 0; // one shadow-casting sun is enough and keeps the phone GPU budget
  if (sun.castShadow) {
    const s = sun.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.left = -10; s.camera.right = 10; s.camera.top = 10; s.camera.bottom = -10; // tight around the house = sharper shadow edges
    s.camera.near = 0.5; s.camera.far = 60;
    s.bias = -0.0003; s.normalBias = 0.025; s.radius = 2;
  }
  suns.push(sun);
  scene.add(sun);
}
const interior = buildInterior(MODELS.house.rooms); // { house_floor1: Group, house_floor2: Group }
scene.add(...Object.values(interior));
const car = buildCar();
const bay = buildBay();
scene.add(car, bay);
// night (dark theme): warm lamps in the rooms that are lit and glowing windows; off in day
const lamps = MODELS.house.rooms.filter((r) => NIGHT_LAMPS.includes(r.name)).map((r) => {
  const lamp = new THREE.PointLight(0xffc98a, 0, 10, 1.5);
  lamp.position.set(r.at[0], r.at[2] + 2.2, -r.at[1]);
  scene.add(lamp);
  return lamp;
});
let night = false;
function applyNight() {
  hemi.intensity = night ? 0.3 : 0.6;
  scene.environmentIntensity = night ? 0.08 : 0.35;
  suns.forEach((sun, i) => { sun.intensity = night ? 0.1 : SUN[i]; });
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

// state is declared early because the room labels read it when they are first drawn
const state = {
  model: 'house',
  rebar: false,
  names: true,
  dims: false,
  furniture: true,
  lowGfx: false,
  preset: { house: 0, structure: 0 }, // null once the user changes a checkbox
  shown: Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, new Set(m.presets[0].show)])),
  openGroups: new Set(),
  drawing: null, // { elevation: index } or { section: 'A' | 'B', at }; null = free 3D view
  section3d: true, // sections open as a 3D cutaway; false = flat drawing
};
let explodeT = 0; // 0 = floors in place, 1 = fully exploded
// how far each layer rises when exploded (metres): house by floor, structure by its panel group
const lift = (layer) => ({ house_floor2: 2, house_roof: 4 })[layer.id] ?? ({ 'ชั้น 1': 1, 'ชั้น 2': 2.2, 'หลังคา': 3.4 })[layer.group] ?? 0;
// explodeAt(lift) = how far a tier has risen, 0..1 (a little over 1 while it bounces)
let explodeAt = () => 0;
const explodeOffset = (up) => up * explodeAt(up);
const roomSize = ({ span: [x0, x1, y0, y1] }) => `${(x1 - x0).toFixed(1)} × ${(y1 - y0).toFixed(1)} ${tr('ม.')}`;
const roomText = (room) => [tr(room.name), room.cars && tr(`${room.cars} คัน`), state.dims && roomSize(room)]
  .filter(Boolean).join(' · ');
const paintRoom = (room) => { // name text, plus the car symbol where the room parks cars
  const el = room.label.element;
  el.textContent = roomText(room);
  if (room.cars) el.insertAdjacentHTML('afterbegin', CAR_ICON);
};
const rooms = MODELS.house.rooms.map((room) => {
  const el = document.createElement('div');
  el.className = 'room';
  const label = new CSS2DObject(el);
  const [x, y, level] = room.at;
  label.position.set(x, level + 1, -y); // Blender z-up to glTF y-up, 1 m above the floor
  label.visible = false;
  scene.add(label);
  const item = { ...room, label };
  paintRoom(item);
  return item;
});

// colour choices: null keeps the colour from the model. Roof tiles are lit brighter in code (x1.35), so they get the same boost.
const ROOF_COLORS = [['สีเดิม', null], ['เทาเข้ม', '#4a4f55'], ['น้ำตาลดิน', '#6b4a32'], ['เขียวเข้ม', '#3f5a4a']];
const WALL_COLORS = [['สีเดิม', null], ['ขาว', '#f1efe8'], ['เทาอ่อน', '#c9c9c4'], ['เขียวเซจ', '#b9c4a8']];
const TRIM_COLORS = [['สีเดิม', null], ['ขาว', '#f7f5ef'], ['เทาอ่อน', '#bdbdb8'], ['น้ำตาลดิน', '#6b4a32']];
const paints = {}; // material name -> [{ material, original }]
function collectPaints() {
  const found = (root, name) => {
    const list = [];
    root?.traverse((o) => { for (const m of [o.material].flat()) if (m?.name === name) list.push(m); });
    return list;
  };
  // the model shares one wall material across both floors; give floor 2 its own so they can differ
  meshes.house_floor2?.traverse((o) => {
    if (o.material?.name === 'Wall cream') o.material = o.material.clone();
  });
  paints.roof = [...found(meshes.house_roof, 'Roof tile'), ...found(meshes.house_roof, 'Roof ridge')];
  paints.wall1 = found(meshes.house_floor1, 'Wall cream');
  paints.wall2 = found(meshes.house_floor2, 'Wall cream');
  paints.trim = ['house_roof', 'house_floor1', 'house_floor2'].flatMap((id) => found(meshes[id], 'Trim white'));
  for (const kind of Object.keys(paints)) {
    paints[kind] = [...new Set(paints[kind])].map((material) => ({ material, original: material.color.clone() }));
  }
}
function paint(kind, hex) {
  for (const { material, original } of paints[kind]) {
    if (!hex) { material.color.copy(original); continue; }
    material.color.set(hex);
    if (material.name === 'Roof ridge') material.color.multiplyScalar(0.6);
    if (material.map) material.color.multiplyScalar(1.35); // see applyRoofTiles
  }
  render();
}
function swatches(id, choices, kind) {
  const box = $(id);
  for (const [name, hex] of choices) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.ta = 'aria-label,title';
    b.setAttribute('aria-label', name);
    b.title = name;
    b.setAttribute('aria-pressed', String(!hex));
    // the original swatch shows the colour the model really has
    b.style.setProperty('--c', hex ?? `#${paints[kind]?.[0]?.original.getHexString() ?? 'c0b090'}`);
    b.addEventListener('click', () => {
      for (const other of box.children) other.setAttribute('aria-pressed', String(other === b));
      paint(kind, hex);
    });
    box.append(b);
  }
}

const TILE_TYPES = [['ลอนคู่ (เดิม)', 'wave'], ['เรียบ', 'flat'], ['เกล็ดปลา', 'scale']];
function tileChips() {
  const box = $('tile-types');
  for (const [name, type] of TILE_TYPES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.t = '';
    b.textContent = name;
    b.setAttribute('aria-pressed', String(type === 'wave'));
    b.addEventListener('click', () => {
      for (const other of box.children) other.setAttribute('aria-pressed', String(other === b));
      setTileType(type);
      render();
    });
    box.append(b);
  }
}

// dimension lines around the whole house: width along the front, length down the right, height at the left corner
const dims = new THREE.Group();
scene.add(dims);
const dimLabels = []; // { obj, el, key, value } in metres
let dimsBuilt = false;
const paintDims = () => {
  for (const { el, key, value } of dimLabels) el.textContent = `${tr(key)} ${value.toFixed(2)} ${tr('ม.')}`;
};
function buildDims() {
  const box = new THREE.Box3();
  for (const layer of MODELS.house.layers) if (!layer.noFit) box.expandByObject(meshes[layer.id]);
  const { min, max } = box;
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const gy = min.y, zf = max.z + 1.2, xr = max.x + 1.2, xl = min.x - 1.2; // ground line, offsets from the walls
  const segments = [
    [v(min.x, gy, zf), v(max.x, gy, zf)],
    [v(min.x, gy, max.z + 0.1), v(min.x, gy, zf + 0.2)], [v(max.x, gy, max.z + 0.1), v(max.x, gy, zf + 0.2)],
    [v(min.x - 0.2, gy, zf - 0.2), v(min.x + 0.2, gy, zf + 0.2)], [v(max.x - 0.2, gy, zf - 0.2), v(max.x + 0.2, gy, zf + 0.2)],
    [v(xr, gy, min.z), v(xr, gy, max.z)],
    [v(max.x + 0.1, gy, min.z), v(xr + 0.2, gy, min.z)], [v(max.x + 0.1, gy, max.z), v(xr + 0.2, gy, max.z)],
    [v(xr - 0.2, gy, min.z - 0.2), v(xr + 0.2, gy, min.z + 0.2)], [v(xr - 0.2, gy, max.z - 0.2), v(xr + 0.2, gy, max.z + 0.2)],
    [v(xl, gy, max.z), v(xl, max.y, max.z)],
    [v(min.x - 0.1, gy, max.z), v(xl - 0.2, gy, max.z)], [v(min.x - 0.1, max.y, max.z), v(xl - 0.2, max.y, max.z)],
    [v(xl - 0.2, gy, max.z), v(xl + 0.2, gy, max.z)], [v(xl - 0.2, max.y, max.z), v(xl + 0.2, max.y, max.z)],
  ];
  const lines = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(segments.flat()),
    new THREE.LineBasicMaterial({ color: 0xd9480f, depthTest: false, transparent: true }),
  );
  lines.renderOrder = 999; // drawn over the walls
  dims.add(lines);
  const text = [
    ['กว้าง', max.x - min.x, (max.x + min.x) / 2, gy + 0.3, zf + 0.4],
    ['ยาว', max.z - min.z, xr + 0.4, gy + 0.3, (max.z + min.z) / 2],
    ['สูง', max.y - min.y, xl - 0.4, (max.y + min.y) / 2, max.z],
  ];
  for (const [key, value, x, y, z] of text) {
    const el = document.createElement('div');
    el.className = 'room';
    const obj = new CSS2DObject(el);
    obj.position.set(x, y, z);
    dims.add(obj);
    dimLabels.push({ obj, el, key, value });
  }
  paintDims();
  dimsBuilt = true;
}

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
const isFlat = () => Boolean(state.drawing && !(state.drawing.section && state.section3d));
const meshes = {}; // layer id -> Object3D, filled as files load
const files = {}; // file -> promise
const loader = new GLTFLoader();

function load(file, ids) {
  files[file] ??= loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}`).then((gltf) => {
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      if (o.material.name === 'Grass') o.material.color.set(0x5f7d43); // calmer lawn so the house stays the focus
    });
    for (const id of ids) {
      const object = gltf.scene.getObjectByName(id);
      if (!object) throw new Error(`${file}: layer ${id} is missing`);
      object.visible = false;
      meshes[id] = object;
    }
    scene.add(gltf.scene);
    if (ids.includes('house_roof')) {
      applyRoofTiles(meshes.house_roof, renderer);
      collectPaints();
      if (!$('roof-colors').children.length) { tileChips(); swatches('roof-colors', ROOF_COLORS, 'roof'); swatches('wall1-colors', WALL_COLORS, 'wall1'); swatches('wall2-colors', WALL_COLORS, 'wall2'); swatches('trim-colors', TRIM_COLORS, 'trim'); apply(); }
    }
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
  car.visible = bay.visible = state.model === 'house' && state.shown.house.has('house_site');
  for (const [layer, group] of Object.entries(interior)) group.visible = state.furniture && state.model === 'house' && state.shown.house.has(layer);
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
    label.position.set(x, at[2] + 1 + explodeOffset(lift({ id: layer })), -y); // rides with its floor when exploded
    // CSS2DRenderer hides only on exactly `false`
    label.visible = Boolean(state.names && state.model === 'house' && has(layer) && meshes[layer] && named);
  }
  if (state.dims && state.model === 'house' && !dimsBuilt && meshes.house_roof && meshes.house_floor1) buildDims();
  const showDims = Boolean(state.dims && state.model === 'house' && dimsBuilt && !explodeT); // lines would float off an exploded house
  dims.visible = showDims;
  for (const { obj } of dimLabels) obj.visible = showDims; // CSS2D labels ignore their group's visibility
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
  setExplode(0); // cuts and plans need every floor in its real place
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
  $('dims-box').hidden = key !== 'house';
  $('color-box').hidden = key !== 'house';
  $('dims').checked = state.dims;
  $('lowgfx').checked = state.lowGfx;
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

// folding sections: all open on desktop; on phones only the first stays open so the sheet is short
const folds = [...document.querySelectorAll('details.fold')];
const foldForScreen = () => folds.forEach((d, i) => { d.open = !phone.matches || i === 0; });
foldForScreen();
phone.addEventListener('change', foldForScreen);

// save the 3D view as a PNG (share sheet on phones that have one, download elsewhere)
$('shot').addEventListener('click', async () => {
  render(); // the canvas is cleared after it is presented, so draw and copy in the same step
  const { width, height } = renderer.domElement;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d');
  context.fillStyle = night ? '#141a1f' : '#eef2f3';
  context.fillRect(0, 0, width, height);
  context.drawImage(renderer.domElement, 0, 0);
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) return showStatus(tr('บันทึกภาพไม่สำเร็จ'));
  const file = new File([blob], 'saengdao-house.png', { type: 'image/png' });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
  } catch (error) {
    if (error.name !== 'AbortError') showStatus(tr('บันทึกภาพไม่สำเร็จ')); // AbortError = the user closed the share sheet
  }
});

// install as an app (Chrome and Android offer it; iPhone uses the hint under the button) and keep working offline
let installEvent;
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installEvent = event;
  $('install').hidden = false;
});
$('install').addEventListener('click', async () => {
  await installEvent?.prompt();
  installEvent = null;
  $('install').hidden = true;
});
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then((reg) => {
    // the first visit loaded everything before the worker took over, so hand it the list to store
    const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin));
    reg.active?.postMessage({ cache: urls });
  }).catch(() => {}); // blocked (private window, embedded preview): the app just works online only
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
$('furniture').addEventListener('change', (event) => {
  state.furniture = event.target.checked;
  applyVisibility();
});
$('dims').addEventListener('change', (event) => {
  state.dims = event.target.checked;
  for (const room of rooms) paintRoom(room); // room sizes join the names
  applyVisibility();
});
// ---------------------------------------------------------------- animations: construction sequence and exploded floors
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (t) => 1 - (1 - t) ** 3;
function tween(ms, step, curve = ease) { // step(0..1) each frame; resolves when done
  if (reduceMotion.matches) { step(1); return Promise.resolve(); }
  return new Promise((done) => {
    const start = performance.now();
    const frame = (now) => {
      const t = Math.min(1, (now - start) / ms);
      step(curve(t));
      render();
      if (t < 1) requestAnimationFrame(frame); else done();
    };
    requestAnimationFrame(frame);
  });
}
const wait = (ms) => new Promise((done) => setTimeout(done, reduceMotion.matches ? ms * 3 : ms)); // no motion: hold each step longer
const baseY = (object) => (object.userData.baseY ??= object.position.y);

// tiers for the exploded view: a label with the level, and dashed guides back to where each tier sits.
// level = metres above ground (finished floor levels from the drawings); null = bottom of the tier's own parts.
const TIERS = {
  house: [
    { name: 'ชั้น 1', ids: ['house_floor1'], level: 0.5 },
    { name: 'ชั้น 2', ids: ['house_floor2'], level: 3.75 },
    { name: 'หลังคา', ids: ['house_roof'], level: null },
  ],
  structure: [
    { name: 'ฐานราก', ids: ['s_footings'], level: null },
    { name: 'ชั้น 1', ids: ['s_beams1', 's_slabs1', 's_columns1', 's_stair'], level: 0.5 },
    { name: 'ชั้น 2', ids: ['s_beams2', 's_slabs2', 's_columns2'], level: 3.75 },
    { name: 'หลังคา', ids: ['s_roof', 's_purlins', 's_eaves'], level: null },
  ],
};
const guides = new THREE.LineSegments(new THREE.BufferGeometry(),
  new THREE.LineDashedMaterial({ color: 0x5b6470, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.85 }));
guides.renderOrder = 998;
scene.add(guides);
const tierInfo = {}; // model -> [{ name, ids, level, lift, box, label }], measured once the model has loaded
function tiersFor(key) {
  return (tierInfo[key] ??= TIERS[key].flatMap(({ name, ids, level }) => {
    const layer = MODELS[key].layers.find((l) => l.id === ids[0]);
    const box = new THREE.Box3();
    for (const id of ids) if (meshes[id]) box.expandByObject(meshes[id]);
    if (box.isEmpty()) return [];
    const up = lift(layer);
    box.translate(new THREE.Vector3(0, -up * explodeAt(up), 0)); // measure the tier where it rests
    const el = document.createElement('div');
    el.className = 'room tier';
    const label = new CSS2DObject(el);
    label.visible = false;
    scene.add(label);
    const tier = { name, ids, level: level ?? box.min.y, lift: up, box, label };
    paintTier(tier);
    return [tier];
  }));
}
const paintTier = ({ name, level, label }) => {
  label.element.textContent = `${tr(name)} ${level < 0 ? '−' : '+'}${Math.abs(level).toFixed(2)} ${tr('ม.')}`;
};

function placeExplode() {
  const off = explodeOffset;
  for (const model of Object.values(MODELS)) {
    for (const layer of model.layers) {
      for (const id of [layer.id, layer.rebar]) if (meshes[id]) meshes[id].position.y = baseY(meshes[id]) + off(lift(layer));
    }
  }
  for (const [layer, group] of Object.entries(interior)) group.position.y = off(lift({ id: layer }));

  const points = [];
  for (const [key, list] of Object.entries(tierInfo)) {
    for (const tier of list) {
      const { box, label } = tier;
      const rise = off(tier.lift);
      label.visible = explodeT > 0 && key === state.model && tier.ids.some((id) => state.shown[key].has(id));
      label.position.set(box.min.x - 0.4, tier.level + rise, box.max.z + 0.4); // front-left corner
      if (!label.visible || rise < 0.05) continue;
      for (const [x, z] of [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.max.z]]) {
        points.push(new THREE.Vector3(x, box.min.y, z), new THREE.Vector3(x, box.min.y + rise, z));
      }
    }
  }
  guides.geometry.dispose();
  guides.geometry = new THREE.BufferGeometry().setFromPoints(points);
  guides.computeLineDistances();
  guides.visible = points.length > 0;
  applyVisibility();
}
function setExplode(t) {
  explodeAt = () => t;
  explodeT = t;
  $('explode').textContent = tr(t ? 'รวมชั้น' : 'แยกชั้น');
  $('explode').setAttribute('aria-pressed', String(t > 0));
  placeExplode();
}

const STAGGER = 0.2; // s between tiers
const RISE = 0.8; // s for one tier
const backOut = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2; // ends with a small overshoot and settle
let savedView = null; // camera before exploding, restored when the floors combine
$('explode').addEventListener('click', async () => {
  closeDrawing();
  setOrbit(false);
  const from = explodeT ? 1 : 0, to = 1 - from;
  tiersFor(state.model);
  // exploding: top tier leaves first; combining: the lowest lands first and the roof last
  const order = [...new Set(MODELS[state.model].layers.map(lift))].filter((l) => l > 0).sort((a, b) => (to ? b - a : a - b));
  const total = RISE + STAGGER * Math.max(0, order.length - 1);

  // where the camera should end: pulled back so the whole exploded model fits
  const start = { pos: camera.position.clone(), target: controls.target.clone() };
  let end = savedView;
  if (to) {
    savedView = start;
    explodeAt = () => 1;
    placeExplode();
    fit(start.pos.clone().sub(start.target).toArray()); // same angle: looking down more would hide the gaps
    camera.position.lerp(controls.target, -0.08); // a little extra room around the labels
    end = { pos: camera.position.clone(), target: controls.target.clone() };
    explodeAt = () => from;
  } else savedView = null;
  end ??= start;
  camera.position.copy(start.pos);
  controls.target.copy(start.target);

  explodeT = 1; // labels and guides stay on until the floors have fully landed
  $('explode').disabled = true;
  await tween(total * 1000, (k) => {
    const now = k * total;
    explodeAt = (up) => {
      const i = order.indexOf(up);
      const x = i < 0 ? 1 : Math.min(1, Math.max(0, (now - i * STAGGER) / RISE));
      return from + (to - from) * backOut(x);
    };
    const c = ease(k);
    camera.position.lerpVectors(start.pos, end.pos, c);
    controls.target.lerpVectors(start.target, end.target, c);
    controls.update();
    placeExplode();
  }, (t) => t);
  setExplode(to);
  $('explode').disabled = false;
});

// construction order: structure first, then the finished house floor by floor. [model, layer ids, caption]
const BUILD_STEPS = [
  ['structure', ['s_piles'], 'เสาเข็ม (ย่อเหลือ 5 ม.)'], ['structure', ['s_footings'], 'ฐานราก'],
  ['structure', ['s_beams1'], 'คานชั้น 1'], ['structure', ['s_slabs1'], 'พื้นชั้น 1'], ['structure', ['s_columns1'], 'เสาชั้น 1'],
  ['structure', ['s_beams2'], 'คานชั้น 2'], ['structure', ['s_slabs2'], 'พื้นชั้น 2'], ['structure', ['s_stair'], 'บันไดไม้'],
  ['structure', ['s_columns2'], 'เสาชั้น 2'], ['structure', ['s_roof', 's_eaves'], 'โครงเหล็กหลังคา'], ['structure', ['s_purlins'], 'แปเหล็ก'],
  ['house', ['house_site', 'house_floor1'], 'ผนัง ประตู หน้าต่าง ชั้น 1'], ['house', ['house_floor2'], 'ผนัง ประตู หน้าต่าง ชั้น 2'],
  ['house', ['house_roof'], 'มุงกระเบื้องหลังคา'],
];
let building = null; // the run in progress, so a second press stops it
const busyParts = () => [$('tabs'), $('presets'), ...document.querySelectorAll('details.fold:not(#anim-fold)'), $('explode')];
async function playConstruction() {
  const run = (building = {});
  const live = () => building === run;
  busyParts().forEach((el) => { el.inert = true; });
  $('build').textContent = tr('หยุด');
  $('build').setAttribute('aria-pressed', 'true');
  setOrbit(false);
  closeDrawing();
  setExplode(0);
  // frame the finished house once, so the camera stays still while it is built
  state.model = 'house';
  state.shown.house = new Set(MODELS.house.presets[0].show);
  await refresh(MODELS.house.presets[0].view);
  for (const key of Object.keys(MODELS)) state.shown[key] = new Set();
  for (const [i, [model, ids, caption]] of BUILD_STEPS.entries()) {
    if (!live()) break;
    if (state.model !== model) { state.model = model; await refresh(); }
    showStatus(`${tr('ขั้นที่')} ${i + 1}/${BUILD_STEPS.length} · ${tr(caption)}`);
    for (const id of ids) state.shown[model].add(id);
    applyVisibility();
    const parts = ids.map((id) => meshes[id]).filter(Boolean);
    await tween(700, (k) => parts.forEach((o) => { o.position.y = baseY(o) + 2 * (1 - k); })); // drop into place
    await wait(450);
  }
  for (const o of Object.values(meshes)) o.position.y = baseY(o); // a stopped run may leave a part mid-drop
  const finished = live();
  state.model = 'house';
  state.preset.house = 0;
  state.shown.house = new Set(MODELS.house.presets[0].show);
  building = null;
  busyParts().forEach((el) => { el.inert = false; });
  $('build').textContent = tr('เล่นลำดับการก่อสร้าง');
  $('build').setAttribute('aria-pressed', 'false');
  await refresh();
  if (finished) showStatus(tr('ก่อสร้างเสร็จ'));
}
$('build').addEventListener('click', () => { if (building) building = null; else playConstruction(); });

// low graphics: no shadows, one pixel per CSS pixel, no blur on the panels
function setLowGfx(on, remember = true) {
  state.lowGfx = on;
  document.documentElement.classList.toggle('low', on);
  renderer.shadowMap.enabled = !on;
  renderer.setPixelRatio(on ? 1 : Math.min(devicePixelRatio, 2));
  resize();
  $('lowgfx').checked = on;
  if (remember) try { localStorage.setItem('lowgfx', on ? '1' : '0'); } catch {} // private window: just not remembered
}
$('lowgfx').addEventListener('change', (event) => setLowGfx(event.target.checked));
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
  for (const room of rooms) paintRoom(room);
  paintDims();
  for (const list of Object.values(tierInfo)) list.forEach(paintTier);
  $('explode').textContent = tr(explodeT ? 'รวมชั้น' : 'แยกชั้น'); // the generic translation pass only knows the starting label
  $('build').textContent = tr(building ? 'หยุด' : 'เล่นลำดับการก่อสร้าง');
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
let savedGfx = null;
try { savedGfx = localStorage.getItem('lowgfx'); } catch {}
// first visit: guess from the CPU (4 cores or fewer = low-end); not saved, so the user's own choice still wins later
setLowGfx(savedGfx === null ? (navigator.hardwareConcurrency ?? 8) <= 4 : savedGfx === '1', savedGfx !== null);
setPanel(!phone.matches); // phones start with the sheet folded so the model is visible
$('lang').firstElementChild.textContent = getLang() === 'th' ? 'EN' : 'ไทย';
let welcomed = false;
try { welcomed = sessionStorage.getItem('welcomed') === '1'; } catch {}
if (!welcomed) showWelcome(1);
refresh(currentDirection());
