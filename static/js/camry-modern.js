import * as THREE from 'three';
import { createFascia } from './vehicle-fascia.js';

const mirrored = (points, side) => points.map(([z, y]) => [side * z, y]);
const closed = points => [...points, points[0]];

function addGlass(car, shape, body, mats) {
  const surfaces = [
    [1, [[0.768, 1.015], [0.75, 1.09], [0.68, 1.219], [0.61, 1.332], [0.558, 1.382]]],
    [-1, [[0.719, 1.094], [0.70, 1.139], [0.644, 1.24], [0.593, 1.327], [0.550, 1.381]]],
  ];
  for (const [end, half] of surfaces) {
    const window = createFascia(car, shape, body, end, 2.5);
    const outline = [...mirrored(half, -1), ...half.slice().reverse()];
    window.patch(outline, mats.glass, 0.016, 21);
    window.trace(closed(outline), mats.trim, 0.004, 0.020);
    if (end === 1) {
      window.trace([[-0.52, 1.047], [-0.27, 1.066], [-0.13, 1.072], [0.12, 1.075]], mats.trim, 0.006, 0.025);
      window.trace([[0.034, 1.048], [0.25, 1.057], [0.49, 1.064], [0.638, 1.066]], mats.trim, 0.006, 0.025);
    }
    window.finish();
  }
}

function addDoors(car, shape, body, mats, hybrid) {
  const frontGlass = [[1.00, 1.01], [0.90, 1.068], [0.63, 1.226], [0.38, 1.331], [0.16, 1.372],
    [-0.162, 1.383], [-0.137, 1.002], [0.40, 0.989], [0.82, 0.986]];
  const rearGlass = [[-0.235, 1.379], [-0.57, 1.366], [-0.91, 1.329], [-1.181, 1.245],
    [-1.366, 1.153], [-1.37, 1.112], [-1.253, 1.05], [-0.96, 1.025], [-0.25, 1.005]];
  for (const side of [-1, 1]) {
    const panel = createFascia(car, shape, body, side, 0.53, true);
    panel.patch([[-0.247, 1.38], [-0.142, 1.382], [-0.116, 1.000], [-0.272, 1.004]], mats.trim, 0.011, 12);
    for (const outline of [frontGlass, rearGlass]) {
      panel.patch(outline, mats.glass, 0.008, 15);
      panel.trace(closed(outline), mats.trim, 0.005, 0.013);
    }
    panel.trace([[1.00, 0.999], [0.65, 0.979], [0.08, 0.990], [-0.61, 1.002],
      [-1.01, 1.021], [-1.29, 1.065]], mats.slat, 0.0026, 0.009);
    panel.trace([[-1.12, 1.32], [-1.06, 1.24], [-1.046, 1.165], [-1.043, 1.038]],
      mats.trim, 0.004, 0.016);
    panel.trace([[1.00, 1.012], [0.983, 0.903], [0.964, 0.68], [0.956, 0.468], [0.954, 0.288],
      [0.62, 0.278], [0.08, 0.278], [-0.445, 0.278], [-0.96, 0.289], [-1.223, 0.328],
      [-1.275, 0.479], [-1.432, 0.692], [-1.419, 0.854], [-1.401, 1.102]], mats.panelGap, 0.0017, 0.0028);
    panel.trace([[-0.204, 1.01], [-0.213, 0.833], [-0.205, 0.669], [-0.201, 0.488], [-0.214, 0.282]],
      mats.panelGap, 0.0018, 0.003);
    panel.trace([[0.919, 0.373], [0.415, 0.322], [-0.072, 0.305], [-0.64, 0.324], [-1.12, 0.354]],
      mats.paint, 0.010, 0.006);
    if (hybrid) panel.trace([[0.46, 0.853], [0.387, 0.855], [0.32, 0.856]], mats.slat, 0.0025, 0.013);
    panel.finish();
  }
}

function addBadge(panel, mats, at, size = 1) {
  for (const [width, height] of [[0.057, 0.033], [0.022, 0.031], [0.041, 0.014]]) {
    const logo = Array.from({length: 25}, (_, i) => {
      const angle = i / 24 * Math.PI * 2;
      return [size * width * Math.cos(angle), at + size * height * Math.sin(angle)];
    });
    panel.trace(logo, mats.slat, 0.0028, 0.019);
  }
}

