import { composeBuilding } from '../buildings/compose.ts';
import { fields, fnv1a } from '../buildings/samples.ts';
import type { BuildingInput } from '../buildings/types.ts';
import { indexParcel } from './regions.ts';
import { PROFILE, type Parcel, type Point, type StreetEdge, type StreetPlan, type StreetRow, type Surface } from './types.ts';

const RULE = 'lantern-lane-1';
const GROUPS = ['Crime', 'Science Fiction', 'Horror', 'Romance', 'Action', 'Mixed'] as const;
type Group = (typeof GROUPS)[number];
const GENRES: Record<string, Group> = {
  crime: 'Crime', classic: 'Crime', 'science fiction': 'Science Fiction',
  horror: 'Horror', mystery: 'Horror', romance: 'Romance',
  animation: 'Romance', action: 'Action',
};
const WIDTHS = [1200, 1440, 1800] as const;
const COLUMNS = 4;
const PITCH = 1920;
const BLOCK_LENGTH = COLUMNS * PITCH;
const CONNECTOR_LENGTH = 1400;
const START_X = -1120;
const ROAD_HALF = 330;
const SIDEWALK_WIDTH = 360;
const OUTSIDE = ROAD_HALF + SIDEWALK_WIDTH;
const SIDEWALK_CENTRE = ROAD_HALF + SIDEWALK_WIDTH / 2;
const CROSSING_WIDTH = 260;
const END_MARGIN = 60;
// Repeated (lateral offset, elevation) profiles. Adjacent terraces differ in
// elevation, and the offset at each connector's midpoint adds a shallow bend.
const TERRACES = [[0, 0], [120, 36], [240, 60], [150, 36], [0, 0], [-120, 24], [-200, 48], [-100, 24]] as const;
const SIDES = [-1, 1] as const;
type Side = (typeof SIDES)[number];
type CanonicalRow = { key: string; input: BuildingInput; group: Group; collection: string | null };

const strcmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const cleanGenre = (value: string) => value.normalize('NFC').trim().toLowerCase();

function canonical(row: StreetRow): { value: CanonicalRow; signature: string } {
  const { serverId, itemId, genres, title, year, art } = row.input;
  if (!serverId || !itemId) throw new Error('Stable server and item identity required');
  const key = JSON.stringify([serverId, itemId]);
  const ranked = genres.map(cleanGenre);
  const primary = ranked[0];
  const group = primary && Object.hasOwn(GENRES, primary) ? GENRES[primary] : 'Mixed';
  // Collection and media keys are opaque. Array positions encode the fixed
  // row schema, independent of the order of fields in a page response.
  const collection = row.collection ?? null;
  const signature = JSON.stringify([
    collection, ranked, title?.normalize('NFC').trim(), year === undefined ? null : String(year),
    art ? [art.tag, String(art.width), String(art.height), art.hash, art.hashTag] : null,
  ]);
  // The P02 entrance depends on the primary genre, period, plot and identity.
  // Do not pass artwork or display fields through the street geometry pass.
  return { value: { key, input: { serverId, itemId, genres: ranked, year }, group, collection }, signature };
}

function compareRuns(a: CanonicalRow, b: CanonicalRow): number {
  if (a.collection !== b.collection) {
    if (a.collection === null) return -1;
    if (b.collection === null) return 1;
    return strcmp(a.collection, b.collection);
  }
  // Full keys also keep same-named runs from each server together.
  return strcmp(a.key, b.key);
}

function* reserved(groups: readonly CanonicalRow[][]): Generator<CanonicalRow | null> {
  for (const group of groups) {
    yield* group;
    if (group.length % 2) yield null;
  }
}

type Section = { x: number; y: number; z: number };
function terrace(block: number): Section {
  const [z, y] = TERRACES[block % TERRACES.length];
  return { x: START_X + block * (BLOCK_LENGTH + CONNECTOR_LENGTH), y, z };
}

/** West to east segments; every quad has upward winding and shared integer seams. */
function strip(id: string, kind: Surface['kind'], a: Section, b: Section, lo: number, hi: number): Surface {
  return { id, kind, corners: [[a.x, a.y, a.z + lo], [a.x, a.y, a.z + hi], [b.x, b.y, b.z + hi], [b.x, b.y, b.z + lo]] };
}

