// 3D viewer: loads a .glb model from the catalog or builds a procedural body, highlights diagnosis zones.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { BodyShape, buildInternals, buildProceduralCar, buildTyre, buildWheel, materials } from './car-body.js?v=2';
import { restoreBmwF10 } from './bmw-f10.js?v=2';

const LEVEL_COLORS = { high: '#e5484d', medium: '#f5a524', low: '#f5a524', ok: '#30a46c' };
const PAINT_NAME = /paint|body|carpaint|car_paint|exterior|kuzov|shell|coat/i;
const NOT_PAINT = /glass|window|windscreen|tire|tyre|rubber|chrome|light|lamp|interior|seat|black|plastic|grill|mirror_glass|rim|wheel|brake|disc|caliper|logo|badge|plate/i;
const KIA_K5_WHEELLESS_GLB = '98b27f2c284146b7b64698f094c0f7d5';
const BMW_E39_WHEELLESS_GLB = 'e36c10b0969945b99208089f0923dca5';
const PRADO_150_WHEELLESS_GLB = '0790bb931fda440da8404c9d6ec97f9a';
const LADA_NIVA_OVERSIZED_GLB = 'c711a9840d494535968e3cee0ec4588c';
const PORSCHE_911_TURBO_S_GLB = '877b1bc1739f4a2bb65d62fd7ffd9f75';
const LEXUS_IS_F_GLB = '9da178e523944b37bf70e2594e430c6d';
const CLS_63_GLB = '16da1acd0ca741819a6d349fe6db1efc';
const E39_DETACHED_WHEEL = new Set(['Object_2', 'Object_3', 'Object_13', 'Object_18', 'Object_20',
  'Object_22', 'Object_38', 'Object_48', 'Object_60']);
const PRADO_BODY = new Set(['Object_12', 'Object_16', 'Object_17', 'Object_18', 'Object_19', 'Object_20']);
const PRADO_GLASS = new Set(['Object_11', 'Object_21', 'Object_32']);
const NIVA_OVERSIZED_WHEELS = new Set(['Object_4', 'Object_5', 'Object_7', 'Object_8', 'Object_10',
  'Object_11', 'Object_13', 'Object_14']);
// These assets use a specific material name for the painted body shell.
const GLB_BODY_PAINT = {
  '9b211d525797457e988c903f67d0b753': 'Marina_Bay_Blue_Metallic',
  [KIA_K5_WHEELLESS_GLB]: 'insta_ua1k.006',
  [LADA_NIVA_OVERSIZED_GLB]: 'material_3',
  '5ef9b845aaf44203b6d04e2c677e444f': 'primary',
  '77c52584d30847b3a9a62bb36167b614': 'e50MI_1241010001_002',
  'f42d9d13b0404b5b9a2302a4c590a94d': 'sw222_paint',
  [LEXUS_IS_F_GLB]: 'Vehicle_Exterior_mm_ext',
  'models/bmw_m5_f90_2018.glb': 'Vehicle_Exterior_mm_ext',
};

const SCENERY = /floor|ground|plane|backdrop|background|studio|podium|platform|stage|shadow|environment|skybox|turntable/i;
const FRONT_NAME = /head.?light|head.?lamp|front|grill|grille|bonnet|hood|radiator|windshield|windscreen|f_bumper|bumper_f/i;
const REAR_NAME = /tail.?light|tail.?lamp|rear|trunk|boot|exhaust|muffler|r_bumper|bumper_r|licen[cs]e|plate_?b/i;

function meshBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverseVisible(node => {
    if (!node.isMesh || !node.geometry) return;
    // Skinned meshes have their own bounds in the pose shown by the viewer.
    const bounded = node.isSkinnedMesh ? node : node.geometry;
    if (!bounded.boundingBox) bounded.computeBoundingBox();
    box.union(bounded.boundingBox.clone().applyMatrix4(node.matrixWorld));
  });
  return box;
}

// Sample up to ~60k world-space vertices of the visible meshes.
function samplePoints(root) {
  root.updateMatrixWorld(true);
  const points = [];
  const meshes = [];
  root.traverseVisible(node => { if (node.isMesh && node.geometry?.attributes.position) meshes.push(node); });
  const total = meshes.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count, 0) || 1;
  const step = Math.max(1, Math.floor(total / 60000));
  const vector = new THREE.Vector3();
  for (const mesh of meshes) {
    const position = mesh.geometry.attributes.position;
    for (let index = 0; index < position.count; index += step) {
      mesh.getVertexPosition(index, vector).applyMatrix4(mesh.matrixWorld);
      points.push(vector.x, vector.y, vector.z);
    }
  }
  return points;
}