function addHeadlights(front, mats, hybrid) {
  const housing = hybrid
    ? [[0.28, 0.692], [0.43, 0.708], [0.67, 0.744], [0.86, 0.805],
      [0.847, 0.767], [0.8, 0.725], [0.728, 0.706], [0.66, 0.696], [0.39, 0.661]]
    : [[0.33, 0.693], [0.47, 0.719], [0.67, 0.767], [0.852, 0.824],
      [0.844, 0.742], [0.756, 0.717], [0.631, 0.684], [0.45, 0.655], [0.35, 0.617]];
  for (const side of [-1, 1]) {
    front.patch(mirrored(housing, side), mats.lamp, 0.008);
    const runningLight = hybrid
      ? [[0.34, 0.676], [0.56, 0.697], [0.77, 0.75], [0.83, 0.779], [0.817, 0.751], [0.758, 0.722]]
      : [[0.377, 0.652], [0.489, 0.677], [0.64, 0.707], [0.746, 0.739], [0.803, 0.776]];
    front.trace(mirrored(runningLight, side), mats.led, hybrid ? 0.006 : 0.004, 0.018);
    for (const z of hybrid ? [0.58, 0.635, 0.69] : [0.54, 0.595, 0.65]) {
      const y = hybrid ? 0.708 + (z - 0.58) * 0.2 : 0.718 + (z - 0.54) * 0.24;
      const lens = [[z - 0.018, y - 0.01], [z + 0.015, y - 0.008], [z + 0.022, y + 0.012],
        [z + 0.009, y + 0.021], [z - 0.014, y + 0.017]];
      front.patch(mirrored(lens, side), mats.slat, 0.021);
      front.trace(mirrored([[z - 0.009, y - 0.002], [z + 0.013, y + 0.001]], side), mats.led, 0.0024, 0.026);
    }
  }
}

function addXv70Grille(front, mats) {
  const wings = [[-0.60, 0.749], [-0.45, 0.715], [-0.23, 0.690], [0, 0.687], [0.23, 0.69],
    [0.45, 0.715], [0.60, 0.749], [0.47, 0.671], [0.19, 0.624], [0.091, 0.579], [0, 0.567],
    [-0.091, 0.579], [-0.19, 0.624], [-0.47, 0.671]];
  front.patch(wings, mats.trim);
  front.trace(wings.slice(0, 7), mats.slat, 0.0035);
  const grille = [[-0.63, 0.572], [-0.42, 0.559], [-0.20, 0.522], [0, 0.505], [0.20, 0.522],
    [0.42, 0.559], [0.63, 0.572], [0.73, 0.482], [0.80, 0.337], [0.68, 0.26],
    [-0.68, 0.26], [-0.80, 0.337], [-0.73, 0.482]];
  front.patch(grille, mats.trim);
  front.trace(closed(grille), mats.darkMesh, 0.008);
  for (let i = 0; i < 7; i++) {
    const y = 0.284 + i * 0.033;
    const width = 0.66 + 0.077 * Math.sin(i / 6 * Math.PI) - 0.063 * i / 6;
    front.trace([[-width, y + 0.064], [-width * 0.72, y + 0.048], [-0.22, y + 0.007],
      [0, y], [0.22, y + 0.007], [width * 0.72, y + 0.048], [width, y + 0.064]],
    i % 2 ? mats.slat : mats.darkMesh, 0.0048, 0.014);
  }
  for (const side of [-1, 1]) {
    front.patch(mirrored([[0.57, 0.358], [0.685, 0.404], [0.726, 0.379], [0.643, 0.328]], side),
      mats.lamp, 0.019);
    front.trace(mirrored([[0.626, 0.351], [0.675, 0.371]], side), mats.slat, 0.013, 0.023);
  }
}

function addXv80Grille(front, mats) {
  const strip = [[-0.76, 0.745], [-0.51, 0.687], [-0.305, 0.66], [0, 0.655], [0.305, 0.66],
    [0.51, 0.687], [0.76, 0.745], [0.63, 0.678], [0.29, 0.616], [0, 0.61], [-0.29, 0.616], [-0.63, 0.678]];
  front.patch(strip, mats.lamp, 0.006);
  const grille = [[-0.49, 0.531], [0, 0.52], [0.49, 0.531], [0.595, 0.483], [0.654, 0.343],
    [0.61, 0.279], [-0.61, 0.279], [-0.654, 0.343], [-0.595, 0.483]];
  front.patch(grille, mats.darkMesh);
  const cellRadius = 0.033;
  for (let row = 0; row < 5; row++) {
    const y = 0.310 + row * 0.046;
    const cells = [9, 9, 9, 8, 7][row];
    for (let column = -cells; column <= cells; column++) {
      const z = (column + (row % 2) * 0.5) * 0.061;
      const hex = Array.from({length: 6}, (_, i) => {
        const angle = i * Math.PI / 3;
        return [z + cellRadius * Math.cos(angle), y + cellRadius * 0.73 * Math.sin(angle)];
      });
      front.trace(closed(hex), mats.trim, 0.0037, 0.013);
    }
  }
  front.trace(closed(grille), mats.trim, 0.010, 0.013);
  for (const side of [-1, 1]) {
    front.patch(mirrored([[0.754, 0.66], [0.851, 0.68], [0.86, 0.579], [0.82, 0.455], [0.79, 0.518]], side), mats.trim);
    front.trace(mirrored([[0.727, 0.403], [0.778, 0.445], [0.822, 0.513]], side), mats.paint, 0.013, 0.016);
  }
}

