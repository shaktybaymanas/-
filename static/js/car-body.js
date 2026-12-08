// Procedural 3D car bodies (sedan, SUV, hatchback, wagon) scaled to real dimensions.
// Used when the catalog has no .glb file for a model, and to place diagnosis zones.
import * as THREE from 'three';
import { addModernCamryDetails, buildCamryWheel, shapeModernCamry } from './camry-modern.js';
import { addXV40Details, addXV50Details } from './camry-older.js';
import { addF90ExteriorDetails } from './bmw-f90.js';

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

// Original profile for the pre-facelift Camry XV70. Toyota's dimensions put
// 975 mm ahead of the front axle and 1085 mm behind the rear axle.
const CAMRY_XV70 = {
  half: 2.4425, W: 0.92, H: 1.445, frontOverhang: 0.975, wheelR: 0.336,
  top: [
    [-2.4425, 1.018], [-2.32, 1.058], [-2.06, 1.078], [-1.72, 1.178], [-1.27, 1.322],
    [-0.94, 1.384], [-0.59, 1.426], [-0.24, 1.445], [0.02, 1.436], [0.31, 1.4],
    [0.55, 1.317], [0.85, 1.15], [1.085, 1.016], [1.32, 0.991], [1.73, 0.947],
    [2.06, 0.884], [2.27, 0.823], [2.39, 0.769], [2.4425, 0.717],
  ],
  sho: [
    [-2.4425, 0.936], [-2.26, 0.971], [-1.87, 0.995], [-1.46, 1.005], [-0.93, 0.989],
    [-0.26, 0.974], [0.44, 0.965], [0.99, 0.94], [1.65, 0.901], [2.03, 0.86],
    [2.25, 0.788], [2.37, 0.747], [2.4425, 0.68],
  ],
  bot: [[-2.4425, 0.306], [-2.33, 0.243], [-2.05, 0.189], [1.97, 0.174], [2.29, 0.185], [2.4425, 0.241]],
  planFront: 12, planRear: 11, aStart: 0.36, aEnd: 0.91, roofY: 1.406, glassRear: -1.0,
  cPillar: [-1.39, -0.68], rearGlassX: null, bPillars: [-0.22], cabinX: 0.65,
  wheelWidth: 0.235, spokes: 10, pairedSpokes: false, exhaust: false,
  details: addModernCamryDetails, contour: shapeModernCamry,
};

const CAMRY_XV40 = {
  ...PROFILES.sedan,
  half: 2.4075, W: 0.91, H: 1.47, frontOverhang: 0.94, wheelR: 0.328,
  top: [[-2.4075, 0.965], [-2.25, 1.009], [-1.76, 1.029], [-1.43, 1.07], [-1.18, 1.191], [-0.93, 1.338],
    [-0.63, 1.429], [-0.28, 1.47], [0.08, 1.462], [0.37, 1.39], [0.63, 1.249], [0.88, 1.082],
    [1.18, 1.002], [1.6, 0.95], [1.96, 0.90], [2.23, 0.843], [2.4075, 0.768]],
  sho: [[-2.4075, 0.931], [-2.19, 0.957], [-1.68, 0.986], [-1.25, 0.994], [-0.58, 0.989],
    [0.2, 0.97], [0.76, 0.953], [1.43, 0.914], [1.98, 0.86], [2.24, 0.802], [2.4075, 0.732]],
  bot: [[-2.4075, 0.343], [-2.24, 0.258], [-1.93, 0.200], [-0.72, 0.195], [0.69, 0.19], [1.97, 0.203], [2.26, 0.226], [2.4075, 0.263]],
  planFront: 8, planRear: 8.5, aStart: 0.43, aEnd: 0.96, glassRear: -1.1, roofY: 1.407,
  cPillar: [-1.46, -0.76], bPillars: [-0.26], wheelWidth: 0.205, spokes: 7, pairedSpokes: false,
  badgeY: 0.667, exterior: camryXV40Exterior, details: addXV40Details,
};

