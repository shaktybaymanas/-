// Procedural 3D car bodies (sedan, SUV, hatchback, wagon) scaled to real dimensions.
// Used when the catalog has no .glb file for a model, and to place diagnosis zones.
import * as THREE from 'three';

function spline(keys, x) {
  if (x <= keys[0][0]) return keys[0][1];
  const n = keys.length;
  if (x >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (keys[i + 1][0] < x) i++;
  const [x1, y1] = keys[i], [x2, y2] = keys[i + 1];
  const [x0, y0] = keys[i - 1] || keys[i], [x3, y3] = keys[i + 2] || keys[i + 1];
  const h = x2 - x1, t = (x - x1) / h;
  const m1 = (x2 - x0) ? (y2 - y0) / (x2 - x0) * h : 0;
  const m2 = (x3 - x1) ? (y3 - y1) / (x3 - x1) * h : 0;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * y2 + (t3 - t2) * m2;
}
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Reference profiles in metres (x forward, y up, z = half width).
const SEDAN_FRONT = [[0.45, 1.39], [0.75, 1.21], [1.06, 1.0], [1.5, 0.92], [2.0, 0.86], [2.3, 0.79], [2.42, 0.75], [2.46, 0.72]];
export const PROFILES = {
  sedan: {
    half: 2.46, W: 0.93, H: 1.455,
    top: [[-2.46, 0.98], [-2.43, 0.99], [-2.34, 1.0], [-2.0, 1.02], [-1.62, 1.035], [-1.38, 1.09], [-1.05, 1.27], [-0.72, 1.405], [-0.3, 1.455], [0.15, 1.45], ...SEDAN_FRONT],
    sho: [[-2.46, 0.95], [-2.43, 0.96], [-2.3, 0.965], [-1.8, 0.99], [-1.0, 0.985], [0.0, 0.965], [1.0, 0.935], [1.8, 0.875], [2.25, 0.78], [2.42, 0.72], [2.46, 0.7]],
    bot: [[-2.46, 0.3], [-2.38, 0.24], [-2.15, 0.2], [2.1, 0.19], [2.38, 0.2], [2.46, 0.24]],
    planFront: 7, planRear: 8, aStart: 0.42, aEnd: 1.08, roofY: 1.395, glassRear: -1.08,
    cPillar: [-1.42, -0.62], rearGlassX: null, bPillars: [-0.18], cabinX: 0.75,
  },
  wagon: {
    half: 2.46, W: 0.93, H: 1.475,
    top: [[-2.46, 1.0], [-2.44, 1.16], [-2.38, 1.36], [-2.22, 1.435], [-1.4, 1.455], [-0.3, 1.465], [0.15, 1.45], ...SEDAN_FRONT],
    sho: [[-2.46, 0.95], [-2.43, 0.97], [-2.3, 0.98], [-1.8, 0.99], [-1.0, 0.985], [0.0, 0.965], [1.0, 0.935], [1.8, 0.875], [2.25, 0.78], [2.42, 0.72], [2.46, 0.7]],
    bot: [[-2.46, 0.3], [-2.38, 0.24], [-2.15, 0.2], [2.1, 0.19], [2.38, 0.2], [2.46, 0.24]],
    planFront: 7, planRear: 9, aStart: 0.42, aEnd: 1.08, roofY: 1.41, glassRear: -2.12,
    cPillar: null, rearGlassX: -2.3, bPillars: [-0.18, -1.32], cabinX: 0.75,
  },
  hatchback: {
    half: 2.1, W: 0.88, H: 1.48,
    top: [[-2.1, 0.98], [-2.08, 1.12], [-2.02, 1.3], [-1.88, 1.42], [-1.6, 1.47], [-0.4, 1.48], [0.2, 1.44], [0.75, 1.08], [1.3, 0.95], [1.85, 0.85], [2.05, 0.74], [2.1, 0.68]],
    sho: [[-2.1, 0.95], [-2.06, 1.0], [-1.9, 1.02], [-0.8, 1.0], [0.6, 0.96], [1.6, 0.9], [2.0, 0.8], [2.1, 0.66]],
    bot: [[-2.1, 0.32], [-2.0, 0.24], [-1.8, 0.18], [1.8, 0.18], [2.0, 0.22], [2.1, 0.3]],
    planFront: 6, planRear: 7, aStart: 0.18, aEnd: 0.78, roofY: 1.42, glassRear: -1.68,
    cPillar: null, rearGlassX: -1.86, bPillars: [-0.38], cabinX: 0.45,
  },
  suv: {
    half: 2.475, W: 0.99, H: 1.955,
    top: [[-2.475, 1.1], [-2.46, 1.25], [-2.42, 1.6], [-2.36, 1.86], [-2.2, 1.93], [-1.0, 1.955], [0.4, 1.95], [0.75, 1.9], [1.35, 1.36], [1.8, 1.3], [2.25, 1.22], [2.42, 1.12], [2.475, 1.0]],
    sho: [[-2.475, 1.05], [-2.44, 1.2], [-2.3, 1.27], [-1.0, 1.28], [0.6, 1.27], [1.4, 1.27], [2.2, 1.2], [2.42, 1.1], [2.475, 0.98]],
    bot: [[-2.475, 0.62], [-2.38, 0.46], [-2.1, 0.38], [2.1, 0.38], [2.38, 0.46], [2.475, 0.62]],
    planFront: 8, planRear: 9, aStart: 0.72, aEnd: 1.36, roofY: 1.9, glassRear: -2.22,
    cPillar: null, rearGlassX: -2.34, bPillars: [-0.12, -1.3], cabinX: 1.05,
  },
};

export class BodyShape {
  constructor(spec) {
    this.type = PROFILES[spec.body] ? spec.body : 'sedan';
    const p = this.p = PROFILES[this.type];
    const [L, W, H, WB] = (spec.dims || []).map(value => value / 1000);
    this.L = L || p.half * 2; this.Wd = W || p.W * 2; this.Hd = H || p.H; this.WB = WB || this.L * 0.58;
    this.sx = this.L / 2 / p.half; this.sy = this.Hd / p.H; this.sz = this.Wd / 2 / p.W;
    const overhang = this.L - this.WB;
    this.wf = this.L / 2 - overhang * (this.type === 'suv' ? 0.47 : 0.44);
    this.wr = this.wf - this.WB;
    this.wheelR = this.type === 'suv' ? 0.36 + (this.Hd - 1.6) * 0.1 :
      this.type === 'hatchback' ? 0.3 : 0.3 + (this.L - 4.2) * 0.06;
    this.wheelR = Math.max(0.29, Math.min(0.42, this.wheelR));
    this.track = this.Wd / 2 - 0.13;
  }
  yTop(x) { return Math.max(spline(this.p.top, x), spline(this.p.sho, x) + 0.02); }
  ySho(x) { return spline(this.p.sho, x); }
  halfW(x) {
    const u = Math.min(1, Math.abs(x) / this.p.half);
    const e = x > 0 ? this.p.planFront : this.p.planRear;
    return this.p.W * Math.pow(Math.max(0, 1 - Math.pow(u, e)), 1 / e);
  }
  arch(x) {
    // wheel arches are defined in real metres, then converted to the reference frame
    const X = x * this.sx;
    let y = -1;
    for (const xc of [this.wf, this.wr]) {
      const R = this.wheelR * 1.17, d = X - xc;
      if (Math.abs(d) < R) y = Math.max(y, this.wheelR + Math.sqrt(R * R - d * d) * 0.97);
    }
    return y / this.sy;
  }
  yBot(x) { return Math.max(spline(this.p.bot, x), this.arch(x)); }
  gh(x) { return smooth(0.05, 0.16, this.yTop(x) - this.ySho(x)); }
  // real-world point from reference coordinates
  real(x, y, z) { return new THREE.Vector3(x * this.sx, y * this.sy, z * this.sz); }

  section(x, N) {
    const w = this.halfW(x), yb = this.yBot(x), ys = this.ySho(x), yt = this.yTop(x), g = this.gh(x);
    const P = (y, z) => new THREE.Vector3(0, y, z);
    const ctrl = [
      P(yb, 0), P(yb, w * 0.86), P(yb + 0.05, w * 0.975), P(lerp(yb, ys, 0.5), w), P(ys - 0.055, w * 0.99), P(ys, w * 0.955),
      P(ys + (yt - ys) * lerp(0.55, 0.06, g) + 0.004, w * lerp(0.84, 0.905, g)),
      P(lerp(yt - 0.004, yt - 0.075, g), w * lerp(0.6, 0.745, g)),
      P(yt, w * lerp(0.3, 0.6, g)), P(yt, 0),
    ];
    return new THREE.CatmullRomCurve3(ctrl, false, 'centripetal').getSpacedPoints(N - 1).map(point => new THREE.Vector3(x, point.y, point.z));
  }

  material(x, y, z, grille) {
    const p = this.p, half = p.half;
    const w = this.halfW(x), ys = this.ySho(x), yt = this.yTop(x), yb = this.yBot(x), g = this.gh(x);
    let m = 0;
    if (y < yb + 0.012) return 3;
    // front lights, grille, intakes
    if (x > half - 0.3 && y > ys - 0.12 && y < ys - 0.015 && z > 0.38 * p.W && z < 0.93 * p.W) m = 5;
    if (x > half - 0.12) {
      if (grille === 'kidney') {
        const kz = z - 0.025, top = ys - 0.05, bottom = ys - 0.27;
        if (kz > 0 && kz < 0.19 && y > bottom && y < top) {
          const edge = Math.min(kz, 0.19 - kz, y - bottom, top - y);
          m = edge < 0.013 ? 4 : (Math.floor(kz / 0.024) % 2 === 0 ? 9 : 2);
        }
      } else {
        const top = ys - 0.07, bottom = ys - 0.22, wz = 0.34 * p.W;
        if (x > half - 0.03 && z < wz && y > bottom && y < top) {
          const edge = Math.min(wz - z, y - bottom, top - y);
          m = edge < 0.012 ? 4 : 2;
        }
      }
      if (y > yb + 0.07 && y < yb + 0.24 && z < 0.7 * p.W) m = 2;
    }
    // rear lights and diffuser
    if (x < -half + 0.34 && y > ys - 0.12 && y < ys - 0.02 && z > 0.4 * p.W) m = (y > ys - 0.09 && y < ys - 0.05) ? 6 : 8;
    if (x < -half + 0.1 && y < yb + 0.14 && z < 0.7 * p.W) m = 2;
    // greenhouse
    if (g > 0.45 && y > ys + 0.03) {
      const roof = yt > p.roofY && z < w * 0.62 && y > yt - 0.035;
      const aPillar = x > p.aStart && x < p.aEnd && z > w * 0.6 && z < w * 0.78;
      const cPillar = p.cPillar && x < p.cPillar[1] && x > p.cPillar[0] && z > w * 0.55 && z < w * 0.8;
      let rear = false;
      if (x < p.glassRear && z >= w * 0.75) rear = true;
      if (p.rearGlassX !== null && x < p.rearGlassX) rear = !(z < w * 0.72 && y > ys + 0.06 && y < yt - 0.06);
      const bPillar = p.bPillars.some(b => Math.abs(x - b) < 0.05) && z > w * 0.7;
      m = roof || aPillar || cPillar || rear ? 0 : (bPillar ? 2 : 1);
      if (m === 1 && z > w * 0.78 && y < ys + 0.042 && x > p.glassRear && x < p.aEnd - 0.08) m = 4;
    }
    return m;
  }

  geometry(grille, S = 340, N = 124) {
    const positions = [];
    const rows = [];
    const half = this.p.half;
    for (let i = 0; i < S; i++) {
      const s = -1 + 2 * i / (S - 1);
      const x = half * Math.sin(s * Math.PI / 2);
      const side = this.section(x, N);
      rows.push(side.concat(side.slice(1, N - 1).reverse().map(point => new THREE.Vector3(point.x, point.y, -point.z))));
    }
    const R = rows[0].length;
    for (const row of rows) for (const point of row) positions.push(point.x * this.sx, point.y * this.sy, point.z * this.sz);
    const groups = [];
    for (let i = 0; i < S - 1; i++) for (let j = 0; j < R; j++) {
      const a = i * R + j, b = i * R + (j + 1) % R, c = (i + 1) * R + j, d = (i + 1) * R + (j + 1) % R;
      const p0 = rows[i][j], p1 = rows[i + 1][(j + 1) % R];
      const m = this.material((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, Math.abs((p0.z + p1.z) / 2), grille);
      (groups[m] ||= []).push(a, c, b, b, c, d);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const index = [];
    let start = 0;
    groups.forEach((list, material) => {
      if (!list) return;
      for (const value of list) index.push(value);
      geometry.addGroup(start, list.length, material);
      start += list.length;
    });
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
  }

  // Zone anchor points in real metres (left side faces the default camera).
  anchors() {
    const sx = this.sx, sy = this.sy;
    const hood = X => this.yTop(X / sx) * sy;
    const shoulder = X => this.ySho(X / sx) * sy;
    const front = this.L / 2, rear = -this.L / 2;
    const cabin = this.p.cabinX * sx;
    return {
      engine: new THREE.Vector3(this.wf - 0.2, hood(this.wf - 0.2) + 0.03, 0.05),
      cooling: new THREE.Vector3(front - 0.18, shoulder(front - 0.18) - 0.16, 0),
      battery: new THREE.Vector3(this.wf - 0.05, hood(this.wf - 0.05) + 0.03, this.Wd * 0.26),
      gearbox: new THREE.Vector3(cabin - 0.25, 0.42 * sy, 0),
      steering: new THREE.Vector3(cabin - 0.25, shoulder(cabin) + 0.08, this.Wd * 0.2),
      climate: new THREE.Vector3(cabin - 0.15, shoulder(cabin) + 0.02, 0),
      fuel: new THREE.Vector3(this.wr + 0.45, 0.38 * sy, this.Wd * 0.1),
      exhaust: new THREE.Vector3(rear + 0.08, (this.p.bot[1][1] + 0.06) * sy, this.Wd * 0.27),
      brakes_front: new THREE.Vector3(this.wf, this.wheelR, this.track + 0.14),
      brakes_rear: new THREE.Vector3(this.wr, this.wheelR, this.track + 0.14),
      suspension: new THREE.Vector3(this.wf, this.wheelR * 2.05, this.track + 0.06),
    };
  }
}

export function buildWheel(r, width, mats, spokes, paired = true) {
  const g = new THREE.Group();
  const rim = r * 0.68;
  const profile = [];
  for (let k = 0; k <= 16; k++) {
    const a = -Math.PI / 2 + Math.PI * k / 16;
    profile.push(new THREE.Vector2(r - 0.035 + Math.cos(a) * 0.035, Math.sin(a) * (width / 2)));
  }
  profile.unshift(new THREE.Vector2(rim, -width / 2 + 0.01));
  profile.push(new THREE.Vector2(rim, width / 2 - 0.01));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 64), mats.tyre));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(rim, rim, width - 0.03, 48, 1, true), mats.rimDark));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rim - 0.006, 0.011, 10, 64), mats.rim);
  lip.rotation.x = Math.PI / 2; lip.position.y = width / 2 - 0.02; g.add(lip);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rim * 0.72, rim * 0.72, 0.024, 48), mats.disc);
  disc.position.y = -0.02; g.add(disc);
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.05, 0.12), mats.caliper);
  caliper.position.set(0, 0.02, rim * 0.55); g.add(caliper);
  const face = new THREE.Group(); face.position.y = width / 2 - 0.035;
  const offsets = paired ? [-0.075, 0.075] : [0];
  for (let k = 0; k < spokes; k++) {
    for (const offset of offsets) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(paired ? 0.028 : 0.05, 0.022, rim * 0.85), mats.rim);
      const angle = k * Math.PI * 2 / spokes + offset;
      spoke.position.set(Math.sin(angle) * rim * 0.53, 0, Math.cos(angle) * rim * 0.53);
      spoke.rotation.y = angle - offset * 0.6;
      face.add(spoke);
    }
  }
  face.add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.04, 32), mats.rim));
  g.add(face);
  return g;
}

