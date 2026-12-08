import * as THREE from 'three';

const profile = [
  [-1, 1], [-1, -0.28], [-0.77, -0.77], [-0.39, -1],
  [0.39, -1], [0.77, -0.77], [1, -0.28], [1, 1],
];
const bays = [0.06, 0.085, 0.12, 0.17, 0.24, 0.34, 0.48, 0.68, 0.82, 1];

function polygon(context, points) {
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.closePath();
}

function paintHeadlight(context, project, anchor, spread) {
  const forward = Math.sign(anchor.x);
  const road = (distance, lateral = 0) =>
    project(anchor.x + forward * distance, 0.012, anchor.z + lateral);
  const lamp = project(anchor.x, anchor.y, anchor.z);
  const near = road(0.04);
  const far = road(2.65, spread);
  const left = road(1.45, spread - 0.67);
  const right = road(1.45, spread + 0.67);
  const x = (near[0] + far[0]) / 2;
  const y = (near[1] + far[1]) / 2;
  const alongX = (far[0] - near[0]) / 2;
  const alongY = (far[1] - near[1]) / 2;
  const acrossX = (right[0] - left[0]) / 2;
  const acrossY = (right[1] - left[1]) / 2;

  context.save();
  context.globalCompositeOperation = 'screen';
  const scatter = context.createLinearGradient(...lamp, ...far);
  scatter.addColorStop(0, '#cfe8ff20');
  scatter.addColorStop(0.28, '#bddbff11');
  scatter.addColorStop(1, '#bddbff00');
  polygon(context, [lamp, left, far, right]);
  context.fillStyle = scatter;
  context.fill();

  context.transform(alongX, alongY, acrossX, acrossY, x, y);
  const reflection = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  reflection.addColorStop(0, '#e6f5ffb0');
  reflection.addColorStop(0.38, '#d4eaff78');
  reflection.addColorStop(0.7, '#bbdeff38');
  reflection.addColorStop(1, '#aad4ff00');
  context.fillStyle = reflection;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

export function createTunnelHeadlights(car, glowTexture) {
  const headlights = [];
  for (const side of ['L', 'R']) {
    const prefix = `bmw_m5_12_lod0_headlight${side}`;
    const projector = car.getObjectByName(`${prefix}_lights_glass__lights_glass_0`);
    if (!projector?.material?.emissive) continue;

    projector.geometry.computeBoundingBox();
    const anchor = car.worldToLocal(projector.localToWorld(projector.geometry.boundingBox.getCenter(new THREE.Vector3())));
    const inner = car.getObjectByName(`${prefix}_detail_glass_clear__detail_glass_clear_0`);
    const lenses = [projector, inner].filter(mesh => mesh?.material?.emissive).map(mesh => {
      const original = mesh.material;
      const lit = original.clone();
      lit.emissive.setHex(0xcfebff);
      mesh.material = lit;
      return { mesh, original, lit };
    });

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xb2dcff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }));
    halo.position.copy(anchor);
    halo.position.x += Math.sign(anchor.x) * 0.026;
    halo.scale.setScalar(0.38);
    car.add(halo);
    headlights.push({ anchor, halo, lenses });
  }
  if (!headlights.length) return null;
  const point = new THREE.Vector3();

  return {
    update(power) {
      for (const { halo, lenses } of headlights) {
        halo.material.opacity = power * 0.83;
        for (const { lit } of lenses) lit.emissiveIntensity = power * 3.15;
      }
    },
    draw(context, camera, left, centerY, width, height) {
      car.updateWorldMatrix(true, false);
      const project = (x, y, z) => {
        point.set(x, y, z).applyMatrix4(car.matrixWorld).project(camera);
        return [left + (point.x + 1) * width / 2, centerY - point.y * height / 2];
      };
      // The road canvas lies behind the 3D car, so its lights need the same moving viewport.
      for (const { anchor } of headlights) paintHeadlight(context, project, anchor, Math.sign(anchor.z) * 0.25);
    },
    dispose() {
      for (const { halo, lenses } of headlights) {
        halo.removeFromParent();
        halo.material.dispose();
        for (const { mesh, original, lit } of lenses) {
          mesh.material = original;
          lit.dispose();
        }
      }
    },
  };
}

