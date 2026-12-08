import * as THREE from 'three';

function edgeAtHeight(points, y) {
  let edge = -1;
  for (let i = 1; i < points.length; i++) {
    const {y: bottom, z: inner} = points[i - 1];
    const {y: top, z: outer} = points[i];
    if (top === bottom || y < Math.min(bottom, top) || y > Math.max(bottom, top)) continue;
    edge = Math.max(edge, THREE.MathUtils.lerp(inner, outer, (y - bottom) / (top - bottom)));
  }
  return edge;
}

function projectEnd(shape, direction) {
  const step = 0.0075;
  const sections = Array.from({length: 120}, (_, i) => shape.section(direction * (shape.p.half - step * i), 72));
  return (y, z) => {
    let previous = -1;
    for (let i = 0; i < sections.length; i++) {
      const edge = edgeAtHeight(sections[i], y);
      if (edge >= z) {
        const fraction = i && previous >= 0 && edge > previous ? (edge - z) / (edge - previous) : 0;
        return shape.p.half - step * (i - fraction);
      }
      previous = edge;
    }
    return shape.p.half - step * (sections.length - 1);
  };
}

function endParts(car, shape, direction) {
  const project = projectEnd(shape, direction);
  // Rows are half-width, bottom height and top height in the body profile's reference frame.
  return (name, rows, material, offset = 0.007) => {
    const positions = [];
    const indices = [];
    const samples = [rows[0]];
    for (let i = 1; i < rows.length; i++) {
      const from = rows[i - 1];
      const to = rows[i];
      const steps = Math.ceil((to[0] - from[0]) / 0.016);
      for (let j = 1; j <= steps; j++) samples.push(from.map((value, axis) => THREE.MathUtils.lerp(value, to[axis], j / steps)));
    }
    const heightSteps = 7;
    for (const side of [-1, 1]) {
      const start = positions.length / 3;
      for (const [z, bottom, top] of samples) {
        for (let v = 0; v < heightSteps; v++) {
          const y = THREE.MathUtils.lerp(bottom, top, v / (heightSteps - 1));
          const x = direction * (project(y, z) + offset);
          positions.push(x * shape.sx, y * shape.sy, z * side * shape.sz);
        }
      }
      for (let row = 1; row < samples.length; row++) {
        for (let v = 0; v < heightSteps - 1; v++) {
          const a = start + (row - 1) * heightSteps + v;
          const b = a + 1;
          const c = a + heightSteps;
          const d = c + 1;
          if (side === direction) indices.push(a, b, c, b, d, c);
          else indices.push(a, c, b, b, c, d);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    car.add(mesh);
  };
}

function detailMaterials(mats) {
  const metal = (name, color, metalness = 0.35) => new THREE.MeshStandardMaterial({name, color, metalness, roughness: 0.25});
  const lens = (name, color, metalness = 0.14) => new THREE.MeshPhysicalMaterial({name, color, metalness, roughness: 0.19, clearcoat: 1});
  mats.glass.color.setHex(0x26313c);
  mats.rim.metalness = 0.58;
  return {
    chrome: metal('polished grille trim', 0xbcc4cb),
    slat: metal('radiator grille slat', 0x353b40),
    dark: metal('recessed air intake', 0x13171c, 0.08),
    lamp: lens('headlight housing', 0x75818b),
    reflector: lens('headlight reflector', 0xbacbd1),
    amber: lens('amber turn signal', 0xe36b15),
    red: lens('taillight lens', 0xb70822),
    redDeep: lens('taillight lower reflector', 0x6d101d),
    clear: lens('reverse-light lens', 0xc0c5ca),
  };
}

function intakeSlats(draw, heights, minWidth, maxWidth, material) {
  for (const [i, y] of heights.entries()) {
    const width = THREE.MathUtils.lerp(minWidth, maxWidth, i / Math.max(1, heights.length - 1));
    draw('horizontal grille slat', [[0, y, y + 0.012], [width, y + 0.008, y + 0.019]], material, 0.011);
  }
}

function rearPlatePocket(draw, materials, bottom) {
  draw('license plate recess', [[0, bottom, bottom + 0.142], [0.248, bottom, bottom + 0.136], [0.27, bottom + 0.019, bottom + 0.118]], materials.dark);
  draw('trunk handle garnish', [[0, bottom + 0.139, bottom + 0.158], [0.263, bottom + 0.126, bottom + 0.14]], materials.chrome, 0.010);
}

export function addXV40Details(car, shape, mats) {
  const m = detailMaterials(mats);
  const nose = endParts(car, shape, 1);
  const tail = endParts(car, shape, -1);
  nose('rounded headlight housings', [[0.319, 0.672, 0.715], [0.405, 0.629, 0.749], [0.54, 0.640, 0.757], [0.66, 0.668, 0.774], [0.76, 0.716, 0.797], [0.847, 0.76, 0.795]], m.lamp);
  nose('swept headlight reflectors', [[0.352, 0.675, 0.714], [0.436, 0.652, 0.731], [0.565, 0.656, 0.74], [0.699, 0.695, 0.762], [0.782, 0.735, 0.772]], m.reflector, 0.010);
  nose('wraparound turn signals', [[0.775, 0.748, 0.771], [0.817, 0.754, 0.785], [0.844, 0.767, 0.786]], m.amber, 0.010);
  nose('rounded upper grille surround', [[0, 0.57, 0.732], [0.211, 0.576, 0.733], [0.30, 0.595, 0.726], [0.328, 0.639, 0.714]], m.chrome);
  nose('inset upper grille', [[0, 0.583, 0.718], [0.207, 0.590, 0.718], [0.285, 0.613, 0.712], [0.308, 0.644, 0.698]], m.dark, 0.009);
  intakeSlats(nose, [0.602, 0.634, 0.665, 0.693], 0.225, 0.286, m.slat);
  nose('wide lower air inlet', [[0, 0.321, 0.465], [0.4, 0.317, 0.46], [0.56, 0.33, 0.453], [0.60, 0.354, 0.421]], m.dark);
  intakeSlats(nose, [0.349, 0.387, 0.425], 0.548, 0.561, m.slat);
  nose('lower bumper fog lamp surrounds', [[0.66, 0.357, 0.402], [0.705, 0.325, 0.435], [0.775, 0.328, 0.419], [0.806, 0.365, 0.397]], m.dark);
  nose('fog lamp reflectors', [[0.706, 0.361, 0.4], [0.73, 0.345, 0.418], [0.759, 0.351, 0.412], [0.776, 0.369, 0.397]], m.reflector, 0.011);

  tail('XV40 red wraparound taillamps', [[0.29, 0.809, 0.883], [0.35, 0.764, 0.897], [0.58, 0.744, 0.896], [0.74, 0.76, 0.904], [0.84, 0.809, 0.903], [0.869, 0.86, 0.893]], m.red);
  tail('XV40 clear taillight middle band', [[0.33, 0.805, 0.834], [0.47, 0.79, 0.824], [0.67, 0.79, 0.823], [0.762, 0.809, 0.834]], m.clear, 0.011);
  tail('XV40 red lower taillight strip', [[0.37, 0.774, 0.793], [0.55, 0.754, 0.782], [0.70, 0.774, 0.791], [0.777, 0.804, 0.813]], m.redDeep, 0.011);
  rearPlatePocket(tail, m, 0.58);
}

export function addXV50Details(car, shape, mats) {
  const m = detailMaterials(mats);
  const nose = endParts(car, shape, 1);
  const tail = endParts(car, shape, -1);
  nose('angular headlight housings', [[0.337, 0.668, 0.743], [0.42, 0.649, 0.761], [0.61, 0.689, 0.785], [0.77, 0.731, 0.804], [0.844, 0.785, 0.811]], m.lamp);
  nose('outer headlight reflectors', [[0.369, 0.685, 0.729], [0.452, 0.667, 0.741], [0.59, 0.701, 0.764], [0.738, 0.744, 0.784]], m.reflector, 0.010);
  nose('amber side markers', [[0.756, 0.745, 0.772], [0.796, 0.765, 0.793], [0.832, 0.788, 0.805]], m.amber, 0.011);
  nose('XV50 upper radiator opening', [[0, 0.587, 0.738], [0.28, 0.603, 0.740], [0.386, 0.650, 0.746]], m.dark);
  nose('XV50 broad chrome upper blade', [[0, 0.699, 0.742], [0.20, 0.703, 0.744], [0.40, 0.724, 0.753], [0.493, 0.75, 0.759]], m.chrome, 0.012);
  nose('XV50 chrome lower grille outline', [[0, 0.589, 0.609], [0.26, 0.602, 0.622], [0.388, 0.649, 0.663]], m.chrome, 0.011);
  nose('XV50 chrome center slat', [[0, 0.647, 0.666], [0.28, 0.66, 0.682], [0.381, 0.689, 0.707]], m.chrome, 0.011);
  nose('XV50 trapezoidal lower intake', [[0, 0.315, 0.483], [0.325, 0.318, 0.492], [0.561, 0.354, 0.513], [0.631, 0.421, 0.512]], m.dark);
  intakeSlats(nose, [0.356, 0.397, 0.445, 0.477], 0.47, 0.59, m.slat);
  nose('XV50 side bumper inserts', [[0.67, 0.365, 0.429], [0.712, 0.339, 0.465], [0.787, 0.36, 0.479], [0.834, 0.41, 0.465]], m.dark);
  nose('XV50 fog lamp chrome rings', [[0.702, 0.385, 0.41], [0.723, 0.366, 0.431], [0.77, 0.364, 0.432], [0.788, 0.386, 0.41]], m.chrome, 0.011);
  nose('XV50 fog lamps', [[0.717, 0.386, 0.409], [0.737, 0.376, 0.421], [0.758, 0.376, 0.421], [0.776, 0.388, 0.409]], m.reflector, 0.014);

  tail('XV50 angular taillight housings', [[0.241, 0.785, 0.86], [0.39, 0.773, 0.89], [0.57, 0.748, 0.91], [0.732, 0.761, 0.921], [0.867, 0.827, 0.93]], m.red);
  tail('XV50 faceted clear taillight insets', [[0.278, 0.79, 0.822], [0.434, 0.783, 0.829], [0.588, 0.777, 0.838], [0.718, 0.807, 0.856], [0.787, 0.85, 0.88]], m.clear, 0.010);
  tail('XV50 lower red taillight optics', [[0.39, 0.78, 0.795], [0.56, 0.753, 0.775], [0.72, 0.772, 0.804], [0.797, 0.823, 0.834]], m.redDeep, 0.011);
  rearPlatePocket(tail, m, 0.584);
}
