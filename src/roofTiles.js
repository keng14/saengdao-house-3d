// Wavy concrete roof tiles drawn in code (colour + normal map) onto the existing roof planes.
import * as THREE from 'three';

export const ROOF_MATERIAL = 'Roof tile'; // material name written by blender/build_house.py
const TILE_W = 0.3; // metres across one tile
const COURSE = 0.32; // metres of each tile left uncovered, up the slope
const EAVE_Y = 6.06; // top of the tiles at the eave, so a course starts exactly there
const SIZE = 256; // texture pixels; it covers 2 tiles x 2 courses

/** UV in texture repeats for a point on a sloping face: u runs along the eave, v up the slope. */
export function roofUV(point, normal) {
  const along = new THREE.Vector3(0, 1, 0).cross(normal).normalize();
  const upSlope = (point.y - EAVE_Y) / Math.hypot(normal.x, normal.z); // courses meet level at hips and valleys
  return [point.dot(along) / (2 * TILE_W), upSlope / (2 * COURSE)];
}

// surface height in metres at u, v measured in tiles / courses
function height(u, v) {
  const x = u - Math.floor(u);
  const y = v - Math.floor(v); // 0 = lower edge of a tile
  const roll = x < 0.65 ? Math.sin((Math.PI * x) / 0.65) * 0.035 : -Math.sin((Math.PI * (x - 0.65)) / 0.35) * 0.006;
  const lap = (1 - y) * 0.022 * Math.min(1, y / 0.05); // thick lower edge sitting on the course below
  return roll + lap;
}

function texture(pixel, renderer, colorSpace) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d');
  const image = context.createImageData(SIZE, SIZE);
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      // canvas row 0 is the top of the texture (v = 2 courses)
      const rgb = pixel(((col + 0.5) / SIZE) * 2, (1 - (row + 0.5) / SIZE) * 2);
      image.data.set([...rgb, 255], (row * SIZE + col) * 4);
    }
  }
  context.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = renderer.capabilities.getMaxAnisotropy(); // keeps courses sharp at grazing angles
  map.colorSpace = colorSpace;
  return map;
}

// light and dark only: it multiplies the roof colour from the model
function shade(u, v) {
  const x = u - Math.floor(u);
  const y = v - Math.floor(v);
  const tone = [1, 0.93, 0.96, 0.9][(Math.floor(u) % 2) + 2 * (Math.floor(v) % 2)]; // tiles differ slightly
  const joint = x < 0.025 || x > 0.975 ? 0.62 : 1;
  const trough = x > 0.65 ? 0.86 : 1;
  const shadow = y > 0.9 ? 1 - (y - 0.9) * 5 : 1; // cast by the course above
  const lip = y < 0.05 ? 1.08 : 1;
  const value = Math.min(255, 245 * tone * joint * trough * shadow * lip);
  return [value, value, value];
}

function bump(u, v) {
  const e = 1 / SIZE;
  const du = (height(u + e, v) - height(u - e, v)) / (2 * e * TILE_W);
  const dv = (height(u, v + e) - height(u, v - e)) / (2 * e * COURSE);
  const n = new THREE.Vector3(-du, -dv, 1).normalize();
  return [n.x, n.y, n.z].map((c) => Math.round((c * 0.5 + 0.5) * 255));
}

/** Retexture the upward faces of every roof-tile mesh under `object`; soffits and edges stay plain. */
export function applyRoofTiles(object, renderer) {
  let tiled;
  object.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material.name !== ROOF_MATERIAL) return;
    const plain = mesh.material;
    tiled ??= Object.assign(plain.clone(), {
      map: texture(shade, renderer, THREE.SRGBColorSpace),
      normalMap: texture(bump, renderer, THREE.NoColorSpace),
      color: plain.color.clone().multiplyScalar(1.35), // the dark joints and shadows would otherwise dim the roof
    });
    const { geometry } = mesh;
    const { position, normal } = geometry.attributes;
    const uv = new Float32Array(position.count * 2);
    const point = new THREE.Vector3();
    const facing = new THREE.Vector3();
    const up = [];
    const rest = [];
    mesh.updateWorldMatrix(true, false);
    // flat shading: vertices are shared only between faces with the same normal
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      facing.fromBufferAttribute(normal, i).transformDirection(mesh.matrixWorld);
      if (facing.y > 0.3 && facing.y < 0.999) uv.set(roofUV(point, facing), i * 2);
    }
    const index = geometry.index.array;
    for (let i = 0; i < index.length; i += 3) {
      facing.fromBufferAttribute(normal, index[i]).transformDirection(mesh.matrixWorld);
      (facing.y > 0.3 && facing.y < 0.999 ? up : rest).push(index[i], index[i + 1], index[i + 2]);
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex([...up, ...rest]);
    geometry.clearGroups();
    geometry.addGroup(0, up.length, 0);
    geometry.addGroup(up.length, rest.length, 1);
    mesh.material = [tiled, plain];
  });
}
