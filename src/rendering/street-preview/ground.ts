import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import type { Parcel, Point, StreetPlan, Surface } from '../../generation/streets/types.ts';

type UV = [number, number];
const nearby = 11200; // cm; the outer edge is behind the fog at the eye-level stations.

class Batch {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  face(vertices: readonly Point[], color: Color) {
    if (vertices.length < 3) return;
    const [a] = vertices;
    for (let i = 1; i + 1 < vertices.length; i++) {
      const b = vertices[i];
      const c = vertices[i + 1];
      const winding = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      if (winding === 0) continue;
      this.positions.push(...a, ...(winding > 0 ? b : c), ...(winding > 0 ? c : b));
      for (let j = 0; j < 3; j++) this.colors.push(color.r, color.g, color.b);
    }
  }

  geometry() {
    if (this.positions.length === 0) return null;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
}

const asphalt = new Color('#767d7c');
const paving = new Color('#c5bbaa');
const gradedPaving = new Color('#acaca0');
const apron = new Color('#b9b1a0');
const plot = new Color('#a8aa98');
const surround = new Color('#919e8d');
const joint = new Color('#a89f90');
const edging = new Color('#ded4c2');
const crossing = new Color('#ede3cd');

/** Clip the decorative ink to the actual walkable polygon; use the same plane for its height. */
function clip(poly: UV[], axis: 0 | 1, bound: number, sign: 1 | -1) {
  const out: UV[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = sign * (a[axis] - bound);
    const db = sign * (b[axis] - bound);
    if (da >= 0) out.push(a);
    if ((da < 0 && db > 0) || (db < 0 && da > 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function near(corners: readonly Point[], eye: Point) {
  const x = corners.map(p => p[0]);
  const z = corners.map(p => p[2]);
  return Math.min(...x) <= eye[0] + nearby && Math.max(...x) >= eye[0] - nearby &&
    Math.min(...z) <= eye[2] + nearby && Math.max(...z) >= eye[2] - nearby;
}

function crossingDirection(surface: Surface, links: readonly [Point, Point][]): UV | null {
  for (const [a, b] of links) {
    const x = (a[0] + b[0]) / 2;
    const z = (a[2] + b[2]) / 2;
    const sides = surface.corners.map(([px, , pz], i) => {
      const [qx, , qz] = surface.corners[(i + 1) % 4];
      return (qx - px) * (z - pz) - (qz - pz) * (x - px);
    });
    if (sides.every(side => side >= 0) || sides.every(side => side <= 0)) return [b[0] - a[0], b[2] - a[2]];
  }
  return null;
}

function markings(surface: Surface, normal: Vector3, axis: UV | null, ink: Batch) {
  const [origin] = surface.corners;
  // Paving joints follow the longitudinal edge. Stripes follow the traversal axis instead.
  const [dx, dz] = axis ?? surface.corners.map(([x, , z], i): UV => {
    const [nx, , nz] = surface.corners[(i + 1) % 4];
    return [nx - x, nz - z];
  }).reduce((a, b) => Math.hypot(...b) > Math.hypot(...a) ? b : a);
  const length = Math.hypot(dx, dz);
  if (length === 0 || normal.y === 0) return;
  const ux = dx / length;
  const uz = dz / length;
  const polygon = surface.corners.map(([x, , z]): UV => {
    const px = x - origin[0];
    const pz = z - origin[2];
    return [ux * px + uz * pz, -uz * px + ux * pz];
  });
  const us = polygon.map(p => p[0]);
  const vs = polygon.map(p => p[1]);
  const u0 = Math.min(...us);
  const u1 = Math.max(...us);
  const v0 = Math.min(...vs);
  const v1 = Math.max(...vs);
  const band = (start: number, end: number, left: number, right: number, color: Color) => {
    if (end <= start || right <= left) return;
    const patch = clip(clip(clip(clip(polygon, 0, start, 1), 0, end, -1), 1, left, 1), 1, right, -1);
    ink.face(patch.map(([u, v]): Point => {
      const x = ux * u - uz * v;
      const z = uz * u + ux * v;
      return [origin[0] + x, origin[1] - (normal.x * x + normal.z * z) / normal.y, origin[2] + z];
    }), color);
  };
  if (surface.kind === 'crossing') {
    const count = Math.max(1, Math.floor((u1 - u0) / 70));
    const pitch = (u1 - u0) / (count + 1);
    const halfWidth = Math.min(20, pitch * 0.29);
    for (let i = 1; i <= count; i++) {
      const u = u0 + i * pitch;
      band(u - halfWidth, u + halfWidth, v0 + 12, v1 - 12, crossing);
    }
  } else if (surface.kind === 'pavement') {
    for (const edge of [v0 + 11, v1 - 11]) band(u0, u1, edge - 4, edge + 4, edging);
    for (let u = u0 + 95; u < u1 - 30; u += 150) band(u - 1.5, u + 1.5, v0 + 17, v1 - 17, joint);
  }
}

export function streetGround(plan: StreetPlan, parcels: readonly Parcel[], eye: Point) {
  const base = new Batch();
  const ink = new Batch();
  const lots = new Batch();
  const nodes = new Map(plan.nodes.map(node => [node.id, node.at]));
  const links: [Point, Point][] = [];
  for (const edge of plan.edges) if (edge.kind === 'crossing') {
    const a = nodes.get(edge.a);
    const b = nodes.get(edge.b);
    if (a && b) links.push([a, b]);
  }
  let surfaces = 0;
  let low = Infinity;
  for (const surface of plan.surfaces) {
    if (!near(surface.corners, eye)) continue;
    surfaces++;
    low = Math.min(low, ...surface.corners.map(p => p[1]));
    const [a, b, c] = surface.corners;
    const normal = new Vector3().fromArray(b).sub(new Vector3().fromArray(a))
      .cross(new Vector3().fromArray(c).sub(new Vector3().fromArray(a)));
    const grade = Math.hypot(normal.x, normal.z) / Math.abs(normal.y);
    const color = surface.kind === 'pavement' ? paving.clone().lerp(gradedPaving, Math.min(1, grade * 20))
      : surface.kind === 'apron' ? apron : asphalt;
    base.face(surface.corners, color);
    markings(surface, normal, surface.kind === 'crossing' ? crossingDirection(surface, links) : null, ink);
  }
  for (const { bounds: [x0, z0, x1, z1], origin: [, y] } of parcels) {
    // The flat parcel terrace is at its declared elevation, underneath any explicit plan surface.
    lots.face([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], plot);
    low = Math.min(low, y);
  }
  if (Number.isFinite(low)) {
    // Matte beyond the planned site, visibly below the surveyed surfaces. No routes or curbs.
    const [x, , z] = eye;
    const y = low - 35;
    lots.face([[x - nearby, y, z - nearby], [x + nearby, y, z - nearby],
      [x + nearby, y, z + nearby], [x - nearby, y, z + nearby]], surround);
  }
  return { surfaces, base: base.geometry(), ink: ink.geometry(), lots: lots.geometry() };
}
