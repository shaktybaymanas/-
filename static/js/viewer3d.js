// 3D viewer: loads a .glb model from the catalog or builds a procedural body, highlights diagnosis zones.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { BodyShape, buildInternals, buildProceduralCar } from './car-body.js';
import { restoreBmwF10 } from './bmw-f10.js';

const LEVEL_COLORS = { high: '#e5484d', medium: '#f5a524', low: '#f5a524', ok: '#30a46c' };
const PAINT_NAME = /paint|body|carpaint|car_paint|exterior|kuzov|shell|coat/i;
const NOT_PAINT = /glass|window|windscreen|tire|tyre|rubber|chrome|light|lamp|interior|seat|black|plastic|grill|mirror_glass|rim|wheel|brake|disc|caliper|logo|badge|plate/i;

const SCENERY = /floor|ground|plane|backdrop|background|studio|podium|platform|stage|shadow|environment|skybox|turntable/i;
const FRONT_NAME = /head.?light|head.?lamp|front|grill|grille|bonnet|hood|radiator|windshield|windscreen|f_bumper|bumper_f/i;
const REAR_NAME = /tail.?light|tail.?lamp|rear|trunk|boot|exhaust|muffler|r_bumper|bumper_r|licen[cs]e|plate_?b/i;

function meshBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse(node => {
    if (!node.isMesh || !node.visible || !node.geometry) return;
    node.geometry.computeBoundingBox?.();
    if (node.geometry.boundingBox) box.union(node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld));
  });
  return box.isEmpty() ? new THREE.Box3().setFromObject(root) : box;
}