/* Downloaded models face any direction. Put the car on its wheels with the length along X and the
   front (engine) at +X, like the procedural body and the diagnosis hotspots. */
function orient(model, spec) {
  let size = meshBox(model).getSize(new THREE.Vector3());
  // Z-up model exported as Y-up: the car stands on its nose or lies on its side (taller than wide).
  const longest = Math.max(size.x, size.y, size.z);
  if (size.y === longest || size.y > 1.12 * Math.min(size.x, size.z)) {
    model.rotation.x -= Math.PI / 2;
    size = meshBox(model).getSize(new THREE.Vector3());
  }
  if (size.z > size.x) {
    model.rotation.y += Math.PI / 2;
    model.updateMatrixWorld(true);
  }
  // Which end is the front? First the part names, then the shape: the roof sits behind the middle.
  const box = meshBox(model);
  const middle = (box.min.x + box.max.x) / 2;
  const length = box.max.x - box.min.x || 1;
  let front = 0, rear = 0, frontCount = 0, rearCount = 0;
  model.traverse(node => {
    if (!node.isMesh || !node.visible) return;
    const name = `${node.name} ${node.parent?.name || ''} ${[].concat(node.material).map(m => m.name).join(' ')}`;
    const isFront = FRONT_NAME.test(name), isRear = REAR_NAME.test(name);
    if (isFront === isRear) return;
    const x = meshBox(node).getCenter(new THREE.Vector3()).x - middle;
    if (isFront) { front += x; frontCount += 1; } else { rear += x; rearCount += 1; }
  });
  let facesMinusX = null;
  if (frontCount && rearCount) {
    const gap = front / frontCount - rear / rearCount;
    if (Math.abs(gap) > length * 0.2) facesMinusX = gap < 0;
  }
  if (facesMinusX === null) {
    const points = samplePoints(model);
    let top = -Infinity;
    for (let index = 1; index < points.length; index += 3) top = Math.max(top, points[index]);
    const floor = box.min.y, limit = floor + (top - floor) * 0.85;
    let sum = 0, count = 0;
    for (let index = 0; index < points.length; index += 3) {
      if (points[index + 1] >= limit) { sum += points[index] - middle; count += 1; }
    }
    if (count > 20 && Math.abs(sum / count) > length * 0.02) facesMinusX = sum / count > 0;
  }
  if (facesMinusX) model.rotation.y += Math.PI;
  if (spec.flip) model.rotation.y += Math.PI;
  model.updateMatrixWorld(true);
}

function readE39Rim(model, palette, flip) {
  const outer = model.getObjectByName('Object_18');
  const inner = model.getObjectByName('Object_13');
  if (!outer?.isMesh || !inner?.isMesh) return null;
  model.updateWorldMatrix(true, true);

  // The file contains one detached rim assembly. Move its outer face to local +Y,
  // the wheel builder's axis, and keep the original spokes, barrel and brakes.
  const box = meshBox(outer);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  center.z = flip ? box.max.z : box.min.z;
  const axis = new THREE.Vector3(0, 0, flip ? 1 : -1);
  const rotation = new THREE.Quaternion().setFromUnitVectors(axis, new THREE.Vector3(0, 1, 0));
  const toWheel = new THREE.Matrix4().makeRotationFromQuaternion(rotation)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
  const depth = box.clone().union(meshBox(inner)).getSize(new THREE.Vector3()).z;
  const radius = Math.max(size.x, size.y) / 2;
  if (!(radius > 0 && depth > 0)) return null;

  const assembly = new THREE.Group();
  const parts = [[outer, palette.rim], [inner, palette.rimDark], [model.getObjectByName('Object_20'), palette.rim],
    [model.getObjectByName('Object_60'), palette.disc], [model.getObjectByName('Object_38'), palette.caliper]];
  for (const [part, material] of parts) {
    if (!part?.isMesh) continue;
    const geometry = part.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toWheel, part.matrixWorld));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = part.material.name;
    assembly.add(mesh);
  }
  assembly.name = 'Original E39 rim assembly';
  return { assembly, depth, radius };
}