function streetSurfaces(plan: StreetPlan, id: string, a: Section, b: Section): void {
  plan.surfaces.push(strip(`${id}/road`, 'road', a, b, -ROAD_HALF, ROAD_HALF));
  plan.surfaces.push(strip(`${id}/north`, 'pavement', a, b, -OUTSIDE, -ROAD_HALF));
  plan.surfaces.push(strip(`${id}/south`, 'pavement', a, b, ROAD_HALF, OUTSIDE));
}

const sidewalkPoint = (s: Section, side: Side): Point => [s.x, s.y, s.z + side * SIDEWALK_CENTRE];
const walkId = (block: number, side: Side, location: string) => `walk/${block}/${side}/${location}`;
function connect(plan: StreetPlan, a: string, b: string, kind: StreetEdge['kind'], width: number): void {
  plan.edges.push({ a, b, kind, width });
}

function makeParcel(row: CanonicalRow, block: number, slot: number, start: Section): { parcel: Parcel; apron: Surface; width: number } {
  const side = SIDES[slot % 2];
  const facing = side === -1 ? 1 : -1;
  const id = `parcel/${String(block).padStart(6, '0')}/${slot}`;
  const x = start.x + PITCH / 2 + Math.floor(slot / 2) * PITCH;
  const y = start.y;
  const z = start.z + side * OUTSIDE;
  const chosen = fnv1a(fields(['street', RULE, row.input.serverId, row.input.itemId, 'plot-width'])) % WIDTHS.length;
  const plot = { width: WIDTHS[chosen], depth: 1400, height: 1600 };
  const { door: panel, clearance } = composeBuilding(row.input, plot);
  const door: Point = [x + facing * panel.at[0], y + panel.at[1], z + facing * panel.at[2]];
  const stop: Point = [door[0], door[1], door[2] + facing * PROFILE.stopOffset];
  const back = z + side * plot.depth;
  const bounds: Parcel['bounds'] = [x - plot.width / 2, Math.min(z, back), x + plot.width / 2, Math.max(z, back)];
  const owner: Parcel['owner'] = [Math.floor(x / PROFILE.regionSize), Math.floor(z / PROFILE.regionSize)];
  const parcel: Parcel = { id, key: row.key, group: row.group, collection: row.collection, block, slot, origin: [x, y, z], facing, plot, bounds, owner, door, stop, terminal: `${id}/stop` };
  const half = clearance.width / 2;
  const apron = strip(`${id}/apron`, 'apron', { x: door[0] - half, y, z: 0 }, { x: door[0] + half, y, z: 0 }, Math.min(z, door[2]), Math.max(z, door[2]));
  return { parcel, apron, width: clearance.width };
}

