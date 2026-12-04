import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import type { Part } from '../../src/generation/buildings/types.ts';
import { PROFILE, type Parcel, type Point, type Rect, type StreetEdge, type StreetPlan, type StreetRow, type Surface } from '../../src/generation/streets/types.ts';
import { inspectBuilding } from './geometry.ts';

// Independent of street construction and the public parcel index. This is a CPU
// certificate for this finite plan, not a controller simulation. A 60 x 60 cm
// square contains the horizontal walker disk at every heading. Sweep its full
// convex hull over each straight segment; subtract walkable faces, and verify
// joined faces agree in Y, including at line and point contacts. A square and
// part AABBs can conservatively reject a route that a cylinder could negotiate.
// The body stands at the centre's interpolated Y; connected sloped faces under
// the square are its terrain, not colliders. Part boxes and the declared road
// surface are the only solid inputs. This does not certify renderer-only props.
// Clipping uses EPS in cm (or square cm for areas) within the coordinate cap.
// There is no sampling, stepping, or use of declared width as support.
const MAX_COORD = 1_000_000;
const EPS = 1e-6;
const GRADE_EPS = 1e-9;
const R = PROFILE.radius;
const H = PROFILE.height;
type V2 = [number, number];
type Polygon = V2[];
type Bounded = { rect: Rect };
type Floor = Bounded & { id: string; kind: Surface['kind']; polygon: Polygon; y: (p: V2) => number; grade: number };
type Solid = Bounded & { id: string; low: number; high: number; mass: boolean };

const coordinate = (v: number) => Number.isSafeInteger(v) && Math.abs(v) <= MAX_COORD;
const point = (p: Point) => p.length === 3 && p.every(coordinate);
const xz = ([x, , z]: Point): V2 => [x, z];
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const turn = (a: V2, b: V2, c: V2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const area = (p: Polygon) => Math.abs(p.slice(2).reduce((sum, v, i) => sum + turn(p[0], p[i + 1], v), 0)) / 2;
const intersects = (a: Rect, b: Rect) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const overlaps = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
function extent(p: Polygon): Rect {
  return [Math.min(...p.map(v => v[0])), Math.min(...p.map(v => v[1])), Math.max(...p.map(v => v[0])), Math.max(...p.map(v => v[1]))];
}

// Separate spatial broad phase for surfaces, descriptors and reserved plots.
// Use closed bounds here to retain potential seam contacts. Ownership below
// uses half-open cells instead and never uses this broad phase's membership.
class Bins<T extends Bounded> {
  private cells = new Map<string, T[]>();
  private large: T[] = [];
  private all: T[] = [];
  private keys(rect: Rect) {
    const [x0, z0, x1, z1] = rect.map(v => Math.floor(v / PROFILE.regionSize));
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 64) return null;
    const keys: string[] = [];
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) keys.push(`${x},${z}`);
    return keys;
  }
  add(v: T) {
    this.all.push(v);
    const keys = this.keys(v.rect);
    if (!keys) return void this.large.push(v);
    for (const key of keys) {
      const cell = this.cells.get(key);
      if (cell) cell.push(v);
      else this.cells.set(key, [v]);
    }
  }
  get(rect: Rect) {
    const keys = this.keys(rect);
    return (keys ? [...new Set([...this.large, ...keys.flatMap(key => this.cells.get(key) ?? [])])] : this.all)
      .filter(v => intersects(v.rect, rect));
  }
}

function sweep(a: Point, b: Point): Polygon {
  const points: Polygon = [];
  for (const [x, , z] of [a, b]) for (const dx of [-R, R]) for (const dz of [-R, R]) points.push([x + dx, z + dz]);
  points.sort((u, v) => u[0] - v[0] || u[1] - v[1]);
  const hull = (ps: Polygon) => {
    const result: Polygon = [];
    for (const p of ps) {
      while (result.length > 1 && turn(result[result.length - 2], result[result.length - 1], p) <= 0) result.pop();
      result.push(p);
    }
    return result.slice(0, -1);
  };
  return [...hull(points), ...hull(points.reverse())];
}

