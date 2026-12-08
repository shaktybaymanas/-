import * as THREE from 'three';
import { createTunnelHeadlights, drawDriftTunnel } from './drift-tunnel.js?v=2';

const TUNNEL_DURATION = 2400;
const TUNNEL_DEPARTURE = 520;
const ENTRY_DURATION = 1050;
const ENTRY_SCALE = 0.87;
const DONUT_DURATION = 4100;
const DOCK_DURATION = 1550;
const DOCK_START = ENTRY_DURATION + DONUT_DURATION;
const MAX_DOCK_FRAME = 48;
const DONUT_TURNS = 2;
const DONUT_YAW = -2.73;
const TURN = 2 * Math.PI;
const WHEEL_SPEED = 0.073;
const TUNNEL_WHEEL_TURNS = 15 * TURN;
const WHEEL_DOCK_START = WHEEL_SPEED * DOCK_START;
const WHEEL_STOP = Math.round((WHEEL_DOCK_START + WHEEL_SPEED * DOCK_DURATION / 2) / TURN) * TURN;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const entryStart = new THREE.Vector3(0.715, 0.696, -1.43);
const tunnelPath = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.65, 0.475, -0.89),
  new THREE.Vector3(0.662, 0.49, -0.89),
  new THREE.Vector3(0.69, 0.525, -0.90),
  new THREE.Vector3(0.72, 0.58, -0.99),
  new THREE.Vector3(0.755, 0.648, -1.13),
  new THREE.Vector3(0.742, 0.685, -1.29),
  entryStart,
]);
const entryPath = new THREE.CatmullRomCurve3([
  entryStart,
  new THREE.Vector3(0.67, 0.69, -1.72),
  new THREE.Vector3(0.62, 0.675, -2.03),
  new THREE.Vector3(0.57, 0.66, -2.37),
  new THREE.Vector3(0.50, 0.66, DONUT_YAW),
]);

function addSmoke(layer, x, y, size) {
  const puff = document.createElement('span');
  puff.style.left = `${x}px`;
  puff.style.top = `${y}px`;
  puff.style.width = `${size}px`;
  layer.append(puff);
  puff.animate([
    { opacity: 0.38, transform: 'translate(-50%, -50%) scale(.36)' },
    { opacity: 0.17, offset: 0.52, transform: 'translate(-10%, -72%) scale(1.05)' },
    { opacity: 0, transform: 'translate(65%, -95%) scale(1.55)' },
  ], { duration: 1050, easing: 'ease-out' }).onfinish = () => puff.remove();
}

function setUpDriftSound(dialog, started, signal) {
  const button = dialog.querySelector('.drift-sound');
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) {
    button.hidden = true;
    return;
  }
  const enableLabel = button.querySelector('[data-sound="off"]');
  const disableLabel = button.querySelector('[data-sound="on"]');
  const audioFile = fetch(new URL('../audio/f10-drift-v9.wav', import.meta.url), { signal })
    .then(response => response.ok ? response.arrayBuffer() : null)
    .catch(() => null);
  void audioFile.then(bytes => { if (!bytes && !signal.aborted) button.hidden = true; });
  let context;
  let decoded;
  let playing;
  let request = 0;

  function showPlaying(enabled) {
    enableLabel.hidden = enabled;
    disableLabel.hidden = !enabled;
  }

  function stop() {
    request++;
    showPlaying(false);
    const voice = playing;
    playing = null;
    if (voice && context.state === 'running') {
      const now = context.currentTime;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + 0.04);
      voice.source.stop(now + 0.04);
      return voice;
    }
    return null;
  }

  async function start() {
    const attempt = ++request;
    try {
      context ??= new AudioContext();
      const resumed = context.resume();
      decoded ??= audioFile.then(bytes => bytes && context.decodeAudioData(bytes));
      const [buffer] = await Promise.all([decoded, resumed]);
      if (signal.aborted || attempt !== request) return;
      const offset = (performance.now() - started) / 1000;
      if (!buffer || offset >= buffer.duration) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.connect(gain).connect(context.destination);
      const now = context.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.82, now + 0.035);
      source.onended = () => {
        if (playing?.source !== source) return;
        playing = null;
        showPlaying(false);
      };
      source.start(now, offset);
      playing = { source, gain };
      showPlaying(true);
      dialog.removeEventListener('click', startOnInteraction);
      dialog.removeEventListener('keydown', startOnInteraction);
    } catch {
      if (attempt === request) showPlaying(false);
    }
  }

  function startOnInteraction(event) {
    if (!event.isTrusted || event.defaultPrevented || event.repeat || event.key === 'Escape' ||
        event.ctrlKey || event.metaKey || event.altKey) return;
    const activatesButton = event.type === 'click' || event.key === 'Enter' || event.key === ' ';
    if (activatesButton && event.target.closest?.('button')) return;
    void start();
  }

  button.addEventListener('click', () => {
    if (playing) stop();
    else void start();
  }, { signal });
  signal.addEventListener('abort', () => {
    const voice = stop();
    const close = () => context?.close().catch(() => {});
    if (voice) voice.source.onended = close;
    else close();
  }, { once: true });
  dialog.addEventListener('click', startOnInteraction, { signal });
  dialog.addEventListener('keydown', startOnInteraction, { signal });
  const policy = navigator.getAutoplayPolicy?.('audiocontext');
  if (policy === undefined || policy === 'allowed') void start();
}