function buildE39RoadWheel(radius, width, palette, template) {
  const wheel = new THREE.Group();
  const rimRadius = radius * 0.69;
  wheel.add(buildTyre(radius, width, palette.tyre, rimRadius * 0.99));
  const originalRim = template.assembly.clone();
  const radialScale = rimRadius / template.radius;
  originalRim.scale.set(radialScale, (width - 0.038) / template.depth, radialScale);
  originalRim.position.y = width / 2 - 0.020;
  for (const part of originalRim.children) {
    if (part.name === 'rotor' || part.name === 'caliper') part.scale.set(1 / radialScale, 1, 1 / radialScale);
  }
  wheel.add(originalRim);
  return wheel;
}

function restoreRoadWheels(wrapper, model, shape, source, flip, shellHeight) {
  let axles;
  let spokes = 5;
  if (source === KIA_K5_WHEELLESS_GLB) {
    // The wheel openings are centered 5 cm forward of the shell's midpoint.
    axles = [shape.WB / 2 + 0.05, -shape.WB / 2 + 0.05].map(x => [x, shape.wheelR, 0.235, shape.track]);
    model.position.y += Math.max(0, shape.Hd - shellHeight);
  } else if (source === BMW_E39_WHEELLESS_GLB) {
    // Both arches share the same centre on each axle. Tuck the wider rear tyre inboard of its lip.
    axles = [[1.500, 0.327, 0.245, 0.755], [-1.310, 0.325, 0.270, 0.745]];
  } else if (source === PRADO_150_WHEELLESS_GLB) {
    // Front and rear cutouts were measured on both sides of this GLB shell.
    axles = [[1.515, 0.380, 0.250, 0.800], [-1.275, 0.380, 0.250, 0.790]];
    model.position.y += 0.11;
    spokes = 6;
  } else if (source === LADA_NIVA_OVERSIZED_GLB) {
    axles = [[1.17, 0.34, 0.21, 0.735], [-1.16, 0.34, 0.21, 0.735]];
    model.traverse(node => { if (node.isMesh && NIVA_OVERSIZED_WHEELS.has(node.name)) node.visible = false; });
    // This particular off-road mesh is too tall and wide even without the oversize tyres.
    const cabin = new THREE.Group();
    wrapper.add(cabin);
    cabin.add(model);
    cabin.scale.set(1, 0.74, 0.82);
    cabin.position.y = -0.097;
  } else return false;

  const palette = materials(0x1f2328);
  const e39Rim = source === BMW_E39_WHEELLESS_GLB ? readE39Rim(model, palette, flip) : null;
  if (source === BMW_E39_WHEELLESS_GLB) {
    model.traverse(node => { if (node.isMesh && E39_DETACHED_WHEEL.has(node.name)) node.visible = false; });
  }
  for (const [index, [x, radius, width, track]] of axles.entries()) {
    for (const side of [-1, 1]) {
      const wheel = e39Rim ? buildE39RoadWheel(radius, width, palette, e39Rim) :
        buildWheel(radius, width, palette, spokes, source !== PRADO_150_WHEELLESS_GLB);
      if (e39Rim || source === PRADO_150_WHEELLESS_GLB) {
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.18, 20), palette.disc);
        hub.position.y = -width / 2 - 0.055;
        hub.name = 'Wheel hub';
        wheel.add(hub);
      }
      wheel.rotation.x = side * Math.PI / 2;
      wheel.position.set(flip ? -x : x, radius, side * track);
      wheel.name = `Restored ${index === 0 ? 'front' : 'rear'} ${side < 0 ? 'left' : 'right'} wheel`;
      wrapper.add(wheel);
    }
  }
  return true;
}

function restoreE39Finishes(material, color) {
  const name = material.name;
  const apply = (tint, metalness, roughness) => {
    material.color.set(tint);
    material.metalness = metalness;
    material.roughness = roughness;
  };
  if (/^body(?:_2)?$/.test(name)) apply(color, 0.56, 0.26);
  else if (/^(?:window|black_glass)$/.test(name)) apply(0x19262f, 0.12, 0.19);
  else if (/tail_light|detail_glass_red|lights_glass/.test(name)) apply(0xa62a24, 0.28, 0.22);
  else if (/head_light|reflector|reverse_light|detail_glass_clear/.test(name)) apply(0xcbd9e7, 0.42, 0.18);
  else if (/rubber|plastic|weatherstrip|black|bumper_frame|bottom|undercarriage|frame|carbon_fiber|leather|cloth|headliner/.test(name)) {
    apply(0x282b31, 0.12, 0.62);
  }
}