const CAMRY_XV50 = {
  ...PROFILES.sedan,
  half: 2.425, W: 0.9125, H: 1.48, frontOverhang: 0.97, wheelR: 0.33,
  top: [[-2.425, 1.013], [-2.34, 1.037], [-1.66, 1.059], [-1.42, 1.084], [-1.11, 1.249],
    [-0.87, 1.407], [-0.61, 1.463], [-0.24, 1.48], [0.17, 1.474], [0.43, 1.422], [0.64, 1.312],
    [0.88, 1.136], [1.06, 1.016], [1.55, 0.967], [1.99, 0.916], [2.24, 0.859], [2.425, 0.789]],
  sho: [[-2.425, 0.963], [-2.18, 0.991], [-1.57, 1.003], [-0.73, 1.003], [0.12, 0.987], [0.84, 0.969],
    [1.49, 0.932], [2.01, 0.889], [2.25, 0.834], [2.425, 0.763]],
  bot: [[-2.425, 0.315], [-2.30, 0.252], [-2.03, 0.193], [-0.69, 0.187], [0.73, 0.187], [2.04, 0.198], [2.30, 0.217], [2.425, 0.245]],
  planFront: 14, planRear: 13, aStart: 0.55, aEnd: 0.99, glassRear: -1.12, roofY: 1.437,
  cPillar: [-1.45, -0.80], bPillars: [-0.27], wheelWidth: 0.215, spokes: 5,
  badgeY: 0.677, exterior: camryXV50Exterior, details: addXV50Details,
};

const CAMRY_XV80 = {
  ...CAMRY_XV70,
  half: 2.46, H: 1.445, frontOverhang: 1.008, wheelR: 0.339,
  top: [[-2.46, 1.038], [-2.32, 1.06], [-2.02, 1.094], [-1.69, 1.2], [-1.33, 1.328],
    [-0.99, 1.394], [-0.69, 1.428], [-0.25, 1.445], [0.1, 1.414], [0.37, 1.36],
    [0.66, 1.216], [1.06, 0.989], [1.48, 0.959], [1.91, 0.893], [2.17, 0.828],
    [2.34, 0.763], [2.46, 0.691]],
  sho: [[-2.46, 0.957], [-2.14, 0.972], [-1.52, 1.003], [-1.01, 0.996], [0.68, 0.965],
    [1.46, 0.911], [2.04, 0.827], [2.36, 0.753], [2.46, 0.68]],
  planFront: 14, planRear: 12, spokes: 5, pairedSpokes: true,
  camryHybrid: true,
};

const BMW_F90 = {
  ...PROFILES.sedan,
  half: 2.4825, W: 0.9515, H: 1.473, frontOverhang: 0.87, wheelR: 0.358,
  top: [[-2.4825, 0.984], [-2.34, 1.02], [-1.71, 1.052], [-1.42, 1.09], [-1.08, 1.268],
    [-0.84, 1.39], [-0.57, 1.454], [-0.24, 1.473], [0.10, 1.451], [0.42, 1.344],
    [0.67, 1.175], [0.89, 1.035], [1.24, 0.982], [1.79, 0.927], [2.21, 0.87], [2.4825, 0.819]],
  sho: [[-2.4825, 0.949], [-2.19, 0.962], [-1.67, 0.984], [-0.94, 0.983], [0.18, 0.977],
    [0.89, 0.951], [1.62, 0.918], [2.24, 0.858], [2.4825, 0.796]],
  bot: [[-2.4825, 0.279], [-2.39, 0.231], [-2.12, 0.197], [2.09, 0.191], [2.39, 0.217], [2.4825, 0.246]],
  planFront: 10, planRear: 10, aStart: 0.36, aEnd: 0.89, glassRear: -1.08, roofY: 1.398,
  cPillar: [-1.43, -0.65], bPillars: [-0.25], wheelWidth: 0.265, rearWheelWidth: 0.28,
  spokes: 5, carbonRoof: true,
  planWidth: [[-2.4825, 0.947], [-1.86, 0.992], [-1.40, 1.0], [-0.66, 0.977],
    [0.57, 0.986], [1.64, 1.0], [2.4825, 0.976]],
};