// Positive inside a counterclockwise edge. Normalising makes seam tolerance
// independent of the edge length. Keep even degenerate polygons for Y checks.
function halfPlane(a: V2, b: V2) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return (v: V2) => {
    const d = turn(a, b, v) / length;
    return Math.abs(d) <= EPS ? 0 : d;
  };
}
function clip(polygon: Polygon, distance: (p: V2) => number, sign = 1): Polygon {
  const output: Polygon = [];
  let before = polygon[polygon.length - 1];
  if (!before) return output;
  let a = distance(before);
  for (const after of polygon) {
    const b = distance(after);
    if (a * b < 0) {
      const t = a / (a - b);
      output.push([before[0] + t * (after[0] - before[0]), before[1] + t * (after[1] - before[1])]);
    }
    if (sign * b >= 0) output.push(after);
    before = after;
    a = b;
  }
  return output;
}
function planes(polygon: Polygon) {
  return polygon.map((v, i) => halfPlane(v, polygon[(i + 1) % polygon.length]));
}
function coveredBy(polygon: Polygon, floors: Floor[]) {
  // A convex polygon minus another becomes disjoint convex fragments. Cutting
  // sequentially keeps exterior pieces and discards only the inside remainder.
  let remaining = [polygon];
  for (const f of floors) {
    const sides = planes(f.polygon);
    remaining = remaining.flatMap(piece => {
      const outside: Polygon[] = [];
      for (const side of sides) {
        const strip = clip(piece, side, -1);
        if (area(strip) > EPS) outside.push(strip);
        piece = clip(piece, side);
        if (area(piece) <= EPS) break;
      }
      return outside;
    });
    if (!remaining.length) return true;
  }
  return false;
}
function face(s: Surface): Floor | null {
  if (s.corners.length !== 4 || !s.corners.every(point)) return null;
  const ring = s.corners.map(xz);
  const signs = ring.map((v, i) => Math.sign(turn(v, ring[(i + 1) % 4], ring[(i + 2) % 4])));
  if (!signs[0] || !signs.every(v => v === signs[0])) return null;
  const [a, b, c] = s.corners;
  const dx = b[0] - a[0], dz = b[2] - a[2], dy = b[1] - a[1];
  const ex = c[0] - a[0], ez = c[2] - a[2], ey = c[1] - a[1];
  const det = dx * ez - ex * dz;
  const gx = (dy * ez - ey * dz) / det, gz = (dx * ey - ex * dy) / det;
  const y = ([x, z]: V2) => a[1] + gx * (x - a[0]) + gz * (z - a[2]);
  if (s.corners.some(v => Math.abs(y(xz(v)) - v[1]) > EPS)) return null;
  const polygon = signs[0] === 1 ? ring : ring.reverse();
  return { id: s.id, kind: s.kind, polygon, rect: extent(polygon), y, grade: Math.hypot(gx, gz) };
}

