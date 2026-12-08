import * as THREE from 'three';
import { buildWheel, materials } from './car-body.js?v=2';

// The Objaverse copy of United Project's F10 has a single wheel and uncolored materials.
const SOURCE_ID = '6c4022a7eadc46de823a3b4f77a23226';
const TIRE = 'vehicle_generic_tyrewallblack';
const PAINT = 'vehicle_generic_smallspecmap__PAINT_1';
const WINDOWS = 'vehicle_generic_glasswindows2';

const finishes = {
  bottom: [0x1c1f24, 0.2, 0.76],
  feroci_interior: [0x21252b, 0.1, 0.72],
  leather: [0x2c3034, 0, 0.77],
  m6_engine: [0x424954, 0.42, 0.55],
  vehicle_generic_detail2: [0x343a42, 0.65, 0.28],
  F10_lights: [0x9ba9bb, 0.35, 0.2],
  vehiclelights128: [0x505b68, 0.3, 0.25],
  plates: [0x8d949d, 0.15, 0.45],
};
const trim = [0x252a31, 0.15, 0.54];
const originalWheel = new Set([TIRE, 'disk', 'wheel']);

export function restoreBmwF10(gltf, shape, color) {
  const source = gltf.asset?.extras?.source;
  if (typeof source !== 'string' || !source.endsWith(SOURCE_ID)) return false;

  const meshes = [];
  gltf.scene.traverse(mesh => { if (mesh.isMesh) meshes.push(mesh); });
  const tire = meshes.find(mesh => mesh.material.name === TIRE);
  if (!tire) return false;

  // The source mesh uses local X for track, Y for length, and Z for height.
  // Its parent maps local Y to scene -Z before the viewer rotates and scales it.
  tire.geometry.computeBoundingBox();
  const bounds = tire.geometry.boundingBox;
  const front = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const sourceLength = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3()).z;
  const rear = front.y - shape.WB * sourceLength / shape.L;

  const palette = materials(color);
  const paint = new THREE.MeshPhysicalMaterial({
    name: 'F10 body paint', color, side: THREE.DoubleSide,
    metalness: 0.57, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.14,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    name: 'F10 window glass', color: 0x111c2c, side: THREE.DoubleSide,
    metalness: 0.15, roughness: 0.17, clearcoat: 0.85,
  });
  const tail = new THREE.MeshPhysicalMaterial({
    name: 'F10 tail light lenses', color: 0x840b1d, side: THREE.DoubleSide,
    metalness: 0.18, roughness: 0.2, clearcoat: 0.9, emissive: 0x3e020a, emissiveIntensity: 0.25,
  });
  for (const mesh of meshes) {
    const name = mesh.material.name;
    if (originalWheel.has(name)) mesh.visible = false;
    else if (name === PAINT) mesh.material = paint;
    else if (name === WINDOWS) mesh.material = glass;
    else if (name === 'light_glass') mesh.material = tail;
    else {
      const [tint, metalness, roughness] = finishes[name] || trim;
      mesh.material.color.setHex(tint);
      mesh.material.metalness = metalness;
      mesh.material.roughness = roughness;
    }
  }

  for (const [axle, position] of [['front', front.y], ['rear', rear]]) {
    for (const side of [-1, 1]) {
      const wheel = buildWheel(size.y / 2, size.x, palette, 5);
      wheel.name = `F10 ${axle} wheel (${side < 0 ? 'left' : 'right'})`;
      wheel.rotation.z = -side * Math.PI / 2;
      wheel.position.set(side * Math.abs(front.x), position, front.z);
      tire.parent.add(wheel);
    }
  }
  return true;
}
