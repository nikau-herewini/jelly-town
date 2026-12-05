import type { Parcel } from '../../src/generation/streets/types.ts';
import { standingClear } from '../../src/interaction/collision.ts';
import { groundHeight } from '../../src/interaction/geometry.ts';
import { eyePosition, lookDirection } from '../../src/interaction/walk.ts';
import type { WalkPoint, WalkPose, WalkScene } from '../../src/interaction/types.ts';
import { LIMITS, type BenchIndex, type LocalWindow, type RenderStats, type Stop } from './contracts.ts';

export const CELL_CM = 4096;
export const TOLERANCE_CM = 0.0001;
export const windowCell = ([x, , z]: WalkPoint) => `${Math.floor(x / CELL_CM)},${Math.floor(z / CELL_CM)}`;
export function sameKeys(a: readonly string[], b: readonly string[]) {
  if (a.length !== b.length) return false;
  const sorted = [...b].sort();
  return [...a].sort().every((key, i) => key === sorted[i]);
}
export const sameFeet = (a: WalkPoint, b: WalkPoint) => a.every((n, i) => Math.abs(n - b[i]) <= TOLERANCE_CM);

export class RouteCheckError extends Error {
  readonly expected?: unknown;
  readonly observed?: unknown;

  constructor(message: string, expected?: unknown, observed?: unknown) {
    super(message);
    this.expected = expected;
    this.observed = observed;
  }
}

export function check(ok: unknown, message: string, expected?: unknown, observed?: unknown): asserts ok {
  if (!ok) throw new RouteCheckError(message, expected, observed);
}

export function verifyPlan(index: BenchIndex) {
  const { home, mid, far } = index.stops;
  const arrival = index.plan.nodes.find(node => node.id === index.plan.arrival);
  check(index.plan.regionSize === CELL_CM, 'Unexpected P03 cell size', CELL_CM, index.plan.regionSize);
  check(arrival && sameFeet(home.feet, arrival.at) && home.yaw === 90 && home.pitch === 0,
    'Home is not the east-facing P03 arrival', { arrival, yaw: 90, pitch: 0 }, home);

  function parcelFor(stop: Stop): Parcel {
    const key = JSON.stringify(['p04-studio', stop.itemId]);
    const parcel = index.byKey.get(key);
    check(parcel?.key === key, 'Station has no matching parcel', key, parcel?.key);
    return parcel;
  }
  const parcels = { home: parcelFor(home), mid: parcelFor(mid), far: parcelFor(far) };
  // Do not use the index's region lists to choose the far cell. Enumerate signed
  // extent membership directly, including a plot that overlaps a cell seam.
  const [hx, hz] = windowCell(home.feet).split(',').map(Number);
  let best: { x: number; z: number; d: number } | undefined;
  const blocks = new Set<number>();
  for (const parcel of index.plan.parcels) {
    blocks.add(parcel.block);
    const [x0, z0, x1, z1] = parcel.bounds;
    for (let x = Math.floor(x0 / CELL_CM); x * CELL_CM < x1; x++) {
      for (let z = Math.floor(z0 / CELL_CM); z * CELL_CM < z1; z++) {
        const d = (x - hx) ** 2 + (z - hz) ** 2;
        if (!best || d > best.d || (d === best.d && (x < best.x || (x === best.x && z < best.z)))) best = { x, z, d };
      }
    }
  }
  const expectedFar = best && `${best.x},${best.z}`;
  check(expectedFar && index.farCell === expectedFar && windowCell(far.feet) === expectedFar,
    'Wrong signed far cell', expectedFar, { indexed: index.farCell, feet: windowCell(far.feet) });
  const [fx, fz] = expectedFar.split(',').map(Number);
  check(intersects(parcels.far, fx, fz, 1), 'Far station parcel does not intersect the far cell',
    expectedFar, { key: parcels.far.key, bounds: parcels.far.bounds });
  const ordered = [...blocks].sort((a, b) => a - b);
  const middle = ordered[Math.floor((ordered.length - 1) / 2)];
  check(middle === parcels.mid.block, 'Wrong middle occupied block', middle, parcels.mid.block);
  return parcels;
}

function intersects(parcel: Parcel, x: number, z: number, width: number): boolean {
  const [x0, z0, x1, z1] = parcel.bounds;
  return x0 < (x + width) * CELL_CM && x1 > x * CELL_CM && z0 < (z + width) * CELL_CM && z1 > z * CELL_CM;
}

export function expectedWindow(index: BenchIndex, cell: string) {
  const [x, z] = cell.split(',').map(Number);
  const cells: string[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) cells.push(`${x + dx},${z + dz}`);
  const parcels = index.plan.parcels.filter(parcel => intersects(parcel, x - 1, z - 1, 3));
  return { cells, parcels, keys: parcels.map(parcel => parcel.key).sort() };
}