function addTail(rear, mats, hybrid) {
  const lamp = hybrid
    ? [[0.21, 0.91], [0.49, 0.924], [0.69, 0.949], [0.876, 0.942], [0.864, 0.872],
      [0.797, 0.841], [0.64, 0.855], [0.49, 0.873], [0.23, 0.883]]
    : [[0.18, 0.918], [0.43, 0.93], [0.64, 0.956], [0.875, 0.945], [0.846, 0.874],
      [0.749, 0.844], [0.495, 0.858], [0.30, 0.88]];
  rear.patch([[-0.32, 0.921], [0, 0.914], [0.32, 0.921], [0.27, 0.875], [0, 0.862], [-0.27, 0.875]],
    hybrid ? mats.trim : mats.paint);
  for (const side of [-1, 1]) {
    rear.patch(mirrored(lamp, side), mats.tailDark, 0.008);
    rear.trace(mirrored(hybrid
      ? [[0.25, 0.897], [0.50, 0.901], [0.76, 0.921], [0.83, 0.917], [0.793, 0.889], [0.672, 0.876]]
      : [[0.25, 0.904], [0.45, 0.91], [0.665, 0.929], [0.836, 0.925], [0.791, 0.888], [0.644, 0.875]],
    side), mats.tail, 0.009, 0.018);
    rear.trace(mirrored([[0.51, 0.869], [0.62, 0.866], [0.733, 0.875]], side), mats.slat, 0.003);
    rear.trace(mirrored([[0.64, 0.499], [0.751, 0.508], [0.811, 0.532]], side), mats.tailDark, 0.006);
  }
  rear.patch([[-0.755, 0.46], [-0.50, 0.406], [0.50, 0.406], [0.755, 0.46], [0.728, 0.331],
    [0.55, 0.274], [-0.55, 0.274], [-0.728, 0.331]], mats.trim);
  rear.patch([[-0.28, 0.764], [0.28, 0.764], [0.235, 0.627], [-0.235, 0.627]], mats.darkMesh);
  rear.patch([[-0.151, 0.733], [0.151, 0.733], [0.151, 0.659], [-0.151, 0.659]], mats.plate, 0.012);
  addBadge(rear, mats, 0.928, 0.84);
  const lettering = [
    [[[1, 1], [0.17, 1], [0, 0.79], [0, 0.21], [0.17, 0], [1, 0]]],
    [[[0, 0], [0.43, 1], [0.57, 1], [1, 0]], [[0.2, 0.4], [0.8, 0.4]]],
    [[[0, 0], [0, 1], [0.5, 0.49], [1, 1], [1, 0]]],
    [[[0, 0], [0, 1], [0.88, 1], [1, 0.81], [0.90, 0.56], [0, 0.56]], [[0.57, 0.56], [1, 0]]],
    [[[0, 1], [0.5, 0.5], [1, 1]], [[0.5, 0.5], [0.5, 0]]],
  ];
  for (const [index, glyph] of lettering.entries()) {
    for (const stroke of glyph) {
      const outline = stroke.map(([x, y]) => [-0.19 + (index + x * 0.69) * 0.081, 0.852 + 0.022 * y]);
      rear.trace(outline, mats.slat, 0.0019, 0.017);
    }
  }
  rear.trace([[-0.7, 0.957], [-0.505, 0.898], [-0.36, 0.781], [-0.319, 0.683], [-0.24, 0.644],
    [0.24, 0.644], [0.319, 0.683], [0.36, 0.781], [0.505, 0.898], [0.7, 0.957]], mats.panelGap, 0.0019, 0.004);
}

function addTailpipes(car, shape, mats, hybrid) {
  for (const side of hybrid ? [-1] : [-1, 1]) {
    for (const z of [0.495, 0.573]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.039, 0.12, 24, 1, true), mats.rimDark);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-shape.L / 2 + 0.14, 0.266 * shape.sy, side * z * shape.sz);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.004, 6, 24), mats.slat);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(pipe.position.x - 0.06, pipe.position.y, pipe.position.z);
      car.add(pipe, lip);
    }
  }
}