type Side = Bounded & { floor: Floor; a: V2; b: V2; length: number; ux: number; uz: number };
function sides(floor: Floor): Side[] {
  return floor.polygon.map((a, i, p) => {
    const b = p[(i + 1) % p.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    return { floor, a, b, length, ux: dx / length, uz: dz / length, rect: extent([a, b]) };
  });
}

// The polygon interiors must be on opposite sides of the shared line. Both
// rings are counterclockwise, so their edge directions must be opposed. Work
// in projected centimetres along the road edge, not distances between IDs.
function sharedSpan(road: Side, other: Side) {
  const { a, b, ux, uz, length } = road;
  if (ux * other.ux + uz * other.uz >= 0 ||
      [other.a, other.b].some(p => Math.abs(turn(a, b, p)) / length > EPS)) return null;
  const along = ([x, z]: V2) => (x - a[0]) * ux + (z - a[1]) * uz;
  const lo = Math.max(0, along(other.b)), hi = Math.min(length, along(other.a));
  return hi - lo > EPS ? { lo, hi, other } : null;
}
type Span = NonNullable<ReturnType<typeof sharedSpan>>;
function spansOn(side: Side, bins: Bins<Side>) {
  return bins.get(side.rect).flatMap(other => {
    if (other.floor === side.floor) return [];
    const span = sharedSpan(side, other);
    return span ? [span] : [];
  }).sort((a, b) => a.lo - b.lo);
}
function fullSpan(side: Side, spans: Span[]) {
  let end = 0;
  for (const { lo, hi } of spans) {
    if (lo > end + EPS) return false;
    end = Math.max(end, hi);
  }
  return end >= side.length - EPS;
}
function flush(side: Side, { lo, hi, other }: Span) {
  // The difference between two planes is affine along the shared edge. The
  // extrema are at the endpoints of the exact overlap, including split seams.
  return [lo, hi].every(t => {
    const p: V2 = [side.a[0] + t * side.ux, side.a[1] + t * side.uz];
    return Math.abs(side.floor.y(p) - other.floor.y(p)) <= EPS;
  });
}

function inspectRoadLane(roads: Floor[], pavements: Floor[], needGrade: boolean, fail: (id: string, reason: string) => void) {
  const lane = { roadFaces: roads.length, roadLongitudinalSeams: 0, roadCrossSections: 0, roadFreeEnds: 0,
    maxRoadGrade: 0, maxRoadLongitudinalGrade: 0 };
  if (!roads.length) {
    if (needGrade) fail('road lane', 'missing graded road for the connector');
    return lane;
  }
  const pavementSides = new Bins<Side>();
  const crossSides = new Bins<Side>();
  const crossSections: Side[] = [];
  for (const p of pavements) for (const side of sides(p)) pavementSides.add(side);
  for (const road of roads) {
    lane.maxRoadGrade = Math.max(lane.maxRoadGrade, road.grade);
    const edges = sides(road);
    const spans = edges.map(edge => spansOn(edge, pavementSides));
    const covered = edges.map((edge, i) => fullSpan(edge, spans[i]));
    // Identify the longitudinal pair by opposite banks, not edge length or
    // planner axes. The other two edges are tested as transverse sections.
    const pairs = [0, 1].filter(i => covered[i] && covered[i + 2]);
    if (pairs.length !== 1) {
      fail(`road ${road.id}`, pairs.length ? 'ambiguous longitudinal pavement edges' :
        `missing continuous pavement on two opposite longitudinal edges (fully matched sides: ${covered.map((value, i) => value ? i + 1 : 0).filter(Boolean).join(', ') || 'none'})`);
      continue;
    }
    for (const [i, edge] of edges.entries()) {
      if (i % 2 !== pairs[0]) {
        crossSections.push(edge);
        crossSides.add(edge);
        continue;
      }
      const grade = Math.abs(road.y(edge.b) - road.y(edge.a)) / edge.length;
      lane.maxRoadLongitudinalGrade = Math.max(lane.maxRoadLongitudinalGrade, grade);
      const uneven = spans[i].filter(span => !flush(edge, span));
      if (!uneven.length) lane.roadLongitudinalSeams++;
      for (const span of uneven) fail(`road ${road.id}`, `longitudinal seam height differs from pavement ${span.other.floor.id}`);
    }
  }
  const graph = new Map(roads.map(road => [road, new Set<Floor>()]));
  const counted = new Set<Side>();
  for (const side of crossSections) {
    const spans = spansOn(side, crossSides);
    if (!spans.length) { lane.roadFreeEnds++; continue; }
    if (spans.length !== 1 || !fullSpan(side, spans) || Math.abs(spans[0].other.length - side.length) > EPS) {
      fail(`road ${side.floor.id}`, `partial or branching road cross-section against ${spans.map(s => s.other.floor.id).join(', ')}`);
      continue;
    }
    const [span] = spans;
    if (!flush(side, span)) {
      fail(`road ${side.floor.id}`, `transverse seam height differs from road ${span.other.floor.id}`);
      continue;
    }
    graph.get(side.floor)!.add(span.other.floor);
    if (!counted.has(span.other)) lane.roadCrossSections++;
    counted.add(side);
  }
  const seen = new Set<Floor>([roads[0]]), queue = [roads[0]];
  for (let i = 0; i < queue.length; i++) for (const next of graph.get(queue[i])!) {
    if (seen.has(next)) continue;
    seen.add(next);
    queue.push(next);
  }
  if (lane.roadFreeEnds !== 2) fail('road lane', `expected 2 free ends, found ${lane.roadFreeEnds}`);
  if (seen.size !== roads.length) fail('road lane', `disconnected from ${roads[0].id}: ${roads.filter(r => !seen.has(r)).map(r => r.id).join(', ')}`);
  if (needGrade && lane.maxRoadLongitudinalGrade <= GRADE_EPS) fail('road lane', 'connectors do not include a nonzero longitudinal road grade');
  return lane;
}

// Exact slab intersection for the swept square against a 3D part AABB. Merge
// independent X, Z and Y collision intervals on the segment parameter. Y uses
// bottom-anchored 180 cm walker height. Tangency is rejected conservatively.
function hits(a: Point, b: Point, s: Solid) {
  let first = 0, last = 1;
  const low = [s.rect[0] - R, s.low - H, s.rect[1] - R];
  const high = [s.rect[2] + R, s.high, s.rect[3] + R];
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];
    if (!d) {
      if (a[i] < low[i] || a[i] > high[i]) return false;
    } else {
      const u = (low[i] - a[i]) / d, v = (high[i] - a[i]) / d;
      first = Math.max(first, Math.min(u, v));
      last = Math.min(last, Math.max(u, v));
      if (first > last) return false;
    }
  }
  return true;
}

