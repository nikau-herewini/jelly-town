import { BufferGeometry, Float32BufferAttribute, Matrix3, Matrix4, Vector3 } from 'three';
import type { Shape, Vec3 } from '../../generation/buildings/types';

const low = -0.5;
const high = 0.5;
const cornerXz: [number, number][] = [[low, low], [high, low], [high, high], [low, high]];
const square = (y: number): Vec3[] => cornerXz.map(([x, z]) => [x, y, z]);
const radialSegments = 16;
const circle = (y: number, radius = high): Vec3[] => Array.from({ length: radialSegments }, (_, i) => {
  const angle = i * 2 * Math.PI / radialSegments;
  return [radius * Math.cos(angle), y, radius * Math.sin(angle)];
});

function sides(a: Vec3[], b: Vec3[]): Vec3[][] {
  return a.map((vertex, i) => {
    const j = (i + 1) % a.length;
    return [vertex, a[j], b[j], b[i]];
  });
}

function prism(section: [number, number][]): Vec3[][] {
  const back = section.map(([x, y]): Vec3 => [x, y, low]);
  const front = section.map(([x, y]): Vec3 => [x, y, high]);
  return [back, front, ...sides(back, front)];
}

// All faces are convex and planar. Separate vertices per face keep the low-poly normals crisp.
function solid(faces: Vec3[][]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const inside = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let count = 0;
  for (const face of faces) for (const vertex of face) {
    inside.add(a.fromArray(vertex));
    count++;
  }
  inside.divideScalar(count);
  for (const face of faces) {
    a.fromArray(face[0]);
    b.fromArray(face[1]).sub(a);
    c.fromArray(face[2]).sub(a);
    const normal = b.cross(c).normalize();
    const reverse = normal.dot(a.sub(inside)) < 0;
    if (reverse) normal.negate();
    const start = positions.length / 3;
    for (const vertex of face) {
      positions.push(...vertex);
      normals.push(normal.x, normal.y, normal.z);
    }
    for (let i = 1; i < face.length - 1; i++) {
      indices.push(start, start + (reverse ? i + 1 : i), start + (reverse ? i : i + 1));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function makePrimitives(): Record<Shape, BufferGeometry> {
  const floor = square(0);
  const ceiling = square(1);
  const disk = circle(0);
  const top = circle(1);
  const apex: Vec3 = [0, 1, 0];
  const dome: Vec3[][] = [disk];
  let base = disk;
  for (let tier = 1; tier < 4; tier++) {
    const angle = tier * Math.PI / 8;
    const ring = circle(Math.sin(angle), high * Math.cos(angle));
    dome.push(...sides(base, ring));
    base = ring;
  }
  dome.push(...base.map((vertex, i) => [vertex, base[(i + 1) % base.length], apex]));
  const ridgeBack: Vec3 = [0, 1, -0.22];
  const ridgeFront: Vec3 = [0, 1, 0.22];
  const barrel = Array.from({ length: 9 }, (_, i): [number, number] => {
    const angle = i * Math.PI / 8;
    return [high * Math.cos(angle), i === 8 ? 0 : Math.sin(angle)];
  });
  return {
    box: solid([floor, ceiling, ...sides(floor, ceiling)]),
    gable: solid(prism([[low, 0], [high, 0], [0, 1]])),
    hip: solid([floor, [floor[0], floor[1], ridgeBack], [floor[2], floor[3], ridgeFront],
      [floor[1], floor[2], ridgeFront, ridgeBack], [floor[3], floor[0], ridgeBack, ridgeFront]]),
    dome: solid(dome),
    barrel: solid(prism(barrel)),
    cylinder: solid([disk, top, ...sides(disk, top)]),
    cone: solid([disk, ...disk.map((vertex, i) => [vertex, disk[(i + 1) % disk.length], apex])]),
    shed: solid(prism([[low, 0], [high, 0], [high, 1]])),
    pointed: solid(prism([[low, 0], [high, 0], [high, 0.62], [0, 1], [low, 0.62]])),
  };
}

// Audit the same attributes that WebGL draws, including closure across hard-normal seams.
export function inspectPrimitives(primitives: Record<Shape, BufferGeometry>) {
  const errors: string[] = [];
  let triangles = 0;
  const tolerance = 1e-5;
  const min = new Vector3(-0.5, 0, -0.5);
  const max = new Vector3(0.5, 1, 0.5);
  const point = new Vector3();
  const normal = new Vector3();
  const topEnvelopes: Record<Shape, [number, number, number, number]> = {
    box: [-0.5, 0.5, -0.5, 0.5], cylinder: [-0.5, 0.5, -0.5, 0.5],
    hip: [0, 0, -0.22, 0.22], dome: [0, 0, 0, 0], cone: [0, 0, 0, 0],
    gable: [0, 0, -0.5, 0.5], barrel: [0, 0, -0.5, 0.5], pointed: [0, 0, -0.5, 0.5],
    shed: [0.5, 0.5, -0.5, 0.5],
  };
  // Parts stretch the unit solid along each axis. Audit the inverse-transpose normal transform too.
  const stretch = new Vector3(3.7, 1.9, 6.1);
  const normalMatrix = new Matrix3().getNormalMatrix(new Matrix4().makeScale(stretch.x, stretch.y, stretch.z));
  const stretchedNormal = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (const [shape, geometry] of Object.entries(primitives)) {
    const report = (message: string) => errors.push(`${shape}: ${message}`);
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const indices = geometry.getIndex();
    if (!positions || !normals || positions.itemSize !== 3 || normals.itemSize !== 3 ||
        positions.count === 0 || positions.count !== normals.count || !indices || indices.itemSize !== 1) {
      report('invalid position, normal or index attributes');
      continue;
    }
    const boundMin = new Vector3(Infinity, Infinity, Infinity);
    const boundMax = new Vector3(-Infinity, -Infinity, -Infinity);
    const roofMin = new Vector3(Infinity, Infinity, Infinity);
    const roofMax = new Vector3(-Infinity, -Infinity, -Infinity);
    const keys: string[] = [];
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i);
      normal.fromBufferAttribute(normals, i);
      const xyz = point.toArray();
      if (!xyz.every(Number.isFinite)) report(`vertex ${i} is not finite`);
      boundMin.min(point);
      boundMax.max(point);
      if (Math.abs(point.y - 1) <= tolerance) {
        roofMin.min(point);
        roofMax.max(point);
      }
      if (!normal.toArray().every(Number.isFinite) || Math.abs(normal.length() - 1) > tolerance) {
        report(`vertex ${i} has an invalid normal`);
      }
      keys.push(xyz.map(value => Math.round(value / tolerance)).join(','));
    }
    if (!(min.distanceTo(boundMin) <= tolerance && max.distanceTo(boundMax) <= tolerance)) {
      report('bounds do not match the bottom-aligned unit envelope');
    }
    const roofBounds = [roofMin.x, roofMax.x, roofMin.z, roofMax.z];
    if (!topEnvelopes[shape as Shape].every((value, i) => Math.abs(value - roofBounds[i]) <= tolerance)) {
      report('top vertices do not match the intended ridge, slope or cap orientation');
    }
    if (indices.count % 3 !== 0 || indices.count === 0) report('index count does not describe triangles');
    const edges = new Map<string, { count: number; winding: number }>();
    const addEdge = (from: string, to: string) => {
      const forward = from < to;
      const key = forward ? `${from}/${to}` : `${to}/${from}`;
      const edge = edges.get(key) ?? { count: 0, winding: 0 };
      edge.count++;
      edge.winding += forward ? 1 : -1;
      edges.set(key, edge);
    };
    let signedVolume = 0;
    for (let i = 0; i + 2 < indices.count; i += 3) {
      const face = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
      triangles++;
      if (!face.every(value => Number.isInteger(value) && value >= 0 && value < positions.count)) {
        report(`triangle ${i / 3} has an out-of-range index`);
        continue;
      }
      const [ia, ib, ic] = face;
      a.fromBufferAttribute(positions, ia);
      b.fromBufferAttribute(positions, ib).sub(a);
      c.fromBufferAttribute(positions, ic).sub(a);
      const faceNormal = b.cross(c);
      const area = faceNormal.length();
      if (!Number.isFinite(area) || area <= tolerance ** 2) {
        report(`triangle ${i / 3} is non-finite or degenerate`);
        continue;
      }
      signedVolume += a.dot(faceNormal) / 6;
      faceNormal.divideScalar(area);
      if (face.some(index => !(faceNormal.dot(normal.fromBufferAttribute(normals, index)) >= 1 - tolerance))) {
        report(`triangle ${i / 3} normal does not agree with winding`);
      }
      b.fromBufferAttribute(positions, ib).sub(a).multiply(stretch);
      c.fromBufferAttribute(positions, ic).sub(a).multiply(stretch);
      stretchedNormal.crossVectors(b, c).normalize();
      if (face.some(i => !(stretchedNormal.dot(normal.fromBufferAttribute(normals, i).applyNormalMatrix(normalMatrix)) >= 1 - tolerance))) {
        report(`triangle ${i / 3} normal is invalid under non-uniform scaling`);
      }
      addEdge(keys[ia], keys[ib]);
      addEdge(keys[ib], keys[ic]);
      addEdge(keys[ic], keys[ia]);
    }
    const openEdges = [...edges.values()].filter(edge => edge.count !== 2 || edge.winding !== 0).length;
    if (openEdges) report(`${openEdges} non-manifold or inconsistently wound edges`);
    if (!(signedVolume > 0)) report('winding does not enclose a positive volume');
  }
  return { shapes: Object.keys(primitives).length, triangles, errors };
}