export function buildCamryWheel(radius, width, mats, buildTyre, hybrid) {
  const wheel = new THREE.Group();
  const rim = 0.231;
  const face = width / 2 - 0.025;
  wheel.add(buildTyre(radius, width, mats.tyre, rim));
  wheel.add(new THREE.Mesh(new THREE.CylinderGeometry(rim, rim, width - 0.033, 48, 1, true), mats.rimDark));
  const flange = new THREE.Mesh(new THREE.TorusGeometry(rim - 0.006, 0.005, 8, 48), mats.slat);
  flange.rotation.x = Math.PI / 2;
  flange.position.y = face + 0.008;
  wheel.add(flange);
  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.154, 0.154, 0.023, 48), mats.disc);
  rotor.position.y = face - 0.061;
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.046, 0.068), mats.caliper);
  caliper.position.set(0.036, face - 0.053, 0.146);
  wheel.add(rotor, caliper);
  const outline = new THREE.Shape();
  const points = hybrid
    ? [[-0.02, 0.061], [-0.023, 0.128], [-0.049, 0.205], [-0.048, 0.225],
      [-0.027, 0.229], [0.002, 0.151], [0.028, 0.227], [0.049, 0.222], [0.044, 0.198], [0.022, 0.117], [0.021, 0.06]]
    : [[-0.022, 0.058], [-0.026, 0.13], [-0.043, 0.207], [-0.038, 0.223],
      [-0.023, 0.225], [0.002, 0.163], [0.031, 0.223], [0.045, 0.217], [0.041, 0.199], [0.02, 0.127], [0.021, 0.058]];
  points.forEach(([x, y], i) => i ? outline.lineTo(x, y) : outline.moveTo(x, y));
  outline.closePath();
  const spoke = new THREE.ExtrudeGeometry(outline, {depth: 0.010, steps: 1, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1});
  spoke.rotateX(-Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const arm = new THREE.Mesh(spoke, [mats.rim, mats.rimDark]);
    arm.rotation.y = i * Math.PI * 2 / 5;
    arm.position.y = face - 0.012;
    wheel.add(arm);
    const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 6), mats.slat);
    lug.position.set(0.04 * Math.cos(arm.rotation.y), face + 0.004, 0.04 * Math.sin(arm.rotation.y));
    wheel.add(lug);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.022, 36), mats.rimDark);
  hub.position.y = face - 0.008;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.025, 0.007, 28), mats.slat);
  cap.position.y = face + 0.006;
  wheel.add(hub, cap);
  return wheel;
}

export function addModernCamryDetails(car, shape, mats, body) {
  const hybrid = shape.p.camryHybrid === true;
  const finishes = {
    ...mats,
    darkMesh: new THREE.MeshStandardMaterial({name: 'grille and diffuser', color: 0x30363d, metalness: 0.25, roughness: 0.4}),
    plate: new THREE.MeshStandardMaterial({name: 'rear plate', color: 0x383c41, metalness: 0.2, roughness: 0.5}),
    panelGap: new THREE.MeshStandardMaterial({name: 'panel gap', color: 0x282a2c, roughness: 0.55}),
  };
  const front = createFascia(car, shape, body, 1);
  if (hybrid) addXv80Grille(front, finishes);
  else addXv70Grille(front, finishes);
  addHeadlights(front, finishes, hybrid);
  addBadge(front, finishes, hybrid ? 0.734 : 0.652);
  front.finish();
  const rear = createFascia(car, shape, body, -1);
  addTail(rear, finishes, hybrid);
  rear.finish();
  addGlass(car, shape, body, finishes);
  addDoors(car, shape, body, finishes, hybrid);
  addTailpipes(car, shape, finishes, hybrid);
}

export function shapeModernCamry(points, {x, w, ys, yt, camryHybrid}) {
  const ridgeX = (1 - Math.exp(-(((x - 0.92) / 0.25) ** 2))) * Math.exp(-(((x - 1.65) / 0.82) ** 2));
  const doors = Math.exp(-(((x + 0.18) / 1.38) ** 4));
  for (const point of points) {
    const width = point.z / w;
    const hoodRidge = Math.exp(-(((width - (camryHybrid ? 0.65 : 0.54)) / 0.065) ** 2));
    if (point.y > ys) point.y = Math.min(yt, point.y + 0.025 * ridgeX * hoodRidge);
    if (width < 0.90) continue;
    const crease = ys - (camryHybrid ? 0.225 - 0.025 * x : 0.205 - 0.052 * x);
    const recess = Math.exp(-(((point.y - crease) / 0.08) ** 2));
    const sill = Math.exp(-(((point.y - 0.31 - 0.035 * x) / 0.053) ** 2));
    point.z += doors * (0.012 * sill - 0.022 * recess);
  }
}
