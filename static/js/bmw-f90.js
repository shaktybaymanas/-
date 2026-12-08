import * as THREE from 'three';

const mix = THREE.MathUtils.lerp;

// Return the furthest point on a section at the given height. Lower panels and
// the greenhouse have separate curves, so both parts of the section matter.
function sectionWidth(section, y) {
  let width = -1;
  for (let i = 1; i < section.length; i++) {
    const a = section[i - 1], b = section[i];
    if (a.y === b.y || y < Math.min(a.y, b.y) || y > Math.max(a.y, b.y)) continue;
    width = Math.max(width, mix(a.z, b.z, (y - a.y) / (b.y - a.y)));
  }
  return width;
}

function fasciaProjector(shape, end) {
  const sections = Array.from({ length: 111 }, (_, i) => {
    const x = shape.p.half - 0.70 * (i / 110) ** 2;
    return [x, shape.section(end * x, 84)];
  });
  return (z, y, offset = 0.005) => {
    let outside = 0, inside = sections.length - 1;
    while (inside - outside > 1) {
      const middle = (inside + outside) >> 1;
      if (sectionWidth(sections[middle][1], y) >= Math.abs(z)) inside = middle;
      else outside = middle;
    }
    const [outerX, outerSection] = sections[outside];
    const [innerX, innerSection] = sections[inside];
    const outerWidth = Math.max(0, sectionWidth(outerSection, y));
    const innerWidth = sectionWidth(innerSection, y);
    const fraction = THREE.MathUtils.clamp((Math.abs(z) - outerWidth) / Math.max(0.001, innerWidth - outerWidth), 0, 1);
    return shape.real(end * (mix(outerX, innerX, fraction) + offset), y, z);
  };
}

function fasciaPanel(car, project, name, material, minZ, maxZ, lower, upper, end) {
  const points = [];
  const triangles = [];
  const across = 32, height = 6;
  const from = Math.min(minZ, maxZ), to = Math.max(minZ, maxZ);
  for (let i = 0; i <= across; i++) {
    const z = mix(from, to, i / across);
    const bottom = lower(Math.abs(z)), top = upper(Math.abs(z));
    for (let j = 0; j <= height; j++) project(z, mix(bottom, top, j / height)).toArray(points, points.length);
  }
  for (let i = 0; i < across; i++) for (let j = 0; j < height; j++) {
    const a = i * (height + 1) + j;
    const b = a + 1, c = a + height + 1, d = c + 1;
    if (end === 1) triangles.push(a, b, c, b, d, c);
    else triangles.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  car.add(mesh);
}

function line(car, name, points, material, radius) {
  const path = new THREE.CatmullRomCurve3(points);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(12, points.length * 2), radius, 6), material);
  mesh.name = name;
  car.add(mesh);
}

function projectedLine(car, project, name, keys, material, radius, offset = 0.010) {
  const guide = new THREE.CatmullRomCurve3(keys.map(([z, y]) => new THREE.Vector3(z, y, 0)));
  const points = guide.getPoints(24).map(({ x: z, y }) => project(z, y, offset));
  line(car, name, points, material, radius);
}

function addFront(car, shape, mats, project, vent, strake) {
  const lampTop = z => 0.792 + 0.050 * ((z - 0.32) / 0.55);
  const lampBottom = z => lampTop(z) - 0.115 * Math.sin(Math.PI * THREE.MathUtils.clamp((z - 0.30) / 0.62, 0, 1)) ** 0.55;
  const mainAirTop = z => 0.518 - 0.09 * (z / 0.442) ** 2;
  const mainAirBottom = z => 0.313 + 0.03 * (z / 0.442) ** 2;
  fasciaPanel(car, project, 'front lower central intake', vent, -0.442, 0.442, mainAirBottom, mainAirTop, 1);
  for (const y of [0.359, 0.393, 0.426, 0.458, 0.489]) {
    const reach = y < 0.43 ? 0.423 : 0.420 * Math.sqrt((0.518 - y) / 0.09);
    projectedLine(car, project, 'front intake horizontal slat', [[-reach, y], [0, y - 0.004], [reach, y]], strake, 0.0047);
  }
  const mirror = (side, points) => points.map(([z, y]) => [z * side, y]);
  for (const side of [-1, 1]) {
    fasciaPanel(car, project, 'front headlight housing', mats.lamp, side * 0.32, side * 0.900, lampBottom, lampTop, 1);
    const lensLip = [0.335, 0.445, 0.570, 0.695, 0.819, 0.879].map(z => [z, lampTop(z) - 0.008]);
    projectedLine(car, project, 'front headlight satin upper trim', mirror(side, lensLip), mats.slat, 0.003);
    projectedLine(car, project, 'front headlight outer LED', mirror(side, [[0.84, 0.804], [0.83, 0.784], [0.79, 0.755],
      [0.728, 0.749], [0.704, 0.764], [0.697, 0.795]]), mats.led, 0.006);
    projectedLine(car, project, 'front headlight inner LED', mirror(side, [[0.65, 0.789], [0.64, 0.755], [0.60, 0.734],
      [0.538, 0.735], [0.514, 0.752], [0.513, 0.784]]), mats.led, 0.006);
    const sideAirBottom = z => 0.338 + 0.19 * (z - 0.49);
    const sideAirTop = z => 0.571 + 0.11 * (z - 0.49) - 0.082 * ((z - 0.49) / 0.37) ** 3;
    fasciaPanel(car, project, 'front side intake', vent, side * 0.49, side * 0.86, sideAirBottom, sideAirTop, 1);
    for (const y of [0.413, 0.461, 0.507]) {
      projectedLine(car, project, 'front side intake vane', mirror(side, [[0.507, y], [0.66, y + 0.020], [0.845, y + 0.038]]), strake, 0.006);
    }
  }
  const splitter = [[-0.86, 0.326], [-0.72, 0.282], [-0.52, 0.265], [0, 0.264], [0.52, 0.265], [0.72, 0.282], [0.86, 0.326]];
  projectedLine(car, project, 'front splitter edge', splitter, strake, 0.009);
  // Continue the bonnet's two pressed creases back to the windshield.
  for (const side of [-1, 1]) {
    const points = [];
    for (let i = 0; i <= 24; i++) {
      const x = mix(0.99, 2.31, i / 24);
      const z = mix(0.558, 0.375, i / 24);
      const upper = surfaceHeight(shape.section(x, 76), z);
      points.push(shape.real(x, upper + 0.0008, side * z));
    }
    line(car, 'bonnet pressed detail', points, mats.paint, 0.0045);
  }
}

