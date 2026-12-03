// A low-poly sedan and the painted bay in the carport, built in code so no extra model file is needed.
// Carport in model coordinates (metres, glTF axes): centre x 1.5, slab top y 0.12, bay centre z -2.2.
import * as THREE from 'three';

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, flatShading: true, ...extra });
export const CAR_ICON = '<svg class="car-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l1.6-4.6A2 2 0 0 1 7.5 7h9a2 2 0 0 1 1.9 1.4L20 13v4.5a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1V17H7v1.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V13Zm2.6-1h10.8l-1.1-3.2H7.7L6.6 12ZM7.5 14.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm9 0a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Z" fill="currentColor"/></svg>';
const CAR_X = 1.5;
const CAR_Z = -2.2;
const SLAB = 0.12;

export function buildCar() {
  const car = new THREE.Group();
  car.name = 'car';
  car.position.set(CAR_X, SLAB, CAR_Z);

  const body = mat(0x3d6e8f);
  const glass = mat(0x1f2a36, { roughness: 0.2, metalness: 0.3 });
  const tyre = mat(0x1c1c1e, { roughness: 0.9 });
  const rim = mat(0xb8c0c8, { metalness: 0.6, roughness: 0.35 });
  const add = (geometry, material, x, y, z) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    car.add(m);
    return m;
  };

  add(new THREE.BoxGeometry(1.7, 0.55, 4.0), body, 0, 0.575, 0); // lower body, 0.3 m clearance
  add(new THREE.BoxGeometry(1.5, 0.5, 2.1), glass, 0, 1.1, -0.2); // cabin with glass
  add(new THREE.BoxGeometry(1.52, 0.06, 1.9), body, 0, 1.36, -0.2); // roof strip above the glass
  for (const [x, z] of [[-0.85, -1.25], [0.85, -1.25], [-0.85, 1.25], [0.85, 1.25]]) {
    const wheel = add(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 8), tyre, x, 0.32, z);
    wheel.rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 6), rim, x, 0.32, z).rotation.z = Math.PI / 2;
  }
  return car;
}

// painted bay lines on the slab, 2.5 m wide, 5 m long; the car sits between them
export function buildBay() {
  const lines = new THREE.Group();
  lines.name = 'car-bay';
  const paint = new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.8, flatShading: true });
  for (const x of [CAR_X - 1.25, CAR_X + 1.25]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.01, 5), paint);
    line.position.set(x, SLAB + 0.005, CAR_Z);
    line.receiveShadow = true;
    lines.add(line);
  }
  return lines;
}
