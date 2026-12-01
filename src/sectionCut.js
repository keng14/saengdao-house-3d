// Section view: clip everything on one side of a plane and fill the cut faces (stencil technique).
// Needs closed solids (the Blender scripts check this) and a renderer created with { stencil: true }.
import * as THREE from 'three';

const FILL = 0x4d5b63;

/** Plane in glTF axes for a section from layers.js, keeping the side the drawing looks at. */
export function cutPlane({ axis, keep }, at) {
  // plan x = glTF x; plan y = glTF -z
  const normal = axis === 'x' ? new THREE.Vector3(keep, 0, 0) : new THREE.Vector3(0, 0, -keep);
  return new THREE.Plane(normal, -keep * at);
}

export function createSectionCut(scene, renderer) {
  // count how often a view ray is inside a solid at the cut: back faces +1, front faces -1
  const counter = (side, op) => new THREE.MeshBasicMaterial({
    side, colorWrite: false, depthWrite: false, depthTest: false,
    stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: op,
  });
  const counters = [
    counter(THREE.BackSide, THREE.IncrementWrapStencilOp),
    counter(THREE.FrontSide, THREE.DecrementWrapStencilOp),
  ];
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({
    color: FILL, side: THREE.DoubleSide,
    stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilRef: 0,
  }));
  cap.renderOrder = 2; // after the counters (1)
  cap.visible = false;
  scene.add(cap);
  const helpers = [];

  function addHelpers(object) {
    const found = [];
    object.traverse((o) => { if (o.isMesh && !o.userData.isHelper && !o.userData.counted) found.push(o); });
    for (const mesh of found) {
      mesh.userData.counted = true;
      for (const material of counters) {
        const helper = new THREE.Mesh(mesh.geometry, material);
        helper.userData.isHelper = true;
        helper.renderOrder = 1;
        mesh.add(helper); // follows the layer's visibility
        helpers.push(helper);
      }
    }
  }

  return {
    /** section = null switches the cut off; `fill` lists the layers whose cut faces get filled. */
    show(section, at, fill) {
      if (section) fill.forEach(addHelpers);
      const filled = Boolean(section && fill.length);
      for (const helper of helpers) helper.visible = filled;
      cap.visible = filled;
      if (!section) {
        renderer.clippingPlanes = [];
        return;
      }
      const plane = cutPlane(section, at);
      renderer.clippingPlanes = [plane];
      // just inside the kept side, so the cap itself is not clipped
      plane.projectPoint(new THREE.Vector3(), cap.position).addScaledVector(plane.normal, 0.002);
      cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), plane.normal);
    },
  };
}