const MODEL_PROFILES = {
  bmw_f90: BMW_F90,
  toyota_camry_xv40: CAMRY_XV40,
  toyota_camry_xv50: CAMRY_XV50,
  toyota_camry_xv70: CAMRY_XV70,
  toyota_camry_xv80: CAMRY_XV80,
};
const DARK_GRILLE_BAR = 10;

function camryXV40Exterior(x, y, z, shoulder, p) {
  if (x + p.half < 0.19 && z > 0.65 && z < 0.81 && y > 0.449 && y < 0.475) return 8;
  if (p.half - x < 0.17 && y < 0.287 && z < 0.64) return 2;
  return 0;
}

function camryXV50Exterior(x, y, z, shoulder, p) {
  if (x + p.half < 0.19 && z > 0.66 && z < 0.84 && y > 0.432 && y < 0.459) return 8;
  if (p.half - x < 0.16 && y < 0.292 && z < 0.74) return DARK_GRILLE_BAR;
  return 0;
}

export class BodyShape {
  constructor(spec) {
    this.type = PROFILES[spec.body] ? spec.body : 'sedan';
    const p = this.p = MODEL_PROFILES[spec.id] || PROFILES[this.type];
    const [L, W, H, WB] = (spec.dims || []).map(value => value / 1000);
    this.L = L || p.half * 2; this.Wd = W || p.W * 2; this.Hd = H || p.H; this.WB = WB || this.L * 0.58;
    this.componentPositions = spec.component_positions || {};
    this.sx = this.L / 2 / p.half; this.sy = this.Hd / p.H; this.sz = this.Wd / 2 / p.W;
    const overhang = this.L - this.WB;
    const frontOverhang = p.frontOverhang ? p.frontOverhang * this.sx : overhang * (this.type === 'suv' ? 0.47 : 0.44);
    this.wf = this.L / 2 - frontOverhang;
    this.wr = this.wf - this.WB;
    this.wheelR = this.type === 'suv' ? 0.36 + (this.Hd - 1.6) * 0.1 :
      this.type === 'hatchback' ? 0.3 : 0.3 + (this.L - 4.2) * 0.06;
    this.wheelR = p.wheelR || Math.max(0.29, Math.min(0.42, this.wheelR));
    this.track = this.Wd / 2 - 0.13;
  }
  componentX(zone, fallback) {
    const position = this.componentPositions[zone];
    return Number.isFinite(position) ? position * this.L : fallback;
  }
  yTop(x) { return Math.max(spline(this.p.top, x), spline(this.p.sho, x) + 0.02); }
  ySho(x) { return spline(this.p.sho, x); }
  halfW(x) {
    const u = Math.min(1, Math.abs(x) / this.p.half);
    const e = x > 0 ? this.p.planFront : this.p.planRear;
    const width = this.p.planWidth ? this.p.W * spline(this.p.planWidth, x) : this.p.W;
    return width * Math.pow(Math.max(0, 1 - Math.pow(u, e)), 1 / e);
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
    const points = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal').getSpacedPoints(N - 1);
    if ((this.p.exterior || this.p === BMW_F90) && w > 0) {
      const hood = smooth(0.88, 1.28, x) * (1 - smooth(2.02, 2.39, x));
      const doors = smooth(-1.45, -1.08, x) * (1 - smooth(0.64, 1.10, x));
      for (const point of points) {
        const f90 = this.p === BMW_F90;
        const ridge = f90 ? lerp(0.59, 0.40, smooth(1.0, 2.30, x)) : 0.57;
        const crease = Math.exp(-(((point.z / w - ridge) / (f90 ? 0.10 : 0.16)) ** 2));
        point.y = Math.min(yt, point.y + 0.022 * hood * crease * smooth(ys - 0.018, yt, point.y));
        const shoulderLine = Math.exp(-(((point.y - ys + 0.11) / (f90 ? 0.030 : 0.047)) ** 2));
        point.z = Math.min(w, point.z + 0.016 * doors * shoulderLine * smooth(0.90, 1, point.z / w));
        if (f90) {
          const altitude = (point.y - yb) / Math.max(0.02, ys - yb);
          const rocker = smooth(0.82, 0.99, point.z / w) * (1 - smooth(0.32, 0.78, altitude));
          point.z *= 1 - 0.035 * rocker;
        }
      }
    }
    if (w > 0) this.p.contour?.(points, {x, w, ys, yt, camryHybrid: this.p.camryHybrid});
    return points.map(point => new THREE.Vector3(x, point.y, point.z));
  }