function blockStreet(plan: StreetPlan, block: number, blocks: number, slots: Generator<CanonicalRow | null>): void {
  const start = terrace(block);
  const end = { ...start, x: start.x + BLOCK_LENGTH };
  streetSurfaces(plan, `block/${block}`, start, end);
  const cross = { ...start, x: start.x + 340 };
  plan.surfaces.push(strip(`block/${block}/crossing`, 'crossing', { ...cross, x: cross.x - CROSSING_WIDTH / 2 }, { ...cross, x: cross.x + CROSSING_WIDTH / 2 }, -ROAD_HALF, ROAD_HALF));
  connect(plan, walkId(block, -1, 'cross'), walkId(block, 1, 'cross'), 'crossing', CROSSING_WIDTH);
  plan.arrival ??= walkId(block, -1, 'cross');

  const chains: [Parcel[], Parcel[]] = [[], []];
  for (let slot = 0; slot < PROFILE.blockCapacity; slot++) {
    const row = slots.next().value;
    if (!row) continue;
    const { parcel, apron, width } = makeParcel(row, block, slot, start);
    chains[slot % 2].push(parcel);
    plan.parcels.push(parcel);
    indexParcel(plan.regions, parcel);
    plan.surfaces.push(apron);
    plan.nodes.push({ id: parcel.terminal, at: parcel.stop });
    connect(plan, walkId(block, SIDES[slot % 2], `slot-${slot}`), parcel.terminal, 'approach', width);
  }

  for (const side of SIDES) {
    const stations = [
      { name: 'entry', x: start.x + (block === 0 ? END_MARGIN : 0) },
      { name: 'cross', x: cross.x },
      ...chains[side === -1 ? 0 : 1].map((p) => ({ name: `slot-${p.slot}`, x: p.door[0] })),
      { name: 'exit', x: end.x - (block === blocks - 1 ? END_MARGIN : 0) },
    ];
    let previous: string | undefined;
    for (const { name, x } of stations) {
      const id = walkId(block, side, name);
      plan.nodes.push({ id, at: sidewalkPoint({ ...start, x }, side) });
      if (previous) connect(plan, previous, id, 'pavement', SIDEWALK_WIDTH);
      previous = id;
    }
  }

  if (block + 1 < blocks) {
    const next = terrace(block + 1);
    const middle = {
      x: end.x + CONNECTOR_LENGTH / 2,
      y: (end.y + next.y) / 2,
      z: (end.z + next.z) / 2 + (block % 2 ? -24 : 24),
    };
    streetSurfaces(plan, `connector/${block}/0`, end, middle);
    streetSurfaces(plan, `connector/${block}/1`, middle, next);
    const width = (a: Section, b: Section) => {
      const dx = b.x - a.x;
      const squaredLength = dx ** 2 + (b.z - a.z) ** 2;
      let free = SIDEWALK_WIDTH;
      // Floor of the strip's width normal to the horizontal centreline.
      while (free ** 2 * squaredLength > (SIDEWALK_WIDTH * dx) ** 2) free--;
      return free;
    };
    for (const side of SIDES) {
      const id = walkId(block, side, 'bend');
      plan.nodes.push({ id, at: sidewalkPoint(middle, side) });
      connect(plan, walkId(block, side, 'exit'), id, 'connector', width(end, middle));
      connect(plan, id, walkId(block + 1, side, 'entry'), 'connector', width(middle, next));
    }
  }
}

/** Pure construction, with bounded row and block chunks for the P03 Workshop. */
export function* buildStreet(rows: readonly StreetRow[]): Generator<void, StreetPlan> {
  const plan: StreetPlan = { rule: RULE, regionSize: PROFILE.regionSize, arrival: null, parcels: [], nodes: [], edges: [], surfaces: [], regions: {} };
  const seen = new Map<string, string>();
  const conflicts = new Set<string>();
  const byGroup = new Map<Group, CanonicalRow[]>(GROUPS.map((group) => [group, []]));
  for (let i = 0; i < rows.length; i++) {
    const { value, signature } = canonical(rows[i]);
    const prior = seen.get(value.key);
    if (prior === undefined) {
      seen.set(value.key, signature);
      byGroup.get(value.group)!.push(value);
    } else if (prior !== signature) conflicts.add(value.key);
    if (i % 32 === 31) yield;
  }
  if (conflicts.size) throw new Error(`Conflicting street row metadata: ${[...conflicts].sort(strcmp).join(', ')}`);
  const groups = GROUPS.map((group) => byGroup.get(group)!.sort(compareRuns));
  const capacity = groups.reduce((sum, group) => sum + group.length + group.length % 2, 0);
  const blocks = Math.ceil(capacity / PROFILE.blockCapacity);
  // Limit all plan coordinates to signed 32-bit centimetres. Under this limit
  // the zero-padded physical parcel IDs sort in numeric block and slot order.
  if (START_X + blocks * (BLOCK_LENGTH + CONNECTOR_LENGTH) > 0x7fff_ffff) throw new RangeError('Street extent exceeds coordinate limit');
  const slots = reserved(groups);
  for (let block = 0; block < blocks; block++) {
    blockStreet(plan, block, blocks, slots);
    yield;
  }
  return plan;
}

export function planStreet(rows: readonly StreetRow[]): StreetPlan {
  const building = buildStreet(rows);
  let step = building.next();
  while (!step.done) step = building.next();
  return step.value;
}