// The original CLS export assigns the same gray matte material to these surfaces.
const CLS_FINISHES = {
  GLASS: [0x233342, 0.08, 0.17],
  GRILLE: [0x22272d, 0.14, 0.52],
  SOLID_BLACK: [0x161a1e, 0.08, 0.57],
  PLASTIC: [0x24282d, 0.05, 0.71],
  RUBBER: [0x171b1e, 0, 0.84],
  CARBON: [0x22282e, 0.26, 0.44],
  METAL_PIANO: [0x262c34, 0.44, 0.23],
  METAL_SATIN: [0x9aa2ad, 0.66, 0.39],
  METAL_CHROME: [0xbec9d3, 0.9, 0.2],
  WHEELS_FACE: [0xa1aab4, 0.78, 0.31],
  WHEELS_CHROME: [0xbec9d3, 0.88, 0.26],
  WHEELS_METAL: [0x79838e, 0.7, 0.38],
  WHEELS_BLACK: [0x22272d, 0.2, 0.58],
  TIRES: [0x191c20, 0, 0.87],
};

function restoreClsFinishes(material, color) {
  const finish = material.name === 'PAINT' ? [color, 0.55, 0.31] : CLS_FINISHES[material.name];
  if (!finish) return;
  const [tint, metalness, roughness] = finish;
  material.color.set(tint);
  material.metalness = metalness;
  material.roughness = roughness;
  if (material.name === 'GLASS') {
    material.transparent = true;
    material.opacity = 0.58;
    material.depthWrite = false;
  }
}

const GLB_FINISHES = {
  [BMW_E39_WHEELLESS_GLB]: restoreE39Finishes,
  [CLS_63_GLB]: restoreClsFinishes,
};

function restorePradoFinishes(model, color) {
  const palette = materials(color);
  model.traverseVisible(node => {
    if (!node.isMesh) return;
    if (PRADO_BODY.has(node.name)) node.material = palette.paint;
    else if (PRADO_GLASS.has(node.name)) node.material = palette.glass;
    else if (node.name === 'Object_3') node.material = palette.tailDark;
    else if (node.name === 'Object_13' || node.name === 'Object_14') node.material = palette.trim;
  });
  return palette;
}

function disposeModel(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse(node => {
    if (node.geometry) geometries.add(node.geometry);
    for (const material of [].concat(node.material || [])) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value?.isTexture) textures.add(value);
    }
    material.dispose();
  }
  const images = new Set();
  for (const texture of textures) {
    const image = texture.source?.data;
    if (typeof image?.close === 'function') images.add(image);
    texture.dispose();
  }
  for (const image of images) image.close();
}