  material(x, y, z, grille) {
    const p = this.p, half = p.half;
    const w = this.halfW(x), ys = this.ySho(x), yt = this.yTop(x), yb = this.yBot(x), g = this.gh(x);
    let m = 0;
    if (y < yb + 0.012) return 3;
    if (p.exterior) m = p.exterior(x, y, z, ys, p);
    else if (p !== BMW_F90 && !p.details) {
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
    }
    // greenhouse
    if (g > 0.45 && y > ys + 0.03) {
      const roof = yt > p.roofY && z < w * 0.62 && y > yt - 0.035;
      if (p.contour === shapeModernCamry) return roof ? DARK_GRILLE_BAR : 0;
      if (p === BMW_F90) {
        if (roof) return DARK_GRILLE_BAR;
        const aboveSill = smooth(0.99, 1.41, y);
        const aPillar = lerp(0.87, 0.34, aboveSill);
        const cPillar = lerp(-1.46, -0.79, aboveSill);
        if (z > w * 0.63 && (x > aPillar - 0.024 || x < cPillar + 0.066)) return 0;
        if (z > w * 0.70 && (Math.abs(x + 0.25) < 0.027 || y < ys + 0.052)) return 2;
        return 1;
      }
      const aPillar = x > p.aStart && x < p.aEnd && z > w * 0.6 && z < w * 0.78;
      const cPillar = p.cPillar && x < p.cPillar[1] && x > p.cPillar[0] && z > w * 0.55 && z < w * 0.8;
      let rear = false;
      if (x < p.glassRear && z >= w * 0.75) rear = true;
      if (p.rearGlassX !== null && x < p.rearGlassX) rear = !(z < w * 0.72 && y > ys + 0.06 && y < yt - 0.06);
      const bPillar = p.bPillars.some(b => Math.abs(x - b) < 0.05) && z > w * 0.7;
      m = roof && p.carbonRoof ? DARK_GRILLE_BAR : roof || aPillar || cPillar || rear ? 0 : (bPillar ? 2 : 1);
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
    const engine = this.componentX('engine', this.wf - 0.2);
    const cooling = this.componentX('cooling', front - 0.18);
    return {
      engine: new THREE.Vector3(engine, hood(engine) + 0.03, 0.05),
      cooling: new THREE.Vector3(cooling, shoulder(cooling) - 0.16, 0),
      battery: new THREE.Vector3(this.wf - 0.05, hood(this.wf - 0.05) + 0.03, this.Wd * 0.26),
      gearbox: new THREE.Vector3(this.componentX('gearbox', cabin - 0.25), 0.42 * sy, 0),
      steering: new THREE.Vector3(cabin - 0.25, shoulder(cabin) + 0.08, this.Wd * 0.2),
      climate: new THREE.Vector3(cabin - 0.15, shoulder(cabin) + 0.02, 0),
      fuel: new THREE.Vector3(this.componentX('fuel', this.wr + 0.45), 0.38 * sy, this.Wd * 0.1),
      exhaust: new THREE.Vector3(rear + 0.08, (this.p.bot[1][1] + 0.06) * sy, this.Wd * 0.27),
      brakes_front: new THREE.Vector3(this.wf, this.wheelR, this.track + 0.14),
      brakes_rear: new THREE.Vector3(this.wr, this.wheelR, this.track + 0.14),
      suspension: new THREE.Vector3(this.wf, this.wheelR * 2.05, this.track + 0.06),
    };
  }
}

export function buildTyre(r, width, material, rim = r * 0.68) {
  const profile = [];
  for (let k = 0; k <= 16; k++) {
    const a = -Math.PI / 2 + Math.PI * k / 16;
    profile.push(new THREE.Vector2(r - 0.035 + Math.cos(a) * 0.035, Math.sin(a) * (width / 2)));
  }
  profile.unshift(new THREE.Vector2(rim, -width / 2 + 0.01));
  profile.push(new THREE.Vector2(rim, width / 2 - 0.01));
  return new THREE.Mesh(new THREE.LatheGeometry(profile, 64), material);
}

export function buildWheel(r, width, mats, spokes, paired = true) {
  const g = new THREE.Group();
  const rim = r * 0.68;
  g.add(buildTyre(r, width, mats.tyre, rim));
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

function addCamryBadge(car, shape, mats) {
  // Three small metallic ovals remain readable against the dark upper grille.
  const badge = new THREE.Group();
  badge.name = 'Camry front badge';
  badge.rotation.y = Math.PI / 2;
  badge.position.set(shape.L / 2 + 0.002, shape.p.badgeY * shape.sy, 0);
  for (const [width, height] of [[0.064, 0.039], [0.027, 0.037], [0.043, 0.019]]) {
    const oval = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 28), mats.chrome);
    oval.scale.set(width, height, 0.04);
    badge.add(oval);
  }
  car.add(badge);
}