function surfaceHeight(section, z) {
  let height = 0;
  for (let i = 1; i < section.length; i++) {
    const a = section[i - 1], b = section[i];
    if (a.z === b.z || z < Math.min(a.z, b.z) || z > Math.max(a.z, b.z)) continue;
    height = Math.max(height, mix(a.y, b.y, (z - a.z) / (b.z - a.z)));
  }
  return height;
}

function addRear(car, shape, mats, project, vent, strake) {
  const low = z => 0.828 - 0.035 * ((z - 0.48) / 0.36) ** 2;
  const high = z => 0.892 + 0.060 * Math.sin((z - 0.16) / 0.77 * Math.PI / 2);
  for (const side of [-1, 1]) {
    fasciaPanel(car, project, 'rear tail lamp tinted housing', mats.tailDark, side * 0.187, side * 0.91, low, high, -1);
    const red = [[0.204, 0.863], [0.40, 0.871], [0.63, 0.896], [0.79, 0.933], [0.89, 0.944]];
    const lowerRed = [[0.27, 0.844], [0.47, 0.848], [0.64, 0.856], [0.79, 0.882], [0.87, 0.912]];
    projectedLine(car, project, 'rear tail light upper LED', red.map(([z, y]) => [side * z, y]), mats.tail, 0.007);
    projectedLine(car, project, 'rear tail light lower LED', lowerRed.map(([z, y]) => [side * z, y]), mats.tail, 0.0055);
    projectedLine(car, project, 'rear bumper reflector', [[side * 0.66, 0.501], [side * 0.745, 0.503], [side * 0.802, 0.484]],
      mats.tailDark, 0.012);
  }
  fasciaPanel(car, project, 'rear registration plate recess', strake, -0.282, 0.282, () => 0.648, () => 0.806, -1);
  const plate = new THREE.MeshStandardMaterial({ name: 'registration plate', color: 0x9ba3aa, metalness: 0.22, roughness: 0.55 });
  const plateHolder = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.108 * shape.sy, 0.495 * shape.sz), plate);
  plateHolder.name = 'rear registration plate';
  plateHolder.position.copy(project(0, 0.724, 0.013));
  car.add(plateHolder);
  fasciaPanel(car, project, 'rear diffuser', vent, -0.825, 0.825, z => 0.283 + 0.044 * (z / 0.825),
    z => 0.387 + 0.082 * (z / 0.825) ** 4, -1);
  for (const z of [-0.27, -0.12, 0.12, 0.27]) {
    projectedLine(car, project, 'rear diffuser fin', [[z, 0.291], [z, 0.333], [z, 0.372]], strake, 0.010);
  }
  const spoilerPoints = Array.from({ length: 31 }, (_, index) => {
    const z = mix(-0.74, 0.74, index / 30);
    const x = -2.348 + 0.09 * (z / 0.74) ** 2;
    return shape.real(x, surfaceHeight(shape.section(x, 68), Math.abs(z)) + 0.010, z);
  });
  line(car, 'trunk carbon spoiler', spoilerPoints, strake, 0.018);
}

function addSideDetails(car, shape, mats, vent, strake) {
  const edge = (x, y, side, offset = 0.003) => {
    const z = sectionWidth(shape.section(x, 83), y);
    return shape.real(x, y, side * (Math.max(0, z) + offset));
  };
  for (const side of [-1, 1]) {
    const points = [[1.17, 0.831], [1.08, 0.824], [0.988, 0.803], [0.981, 0.753], [0.99, 0.697]];
    line(car, 'front fender M gill', points.map(([x, y]) => edge(x, y, side)), vent, 0.017);
    line(car, 'front fender gill trim', points.slice(0, 4).map(([x, y]) => edge(x, y - 0.003, side, 0.018)), mats.slat, 0.004);
    const lower = Array.from({ length: 18 }, (_, index) => {
      const x = mix(-0.89, 1.11, index / 17);
      return edge(x, 0.23 + 0.027 * Math.abs(x), side);
    });
    line(car, 'side skirt trim', lower, strake, 0.008);
  }
}

export function addF90ExteriorDetails(car, shape, mats) {
  const vent = new THREE.MeshStandardMaterial({ name: 'recessed black grille and diffuser', color: 0x11151b, roughness: 0.72 });
  const strake = new THREE.MeshStandardMaterial({ name: 'satin black bumper trim', color: 0x2c3138, metalness: 0.38, roughness: 0.40 });
  addFront(car, shape, mats, fasciaProjector(shape, 1), vent, strake);
  addRear(car, shape, mats, fasciaProjector(shape, -1), vent, strake);
  addSideDetails(car, shape, mats, vent, strake);
}