export function drawDriftTunnel(context, approach, departure) {
  const { width, height } = context.canvas;
  const horizonX = width * (0.65 + 0.17 * approach ** 2 + 0.41 * departure);
  const horizonY = height * 0.47;
  const halfWidth = width * (0.51 - 0.1 * approach);
  const ceiling = height * (0.40 - 0.04 * approach);
  const ground = height * (0.48 - 0.14 * approach);
  const project = (x, y, depth) => [
    horizonX + x * halfWidth * depth,
    horizonY + y * (y < 0 ? ceiling : ground) * depth,
  ];
  const ring = depth => profile.map(([x, y]) => project(x, y, depth));
  const surface = (color, points) => {
    polygon(context, points);
    context.fillStyle = color;
    context.fill();
  };

  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#121a27');
  sky.addColorStop(0.49, '#354254');
  sky.addColorStop(0.50, '#273241');
  sky.addColorStop(1, '#141b26');
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);

  const facade = context.createLinearGradient(0, 0, width, height);
  facade.addColorStop(0, '#222936');
  facade.addColorStop(0.67, '#68707a');
  facade.addColorStop(1, '#303b46');
  surface(facade, ring(1.16));
  surface('#111821', ring(1));

  const road = context.createLinearGradient(0, horizonY, 0, height);
  road.addColorStop(0, '#52616a');
  road.addColorStop(0.22, '#26313a');
  road.addColorStop(1, '#202a36');
  surface(road, [project(-0.03, 0, 0.04), project(0.03, 0, 0.04),
    project(1.5, 1.38, 1), project(-1.5, 1.38, 1)]);

  const backlight = context.createRadialGradient(horizonX, horizonY, 0, horizonX, horizonY, halfWidth * 0.5);
  backlight.addColorStop(0, '#a0b8c8a0');
  backlight.addColorStop(0.25, '#5c7888a0');
  backlight.addColorStop(1, '#141e2b00');
  polygon(context, ring(1));
  context.fillStyle = backlight;
  context.fill();

  for (const depth of bays) {
    const points = ring(depth);
    const [bottomLeft, , , roofLeft, roofRight, , , bottomRight] = points;
    polygon(context, points);
    context.strokeStyle = depth === 1 ? '#828993' : '#889aab42';
    context.lineWidth = Math.max(1, width * (depth === 1 ? 0.005 : 0.004 * depth));
    context.stroke();

    const [lampX, lampY] = project(0, -0.93, depth);
    const lampWidth = halfWidth * depth * 0.19;
    const lampHeight = Math.max(0.75, height * depth * 0.006);
    context.shadowColor = '#b6defa';
    context.shadowBlur = 2 + 9 * depth;
    context.fillStyle = '#d3ebf9';
    context.fillRect(lampX - lampWidth / 2, lampY, lampWidth, lampHeight);
    context.shadowBlur = 0;

    if (depth !== 1) {
      const [reflectionX, reflectionY] = project(0, 0.9, depth);
      context.beginPath();
      context.ellipse(reflectionX, reflectionY, halfWidth * depth * 0.45, ground * depth * 0.09, 0, 0, 2 * Math.PI);
      context.fillStyle = '#a8c8d317';
      context.fill();
    }
    if (depth === 1) {
      context.lineWidth *= 0.45;
      context.strokeStyle = '#bac8d265';
      for (const point of [bottomLeft, roofLeft, roofRight, bottomRight]) {
        context.beginPath();
        context.moveTo(horizonX, horizonY);
        context.lineTo(...point);
        context.stroke();
      }
    }
  }

  for (const side of [-1, 1]) {
    const x = side * 0.71;
    surface('#bcc4c04b', [project(x, 0.03, 0.06), project(x + 0.025, 0.03, 0.06),
      project(x + 0.025, 1.19, 1.15), project(x, 1.19, 1.15)]);
  }
  const [nearX, nearY] = project(0, 1.07, 0.96);
  surface('#cfd2c978', [project(-0.012, 0.87, 0.74), project(0.012, 0.87, 0.74),
    [nearX + halfWidth * 0.012, nearY], [nearX - halfWidth * 0.012, nearY]]);
}