export function playF10Drift(viewer, dialog) {
  const { canvas, car, contact, controls, floor, renderer } = viewer;
  if (!dialog?.showModal || !car || viewer.intro || viewer.contextLost || viewer.reducedMotion.matches || document.hidden) return;
  const stage = canvas.parentElement;
  if (!stage.clientWidth || !stage.clientHeight) return;

  try {
    dialog.showModal();
  } catch {
    return;
  }
  const smoke = dialog.querySelector('.drift-smoke');
  const tunnel = document.createElement('canvas');
  tunnel.setAttribute('aria-hidden', 'true');
  const tunnelContext = tunnel.getContext('2d', { alpha: false });
  if (tunnelContext) dialog.insertBefore(tunnel, smoke);
  const actions = dialog.querySelector('.drift-actions');
  const skip = actions.querySelector('.drift-skip');
  const stageCanvasNext = canvas.nextSibling;
  dialog.insertBefore(canvas, actions);
  const camera = viewer.camera.clone();
  const originalPixelRatio = renderer.getPixelRatio();
  const introPixelRatio = Math.min(originalPixelRatio, 1.3);
  const exposure = renderer.toneMappingExposure;
  const floorVisible = floor.visible;
  const floorOpacity = floor.material.opacity;
  const controlsEnabled = controls.enabled;
  const events = new AbortController();
  const { signal } = events;
  const wheels = [];
  car.traverse(part => {
    if (/^bmw_m5_12_wheel_wheel_tire_(?:00[1-3])?$/.test(part.name)) {
      wheels.push({ part, rest: part.quaternion.clone(), front: !/(?:001|003)$/.test(part.name) });
    }
  });
  const spinAxis = new THREE.Vector3(1, 0, 0);
  const steerAxis = new THREE.Vector3(0, 1, 0);
  const spin = new THREE.Quaternion();
  const steer = new THREE.Quaternion();
  const emitter = new THREE.Vector3();
  const pathPoint = new THREE.Vector3();
  const started = performance.now();
  setUpDriftSound(dialog, started, signal);
  let smokeTime = 0;
  let screenWidth = 0;
  let screenHeight = 0;
  let dockTime = 0;
  let lastDockFrame = null;
  let scrollBeforeDock = null;
  let landedFrame = false;
  let headlights = createTunnelHeadlights(car, viewer.glow);

  function removeTunnel() {
    headlights?.dispose();
    headlights = null;
    if (!tunnel.isConnected) return;
    tunnel.remove();
    tunnel.width = tunnel.height = 0;
  }

  function finish() {
    if (!viewer.intro) return;
    viewer.intro = null;
    events.abort();
    car.rotation.y = 0;
    contact.rotation.z = 0;
    for (const { part, rest } of wheels) part.quaternion.copy(rest);
    floor.visible = floorVisible;
    floor.material.opacity = floorOpacity;
    controls.enabled = controlsEnabled;
    removeTunnel();
    renderer.toneMappingExposure = exposure;
    smoke.replaceChildren();
    dialog.style.removeProperty('--drift-veil');
    stage.insertBefore(canvas, stageCanvasNext);
    if (!landedFrame && scrollBeforeDock !== null) {
      window.scrollTo({ top: scrollBeforeDock, behavior: 'instant' });
    }
    if (dialog.open) dialog.close();
    viewer.resize(originalPixelRatio);
    if (viewer.cameraTarget) {
      viewer.camera.position.copy(viewer.cameraTarget.position);
      controls.target.copy(viewer.cameraTarget.target);
      viewer.cameraTarget = null;
    }
    controls.update();
    viewer.idleSince = performance.now();
    renderer.shadowMap.needsUpdate = true;
    if (!viewer.contextLost && stage.clientWidth && stage.clientHeight) {
      renderer.render(viewer.scene, viewer.camera);
    }
  }

  function frame() {
    if (landedFrame) {
      finish();
      return;
    }
    const now = performance.now();
    const elapsed = Math.max(0, now - started);
    const inTunnel = elapsed < TUNNEL_DURATION;
    const approach = Math.min(elapsed / TUNNEL_DURATION, 1);
    const driftElapsed = Math.max(0, elapsed - TUNNEL_DURATION);
    const screen = dialog.getBoundingClientRect();
    let slot = stage.getBoundingClientRect();
    if (!screen.width || !screen.height || !slot.width || !slot.height) {
      finish();
      return;
    }
    if (screenWidth !== screen.width || screenHeight !== screen.height) {
      screenWidth = screen.width;
      screenHeight = screen.height;
      renderer.setDrawingBufferSize(screenWidth, screenHeight, introPixelRatio);
    }
    const departure = smoothstep(driftElapsed, 0, TUNNEL_DEPARTURE);
    renderer.toneMappingExposure = exposure * lerp(0.55, 1, smoothstep(approach, 0.58, 0.99));
    if (driftElapsed >= DOCK_START) {
      // Let the approach play through even if rendering stalls at the end of a lap.
      if (lastDockFrame === null) {
        const roomBelow = viewer.compactViewport.matches ? 76 : 22;
        const overflow = slot.bottom - (screen.bottom - roomBelow);
        if (overflow > 0) {
          scrollBeforeDock = window.scrollY;
          window.scrollTo({ top: scrollBeforeDock + overflow, behavior: 'instant' });
          slot = stage.getBoundingClientRect();
        }
      } else {
        dockTime = Math.min(DOCK_DURATION, dockTime + Math.min(now - lastDockFrame, MAX_DOCK_FRAME));
      }
      lastDockFrame = now;
    }
    const entry = Math.min(driftElapsed / ENTRY_DURATION, 1);
    const orbit = clamp((driftElapsed - ENTRY_DURATION) / DONUT_DURATION, 0, 1);
    const settle = dockTime / DOCK_DURATION;
    const dock = smoothstep(settle, 0, 1);
    const coast = clamp((orbit - 0.82) / 0.18, 0, 1);
    const lapPhase = orbit + 0.18 * coast * coast * (1 - coast);
    const angle = DONUT_TURNS * TURN * (lapPhase - 0.045 * Math.sin(TURN * lapPhase));
    const depth = Math.cos(angle);
    const sideSlip = smoothstep(orbit, 0.52, 0.65) * (1 - smoothstep(orbit, 0.81, 0.95));
    if (inTunnel) tunnelPath.getPoint(approach, pathPoint);
    else entryPath.getPoint(entry, pathPoint);
    const aspect = slot.width / slot.height;
    const heroWidth = Math.min(screenWidth * Math.max(1.04, aspect * 0.64), screenHeight * 1.62);
    const nearScale = inTunnel ? lerp(0.08, ENTRY_SCALE, smoothstep(approach ** 1.45, 0, 1)) :
      lerp(ENTRY_SCALE, 0.78, smoothstep(entry, 0.24, 1));
    const orbitScale = nearScale + 0.07 * (depth - 1) - 0.065 * sideSlip;
    const width = lerp(heroWidth * orbitScale, slot.width, dock);
    const height = width / aspect;
    const arc = Math.sin(Math.PI * settle) ** 2;
    const orbitX = screenWidth * (pathPoint.x - (0.19 + 0.023 * sideSlip) * Math.sin(angle) - 0.045 * arc);
    const orbitY = screenHeight * pathPoint.y + Math.min(screenHeight * 0.11, screenWidth * 0.16) * (depth - 1);
    const centerX = lerp(orbitX, slot.left + slot.width / 2 - screen.left, dock);
    const centerY = lerp(orbitY, slot.top + slot.height / 2 - screen.top, dock);

    const straighten = smoothstep(settle, 0, 0.76);
    car.rotation.y = pathPoint.z * (1 - straighten) - angle - 0.91 * sideSlip;
    contact.rotation.z = car.rotation.y;
    const wheelTurn = inTunnel ? TUNNEL_WHEEL_TURNS * approach * (0.6 + 0.4 * approach) :
      lastDockFrame === null ? WHEEL_SPEED * driftElapsed :
      lerp(WHEEL_DOCK_START, WHEEL_STOP, settle * (2 - settle));
    spin.setFromAxisAngle(spinAxis, -wheelTurn);
    steer.setFromAxisAngle(steerAxis, -(0.34 + 0.19 * sideSlip) * smoothstep(entry, 0, 0.78) * (1 - straighten));
    for (const { part, rest, front } of wheels) {
      part.quaternion.copy(rest);
      if (front) part.quaternion.multiply(steer);
      part.quaternion.multiply(spin);
    }

    // Render to a moving viewport so the last frame matches the real 3D panel.
    camera.copy(viewer.camera);
    camera.position.copy(viewer.cameraTarget?.position ?? viewer.camera.position);
    camera.lookAt(viewer.cameraTarget?.target ?? controls.target);
    camera.updateMatrixWorld();
    const left = centerX - width / 2;
    const bottom = screenHeight - centerY - height / 2;
    if (departure < 1) {
      headlights?.update(1 - departure);
      if (tunnelContext) {
        const tunnelWidth = Math.round(screenWidth);
        const tunnelHeight = Math.round(screenHeight);
        if (tunnel.width !== tunnelWidth || tunnel.height !== tunnelHeight) {
          tunnel.width = tunnelWidth;
          tunnel.height = tunnelHeight;
        }
        drawDriftTunnel(tunnelContext, approach, departure);
        headlights?.draw(tunnelContext, camera, left, centerY, width, height);
        tunnel.style.opacity = String(1 - departure);
      }
    } else if (headlights || tunnel.isConnected) {
      removeTunnel();
    }
    renderer.setViewport(left, bottom, width, height);
    const shadowFade = smoothstep(settle, 0.76, 1);
    if (shadowFade > 0 && floorVisible) {
      if (!floor.visible || settle === 1) renderer.shadowMap.needsUpdate = true;
      floor.visible = true;
      floor.material.opacity = floorOpacity * shadowFade;
    }
    renderer.render(viewer.scene, camera);
    dialog.style.setProperty('--drift-veil', String(1 - smoothstep(settle, 0.26, 1)));

    if (driftElapsed > 190 && driftElapsed < DOCK_START && now - smokeTime > 64 - 20 * sideSlip) {
      smokeTime = now;
      for (const side of [-1, 1]) {
        emitter.set(viewer.shape.wr, 0.08, side * viewer.shape.track);
        car.localToWorld(emitter).project(camera);
        addSmoke(smoke, left + (emitter.x + 1) * width / 2,
          centerY - emitter.y * height / 2, Math.max(65, width * (0.21 + 0.028 * sideSlip)));
      }
    }
    // Present a full frame at the destination before moving the shared canvas back.
    landedFrame = dockTime === DOCK_DURATION;
  }

  function interrupt() {
    if (document.hidden || viewer.reducedMotion.matches) finish();
  }

  viewer.intro = { frame, finish };
  controls.enabled = false;
  floor.visible = false;
  skip.addEventListener('click', finish, { signal });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finish();
  }, { signal });
  dialog.addEventListener('close', finish, { signal });
  document.addEventListener('visibilitychange', interrupt, { signal });
  viewer.reducedMotion.addEventListener('change', interrupt, { signal });
  window.addEventListener('hashchange', finish, { signal });
  window.addEventListener('pagehide', finish, { signal });
}