function addBmwBadge(car, shape, mats) {
  const badge = new THREE.Group();
  badge.name = 'BMW front badge';
  badge.rotation.y = Math.PI / 2;
  badge.position.set(shape.L / 2 + 0.002, 0.789 * shape.sy, 0);
  badge.add(new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.003, 6, 36), mats.chrome));
  badge.add(new THREE.Mesh(new THREE.CircleGeometry(0.036, 36), mats.trim));
  for (let quarter = 0; quarter < 4; quarter++) {
    const sector = new THREE.Mesh(new THREE.CircleGeometry(0.026, 12, quarter * Math.PI / 2, Math.PI / 2),
      quarter % 2 ? mats.chrome : mats.caliper);
    sector.position.z = 0.002;
    badge.add(sector);
  }
  car.add(badge);
}

function addBmwKidneys(car, shape, mats) {
  const outline = new THREE.Shape();
  outline.moveTo(0.034, 0.693);
  outline.quadraticCurveTo(0.034, 0.78, 0.071, 0.78);
  outline.quadraticCurveTo(0.225, 0.787, 0.283, 0.759);
  outline.quadraticCurveTo(0.311, 0.744, 0.299, 0.712);
  outline.lineTo(0.277, 0.662);
  outline.quadraticCurveTo(0.265, 0.637, 0.239, 0.634);
  outline.lineTo(0.064, 0.644);
  outline.quadraticCurveTo(0.034, 0.646, 0.034, 0.693);
  const trace = outline.getSpacedPoints(50).slice(0, -1).map(({ x, y }) => new THREE.Vector3(x, y, 0.004));
  const frame = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trace, true), 64, 0.007, 8, true);
  const face = new THREE.ShapeGeometry(outline, 20);
  const chrome = new THREE.MeshStandardMaterial({
    name: 'kidney grille surround', color: 0xa9aeb7, metalness: 0.48, roughness: 0.26,
  });
  for (const side of [-1, 1]) {
    const grille = new THREE.Group();
    grille.name = 'front kidney grille';
    grille.position.x = shape.L / 2 + 0.004;
    grille.scale.set(side * shape.sz, shape.sy, shape.sx);
    grille.rotation.y = Math.PI / 2;
    grille.add(new THREE.Mesh(face, mats.trim), new THREE.Mesh(frame, chrome));
    for (let index = 0; index < 7; index++) {
      const x = 0.062 + index * 0.034;
      const height = index === 6 ? 0.095 : 0.116;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.008, height, 0.008), mats.rimDark);
      slat.position.set(x, 0.709, 0.005);
      grille.add(slat);
    }
    car.add(grille);
  }
}

