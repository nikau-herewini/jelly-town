import type { Building, Part, Role, Shape, Use, Vec3 } from '../../src/generation/buildings/types.ts';

type Bounds = { lo: Vec3; hi: Vec3 };
type Solid = { part: Part; bounds: Bounds };
type Inspection = { errors: string[]; intendedContacts: number };

// Contact uses exact doubled centimetres: an odd width has half-centimetre
// edges, but transforms cannot use fractional coordinates or negative zero.
const canonical = (n: unknown): n is number => Number.isSafeInteger(n) && !Object.is(n, -0);
const positive = (n: unknown): n is number => canonical(n) && n > 0;
const vector = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && canonical(v[0]) && canonical(v[1]) && canonical(v[2]);
const label = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0;
const safeDoubled = (n: number) => Number.isSafeInteger(2 * n);
const fits = (inner: Bounds, outer: Bounds, axis: number) =>
  inner.lo[axis] >= outer.lo[axis] && inner.hi[axis] <= outer.hi[axis];
const overlap = (a: Bounds, b: Bounds, axis: number) =>
  Math.max(a.lo[axis], b.lo[axis]) < Math.min(a.hi[axis], b.hi[axis]);
const extent = (b: Bounds, axis: number) => `[${b.lo[axis] / 2}, ${b.hi[axis] / 2}]`;

const shapes = {
  box: true, gable: true, hip: true, dome: true, barrel: true, cylinder: true,
  cone: true, shed: true, pointed: true,
} satisfies Record<Shape, true>;
const roles = {
  wall: true, secondary: true, roof: true, trim: true, accent: true, glass: true,
  wood: true, metal: true, door: true, light: true, stone: true, ink: true,
} satisfies Record<Role, true>;
const uses = { mass: true, roof: true, detail: true } satisfies Record<Use, true>;
const faces = { ground: true, top: true, front: true, left: true, right: true } satisfies Record<Part['mount']['face'], true>;
const has = (options: object, key: unknown) => typeof key === 'string' && Object.hasOwn(options, key);

function partBounds(p: Part): Bounds {
  const [x, y, z] = p.at.map(n => 2 * n);
  const [w, h, d] = p.size;
  return { lo: [x - w, y, z - d], hi: [x + w, y + 2 * h, z + d] };
}

// Maximum occupied height within a box's plan rectangle. These independent
// profiles use the bottom-aligned P02 primitive convention. Smooth profiles
// bound their faceted versions from outside. In particular, a ridge's empty
// AABB corners are not obstructions. For two non-box solids this test is a
// conservative reservation: each must keep clear of the other's volume.
function occupies(solid: Solid, box: Bounds): boolean {
  const { part, bounds } = solid;
  if (![0, 1, 2].every(i => overlap(bounds, box, i))) return false;
  const radius = (axis: 0 | 2) => {
    const centre = 2 * part.at[axis];
    return Math.max(0, box.lo[axis] - centre, centre - box.hi[axis]) / part.size[axis];
  };
  const u = radius(0);
  const v = radius(2);
  let fraction: number;
  switch (part.shape) {
    case 'box': return true;
    case 'gable': fraction = 1 - u; break;
    case 'pointed': fraction = 1 - 0.38 * u; break;
    case 'hip': fraction = Math.min(1 - u, (1 - v) / 0.56); break;
    case 'shed': fraction = (Math.min(box.hi[0], bounds.hi[0]) - bounds.lo[0]) / (2 * part.size[0]); break;
    case 'barrel': fraction = Math.sqrt(Math.max(0, 1 - u * u)); break;
    case 'cylinder': return Math.hypot(u, v) < 1;
    case 'cone': fraction = 1 - Math.hypot(u, v); break;
    case 'dome': fraction = Math.sqrt(Math.max(0, 1 - u * u - v * v)); break;
    default: throw new Error(`No volume profile for shape ${String(part.shape)}`);
  }
  return 2 * part.size[1] * fraction > Math.max(0, box.lo[1] - bounds.lo[1]);
}