export function materials(color) {
  return {
    paint: new THREE.MeshPhysicalMaterial({ color, metalness: 0.6, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.03 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x07090d, metalness: 0.1, roughness: 0.03, clearcoat: 1 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x08090b, metalness: 0.3, roughness: 0.3 }),
    under: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.9 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 }),
    lamp: new THREE.MeshPhysicalMaterial({ color: 0x10141b, metalness: 0.6, roughness: 0.05, clearcoat: 1 }),
    tail: new THREE.MeshStandardMaterial({ color: 0xff1730, emissive: 0xff1030, emissiveIntensity: 1.8 }),
    led: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe9f3ff, emissiveIntensity: 2.5 }),
    tailDark: new THREE.MeshPhysicalMaterial({ color: 0x3a0308, metalness: 0.5, roughness: 0.1, clearcoat: 1 }),
    slat: new THREE.MeshStandardMaterial({ color: 0x9a9da3, metalness: 1, roughness: 0.25 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x111113, roughness: 0.85 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xdfe2e7, metalness: 1, roughness: 0.18 }),
    rimDark: new THREE.MeshStandardMaterial({ color: 0x2a2c31, metalness: 0.8, roughness: 0.5, side: THREE.DoubleSide }),
    disc: new THREE.MeshStandardMaterial({ color: 0x777a80, metalness: 1, roughness: 0.4 }),
    caliper: new THREE.MeshStandardMaterial({ color: 0x8a8d93, metalness: 0.4, roughness: 0.35 }),
  };
}