function lexusIsFPaint(material) {
  const paint = { value: new THREE.Color() };
  const customPaint = { value: false };
  material.onBeforeCompile = shader => {
    shader.uniforms.isfPaint = paint;
    shader.uniforms.isfCustomPaint = customPaint;
    // The albedo atlas shares the blue body paint with neutral exterior trim.
    shader.fragmentShader = `uniform vec3 isfPaint;
uniform bool isfCustomPaint;
${shader.fragmentShader.replace('#include <map_fragment>', `
  #include <map_fragment>
  if (isfCustomPaint) {
    vec3 pixel = diffuseColor.rgb;
    float blue = step(0.025, pixel.b - pixel.r) * step(0.015, pixel.b - pixel.g);
    float detail = clamp(dot(pixel, vec3(0.2126, 0.7152, 0.0722)) / 0.022, 0.8, 1.2);
    diffuseColor.rgb = mix(pixel, isfPaint * detail, blue);
  }
`)}`;
  };
  return hex => {
    paint.value.set(hex);
    customPaint.value = true;
  };
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(128, 128, 8, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(0,0,0,0.55)');
  gradient.addColorStop(0.5, 'rgba(0,0,0,0.22)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

export class CarViewer {
  constructor(container, { labels = {}, onZoneClick, offset = [0, 0] } = {}) {
    this.container = container;
    this.offset = offset;
    this.labels = labels;
    this.onZoneClick = onZoneClick;
    this.canvas = container.querySelector('canvas');
    this.overlay = container.querySelector('.viewer-hotspots');
    this.fallback = container.querySelector('.viewer-fallback');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.canvas.addEventListener('webglcontextlost', () => {
      this.contextLost = true;
      this.intro?.finish();
      if (this.fallback) this.fallback.hidden = false;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      if (this.fallback) this.fallback.hidden = true;
      this.resize();
      if (this.car) this.applyMode();
      this.frame();
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
    this.camera.position.set(6.2, 2.1, 7.4);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 16;
    this.controls.maxPolarAngle = Math.PI * 0.53;
    this.controls.target.set(0, 0.6, 0);
    this.controls.autoRotateSpeed = 0.6;
    this.controls.addEventListener('start', () => {
      this.cameraTarget = null;
      this.controls.autoRotate = false;
      this.idleSince = Infinity;
    });
    this.controls.addEventListener('end', () => { this.idleSince = performance.now(); });
    this.autoRotate = true;
    this.idleSince = performance.now();
    this.compactViewport = window.matchMedia('(max-width: 760px)');
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.stage = this.container.closest('#car-stage');

    const light = new THREE.DirectionalLight(0xffffff, 1.3);
    light.position.set(1.5, 10, 3);
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    Object.assign(light.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    light.shadow.radius = 8;
    this.scene.add(light);
    const fill = new THREE.DirectionalLight(0xc6d8ff, 0.48);
    fill.position.set(-3, 3, 5);
    this.scene.add(fill);
    const syncTheme = () => {
      const dark = document.documentElement.dataset.theme === 'dark';
      fill.visible = dark;
      this.renderer.toneMappingExposure = dark ? 1.12 : 1;
    };
    window.addEventListener('acd:theme', syncTheme);
    syncTheme();
    this.undersideLight = new THREE.DirectionalLight(0xdde8ff, 1.35);
    this.undersideLight.position.set(0.5, -4, 2);
    this.undersideLight.visible = false;
    this.scene.add(this.undersideLight);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.12 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.floor = floor;
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.y = 0.002;
    this.scene.add(this.contact);

    this.glow = glowTexture();
    this.markers = [];
    this.zones = [];
    this.mode = '3d';
    this.focusedZoneId = null;
    this.color = null;
    this.loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath(new URL('../vendor/three/addons/libs/draco/gltf/', import.meta.url).href);
    this.loader.setDRACOLoader(draco);
    this.cameraTarget = null;

    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    this.visible = true;
    new IntersectionObserver(entries => { this.visible = entries[0].isIntersecting; }).observe(container);
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  resize(pixelRatio = this.renderer.getPixelRatio()) {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    if (!this.intro) this.renderer.setDrawingBufferSize(width, height, pixelRatio);
    const aspect = width / height;
    const changed = Math.abs(this.camera.aspect - aspect) >= 0.01;
    this.camera.aspect = aspect;
    const [x, y] = this.offset || [0, 0];
    if (x || y) this.camera.setViewOffset(width, height, -width * x, -height * y, width, height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    if (changed && this.car) this.applyMode();
  }

  setOffset(x = 0, y = 0, distance = 1) {
    this.offset = [x, y];
    this.resize();
    if (distance !== this.distance) {
      this.distance = distance;
      if (this.car) this.applyMode();
    }
  }

  setVehicle(spec, onReady) {
    const key = JSON.stringify([spec.id, spec.glb, spec.dims, spec.body, spec.flip]);
    if (this.vehicleRequest?.key === key) return this.vehicleRequest.promise;
    if (key === this.vehicleKey && (!spec.glb || this.info?.source === 'glb')) {
      this.vehicleRequest = null;
      return Promise.resolve(this.info);
    }
    this.intro?.finish();
    const request = { key, onReady };
    this.vehicleRequest = request;
    request.promise = this.replaceVehicle(spec, request).finally(() => {
      if (this.vehicleRequest === request) this.vehicleRequest = null;
    });
    return request.promise;
  }

  async replaceVehicle(spec, request) {
    const shape = new BodyShape(spec);
    let car = null;
    let source = 'procedural';
    if (spec.glb) {
      try {
        car = await this.loadGlb(spec, shape);
        source = 'glb';
      } catch (error) {
        console.warn('3D model failed to load, using a procedural body', error);
      }
    }
    if (this.vehicleRequest !== request) {
      if (car) disposeModel(car);
      return null;
    }
    this.shape = shape;
    if (!car) car = buildProceduralCar({ ...spec, color: this.color || spec.color });
    if (this.car) {
      this.scene.remove(this.car);
      disposeModel(this.car);
    }
    this.car = car;
    this.scene.add(car);
    if (this.internals) {
      this.scene.remove(this.internals);
      disposeModel(this.internals);
    }
    this.internals = buildInternals(this.shape);
    this.scene.add(this.internals);
    this.contact.scale.set(this.shape.L * 1.35, this.shape.Wd * 1.7, 1);
    this.anchors = this.shape.anchors();
    if (this.color && (!car.userData.glb || this.userPainted)) this.setColor(this.color, this.userPainted);
    this.applyMode();
    this.setZones(this.zones);
    this.vehicleKey = request.key;
    this.info = { source, wheelsRestored: Boolean(car.userData.wheelsRestored) };
    if (source === 'glb') request.onReady?.(this);
    // Draw the new car before its ready label appears, even if the animation is between frames.
    this.frame();
    return this.info;
  }

  async loadGlb(spec, shape) {
    const gltf = await this.loader.loadAsync(new URL('../' + spec.glb, import.meta.url).href);
    const model = gltf.scene;
    const source = gltf.asset?.extras?.source;
    const sourceId = typeof source === 'string' ? source.match(/[a-f0-9]{32}$/i)?.[0].toLowerCase() : undefined;
    if (sourceId === PORSCHE_911_TURBO_S_GLB) {
      const closedDoor = model.getObjectByName('door_1');
      const openDoor = model.getObjectByName('door_2');
      // Both doors use the same coordinate frame in the neutral pose.
      if (closedDoor && openDoor) {
        openDoor.position.copy(closedDoor.position);
        openDoor.quaternion.copy(closedDoor.quaternion);
        openDoor.scale.copy(closedDoor.scale);
      }
    }
    const wrapper = new THREE.Group();
    wrapper.add(model);
    // Studio floors and backdrops would break the size and the shadow of the car.
    model.traverse(node => {
      if (node.isMesh && SCENERY.test(`${node.name} ${[].concat(node.material).map(m => m.name).join(' ')}`)) node.visible = false;
    });
    const bmwWheelsRestored = spec.id === 'bmw_f10' && restoreBmwF10(gltf, shape, spec.color);
    if (spec.bundled) model.rotation.y = spec.flip ? Math.PI : 0;
    else if (bmwWheelsRestored) model.rotation.y = spec.flip ? -Math.PI / 2 : Math.PI / 2;
    else orient(model, spec);
    let box = meshBox(model);
    const size = box.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.x) || size.x <= 0) throw new Error('3D model has no visible vehicle geometry');
    model.scale.multiplyScalar(shape.L / size.x);
    model.updateMatrixWorld(true);
    box = meshBox(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
    const roadWheelsRestored = restoreRoadWheels(wrapper, model, shape, sourceId, spec.flip, box.max.y - box.min.y);
    const paint = new Set();
    const glass = new Set();
    if (sourceId === PRADO_150_WHEELLESS_GLB) {
      const palette = restorePradoFinishes(model, spec.color);
      paint.add(palette.paint);
      glass.add(palette.glass);
    }
    const meshMaterials = new Set();
    const restoreFinish = GLB_FINISHES[sourceId];
    const bodyPaint = GLB_BODY_PAINT[sourceId] || GLB_BODY_PAINT[spec.glb.split('?')[0]];
    wrapper.traverseVisible(node => {
      if (!node.isMesh) return;
      node.castShadow = node.receiveShadow = true;
      for (const material of [].concat(node.material)) {
        const { name } = material;
        if (restoreFinish && !meshMaterials.has(material)) {
          restoreFinish(material, spec.color);
          meshMaterials.add(material);
        }
        if (/glass|window|windscreen/i.test(name)) glass.add(material);
        if (bodyPaint ? name === bodyPaint : PAINT_NAME.test(name) && !NOT_PAINT.test(name)) paint.add(material);
      }
    });
    const [firstPaint] = paint;
    const tintBody = sourceId === LEXUS_IS_F_GLB && firstPaint?.map ? lexusIsFPaint(firstPaint) : null;
    wrapper.userData = { paint: tintBody ? [] : [...paint], tintBody, glass: [...glass], glb: true,
      wheelsRestored: bmwWheelsRestored || roadWheelsRestored };
    return wrapper;
  }

  setColor(hex, user = false) {
    this.color = hex;
    if (user) this.userPainted = true;
    if (this.car?.userData.glb && !this.userPainted) return; // keep the real paint of a downloaded model
    this.car?.userData.tintBody?.(hex);
    for (const material of this.car?.userData.paint || []) material.color?.set(hex);
  }

  setZones(zones = []) {
    this.zones = zones;
    const focusCleared = this.focusedZoneId && !zones.some(zone => zone.id === this.focusedZoneId);
    if (focusCleared) this.focusedZoneId = null;
    for (const marker of this.markers) {
      this.scene.remove(marker.sprite);
      marker.sprite.material.dispose();
      marker.element.remove();
    }
    this.markers = [];
    if (!this.anchors) return;
    for (const zone of zones) {
      const anchor = this.anchors[zone.id];
      if (!anchor) continue;
      const color = LEVEL_COLORS[zone.level] || LEVEL_COLORS.medium;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glow, color, blending: THREE.AdditiveBlending, depthTest: false, transparent: true,
      }));
      sprite.position.copy(anchor);
      sprite.renderOrder = 10;
      this.scene.add(sprite);
      const element = document.createElement('button');
      element.type = 'button';
      element.className = `hotspot level-${zone.level}`;
      const dot = document.createElement('span');
      dot.className = 'hotspot-dot';
      const label = document.createElement('span');
      label.className = 'hotspot-label';
      const title = document.createElement('strong');
      title.textContent = this.labels.zone?.(zone.id) || zone.id;
      const caption = document.createElement('small');
      caption.textContent = this.labels.level?.(zone.level) || zone.level;
      label.append(title, caption);
      element.append(dot, label);
      element.addEventListener('click', () => this.onZoneClick?.(zone));
      this.overlay.append(element);
      this.markers.push({ sprite, element, anchor, zone });
    }
    this.updateFocusedMarkers();
    this.paintInternals();
    if (focusCleared) this.applyMode();
  }

  updateFocusedMarkers() {
    for (const { element, zone } of this.markers) {
      const focused = zone.id === this.focusedZoneId;
      element.classList.toggle('is-focused', focused);
      element.setAttribute('aria-pressed', String(focused));
    }
  }

  paintInternals() {
    if (!this.internals) return;
    const levels = Object.fromEntries(this.zones.map(zone => [zone.id, zone.level]));
    for (const part of this.internals.children) {
      const level = levels[part.userData.zone] || (part.userData.zone === 'brakes_rear' ? levels.brakes_front : undefined);
      part.material.color.set(level ? LEVEL_COLORS[level] : '#9aa3b2');
      part.material.emissive?.set(level ? LEVEL_COLORS[level] : '#000000');
      part.material.emissiveIntensity = level ? 0.35 : 0;
    }
  }

  setMode(mode, zoneId = null) {
    if (this.intro && mode === this.mode && zoneId === this.focusedZoneId) return;
    this.intro?.finish();
    this.mode = mode;
    this.focusedZoneId = zoneId;
    this.updateFocusedMarkers();
    this.applyMode();
  }

  applyMode() {
    if (!this.car) return;
    const xray = this.mode === 'xray';
    const engine = this.mode === 'engine';
    const under = this.mode === 'under';
    const fade = xray || engine;
    const materials = new Set();
    this.car.traverse(node => {
      if (node.isMesh || node.isLine) {
        for (const material of [].concat(node.material)) materials.add(material);
      }
    });
    for (const material of materials) {
      if (material.userData.baseOpacity === undefined) {
        material.userData.baseOpacity = material.opacity;
        material.userData.baseTransparent = material.transparent;
        material.userData.baseDepthWrite = material.depthWrite;
      }
      material.transparent = fade || material.userData.baseTransparent;
      material.opacity = fade ? material.userData.baseOpacity * (xray ? 0.14 : 0.22) : material.userData.baseOpacity;
      material.depthWrite = !fade && material.userData.baseDepthWrite;
      material.needsUpdate = true;
    }
    this.internals.visible = fade;
    const s = this.shape;
    this.floor.visible = this.contact.visible = !under;
    this.undersideLight.visible = under;
    this.renderer.shadowMap.needsUpdate = true;
    const engineX = this.anchors.engine.x;
    const engineSide = engineX < 0 ? -1 : 1;
    const targets = {
      '3d': [new THREE.Vector3(6.2, 2.1, 7.4), new THREE.Vector3(0, 0.6, 0)],
      xray: [new THREE.Vector3(4.8, 3.6, 6.4), new THREE.Vector3(0, 0.5, 0)],
      engine: [new THREE.Vector3(engineX + engineSide * 2.6, 2.2, 2.2), new THREE.Vector3(engineX + engineSide * 0.1, 0.7, 0)],
      under: [new THREE.Vector3(3.2, -4.3, 5.8), new THREE.Vector3(0, 0.35, 0)],
    };
    const [position, target] = targets[this.mode] || targets['3d'];
    const framing = under ? 1.18 : this.mode === '3d' && this.car.userData.wheelsRestored ? 1.08 : 1;
    const fit = Math.max(0.81, 1.33 / this.camera.aspect);
    const scale = Math.max(1, s.L / 4.9) * (this.distance || 1) * framing * fit;
    const anchor = this.anchors?.[this.focusedZoneId];
    const offset = position.sub(target);
    const distance = offset.length() * scale * (anchor ? 0.72 : 1);
    const aim = anchor || target;
    offset.setLength(THREE.MathUtils.clamp(distance, this.controls.minDistance, this.controls.maxDistance));
    this.cameraTarget = { position: offset.add(aim), target: aim };
    this.controls.autoRotate = false;
    this.controls.maxPolarAngle = Math.PI * (under ? 0.72 : 0.53);
    this.idleSince = performance.now();
  }

  setAutoRotate(enabled) {
    this.autoRotate = enabled;
    if (!enabled) this.controls.autoRotate = false;
  }

  frame() {
    if (this.intro) {
      this.intro.frame();
      return;
    }
    if (!this.visible || document.hidden || this.contextLost) return;
    const time = this.clock.getElapsedTime();
    const elapsed = time - (this.lastFrameTime ?? time);
    this.lastFrameTime = time;
    if (this.cameraTarget) {
      const amount = this.reducedMotion.matches ? 1 : 1 - Math.exp(-7 * elapsed);
      this.camera.position.lerp(this.cameraTarget.position, amount);
      this.controls.target.lerp(this.cameraTarget.target, amount);
      if (this.camera.position.distanceTo(this.cameraTarget.position) < 0.02 &&
          this.controls.target.distanceTo(this.cameraTarget.target) < 0.02) {
        this.camera.position.copy(this.cameraTarget.position);
        this.controls.target.copy(this.cameraTarget.target);
        this.cameraTarget = null;
      }
    }
    const compact = this.compactViewport.matches && this.stage && this.stage.dataset.controlsExpanded !== 'true';
    this.controls.autoRotate = this.autoRotate && this.mode === '3d' && !this.anchors?.[this.focusedZoneId] &&
      !compact && !this.reducedMotion.matches &&
      !this.cameraTarget && performance.now() - this.idleSince > 4000;
    this.controls.update();
    if (this.markers.length) this.camera.updateMatrixWorld();
    const width = this.container.clientWidth, height = this.container.clientHeight;
    for (const [index, marker] of this.markers.entries()) {
      const pulse = this.reducedMotion.matches ? 0.55 : 0.55 + 0.18 * Math.sin(time * 3 + index);
      marker.sprite.scale.setScalar(marker.zone.level === 'high' ? pulse * 1.25 : pulse);
      const point = marker.anchor.clone().project(this.camera);
      const visible = point.z >= -1 && point.z <= 1 && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1;
      const x = (point.x + 1) / 2 * width;
      marker.element.style.transform = `translate(${x}px, ${(1 - point.y) / 2 * height}px)`;
      if (!marker.labelWidth) marker.labelWidth = marker.element.lastChild?.offsetWidth || 0;
      marker.element.classList.toggle('is-flipped', x + 26 + marker.labelWidth > width);
      marker.element.hidden = !visible;
    }
    this.renderer.render(this.scene, this.camera);
  }

  snapshot() {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  }
}

export function webglAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

export function drawVehiclePreview(canvas, spec) {
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) return;
  const shape = new BodyShape(spec);
  const { width, height } = canvas;
  const scale = Math.min(width * 0.82 / shape.L, height * 0.68 / shape.Hd);
  const road = (height + shape.Hd * scale) / 2;
  const point = (x, y) => [width / 2 + x * scale, road - y * scale];
  const ref = (x, y) => point(x * shape.sx, y * shape.sy);
  const samples = Array.from({ length: 101 }, (_, i) => shape.p.half * (i / 50 - 1));
  const polygon = (points, fill, stroke) => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  };
  ctx.clearRect(0, 0, width, height);
  polygon([...samples.map(x => ref(x, shape.yTop(x))),
    ...[...samples].reverse().map(x => ref(x, shape.yBot(x)))], spec.color || '#506781', 'rgba(35, 48, 63, .52)');
  const windowStart = shape.p.glassRear;
  const windowEnd = shape.p.aEnd;
  const windows = samples.filter(x => x >= windowStart && x <= windowEnd);
  const sill = x => shape.ySho(x) + 0.033;
  polygon([...windows.map(x => ref(x, Math.max(sill(x), shape.yTop(x) - 0.052))),
    ...[...windows].reverse().map(x => ref(x, sill(x)))], '#243145');
  for (const axle of [shape.wf, shape.wr]) {
    for (const [factor, fill] of [[1, '#171d26'], [0.65, '#b8c3d2'], [0.23, '#576579']]) {
      ctx.beginPath();
      ctx.arc(...point(axle, shape.wheelR), shape.wheelR * scale * factor, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    }
  }
}