// P02 uses flat attachment sockets. All primitives have a coplanar base;
// a rounded side tangent or a roof ridge is not a bearing surface.
function socket(child: Solid, host: Solid, face: Exclude<Part['mount']['face'], 'ground'>): string | null {
  const a = child.bounds;
  const b = host.bounds;
  if (host.part.shape !== 'box') return `${face} needs a rectangular host face, not ${host.part.shape}`;
  if (face === 'top') {
    if (a.lo[1] !== b.hi[1]) return `top contact needs bottom Y ${b.hi[1] / 2} cm, measured ${a.lo[1] / 2} cm`;
    // Roof eaves can extend past a wall, but cannot substitute for bearing.
    // Keep each eave within 1/4 of the measured supporting wall span.
    for (const axis of [0, 2]) {
      const roof = child.part.use === 'roof';
      const overhang = roof ? (b.hi[axis] - b.lo[axis]) / 4 : 0;
      const centre = 2 * child.part.at[axis];
      if (centre <= b.lo[axis] || centre >= b.hi[axis] ||
          b.lo[axis] - a.lo[axis] > overhang || a.hi[axis] - b.hi[axis] > overhang) {
        return `insufficient top bearing on ${axis === 0 ? 'X' : 'Z'}: part ${extent(a, axis)}, host ${extent(b, axis)} cm`;
      }
    }
    return null;
  }

  const axis = face === 'front' ? 2 : 0;
  const tangent = axis === 2 ? 0 : 2;
  const inward = face === 'left' ? a.hi[axis] : a.lo[axis];
  const surface = face === 'left' ? b.lo[axis] : b.hi[axis];
  if (inward !== surface) return `${face} contact needs near face at ${surface / 2} cm, measured ${inward / 2} cm`;
  const shape = child.part.shape;
  const flat = face === 'front'
    ? shape === 'box' || shape === 'pointed' || shape === 'gable' || shape === 'shed' || shape === 'barrel'
    : shape === 'box';
  if (!flat) return `${shape} has no supported flat mating face for a ${face} socket`;
  if (!fits(a, b, 1) || !fits(a, b, tangent)) {
    return `insufficient ${face} bearing: part ${extent(a, tangent)} x ${extent(a, 1)}, host ${extent(b, tangent)} x ${extent(b, 1)} cm`;
  }
  return null;
}