export function buildProceduralCar(spec) {
  const shape = new BodyShape(spec);
  const mats = materials(new THREE.Color(spec.color || '#1d2c4c'));
  const car = new THREE.Group();
  const order = [mats.paint, mats.glass, mats.trim, mats.under, mats.chrome, mats.lamp, mats.tail, mats.led, mats.tailDark, mats.slat];
  const body = new THREE.Mesh(shape.geometry(spec.grille), order);
  body.name = 'body';
  car.add(body);
  const suv = shape.type === 'suv';
  for (const x of [shape.wf, shape.wr]) for (const side of [1, -1]) {
    const w = buildWheel(shape.wheelR, suv ? 0.26 : 0.23, mats, suv ? 6 : 10, !suv);
    w.rotation.x = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    w.position.set(x, shape.wheelR, side * shape.track);
    car.add(w);
  }
  for (const side of [1, -1]) {
    const mirrorX = shape.p.aEnd * shape.sx - 0.15;
    const mirror = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 12), mats.paint);
    mirror.scale.set(0.75, 0.6, 1.1);
    mirror.position.set(mirrorX, shape.ySho(mirrorX / shape.sx) * shape.sy + 0.07, side * (shape.Wd / 2 + 0.06));
    car.add(mirror);
    for (const dx of [0.42, -0.62]) {
      const X = dx * shape.sx;
      const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.1, 4, 8), mats.chrome);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(X, shape.ySho(dx) * shape.sy - 0.07, side * shape.halfW(dx) * shape.sz * 0.997);
      car.add(handle);
    }
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.1, 24), mats.chrome);
    exhaust.rotation.z = Math.PI / 2;
    exhaust.position.set(-shape.L / 2 + 0.03, (shape.p.bot[1][1] + 0.06) * shape.sy, side * shape.Wd * 0.27);
    car.add(exhaust);
  }
  car.traverse(node => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
  car.userData = { shape, mats, paint: [mats.paint], glass: [mats.glass] };
  return car;
}