// Sample up to ~60k world-space vertices of the visible meshes.
function samplePoints(root) {
  root.updateMatrixWorld(true);
  const points = [];
  const meshes = [];
  root.traverse(node => { if (node.isMesh && node.visible && node.geometry?.attributes.position) meshes.push(node); });
  const total = meshes.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count, 0) || 1;
  const step = Math.max(1, Math.floor(total / 60000));
  const vector = new THREE.Vector3();
  for (const mesh of meshes) {
    const position = mesh.geometry.attributes.position;
    for (let index = 0; index < position.count; index += step) {
      vector.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld);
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
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
    this.camera.position.set(6.2, 2.1, 7.4);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 16;
    this.controls.maxPolarAngle = Math.PI * 0.53;
    this.controls.target.set(0, 0.6, 0);
    this.controls.autoRotateSpeed = 0.6;
    this.controls.addEventListener('start', () => { this.controls.autoRotate = false; this.idleSince = Infinity; });
    this.controls.addEventListener('end', () => { this.idleSince = performance.now(); });
    this.autoRotate = true;
    this.idleSince = performance.now();

    const light = new THREE.DirectionalLight(0xffffff, 1.3);
    light.position.set(1.5, 10, 3);
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    Object.assign(light.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    light.shadow.radius = 8;
    this.scene.add(light);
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

  resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    const [x, y] = this.offset || [0, 0];
    // Shift the car away from text that overlaps the canvas (title on the left, controls at the bottom).
    if (x || y) this.camera.setViewOffset(width, height, -width * x, -height * y, width, height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  setOffset(x = 0, y = 0, distance = 1) {
    this.offset = [x, y];
    this.resize();
    if (distance !== this.distance) {
      this.distance = distance;
      if (this.car) this.applyMode();
    }
  }

  async setVehicle(spec) {
    const key = JSON.stringify([spec.id, spec.glb, spec.dims, spec.body, spec.flip]);
    if (key === this.vehicleKey) return this.info;
    this.vehicleKey = key;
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
    if (key !== this.vehicleKey) return this.info;
    this.shape = shape;
    if (!car) car = buildProceduralCar({ ...spec, color: this.color || spec.color });
    if (this.car) {
      this.scene.remove(this.car);
      this.car.traverse(node => { node.geometry?.dispose?.(); });
    }
    this.car = car;
    this.scene.add(car);
    if (this.internals) this.scene.remove(this.internals);
    this.internals = buildInternals(this.shape);
    this.scene.add(this.internals);
    this.contact.scale.set(this.shape.L * 1.35, this.shape.Wd * 1.7, 1);
    this.anchors = this.shape.anchors();
    if (this.color && (!car.userData.glb || this.userPainted)) this.setColor(this.color, this.userPainted);
    this.applyMode();
    this.setZones(this.zones);
    this.info = { source, wheelsRestored: Boolean(car.userData.wheelsRestored) };
    return this.info;
  }

  async loadGlb(spec, shape) {
    const gltf = await this.loader.loadAsync(new URL('../' + spec.glb, import.meta.url).href);
    const model = gltf.scene;
    const wrapper = new THREE.Group();
    wrapper.add(model);
    // Studio floors and backdrops would break the size and the shadow of the car.
    model.traverse(node => {
      if (node.isMesh && SCENERY.test(`${node.name} ${[].concat(node.material).map(m => m.name).join(' ')}`)) node.visible = false;
    });
    const wheelsRestored = spec.id === 'bmw_f10' && restoreBmwF10(gltf, shape, spec.color);
    if (wheelsRestored) model.rotation.y = spec.flip ? Math.PI / 2 : -Math.PI / 2;
    else orient(model, spec);
    let box = meshBox(model);
    const size = box.getSize(new THREE.Vector3());
    model.scale.multiplyScalar(shape.L / size.x);
    model.updateMatrixWorld(true);
    box = meshBox(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
    const paint = [];
    const glass = [];
    model.traverse(node => {
      if (!node.isMesh) return;
      node.castShadow = node.receiveShadow = true;
      for (const material of [].concat(node.material)) {
        if (/glass|window|windscreen/i.test(material.name)) glass.push(material);
        if (PAINT_NAME.test(material.name) && !NOT_PAINT.test(material.name) && !paint.includes(material)) paint.push(material);
      }
    });
    wrapper.userData = { paint, glass, glb: true, wheelsRestored };
    return wrapper;
  }

  setColor(hex, user = false) {
    this.color = hex;
    if (user) this.userPainted = true;
    if (this.car?.userData.glb && !this.userPainted) return; // keep the real paint of a downloaded model
    for (const material of this.car?.userData.paint || []) material.color?.set(hex);
  }

  setZones(zones = []) {
    this.zones = zones;
    for (const marker of this.markers) {
      this.scene.remove(marker.sprite);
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
    this.paintInternals();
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

  setMode(mode) {
    this.mode = mode;
    this.applyMode();
  }

  applyMode() {
    if (!this.car) return;
    const xray = this.mode === 'xray';
    this.car.traverse(node => {
      if (!node.isMesh) return;
      for (const material of [].concat(node.material)) {
        if (material.userData.baseOpacity === undefined) {
          material.userData.baseOpacity = material.opacity;
          material.userData.baseTransparent = material.transparent;
        }
        material.transparent = xray || material.userData.baseTransparent;
        material.opacity = xray ? 0.14 : material.userData.baseOpacity;
        material.depthWrite = !xray;
        material.needsUpdate = true;
      }
    });
    this.internals.visible = xray || this.mode === 'engine';
    const s = this.shape;
    const showWheelbase = this.mode === 'under' && this.car.userData.wheelsRestored;
    this.floor.visible = this.contact.visible = !showWheelbase;
    this.undersideLight.visible = Boolean(showWheelbase);
    this.renderer.shadowMap.needsUpdate = true;
    const targets = {
      '3d': [new THREE.Vector3(6.2, 2.1, 7.4), new THREE.Vector3(0, 0.6, 0)],
      xray: [new THREE.Vector3(4.8, 3.6, 6.4), new THREE.Vector3(0, 0.5, 0)],
      engine: [new THREE.Vector3(s.wf + 2.4, 2.2, 2.2), new THREE.Vector3(s.wf - 0.1, 0.7, 0)],
      under: [new THREE.Vector3(3.2, showWheelbase ? -4.3 : 0.25, 5.8), new THREE.Vector3(0, 0.35, 0)],
    };
    const [position, target] = targets[this.mode] || targets['3d'];
    const framing = showWheelbase ? 1.18 : this.mode === '3d' && this.car.userData.wheelsRestored ? 1.08 : 1;
    const scale = Math.max(1, s.L / 4.9) * (this.distance || 1) * framing;
    this.cameraTarget = { position: position.clone().multiplyScalar(scale), target };
    this.controls.autoRotate = false;
    this.controls.maxPolarAngle = Math.PI * (showWheelbase ? 0.72 : this.mode === 'under' ? 0.6 : 0.53);
    this.idleSince = performance.now();
  }

  setAutoRotate(enabled) {
    this.autoRotate = enabled;
    if (!enabled) this.controls.autoRotate = false;
  }

  frame() {
    if (!this.visible || document.hidden) return;
    const time = this.clock.getElapsedTime();
    const elapsed = time - (this.lastFrameTime ?? time);
    this.lastFrameTime = time;
    if (this.cameraTarget) {
      const amount = 1 - Math.exp(-7 * elapsed);
      this.camera.position.lerp(this.cameraTarget.position, amount);
      this.controls.target.lerp(this.cameraTarget.target, amount);
      if (this.camera.position.distanceTo(this.cameraTarget.position) < 0.02) {
        this.camera.position.copy(this.cameraTarget.position);
        this.controls.target.copy(this.cameraTarget.target);
        this.cameraTarget = null;
      }
    }
    if (this.autoRotate && !this.cameraTarget && performance.now() - this.idleSince > 4000) this.controls.autoRotate = true;
    this.controls.update();
    const width = this.container.clientWidth, height = this.container.clientHeight;
    for (const [index, marker] of this.markers.entries()) {
      const pulse = 0.55 + 0.18 * Math.sin(time * 3 + index);
      marker.sprite.scale.setScalar(marker.zone.level === 'high' ? pulse * 1.25 : pulse);
      const point = marker.anchor.clone().project(this.camera);
      const visible = point.z < 1;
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
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch {
    return false;
  }
}