function world(p: Parcel, at: Point): Point {
  return [p.origin[0] + p.facing * at[0], p.origin[1] + at[1], p.origin[2] + p.facing * at[2]];
}
function solid(p: Parcel, part: Part): Solid {
  const [x, y, z] = world(p, part.at);
  const [w, h, d] = part.size;
  return { id: `${p.id} ${p.key}/${part.id}`, rect: [x - w / 2, z - d / 2, x + w / 2, z + d / 2], low: y, high: y + h, mass: part.use === 'mass' };
}

const keyOf = (row: StreetRow) => JSON.stringify([row.input.serverId, row.input.itemId]);
const clean = (s: string) => s.normalize('NFC').trim().toLowerCase();
const rowData = ({ input: i, collection }: StreetRow) => JSON.stringify([i.title?.normalize('NFC').trim(), i.genres.map(clean), i.year === undefined ? null : String(i.year),
  i.art && [i.art.tag, String(i.art.width), String(i.art.height), i.art.hash, i.art.hashTag], collection]);
function groupOf(row: StreetRow) {
  switch (clean(row.input.genres[0] ?? '')) {
    case 'crime': case 'classic': return 'Crime';
    case 'science fiction': return 'Science Fiction';
    case 'horror': case 'mystery': return 'Horror';
    case 'romance': case 'animation': return 'Romance';
    case 'action': return 'Action';
    default: return 'Mixed';
  }
}

// Check occupancy, not the planner's allocation procedure or slot IDs. Group
// changes can occur only at pair boundaries. A singleton can leave the second
// position of its last pair open. Each compatible collection has just one run.
function reservations(parcels: Parcel[], fail: (id: string, reason: string) => void) {
  const groups = new Set<string>();
  const collections = new Set<string | null>();
  const slotNumber = (p: Parcel) => p.block * PROFILE.blockCapacity + p.slot;
  const order = [...parcels].sort((a, b) => slotNumber(a) - slotNumber(b));
  let previous: Parcel | undefined;
  for (const p of order) {
    const id = `parcel ${p.id} ${p.key}`;
    const n = slotNumber(p), last = previous ? slotNumber(previous) : -1;
    const newGroup = !previous || previous.group !== p.group;
    const newCollection = newGroup || previous?.collection !== p.collection;
    if (newGroup) {
      if (groups.has(p.group)) fail(id, `group ${p.group} resumes in a second reservation run`);
      if (n % 2) fail(id, `group ${p.group} begins in the second position of a pair`);
      groups.add(p.group);
      collections.clear();
    }
    if (n !== last + 1 && !(previous && newGroup && last % 2 === 0 && n === last + 2)) {
      fail(id, 'unexpected hole or collision in reserved positions');
    }
    if (previous && n % 2 === 1 && last === n - 1 &&
        (p.origin[0] !== previous.origin[0] || p.origin[1] !== previous.origin[1] ||
          p.facing !== Math.sign(previous.origin[2] - p.origin[2]) || p.facing !== -previous.facing)) {
      fail(id, `plot does not oppose its paired foundation ${previous.id}`);
    }
    if (newCollection) {
      if (collections.has(p.collection)) fail(id, `collection ${p.collection} is not contiguous in ${p.group}`);
      collections.add(p.collection);
    } else if (previous && previous.key >= p.key) fail(id, `full-key order does not follow ${previous.key} inside the collection run`);
    previous = p;
  }
}

