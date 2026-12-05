import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import { buildStreet } from '../../src/generation/streets/plan.ts';
import { parcelQuery } from '../../src/generation/streets/regions.ts';
import { PROFILE, type Parcel, type Point, type Rect, type StreetPlan, type Surface } from '../../src/generation/streets/types.ts';
import type { WalkPoint } from '../../src/interaction/types.ts';
import { cellKey, LIMITS, type BenchIndex, type Catalogue, type LocalWindow, type MovieRow, type Stop } from './contracts.ts';

export { directoryRows, makeCatalogue } from './model-catalogue.ts';

const REGION = PROFILE.regionSize;
const RAD = 180 / Math.PI;
type Buckets = Map<string, number[]>;
const coordinates = (key: string) => key.split(',').map(Number);
const pixel = (x: number) => Math.floor(x / REGION);
const minimumCellRect = (x: number, z: number): Rect => [x * REGION, z * REGION, (x + 1) * REGION, (z + 1) * REGION];
const yieldTurn = () => new Promise<void>(resolve => setTimeout(resolve, 0));

function addSpan(buckets: Buckets, index: number, x0: number, z0: number, x1: number, z1: number): void {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const key = `${x},${z}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(index);
    else buckets.set(key, [index]);
  }
}

function records<T>(source: readonly T[], buckets: Buckets, keys: readonly string[]): T[] {
  const ids = new Set<number>();
  for (const key of keys) for (const i of buckets.get(key) ?? []) ids.add(i);
  return [...ids].sort((a, b) => a - b).map(i => source[i]);
}

function surfaceBounds(surface: Surface): Rect {
  const xs = surface.corners.map(p => p[0]), zs = surface.corners.map(p => p[2]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

function farthestOccupied(plan: StreetPlan, home: Point): string {
  const [hx, hz] = coordinates(cellKey(home));
  let best: [number, number, number] = [-Infinity, Infinity, Infinity];
  for (const key in plan.regions) {
    const [x, z] = coordinates(key), d = (x - hx) ** 2 + (z - hz) ** 2;
    if (d > best[0] || (d === best[0] && (x < best[1] || (x === best[1] && z < best[2])))) best = [d, x, z];
  }
  return `${best[1]},${best[2]}`;
}

// P03 block pavement is level and axis-aligned. Place the eye on the roadward
// half of that real strip for room to frame both panels, looking into the front
// face of the actual P02 hall. If the same cell has no poster, a neighbouring
// frontage can still be seen from pavement within the original destination.
function frontageStop(key: string, local: LocalWindow, preferred: readonly Parcel[], allowNeighbours: boolean): Stop {
  const [cx, cz] = coordinates(key), cell = minimumCellRect(cx, cz);
  const rows = new Map(local.plan.parcels.map((p, i) => [p.id, local.rows[i]]));
  const chosen = new Set(preferred.map(p => p.id));
  const candidates = allowNeighbours ? [...preferred, ...local.plan.parcels.filter(p => !chosen.has(p.id))] : preferred;
  for (const p of candidates) {
    const row = rows.get(p.id);
    if (!row?.artId) continue;
    const b = composeBuilding(row.input, p.plot);
    const world = ([x, y, z]: Point): Point => [p.origin[0] + p.facing * x, p.origin[1] + y, p.origin[2] + p.facing * z];
    const [poster, sign] = [b.poster, b.sign].map(panel => world([panel.at[0], panel.at[1] + panel.height / 2, panel.at[2]]));
    const target = poster.map((v, i) => (v + sign[i]) / 2) as Point;
    const side = p.facing === 1 ? 'north' : 'south';
    const ownPavement = `block/${p.block}/${side}`;
    const pavements = local.plan.surfaces.filter(s => s.id === ownPavement ||
      (allowNeighbours && s.kind === 'pavement' && s.id.startsWith('block/')));
    pavements.sort((a, b) => Number(b.id === ownPavement) - Number(a.id === ownPavement));
    for (const pavement of pavements) {
      const [x0, z0, x1, z1] = surfaceBounds(pavement);
      const left = Math.max(x0 + PROFILE.radius, cell[0]), right = Math.min(x1 - PROFILE.radius, cell[2] - 1);
      const north = Math.max(z0 + PROFILE.radius, cell[1]), south = Math.min(z1 - PROFILE.radius, cell[3] - 1);
      if (left > right || north > south) continue;
      const x = Math.max(left, Math.min(right, target[0]));
      const z = p.facing === 1 ? south : north;
      const y = pavement.corners[0][1];
      const dx = target[0] - x, dy = target[1] - y - PROFILE.eye, dz = target[2] - z;
      // Reject views around a corner or at oblique angles across a parcel.
      if (dz * p.facing > -400 || Math.abs(dx) > Math.abs(dz) || Math.hypot(dx, dy, dz) > 1800) continue;
      const yaw = (Math.atan2(dx, -dz) * RAD + 360) % 360;
      const pitch = Math.atan2(dy, Math.hypot(dx, dz)) * RAD;
      return { feet: [x, y, z], yaw, pitch, itemId: row.input.itemId };
    }
  }
  throw new Error(`No supported poster frontage in station cell ${key}; candidates: ${candidates.map(p => p.key).join(', ')}`);
}

export async function buildIndex(c: Catalogue): Promise<BenchIndex> {
  // P03 yields by row batch or block. Use multiple cheap generator steps per
  // turn without waiting for all of the plan or indexing work in one long task.
  await yieldTurn();
  const work = buildStreet(c.rows);
  let slice = performance.now();
  let step = work.next();
  while (!step.done) {
    if (performance.now() - slice >= 6) {
      await yieldTurn();
      slice = performance.now();
    }
    step = work.next();
  }
  const plan = step.value;
  const byKey = new Map<string, Parcel>(), byParcelId = new Map<string, MovieRow>();
  const nodeById = new Map<string, number>();
  const ground: Buckets = new Map(), nodes: Buckets = new Map(), edges: Buckets = new Map();
  function* indexPlan(): Generator<void> {
    for (let i = 0; i < plan.parcels.length; i++) {
      const p = plan.parcels[i];
      const [, itemId] = JSON.parse(p.key) as [string, string];
      const row = c.byId.get(itemId);
      if (!row || JSON.stringify([row.input.serverId, row.input.itemId]) !== p.key || byKey.has(p.key) || byParcelId.has(p.id))
        throw new Error(`Parcel identity mismatch: ${p.id} ${p.key}`);
      byKey.set(p.key, p);
      byParcelId.set(p.id, row);
      if (i % 64 === 63) yield;
    }
    for (let i = 0; i < plan.surfaces.length; i++) {
      const [x0, z0, x1, z1] = surfaceBounds(plan.surfaces[i]);
      addSpan(ground, i, pixel(x0), pixel(z0), Math.ceil(x1 / REGION) - 1, Math.ceil(z1 / REGION) - 1);
      if (i % 64 === 63) yield;
    }
    for (let i = 0; i < plan.nodes.length; i++) {
      const { id, at: [x, , z] } = plan.nodes[i];
      nodeById.set(id, i);
      addSpan(nodes, i, pixel(x), pixel(z), pixel(x), pixel(z));
      if (i % 64 === 63) yield;
    }
    for (let i = 0; i < plan.edges.length; i++) {
      const { a, b } = plan.edges[i];
      const [ax, , az] = plan.nodes[nodeById.get(a)!].at, [bx, , bz] = plan.nodes[nodeById.get(b)!].at;
      // Include both endpoints. The footprint is a conservative centreline
      // AABB, not a replacement for P05 collision or the explicit ground quads.
      addSpan(edges, i, pixel(Math.min(ax, bx)), pixel(Math.min(az, bz)), pixel(Math.max(ax, bx)), pixel(Math.max(az, bz)));
      if (i % 64 === 63) yield;
    }
  }
  for (const _ of indexPlan()) {
    if (performance.now() - slice >= 6) {
      await yieldTurn();
      slice = performance.now();
    }
  }

  function windowAt(feet: WalkPoint): LocalWindow {
    if (!feet.every(Number.isFinite)) throw new RangeError('Finite window feet required');
    const key = cellKey(feet), [x, z] = coordinates(key), cells: string[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) cells.push(`${x + dx},${z + dz}`);
    const rect: Rect = [(x - 1) * REGION, (z - 1) * REGION, (x + 2) * REGION, (z + 2) * REGION];
    const parcels = parcelQuery(plan, rect);
    if (parcels.length > LIMITS.entries) throw new Error(`Cell ${key}: ${parcels.length} parcels exceed P04 limit ${LIMITS.entries}: ${parcels.map(p => p.key).join(', ')}`);
    const localEdges = records(plan.edges, edges, cells);
    const localNodeIds = new Set(records(plan.nodes, nodes, cells).map(n => nodeById.get(n.id)!));
    for (const edge of localEdges) {
      localNodeIds.add(nodeById.get(edge.a)!);
      localNodeIds.add(nodeById.get(edge.b)!);
    }
    const rows = parcels.map(p => byParcelId.get(p.id)!);
    return {
      key, cells, rows,
      plan: {
        rule: plan.rule, regionSize: plan.regionSize,
        arrival: plan.arrival && localNodeIds.has(nodeById.get(plan.arrival)!) ? plan.arrival : null,
        parcels, surfaces: records(plan.surfaces, ground, cells), edges: localEdges,
        nodes: [...localNodeIds].sort((a, b) => a - b).map(i => plan.nodes[i]),
        regions: Object.fromEntries(cells.flatMap(cell => plan.regions[cell] ? [[cell, plan.regions[cell]]] : [])),
      },
    };
  }

  const arrival = plan.arrival && plan.nodes[nodeById.get(plan.arrival)!];
  if (!arrival) throw new Error('P03 arrival not found');
  const homeFeet = [...arrival.at] as Point;
  const homeLot = windowAt(homeFeet).plan.parcels[0];
  const home: Stop = { feet: homeFeet, yaw: 90, pitch: 0, itemId: byParcelId.get(homeLot.id)!.input.itemId };
  const middleBlock = Math.floor(plan.parcels.at(-1)!.block / 2);
  // At least one packed slot in the middle block. The array is packed in block
  // order, so no extra catalogue-wide search is needed to find this block.
  let lo = 0, hi = plan.parcels.length;
  while (lo < hi) {
    const i = Math.floor((lo + hi) / 2);
    if (plan.parcels[i].block < middleBlock) lo = i + 1;
    else hi = i;
  }
  const midLocal = windowAt(plan.parcels[lo].origin);
  const mid = frontageStop(midLocal.key, midLocal, midLocal.plan.parcels.filter(p => p.block === middleBlock), false);
  const farCell = farthestOccupied(plan, homeFeet);
  const [fx, fz] = coordinates(farCell);
  const farLocal = windowAt([fx * REGION, 0, fz * REGION]);
  const farIds = new Set(plan.regions[farCell]);
  const far = frontageStop(farCell, farLocal, farLocal.plan.parcels.filter(p => farIds.has(p.id)), true);
  return { plan, byKey, stops: { home, mid, far }, farCell, windowAt };
}