function addDoorSeams(car, shape, side, material) {
  const [pillar] = shape.p.bPillars;
  for (const [top, bottom] of [[shape.p.aEnd - 0.14, shape.p.aEnd - 0.22], [pillar, pillar - 0.025], [-1.16, -0.88]]) {
    const points = [];
    for (let sample = 0; sample <= 12; sample++) {
      const progress = sample / 12;
      const x = lerp(top, bottom, progress);
      const y = lerp(shape.ySho(x) - 0.028, Math.max(shape.yBot(x) + 0.045, 0.28), progress);
      const section = shape.section(x, 48);
      let edge = 0;
      for (let i = 1; i < section.length; i++) {
        const a = section[i - 1], b = section[i];
        if (a.y === b.y || y < Math.min(a.y, b.y) || y > Math.max(a.y, b.y)) continue;
        edge = Math.max(edge, lerp(a.z, b.z, (y - a.y) / (b.y - a.y)));
      }
      points.push(shape.real(x, y, side * (edge + 0.0015)));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    car.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0025, 5), material));
  }
}

export function buildProceduralCar(spec) {
  const shape = new BodyShape(spec);
  const mats = materials(new THREE.Color(spec.color || '#1d2c4c'));
  const car = new THREE.Group();
  const f90 = shape.p === BMW_F90;
  const custom = Boolean(shape.p.exterior || shape.p.details) || f90;
  const camry = Boolean(shape.p.badgeY);
  const modernCamry = shape.p.contour === shapeModernCamry;
  for (const [name, material] of Object.entries(mats)) material.name = name;
  const order = [mats.paint, mats.glass, mats.trim, mats.under, mats.chrome, mats.lamp, mats.tail, mats.led, mats.tailDark, mats.slat];
  if (custom) {
    order[DARK_GRILLE_BAR] = new THREE.MeshStandardMaterial({ name: 'dark grille bar', color: 0x333941, metalness: 0.58, roughness: 0.34 });
    mats.tail.emissiveIntensity = 0.38;
  }
  if (f90) {
    mats.caliper.color.setHex(0x2e69b3);
    mats.rim.color.setHex(0xb2b6bf);
    mats.rim.metalness = 0.65;
    mats.rim.roughness = 0.24;
    mats.glass.color.setHex(0x141b23);
    mats.glass.roughness = 0.17;
    mats.paint.roughness = 0.27;
  }
  if (modernCamry) {
    mats.glass.color.setHex(0x1c2732);
    mats.glass.roughness = 0.16;
    mats.paint.roughness = 0.29;
    mats.rim.color.setHex(0xb9bec8);
  }
  const geometry = custom ? shape.geometry(spec.grille, 292, 112) : shape.geometry(spec.grille);
  const body = new THREE.Mesh(geometry, order);
  body.name = 'body';
  car.add(body);
  const suv = shape.type === 'suv';
  for (const x of [shape.wf, shape.wr]) for (const side of [1, -1]) {
    const rearWidth = x === shape.wr ? shape.p.rearWheelWidth : null;
    const width = rearWidth || shape.p.wheelWidth || (suv ? 0.26 : 0.23);
    const spokes = shape.p.spokes || (suv ? 6 : 10);
    const w = modernCamry ? buildCamryWheel(shape.wheelR, width, mats, buildTyre, shape.p.camryHybrid) :
      buildWheel(shape.wheelR, width, mats, spokes, shape.p.pairedSpokes ?? !suv);
    if (custom) w.name = x === shape.wf ? 'front wheel' : 'rear wheel';
    w.rotation.x = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    w.position.set(x, shape.wheelR, side * shape.track);
    car.add(w);
  }
  for (const side of [1, -1]) {
    const mirrorX = shape.p.aEnd * shape.sx - 0.15;
    const mirror = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 12), f90 ? mats.trim : mats.paint);
    mirror.scale.set(0.75, 0.6, 1.1);
    mirror.position.set(mirrorX, shape.ySho(mirrorX / shape.sx) * shape.sy + 0.07, side * (shape.Wd / 2 + 0.06));
    car.add(mirror);
    if (custom) {
      const support = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.038, 0.23), mats.trim);
      support.position.set(mirrorX + 0.024, mirror.position.y - 0.045, side * (shape.Wd / 2 - 0.055));
      car.add(support);
      if (!modernCamry) addDoorSeams(car, shape, side, mats.trim);
    }
    for (const dx of [0.42, -0.62]) {
      const X = dx * shape.sx;
      const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.1, 4, 8), f90 ? mats.paint : mats.chrome);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(X, shape.ySho(dx) * shape.sy - 0.07, side * shape.halfW(dx) * shape.sz * 0.997);
      car.add(handle);
    }
    if (shape.p.exhaust !== false) {
      for (const offset of f90 ? [-0.053, 0.053] : [0]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.13, 24, 1, true), mats.rimDark);
        pipe.name = 'rear exhaust';
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(-shape.L / 2 + 0.056, (shape.p.bot[1][1] + 0.06) * shape.sy, side * (shape.Wd * 0.27 + offset));
        const lip = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.004, 6, 24), mats.chrome);
        lip.rotation.y = Math.PI / 2;
        lip.position.copy(pipe.position).x -= 0.065;
        car.add(pipe, lip);
      }
    }
  }
  if (f90) {
    addBmwBadge(car, shape, mats);
    addBmwKidneys(car, shape, mats);
    addF90ExteriorDetails(car, shape, mats);
  }
  if (camry) addCamryBadge(car, shape, mats);
  shape.p.details?.(car, shape, mats, body);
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
  const engineX = shape.componentX('engine', shape.wf - 0.15);
  const engineCoverY = shape.yTop(shape.componentX('engine', shape.wf - 0.2) / shape.sx) * sy;
  const coolingX = shape.componentX('cooling', shape.L / 2 - 0.25);
  const coolingY = coolingX < 0 ? shape.yTop(coolingX / shape.sx) * sy : hoodY;
  make('engine', new THREE.BoxGeometry(0.62, Math.max(0.3, engineCoverY - 0.55), 0.62), new THREE.Vector3(engineX, (engineCoverY + 0.42) / 2, 0));
  make('cooling', new THREE.BoxGeometry(0.06, 0.38, 0.9), new THREE.Vector3(coolingX, coolingY - 0.3, 0));
  make('battery', new THREE.BoxGeometry(0.26, 0.18, 0.18), new THREE.Vector3(shape.wf - 0.05, hoodY - 0.16, shape.Wd * 0.26));
  const gearbox = make('gearbox', new THREE.CylinderGeometry(0.15, 0.11, 0.7, 24), new THREE.Vector3(shape.componentX('gearbox', shape.wf - 0.75), 0.42 * sy, 0));
  gearbox.rotation.z = Math.PI / 2;
  make('fuel', new THREE.BoxGeometry(0.55, 0.22, 0.9), new THREE.Vector3(shape.componentX('fuel', shape.wr + 0.45), 0.36 * sy, 0));
  const tailpipeX = -shape.L / 2 + 0.05;
  const exhaustStartX = shape.componentX('engine', shape.wf - 0.4);
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(exhaustStartX, 0.3 * sy, 0.1),
    new THREE.Vector3(exhaustStartX < 0 ? lerp(exhaustStartX, tailpipeX, 0.33) : 0, 0.24 * sy, 0.15),
    new THREE.Vector3(exhaustStartX < 0 ? lerp(exhaustStartX, tailpipeX, 0.67) : shape.wr, 0.26 * sy, 0.3),
    new THREE.Vector3(tailpipeX, (shape.p.bot[1][1] + 0.06) * sy, shape.Wd * 0.27),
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