// Simplified internal parts for the X-ray view, coloured by diagnosis status.
export function buildInternals(shape) {
  const group = new THREE.Group();
  const make = (zone, geometry, position) => {
    const material = new THREE.MeshStandardMaterial({ color: 0x9aa3b2, metalness: 0.3, roughness: 0.5, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(position);
    mesh.userData.zone = zone;
    group.add(mesh);
    return mesh;
  };
  const sy = shape.sy;
  const hoodY = shape.yTop((shape.wf - 0.2) / shape.sx) * sy;
  make('engine', new THREE.BoxGeometry(0.62, Math.max(0.3, hoodY - 0.55), 0.62), new THREE.Vector3(shape.wf - 0.15, (hoodY + 0.42) / 2, 0));
  make('cooling', new THREE.BoxGeometry(0.06, 0.38, 0.9), new THREE.Vector3(shape.L / 2 - 0.25, hoodY - 0.3, 0));
  make('battery', new THREE.BoxGeometry(0.26, 0.18, 0.18), new THREE.Vector3(shape.wf - 0.05, hoodY - 0.16, shape.Wd * 0.26));
  const gearbox = make('gearbox', new THREE.CylinderGeometry(0.15, 0.11, 0.7, 24), new THREE.Vector3(shape.wf - 0.75, 0.42 * sy, 0));
  gearbox.rotation.z = Math.PI / 2;
  make('fuel', new THREE.BoxGeometry(0.55, 0.22, 0.9), new THREE.Vector3(shape.wr + 0.45, 0.36 * sy, 0));
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(shape.wf - 0.4, 0.3 * sy, 0.1), new THREE.Vector3(0, 0.24 * sy, 0.15),
    new THREE.Vector3(shape.wr, 0.26 * sy, 0.3), new THREE.Vector3(-shape.L / 2 + 0.05, (shape.p.bot[1][1] + 0.06) * sy, shape.Wd * 0.27),
  ]);
  make('exhaust', new THREE.TubeGeometry(path, 40, 0.035, 8), new THREE.Vector3());
  const steeringColumn = make('steering', new THREE.CylinderGeometry(0.025, 0.025, 0.9, 12), new THREE.Vector3(shape.wf - 0.45, shape.wheelR + 0.25, shape.Wd * 0.2));
  steeringColumn.rotation.z = Math.PI / 2.6;
  for (const x of [shape.wf, shape.wr]) {
    const axle = make(x === shape.wf ? 'suspension' : 'brakes_rear', new THREE.CylinderGeometry(0.03, 0.03, shape.track * 2, 12), new THREE.Vector3(x, shape.wheelR, 0));
    axle.rotation.x = Math.PI / 2;
  }
  group.visible = false;
  return group;
}
