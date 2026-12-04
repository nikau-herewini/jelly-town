import { PROFILE } from '../generation/streets/types.ts';
import { EPS, groundHeight } from './geometry.ts';
import type { WalkBox, WalkPoint, WalkScene } from './types.ts';

const R = PROFILE.radius;
const H = PROFILE.height;
const overlappingHeight = (box: WalkBox, y: number, high = y + H) => y < box.max[1] - EPS && high > box.min[1] + EPS;

export function standingClear(solids: readonly WalkBox[], [x, y, z]: WalkPoint): boolean {
  return !solids.some(box => overlappingHeight(box, y) && Math.hypot(
    Math.max(box.min[0] - x, 0, x - box.max[0]), Math.max(box.min[2] - z, 0, z - box.max[2]),
  ) < R - EPS);
}

type Hit = { t: number; nx: number; nz: number };

// A swept disk against a box is a point against a rounded rectangle. Check
// the four face bands and four quarter-circles, not a square expansion.
function firstContact(scene: WalkScene, [x, y, z]: WalkPoint, dx: number, dz: number): Hit | null {
  const length2 = dx * dx + dz * dz;
  const endY = groundHeight(scene, x + dx, z + dz) ?? y;
  const low = Math.min(y, endY), high = Math.max(y, endY) + H;
  let hit: Hit | null = null;
  function consider(t: number, nx: number, nz: number) {
    if (t < -EPS || t > 1 || dx * nx + dz * nz >= -EPS) return;
    t = Math.max(0, t);
    if (!hit || t < hit.t) hit = { t, nx, nz };
  }
  for (const box of scene.solids) {
    const [loX, , loZ] = box.min, [hiX, , hiZ] = box.max;
    if (!overlappingHeight(box, low, high) ||
        Math.max(x, x + dx) < loX - R || Math.min(x, x + dx) > hiX + R ||
        Math.max(z, z + dz) < loZ - R || Math.min(z, z + dz) > hiZ + R) continue;
    for (const sx of [-1, 1]) {
      const cx = sx === -1 ? loX : hiX;
      if (dx * sx < -EPS) {
        const t = (cx + sx * R - x) / dx;
        const hz = z + t * dz;
        if (hz >= loZ && hz <= hiZ) consider(t, sx, 0);
      }
      for (const sz of [-1, 1]) {
        const cz = sz === -1 ? loZ : hiZ;
        if (sx === -1 && dz * sz < -EPS) {
          const t = (cz + sz * R - z) / dz;
          const hx = x + t * dx;
          if (hx >= loX && hx <= hiX) consider(t, 0, sz);
        }
        const fx = x - cx, fz = z - cz;
        const b = fx * dx + fz * dz;
        const c = fx * fx + fz * fz - R * R;
        const disc = b * b - length2 * c;
        if (disc <= 0 || b >= 0) continue;
        const t = (-b - Math.sqrt(disc)) / length2;
        const hx = fx + t * dx, hz = fz + t * dz;
        if (hx * sx >= 0 && hz * sz >= 0) consider(t, hx / R, hz / R);
      }
    }
  }
  return hit;
}

export function moveFeet(scene: WalkScene, start: WalkPoint, dx: number, dz: number): WalkPoint {
  let feet = start;
  // Repeat on the tangential remainder. An enclosed point cannot force more
  // work or more travel; drop any remainder after the contact budget.
  for (let contacts = 0; contacts < 5 && Math.hypot(dx, dz) > EPS; contacts++) {
    const hit = firstContact(scene, feet, dx, dz);
    const t = hit?.t ?? 1;
    const x = feet[0] + dx * t, z = feet[2] + dz * t;
    const y = groundHeight(scene, x, z);
    if (y === undefined || Math.abs(y - feet[1]) > PROFILE.maxGrade * Math.hypot(dx * t, dz * t) + EPS ||
        !standingClear(scene.solids, [x, y, z])) break;
    feet = [x, y, z];
    if (!hit) break;
    const inward = dx * hit.nx + dz * hit.nz;
    dx = (dx - inward * hit.nx) * (1 - t);
    dz = (dz - inward * hit.nz) * (1 - t);
  }
  return feet;
}