export function inspectBuilding(b: Building): Inspection {
  const result: Inspection = { errors: [], intendedContacts: 0 };
  let prefix = 'fixture <invalid identity>';
  const fail = (subject: string, reason: string) => result.errors.push(`${prefix} ${subject}: ${reason}`);
  try {
    if (Array.isArray(b.identity) && b.identity.length === 2 && label(b.identity[0]) && label(b.identity[1])) {
      prefix = `fixture ${JSON.stringify(b.identity)}`;
    } else fail('identity', 'expected full server and item IDs');
    if (!label(b.title)) fail('title', 'missing display title');
    if (b.art !== null && (!b.art || !label(b.art.tag) || !positive(b.art.width) || !positive(b.art.height))) {
      fail('art', 'expected null fallback or tagged artwork with positive integer intrinsic dimensions');
    }

    let plot: Bounds | undefined;
    if (b.plot && [b.plot.width, b.plot.depth, b.plot.height].every(n => positive(n) && safeDoubled(n))) {
      plot = { lo: [-b.plot.width, 0, -2 * b.plot.depth], hi: [b.plot.width, 2 * b.plot.height, 0] };
    } else fail('plot', 'width, depth and height must be positive integers within the doubled-coordinate safe range');

    const ids = new Set<string>();
    const solids = new Map<string, Solid>();
    if (!Array.isArray(b.parts)) {
      fail('parts', 'expected a part list');
      return result;
    }
    for (const [i, part] of b.parts.entries()) {
      const subject = label(part?.id) ? `part ${JSON.stringify(part.id)}` : `part at index ${i}`;
      if (!part || !label(part.id)) { fail(subject, 'missing part ID'); continue; }
      if (ids.has(part.id)) { fail(subject, 'duplicate part ID'); continue; }
      ids.add(part.id);
      const before = result.errors.length;
      if (!has(shapes, part.shape)) fail(subject, `unsupported shape ${String(part.shape)}`);
      if (!has(roles, part.role)) fail(subject, `unsupported role ${String(part.role)}`);
      if (!has(uses, part.use)) fail(subject, `unsupported use ${String(part.use)}`);
      if (!part.mount || !has(faces, part.mount.face)) fail(subject, `unsupported mount ${String(part.mount?.face)}`);
      else if (part.mount.face === 'ground' ? 'host' in part.mount : !label(part.mount.host)) {
        fail(subject, 'ground cannot name a host; a face socket must name a host');
      } else if (part.use === 'roof' && part.mount.face !== 'top') {
        fail(subject, 'roof use requires a top support socket; face ornaments use detail');
      }
      if (!vector(part.at) || !part.at.every(safeDoubled) ||
          !vector(part.size) || !part.size.every(n => positive(n) && safeDoubled(n))) {
        fail(subject, 'expected canonical safe-integer transforms and positive dimensions');
      }
      if (before !== result.errors.length) continue;
      const bounds = partBounds(part);
      if (![...bounds.lo, ...bounds.hi].every(Number.isSafeInteger)) {
        fail(subject, 'measured part edges overflow the doubled-coordinate safe range');
        continue;
      }
      if (plot) for (const [axis, name] of ['X', 'Y', 'Z'].entries()) {
        if (!fits(bounds, plot, axis)) {
          fail(subject, `${name} ${axis === 1 ? 'envelope' : 'footprint'} overrun: measured ${extent(bounds, axis)}, plot ${extent(plot, axis)} cm`);
        }
      }
      solids.set(part.id, { part, bounds });
    }
    const all = [...solids.values()];
    if (!all.some(({ part }) => part.use === 'mass' && part.mount.face === 'ground')) {
      fail('parts', 'missing ground-mounted mass');
    }

    const parent = new Map<string, string>();
    const validMounts = new Set<string>();
    for (const solid of all) {
      const { part, bounds } = solid;
      const subject = `part ${JSON.stringify(part.id)}`;
      if (part.mount.face === 'ground') {
        if (bounds.lo[1] !== 0) fail(subject, `ground needs bottom Y 0 cm, measured ${bounds.lo[1] / 2} cm`);
        else validMounts.add(part.id);
        continue;
      }
      const host = solids.get(part.mount.host);
      if (!host) { fail(subject, `missing or invalid host ${JSON.stringify(part.mount.host)}`); continue; }
      parent.set(part.id, host.part.id);
      const error = socket(solid, host, part.mount.face);
      if (error) fail(`${subject} -> ${JSON.stringify(host.part.id)}`, error);
      else validMounts.add(part.id);
    }
    // A locally sound joint does not count unless its entire chain bears to ground.
    const grounded = new Map<string, boolean>();
    for (const { part: { id } } of all) {
      const path = new Set<string>();
      let current: string | undefined = id;
      while (current !== undefined && !grounded.has(current) && !path.has(current)) {
        path.add(current);
        current = parent.get(current);
      }
      if (current !== undefined && path.has(current)) {
        fail('mount cycle', [...path, current].map(p => JSON.stringify(p)).join(' -> '));
      }
      let supports = current === undefined || grounded.get(current) === true;
      for (const p of [...path].reverse()) {
        supports = supports && validMounts.has(p);
        grounded.set(p, supports);
      }
      if (grounded.get(id) && parent.has(id)) result.intendedContacts++;
    }

    // Shared planes are allowed. No union or hidden geometry is implied by a mount.
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const c = all[j];
      if (occupies(a, c.bounds) && occupies(c, a.bounds)) {
        fail(`parts ${JSON.stringify(a.part.id)} and ${JSON.stringify(c.part.id)}`, 'prohibited solid intersection');
      }
    }

    const panels = new Map<string, Bounds>();
    for (const name of ['door', 'poster', 'sign'] as const) {
      const p = b[name];
      if (!p || !vector(p.at) || !p.at.every(safeDoubled) ||
          !positive(p.width) || !positive(p.height) || !safeDoubled(p.width) || !safeDoubled(p.height)) {
        fail(name, 'missing panel or invalid canonical transform/dimensions'); continue;
      }
      const [x, y, z] = p.at.map(n => 2 * n);
      const panel: Bounds = { lo: [x - p.width, y, z], hi: [x + p.width, y + 2 * p.height, z] };
      if (![...panel.lo, ...panel.hi].every(Number.isSafeInteger)) {
        fail(name, 'measured panel edges overflow the doubled-coordinate safe range'); continue;
      }
      panels.set(name, panel);
      const host = solids.get(p.host);
      if (!host || host.part.shape !== 'box' || !grounded.get(p.host)) {
        fail(name, `needs a supported rectangular host, got ${JSON.stringify(p.host)}`);
      } else {
        if (z !== host.bounds.hi[2]) fail(name, `host ${JSON.stringify(p.host)} front Z is ${host.bounds.hi[2] / 2} cm, measured ${p.at[2]} cm`);
        if (!fits(panel, host.bounds, 0) || !fits(panel, host.bounds, 1)) {
          fail(name, `panel overruns host ${JSON.stringify(p.host)} face: X ${extent(panel, 0)}, Y ${extent(panel, 1)} cm`);
        }
        if (name === 'door' && (y !== 0 || host.part.use !== 'mass' || z >= 0)) {
          fail(name, 'entrance must start at ground on a mass behind the pavement');
        }
      }
      const frontRay: Bounds = { lo: panel.lo, hi: [panel.hi[0], panel.hi[1], Infinity] };
      for (const solid of all) {
        if (solid.part.id !== p.host && occupies(solid, frontRay)) {
          fail(name, `front view obscured by part ${JSON.stringify(solid.part.id)}`);
        }
      }
    }
    for (const [name, a] of panels) for (const [other, c] of panels) {
      if (name < other && overlap(a, c, 0) && overlap(a, c, 1)) {
        fail(`${name}/${other}`, 'visible panels overlap in front projection');
      }
    }

    const door = panels.get('door');
    const c = b.clearance;
    // P02's reserved walkable cross-section, measured in plot centimetres.
    const minWidth = 136;
    const minHeight = 211;
    if (!c || ![c.x, c.z0, c.z1].every(n => canonical(n) && safeDoubled(n)) ||
        ![c.width, c.height].every(n => positive(n) && safeDoubled(n))) {
      fail('entrance clearance', 'expected canonical coordinates and positive dimensions');
    } else if (door) {
      const lane: Bounds = { lo: [2 * c.x - c.width, 0, 2 * c.z0], hi: [2 * c.x + c.width, 2 * c.height, 2 * c.z1] };
      if (![...lane.lo, ...lane.hi].every(Number.isSafeInteger) ||
          c.x !== b.door.at[0] || c.z0 !== b.door.at[2] || c.z1 !== 0 || c.z0 >= c.z1 ||
          c.width < minWidth || c.height < minHeight || !fits(lane, door, 0) || !fits(lane, door, 1) ||
          (plot && ![0, 1, 2].every(i => fits(lane, plot, i)))) {
        fail('entrance clearance', `corridor must fit inside the centered door opening, have at least ${minWidth} x ${minHeight} cm clearance, and run from the threshold to pavement Z 0 within the plot`);
      } else {
        for (const solid of all) if (occupies(solid, lane)) {
          fail('entrance clearance', `blocked by part ${JSON.stringify(solid.part.id)} at Z ${extent(solid.bounds, 2)} cm`);
        }
      }
    }

    function verifyList(name: 'colliders' | 'silhouette', expected: (part: Part) => boolean) {
      const list = b[name];
      if (!Array.isArray(list)) { fail(name, 'expected a part ID list'); return; }
      const listed = new Set<string>();
      for (const id of list) {
        if (!label(id)) { fail(name, 'expected a nonempty part ID'); continue; }
        if (listed.has(id)) fail(name, `duplicate part ${JSON.stringify(id)}`);
        listed.add(id);
        const solid = solids.get(id);
        if (!solid || !expected(solid.part)) fail(name, `unexpected part ${JSON.stringify(id)}`);
      }
      for (const { part } of all) {
        if (expected(part) && !listed.has(part.id)) fail(name, `missing part ${JSON.stringify(part.id)}`);
      }
    }
    verifyList('colliders', part => part.use === 'mass');
    verifyList('silhouette', part => part.use !== 'detail');
  } catch (error) {
    fail('inspection exception', error instanceof Error ? error.message : String(error));
  }
  return result;
}