export function verifyWindow(local: LocalWindow, cell: string, expected: ReturnType<typeof expectedWindow>) {
  check(local.key === cell && sameKeys(local.cells, expected.cells), 'Wrong signed window',
    { cell, cells: expected.cells }, { cell: local.key, cells: local.cells });
  const keys = local.plan.parcels.map(p => p.key);
  const expectedIds = expected.parcels.map(p => `${p.id}:${p.key}`);
  const actualIds = local.plan.parcels.map(p => `${p.id}:${p.key}`);
  check(sameKeys(actualIds, expectedIds), 'Local plan differs from independent extent intersection', expectedIds, actualIds);
  const rowKeys = local.rows.map(({ input }) => JSON.stringify([input.serverId, input.itemId]));
  check(rowKeys.length === keys.length && rowKeys.every((key, i) => key === keys[i]), 'Local row identities do not align with parcels', keys, rowKeys);
}

export function verifyStats(stats: RenderStats, active?: { keys: string[]; scene: WalkScene }) {
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const { [key]: resident } = stats.resident, { [key]: peak } = stats.peak;
    const cap = LIMITS[key];
    check(Number.isSafeInteger(resident) && Number.isSafeInteger(peak) && resident >= 0 && resident <= peak && peak <= cap,
      `Residency limit or peak accounting: ${key}`, { cap }, { resident, peak });
  }
  if (active) {
    check(sameKeys(stats.keys, active.keys), 'Mounted keyed identities differ from independently selected window', active.keys, stats.keys);
    const counts = { regions: stats.resident.regions, entries: stats.resident.entries, proxies: stats.resident.proxies };
    check(counts.regions === LIMITS.regions && counts.entries === active.keys.length && counts.proxies === active.scene.solids.length,
      'Mounted counts do not agree with the actual window and collision scene',
      { regions: LIMITS.regions, entries: active.keys.length, proxies: active.scene.solids.length }, counts);
  }
}

export function verifyFeet(scene: WalkScene, pavement: WalkScene, feet: WalkPoint) {
  const support = groundHeight(scene, feet[0], feet[2]);
  const pavementY = groundHeight(pavement, feet[0], feet[2]);
  check(feet.every(Number.isFinite) && support !== undefined && pavementY !== undefined &&
    Math.abs(feet[1] - support) <= TOLERANCE_CM && Math.abs(feet[1] - pavementY) <= TOLERANCE_CM,
    'P05 feet are not on matching P03 pavement', { support, pavementY }, feet);
  check(standingClear(scene.solids, feet), 'P05 feet lack real part clearance', 'standing-clear', feet);
}

export function verifyStation(name: 'home' | 'mid' | 'far', pose: WalkPose, scene: WalkScene, parcel: Parcel, stats: RenderStats) {
  const door = scene.doors.find(d => d.key === parcel.key);
  check(door && sameFeet(door.at, parcel.door) && stats.keys.includes(parcel.key),
    `${name}: expected occupied detail is absent`, { key: parcel.key, address: parcel.id, at: parcel.door }, door);
  const { drawnTitles, drawnPosters, titles, posters, placeholders } = stats.art;
  const { entries } = stats.resident;
  check(titles === entries && posters + placeholders === entries && posters > 0,
    `${name}: incomplete resident title or poster detail`, { entries, titles: entries, posters: '>0' }, stats.art);
  check(drawnTitles >= 0 && drawnTitles <= titles && drawnPosters >= 0 && drawnPosters <= posters,
    `${name}: decal draw counts do not agree with residency`, { titles, posters }, stats.art);
  if (name === 'home') {
    // The prescribed east view must not be rotated to show a poster.
    check(drawnTitles > 0 || drawnPosters > 0, 'Home draw exposes no occupied detail', 'a title or real poster', stats.art);
    return;
  }
  const eye = eyePosition(pose), direction = lookDirection(pose);
  const delta = door.center.map((n, i) => n - eye[i]);
  const distanceCm = Math.hypot(...delta);
  const alignment = delta.reduce((sum, n, i) => sum + n * direction[i], 0) / distanceCm;
  check(distanceCm > 0 && distanceCm <= 2000 && alignment >= Math.SQRT1_2 && delta[2] * door.facing < 0,
    `${name}: station does not face nearby occupied frontage`,
    { maxDistanceCm: 2000, minAlignment: Math.SQRT1_2, frontFacing: true }, { distanceCm, alignment, pose, door });
  check(drawnTitles > 0 && drawnPosters > 0,
    `${name}: draw does not expose real posters and titles`, 'positive drawn titles and non-placeholder posters', stats.art);
}