export function inspectStreet(plan: StreetPlan, rows: readonly StreetRow[]) {
  const result = {
    errors: [] as string[], parcels: plan.parcels.length, composed: 0, reached: 0,
    traversals: 0, checkedTraversals: 0, maxGrade: 0, maxSurfaceGrade: 0,
    regionMemberships: 0, testedPlotPairs: 0, massProxies: 0, otherParts: 0,
    testedPartPairs: 0, surfaces: 0, arrivalChecked: false,
    byKind: { pavement: 0, connector: 0, crossing: 0, approach: 0 } as Record<StreetEdge['kind'], number>,
  };
  const fail = (id: string, reason: string) => result.errors.push(`${id}: ${reason}`);
  if (plan.rule !== 'lantern-lane-1' || plan.regionSize !== PROFILE.regionSize) fail('plan', 'wrong rule or region size');
  const allowed = new Map<string, StreetRow>();
  for (const row of rows) {
    const key = keyOf(row), old = allowed.get(key);
    if (old && rowData(old) !== rowData(row)) fail(key, 'conflicting authorised input rows');
    if (!old) allowed.set(key, row);
  }
  const floors = new Bins<Floor>();
  const roadFaces: Floor[] = [], pavementFaces: Floor[] = [];
  const surfaceIds = new Set<string>();
  for (const s of plan.surfaces) {
    if (!s.id || surfaceIds.has(s.id)) fail(`surface ${s.id}`, 'duplicate or empty ID');
    surfaceIds.add(s.id);
    if (!['road', 'crossing', 'pavement', 'apron'].includes(s.kind)) {
      fail(`surface ${s.id}`, 'unknown surface kind');
      continue;
    }
    const f = face(s);
    if (!f) fail(`surface ${s.id}`, 'expected convex, coplanar integer quad');
    else {
      floors.add(f);
      result.surfaces++;
      result.maxSurfaceGrade = Math.max(result.maxSurfaceGrade, f.grade);
      if (f.grade > PROFILE.maxGrade + GRADE_EPS) fail(`surface ${f.id}`, `unsafe surface grade ${f.grade}`);
      if (f.kind === 'road') roadFaces.push(f);
      if (f.kind === 'pavement') pavementFaces.push(f);
    }
  }
  const hasConnector = plan.edges.some(e => e.kind === 'connector') || new Set(plan.parcels.map(p => p.block)).size > 1;
  const lane = inspectRoadLane(roadFaces, pavementFaces, hasConnector, fail);
  if (allowed.size && !roadFaces.length && !hasConnector) fail('road lane', 'missing road for the nonempty street');
  const nodes = new Map<string, Point>();
  for (const n of plan.nodes) {
    if (!n.id || nodes.has(n.id) || !point(n.at)) fail(`node ${n.id}`, 'invalid or duplicate graph node');
    else nodes.set(n.id, n.at);
  }
  if (plan.arrival === null ? allowed.size > 0 : !nodes.has(plan.arrival)) fail('arrival', 'missing valid arrival node');

  const plots = new Bins<Bounded & { id: string }>();
  const obstacles = new Bins<Solid>();
  const seenKeys = new Set<string>(), parcelIds = new Set<string>(), terminals = new Set<string>();
  const blockSlots = new Set<string>();
  const expectedCells = new Map<string, Set<string>>();
  const doors: { tag: string; door: Point; stop: Point }[] = [];
  const validReservations: Parcel[] = [];
  const validStops = new Set<Parcel>();
  for (const p of plan.parcels) {
    const tag = `parcel ${p.id} ${p.key}`;
    if (!p.id || parcelIds.has(p.id)) fail(tag, 'duplicate or empty parcel ID');
    parcelIds.add(p.id);
    if (seenKeys.has(p.key)) fail(tag, 'duplicate media placement');
    seenKeys.add(p.key);
    const row = allowed.get(p.key);
    if (!row) fail(tag, 'unauthorised media placement');
    else {
      const group = groupOf(row);
      if (p.group !== group) fail(tag, `wrong primary-genre reservation; expected ${group}`);
      if (p.collection !== (row.collection ?? null)) fail(tag, 'wrong compatible collection');
    }
    if (!Number.isSafeInteger(p.block * PROFILE.blockCapacity) || !Number.isSafeInteger(p.block) || p.block < 0 ||
        !Number.isSafeInteger(p.slot) || p.slot < 0 || p.slot >= PROFILE.blockCapacity) {
      fail(tag, 'invalid block/slot reservation');
    } else validReservations.push(p);
    const reserved = `${p.block},${p.slot}`;
    if (blockSlots.has(reserved)) fail(tag, `duplicate block/slot reservation ${reserved}`);
    blockSlots.add(reserved);
    if (terminals.has(p.terminal)) fail(tag, `duplicate terminal ${p.terminal}`);
    terminals.add(p.terminal);
    const terminal = nodes.get(p.terminal);
    if (!terminal || !same(terminal, p.stop)) fail(tag, `terminal ${p.terminal} is not at the exterior stop`);
    if (!point(p.origin) || (p.facing !== 1 && p.facing !== -1) ||
        ![1200, 1440, 1800].includes(p.plot.width) || p.plot.depth !== 1400 || p.plot.height !== 1600) {
      fail(tag, 'invalid plot envelope or front transform');
      continue;
    }
    const rear = p.origin[2] - p.facing * p.plot.depth;
    const rect: Rect = [p.origin[0] - p.plot.width / 2, Math.min(rear, p.origin[2]), p.origin[0] + p.plot.width / 2, Math.max(rear, p.origin[2])];
    if (!same(rect, p.bounds)) fail(tag, `bounds do not match transformed plot ${JSON.stringify(rect)}`);
    const cell = (v: number) => Math.floor(v / PROFILE.regionSize);
    const owner = [cell(p.origin[0]), cell(p.origin[2])];
    if (!same(owner, p.owner)) fail(tag, `wrong owner; plot origin belongs in ${owner}`);
    for (let x = cell(rect[0]); x <= cell(rect[2] - 1); x++) for (let z = cell(rect[1]); z <= cell(rect[3] - 1); z++) {
      const key = `${x},${z}`;
      if (!expectedCells.has(key)) expectedCells.set(key, new Set());
      expectedCells.get(key)!.add(p.id);
      result.regionMemberships++;
    }
    for (const other of plots.get(rect)) {
      result.testedPlotPairs++;
      if (overlaps(rect, other.rect)) fail(tag, `reserved footprint overlaps ${other.id}`);
    }
    plots.add({ id: `${p.id} ${p.key}`, rect });
    if (!row) continue;
    try {
      const b = composeBuilding(row.input, p.plot);
      result.composed++;
      for (const error of inspectBuilding(b).errors) fail(tag, error);
      const door = world(p, b.door.at);
      const stop: Point = [door[0], door[1], door[2] + p.facing * PROFILE.stopOffset];
      if (!same(door, p.door)) fail(tag, `wrong physical door anchor; expected ${door}`);
      if (!same(stop, p.stop)) fail(tag, `wrong exterior stop; expected ${stop}`);
      if (terminal && same(terminal, stop)) validStops.add(p);
      doors.push({ tag, door, stop });
      for (const part of b.parts) {
        const volume = solid(p, part);
        if (volume.rect[0] < rect[0] || volume.rect[1] < rect[1] || volume.rect[2] > rect[2] || volume.rect[3] > rect[3] ||
            volume.low < p.origin[1] || volume.high > p.origin[1] + p.plot.height) fail(volume.id, 'world part overruns plot envelope');
        obstacles.add(volume);
        if (volume.mass) result.massProxies++;
        else result.otherParts++;
      }
    } catch (error) { fail(tag, `composition could not be inspected: ${String(error)}`); }
  }
  reservations(validReservations, fail);
  for (const key of allowed.keys()) if (!seenKeys.has(key)) fail(key, 'authorised item has no parcel');
  for (const key of new Set([...expectedCells.keys(), ...Object.keys(plan.regions)])) {
    const expected = expectedCells.get(key), actual = Object.hasOwn(plan.regions, key) ? plan.regions[key] : [];
    if (!expected && Object.hasOwn(plan.regions, key)) fail(`region ${key}`, 'unexpected region entry');
    const membership = new Set<string>();
    for (const id of actual) {
      if (membership.has(id)) fail(`region ${key}`, `duplicate parcel ${id}`);
      if (!expected?.has(id)) fail(`region ${key}`, `unexpected parcel ${id}`);
      membership.add(id);
    }
    for (const id of expected ?? []) if (!membership.has(id)) fail(`region ${key}`, `missing intersecting parcel ${id}`);
  }

  function support(label: string, footprint: Polygon, a: Point, b: Point, marked: boolean) {
    const clipToFootprint = planes(footprint);
    const touches = floors.get(extent(footprint)).map(f => ({ f, piece: clipToFootprint.reduce((p, side) => clip(p, side), f.polygon) }))
      .filter(({ piece }) => piece.length);
    const walkable = touches.filter(({ f }) => f.kind !== 'road');
    if (!coveredBy(footprint, walkable.map(({ f }) => f))) fail(label, 'unsupported swept footprint (physical width or gap)');
    const roads = touches.filter(({ f }) => f.kind === 'road');
    const markings = walkable.map(({ f }) => f).filter(f => f.kind === 'crossing');
    for (const [i, { f, piece }] of walkable.entries()) {
      if (area(piece) > EPS && f.grade > PROFILE.maxGrade + GRADE_EPS) fail(label, `unsafe surface grade on ${f.id}`);
      // Intersect the route's centre segment with this face, then check the
      // endpoint heights of that interval. Y is affine inside every face.
      let first = 0, last = 1;
      for (const side of planes(f.polygon)) {
        const u = side(xz(a)), v = side(xz(b));
        if (u < 0 && v < 0) { first = 1; last = 0; break; }
        if (u < 0) first = Math.max(first, u / (u - v));
        else if (v < 0) last = Math.min(last, u / (u - v));
      }
      if (first <= last && [first, last].some(t => Math.abs(f.y([a[0] + t * (b[0] - a[0]), a[2] + t * (b[2] - a[2])]) - (a[1] + t * (b[1] - a[1]))) > EPS)) {
        fail(label, `route height does not match ${f.id}`);
      }
      for (const { f: other } of walkable.slice(i + 1)) {
        if (!intersects(f.rect, other.rect)) continue;
        const seam = planes(other.polygon).reduce((p, side) => clip(p, side), piece);
        if (seam.some(v => Math.abs(f.y(v) - other.y(v)) > EPS)) fail(label, `surface height discontinuity at ${f.id}/${other.id}`);
      }
      for (const { f: road } of roads) {
        if (!intersects(f.rect, road.rect)) continue;
        const shared = planes(road.polygon).reduce((p, side) => clip(p, side), piece);
        if (shared.some(v => road.y(v) - f.y(v) > EPS)) fail(label, `raised road ${road.id} obstructs ${f.id}`);
        else if (f.kind === 'crossing' && shared.some(v => f.y(v) - road.y(v) > EPS)) {
          fail(label, `crossing ${f.id} is not at road height on ${road.id}`);
        }
      }
    }
    const roadCoverage = roads.filter(({ piece }) => area(piece) > EPS);
    if ((marked && !roadCoverage.length) || roadCoverage.some(({ piece }) => !coveredBy(piece, markings))) {
      fail(label, 'crossing lacks physical marked support over a road');
    }
    if (marked) {
      const banks = walkable.map(({ f }) => f).filter(f => f.kind === 'pavement');
      if ([a, b].some(v => !banks.some(f => planes(f.polygon).every(side => side(xz(v)) >= 0)))) {
        fail(label, 'crossing does not join pavement at both ends');
      }
    }
  }
  function route(label: string, a: Point, b: Point, marked = false) {
    const footprint = sweep(a, b);
    support(label, footprint, a, b, marked);
    for (const part of obstacles.get(extent(footprint))) {
      result.testedPartPairs++;
      if (hits(a, b, part)) fail(label, `swept body hits ${part.mass ? 'mass proxy' : 'building part'} ${part.id}`);
    }
  }

  // Full-width physical apron right up to the facade. The host can touch the
  // threshold but cannot occupy any part of the open exterior corridor.
  for (const { tag, door, stop } of doors) {
    const [x, y, z] = door, lo = Math.min(z, stop[2]), hi = Math.max(z, stop[2]);
    const frontage: Polygon = [[x - R, lo], [x + R, lo], [x + R, hi], [x - R, hi]];
    support(`${tag} door apron`, frontage, door, stop, false);
    const rect = extent(frontage);
    for (const part of obstacles.get(rect)) {
      if (overlaps(rect, part.rect) && part.low < y + H && part.high > y) fail(tag, `door apron obstructed by ${part.id}`);
    }
  }
  const linked = new Map<string, Set<string>>();
  const attachedApproaches = new Set<string>();
  const safeCrossingNodes = new Set<string>();
  const arrival = plan.arrival === null ? undefined : nodes.get(plan.arrival);
  if (arrival) {
    const before = result.errors.length;
    route(`arrival ${plan.arrival}`, arrival, arrival);
    result.arrivalChecked = result.errors.length === before;
  }
  const edgeIds = new Set<string>();
  for (const e of plan.edges) {
    const tag = `${e.kind} ${e.a} <-> ${e.b}`;
    const id = JSON.stringify([e.a, e.b].sort());
    if (edgeIds.has(id)) fail(tag, 'duplicate undirected edge');
    edgeIds.add(id);
    const a = nodes.get(e.a), b = nodes.get(e.b);
    if (!a || !b || !Object.hasOwn(result.byKind, e.kind)) { fail(tag, 'unknown endpoint or edge kind'); continue; }
    const run = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (run === 0) { fail(tag, 'zero horizontal run'); continue; }
    const grade = Math.abs(b[1] - a[1]) / run;
    result.maxGrade = Math.max(result.maxGrade, grade);
    const safeGrade = grade <= PROFILE.maxGrade + GRADE_EPS;
    if (!safeGrade) fail(tag, `unsafe longitudinal grade ${grade}`);
    const validWidth = Number.isSafeInteger(e.width) && e.width >= 2 * R;
    if (!validWidth) fail(tag, 'declared width below walker diameter or noncanonical');
    if (e.kind === 'approach') {
      if (terminals.has(e.a) === terminals.has(e.b)) fail(tag, 'approach needs exactly one parcel terminal');
      else attachedApproaches.add(terminals.has(e.a) ? e.a : e.b);
    }
    let safeBothWays = safeGrade && validWidth;
    for (const [from, to, start, end] of [[e.a, e.b, a, b], [e.b, e.a, b, a]] as const) {
      result.checkedTraversals++;
      const before = result.errors.length;
      route(`${e.kind} ${from} -> ${to}`, start, end, e.kind === 'crossing');
      if (result.errors.length !== before) safeBothWays = false;
    }
    if (!safeBothWays) continue;
    if (e.kind === 'crossing') { safeCrossingNodes.add(e.a); safeCrossingNodes.add(e.b); }
    for (const [from, to] of [[e.a, e.b], [e.b, e.a]]) {
      if (!linked.has(from)) linked.set(from, new Set());
      linked.get(from)!.add(to);
      result.byKind[e.kind]++;
    }
  }
  const reached = new Set<string>();
  if (plan.arrival !== null && result.arrivalChecked) {
    const queue = [plan.arrival];
    reached.add(plan.arrival);
    for (let i = 0; i < queue.length; i++) for (const next of linked.get(queue[i]) ?? []) {
      result.traversals++;
      if (reached.has(next)) continue;
      reached.add(next);
      queue.push(next);
    }
  }
  if (allowed.size && plan.surfaces.some(s => s.kind === 'road') && ![...safeCrossingNodes].some(id => reached.has(id))) {
    fail(`arrival ${plan.arrival}`, 'no marked road crossing is reachable in both directions');
  }
  const reachedKeys = new Set<string>();
  for (const p of plan.parcels) {
    if (!attachedApproaches.has(p.terminal)) fail(`parcel ${p.id} ${p.key}`, `missing approach edge at ${p.terminal}`);
    if (!reached.has(p.terminal)) fail(`parcel ${p.id} ${p.key}`, `exterior stop ${p.terminal} is unreachable from arrival`);
    else if (validStops.has(p)) reachedKeys.add(p.key);
  }
  result.reached = reachedKeys.size;
  return { ...result, ...lane };
}
