import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A cross-section grid limits each projection to the nearby shell triangles.
function outerSurface(geometry, direction, cut, side) {
  const positions = geometry.getAttribute('position');
  const indices = geometry.index.array;
  const depth = i => side ? positions.getZ(i) : positions.getX(i);
  const horizontal = i => side ? positions.getX(i) : positions.getZ(i);
  const cells = new Map();
  const cellSize = 0.08;
  const cellKey = (y, z) => `${y}:${z}`;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
    const x = depth(a), bx = depth(b), cx = depth(c);
    if (Math.max(direction * x, direction * bx, direction * cx) < cut) continue;
    const y = positions.getY(a), z = horizontal(a);
    const by = positions.getY(b) - y, bz = horizontal(b) - z;
    const cy = positions.getY(c) - y, cz = horizontal(c) - z;
    const area = by * cz - bz * cy;
    if (Math.abs(area) < 1e-11) continue;
    const triangle = {x, y, z, dxB: bx - x, dxC: cx - x, by, bz, cy, cz, inverseArea: 1 / area};
    const firstY = Math.floor((y + Math.min(0, by, cy)) / cellSize);
    const lastY = Math.floor((y + Math.max(0, by, cy)) / cellSize);
    const firstZ = Math.floor((z + Math.min(0, bz, cz)) / cellSize);
    const lastZ = Math.floor((z + Math.max(0, bz, cz)) / cellSize);
    for (let row = firstY; row <= lastY; row++) {
      for (let column = firstZ; column <= lastZ; column++) {
        const key = cellKey(row, column);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(triangle);
      }
    }
  }
  return (y, z) => {
    let closest = -Infinity;
    const candidates = cells.get(cellKey(Math.floor(y / cellSize), Math.floor(z / cellSize))) || [];
    for (const face of candidates) {
      const dy = y - face.y, dz = z - face.z;
      const b = (dy * face.cz - dz * face.cy) * face.inverseArea;
      const c = (face.by * dz - face.bz * dy) * face.inverseArea;
      const tolerance = 1e-7;
      if (b < -tolerance || c < -tolerance || b + c > 1 + tolerance) continue;
      const x = face.x + b * face.dxB + c * face.dxC;
      closest = Math.max(closest, direction * x);
    }
    return Number.isFinite(closest) ? direction * closest : undefined;
  };
}

// Project smooth light and trim outlines onto a curved body panel.
// The outlines use the same metre coordinates as the contour profile.
export function createFascia(car, shape, body, end, depth = 0.65, side = false) {
  const extent = side ? shape.Wd : shape.L;
  const scale = side ? shape.sx : shape.sz;
  const sample = outerSurface(body.geometry, end, extent / 2 - depth, side);
  const hits = new Map();
  const surfaces = new Map();

  function addSurface(surface, finish) {
    if (!surfaces.has(finish)) surfaces.set(finish, []);
    surfaces.get(finish).push(surface);
  }

  function project(z, y, offset) {
    const key = `${z.toFixed(5)},${y.toFixed(5)}`;
    if (!hits.has(key)) hits.set(key, sample(y * shape.sy, z * scale));
    const x = hits.get(key);
    if (x === undefined) return undefined;
    const surface = x + end * offset;
    return side ? new THREE.Vector3(z * scale, y * shape.sy, surface) :
      new THREE.Vector3(surface, y * shape.sy, z * scale);
  }

  function patch(outline, finish, offset = 0.005, divisions = 7) {
    const contour = outline.map(([z, y]) => new THREE.Vector2(z, y));
    const points = [], faces = [];
    const vertices = new Map();
    function vertex(point) {
      const horizontal = side ? point.x : point.z;
      const key = `${point.y.toFixed(6)},${horizontal.toFixed(6)}`;
      if (!vertices.has(key)) {
        vertices.set(key, points.length / 3);
        points.push(...point.toArray());
      }
      return vertices.get(key);
    }
    const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [a, b, c] of triangles) {
      const [origin, edgeA, edgeB] = [contour[a], contour[b], contour[c]];
      const rows = [];
      for (let i = 0; i <= divisions; i++) {
        const row = [];
        for (let j = 0; j <= divisions - i; j++) {
          const z = origin.x + ((edgeA.x - origin.x) * i + (edgeB.x - origin.x) * j) / divisions;
          const y = origin.y + ((edgeA.y - origin.y) * i + (edgeB.y - origin.y) * j) / divisions;
          row.push(project(z, y, offset));
        }
        rows.push(row);
      }
      const add = (p, q, r) => {
        if (!(p && q && r)) return;
        const horizontalQ = side ? q.x - p.x : q.z - p.z;
        const horizontalR = side ? r.x - p.x : r.z - p.z;
        const winding = (q.y - p.y) * horizontalR - (r.y - p.y) * horizontalQ;
        const normal = side ? -winding : winding;
        if (Math.abs(normal) < 1e-10) return;
        if (normal * end < 0) [q, r] = [r, q];
        faces.push(vertex(p), vertex(q), vertex(r));
      };
      for (let i = 0; i < divisions; i++) {
        for (let j = 0; j < divisions - i; j++) {
          add(rows[i][j], rows[i + 1][j], rows[i][j + 1]);
          if (j < divisions - i - 1) add(rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
        }
      }
    }
    if (!points.length) return;
    const surface = new THREE.BufferGeometry();
    surface.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    surface.setIndex(faces);
    surface.computeVertexNormals();
    addSurface(surface, finish);
  }

  function trace(outline, finish, radius = 0.004, offset = 0.012) {
    const points = [];
    function addTube() {
      if (points.length > 1) {
        const curve = new THREE.CatmullRomCurve3(points);
        const tube = new THREE.TubeGeometry(curve, points.length * 2, radius, 5);
        tube.deleteAttribute('uv');
        addSurface(tube, finish);
      }
      points.length = 0;
    }
    for (let i = 1; i < outline.length; i++) {
      const [startZ, startY] = outline[i - 1];
      const [endZ, endY] = outline[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(endZ - startZ, endY - startY) / 0.065));
      for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
        const point = project(THREE.MathUtils.lerp(startZ, endZ, j / steps),
          THREE.MathUtils.lerp(startY, endY, j / steps), offset);
        if (point) points.push(point);
        else addTube();
      }
    }
    addTube();
  }

  function finish() {
    for (const [coating, parts] of surfaces) {
      car.add(new THREE.Mesh(mergeGeometries(parts), coating));
      parts.forEach(part => part.dispose());
    }
  }
  return {patch, trace, finish};
}
