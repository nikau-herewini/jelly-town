import type { StreetPlan } from '../generation/streets/types.ts';
import type { WalkBox, WalkDoor, WalkEntry, WalkPoint, WalkScene } from './types.ts';

export const EPS = 1e-7; // cm for positions; unitless for angles and segment fractions.

export function createWalkScene(plan: StreetPlan, entries: readonly WalkEntry[]): WalkScene {
  const parcels = new Map(plan.parcels.map(p => [p.id, p]));
  const solids: WalkBox[] = [];
  const doors: WalkDoor[] = [];
  const seen = new Set<string>();
  for (const { parcel, building } of entries) {
    const p = parcels.get(parcel.id);
    const key = JSON.stringify(building.identity);
    if (!p || p.key !== key || p.key !== parcel.key || seen.has(p.id)) {
      throw new Error('Walk entry does not match a unique street parcel');
    }
    seen.add(p.id);
    const [ox, oy, oz] = p.origin;
    const world = ([x, y, z]: WalkPoint): WalkPoint => [ox + p.facing * x, oy + y, oz + p.facing * z];
    const at = world(building.door.at);
    if (at.some((n, i) => n !== p.door[i])) throw new Error('P02 door does not match its P03 threshold');
    doors.push({ key, itemId: building.identity[1], at,
      center: [at[0], at[1] + building.door.height / 2, at[2]], facing: p.facing });
    // P02 mass colliders and the AABBs of other real P02 parts, as in the
    // P03 swept route certificate. The flat door, poster and sign are panels.
    for (const part of building.parts) {
      const [x, y, z] = world(part.at);
      const [w, h, d] = part.size;
      solids.push({ id: `${p.id}/${part.id}`, min: [x - w / 2, y, z - d / 2], max: [x + w / 2, y + h, z + d / 2] });
    }
  }
  doors.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const arrival = plan.nodes.find(node => node.id === plan.arrival)?.at;
  return {
    arrival: arrival ? [...arrival] : null,
    solids, doors, surfaces: plan.surfaces,
    lots: plan.parcels.map(p => {
      const [minX, minZ, maxX, maxZ] = p.bounds;
      return { minX, minZ, maxX, maxZ, y: p.origin[1] };
    }),
  };
}

// P03 surfaces are convex, coplanar quads. Their windings all agree.
export function groundHeight(scene: WalkScene, x: number, z: number): number | undefined {
  for (const { corners } of scene.surfaces) {
    const [a, b, c] = corners;
    const dx = b[0] - a[0], dz = b[2] - a[2];
    const ex = c[0] - a[0], ez = c[2] - a[2];
    const det = dx * ez - ex * dz;
    if (!det) continue;
    if (corners.some(([px, , pz], i) => {
      const [qx, , qz] = corners[(i + 1) % 4];
      return Math.sign(det) * ((qx - px) * (z - pz) - (qz - pz) * (x - px)) < -EPS;
    })) continue;
    const u = ((x - a[0]) * ez - (z - a[2]) * ex) / det;
    const v = (dx * (z - a[2]) - dz * (x - a[0])) / det;
    return a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
  }
  return scene.lots.find(lot => x >= lot.minX - EPS && x <= lot.maxX + EPS && z >= lot.minZ - EPS && z <= lot.maxZ + EPS)?.y;
}

// Clip the ray segment to the three closed slabs. A wall at the exact door
// endpoint is the flush host, but a wall earlier on the ray blocks it.
export function blocksRay(eye: WalkPoint, delta: WalkPoint, box: WalkBox): boolean {
  let enter = 0, exit = 1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(delta[i]) <= EPS) {
      if (eye[i] < box.min[i] || eye[i] > box.max[i]) return false;
      continue;
    }
    const a = (box.min[i] - eye[i]) / delta[i], b = (box.max[i] - eye[i]) / delta[i];
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return false;
  }
  return enter < 1 - EPS;
}
