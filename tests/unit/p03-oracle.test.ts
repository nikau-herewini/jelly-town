import { describe, expect, test } from 'vitest';
import { inspectStreet } from '../../apps/workshop/street-oracle.ts';
import { fixtures } from '../../apps/workshop/fixtures/streets.ts';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import { planStreet } from '../../src/generation/streets/plan.ts';
import type { Parcel, Point, StreetEdge, StreetPlan, StreetRow, Surface } from '../../src/generation/streets/types.ts';

const rows = ['test-a', 'test-b'].map(itemId => ({ input: {
  serverId: 'p03-oracle', itemId, genres: ['Crime'],
}, collection: 'double-feature' } satisfies StreetRow));
const plot = { width: 1200, depth: 1400, height: 1600 };
function slab(id: string, kind: Surface['kind'], x0: number, x1: number, z0: number, z1: number, y0: number, y1 = y0): Surface {
  return { id, kind, corners: [[x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0]] };
}

// Hand-authored test street. It does not use a generated template or the
// public index, and uses both P02 door facings at a raised foundation.
function street(): StreetPlan {
  const parcels = rows.map(({ input, collection }, slot): Parcel => {
    const north = slot === 0;
    const { at: [x, y, z] } = composeBuilding(input, plot).door;
    const facing = north ? 1 : -1;
    const id = north ? 'north' : 'south';
    const origin: Point = [0, 12, north ? -360 : 360];
    const door: Point = [facing * x, 12 + y, origin[2] + facing * z];
    return {
      id, key: JSON.stringify([input.serverId, input.itemId]), group: 'Crime', collection, block: 0, slot, origin, facing,
      plot: { ...plot }, bounds: north ? [-600, -1760, 600, -360] : [-600, 360, 600, 1760], owner: north ? [0, -1] : [0, 0],
      door, stop: [door[0], door[1], door[2] + facing * 65], terminal: `${id}-stop`,
    };
  });
  const nodes: StreetPlan['nodes'] = [
    { id: 'arrival', at: [-900, 0, -250] }, { id: 'bend', at: [-600, 12, -250] },
    { id: 'north-bank', at: [0, 12, -250] }, { id: 'south-bank', at: [0, 12, 250] },
  ];
  const edges: StreetEdge[] = [
    { a: 'arrival', b: 'bend', kind: 'connector', width: 200 },
    { a: 'bend', b: 'north-bank', kind: 'pavement', width: 200 },
    { a: 'south-bank', b: 'north-bank', kind: 'crossing', width: 120 }, // Reverse of arrival traversal.
  ];
  const surfaces = [
    slab('west-landing', 'pavement', -1000, -900, -360, -160, 0),
    slab('west-road', 'road', -1000, -900, -160, 160, 0),
    slab('south-landing', 'pavement', -1000, -900, 160, 360, 0),
    slab('ramp', 'pavement', -900, -600, -360, -160, 0, 12),
    slab('ramp-road', 'road', -900, -600, -160, 160, 0, 12),
    slab('south-ramp', 'pavement', -900, -600, 160, 360, 0, 12),
    slab('north-pavement', 'pavement', -600, 900, -360, -160, 12),
    slab('south-pavement', 'pavement', -600, 900, 160, 360, 12),
    slab('road', 'road', -600, 900, -160, 160, 12),
    slab('marked', 'crossing', -60, 60, -160, 160, 12),
  ];
  for (const p of parcels) {
    const [x, y, z] = p.door;
    const side = p.origin[2];
    nodes.push({ id: p.terminal, at: [...p.stop] }, { id: `${p.id}-front`, at: [x, y, side < 0 ? -250 : 250] });
    edges.push({ a: `${p.id}-front`, b: `${p.id}-bank`, kind: 'pavement', width: 200 });
    edges.push({ a: p.terminal, b: `${p.id}-front`, kind: 'approach', width: 136 });
    surfaces.push(slab(`${p.id}-apron`, 'apron', x - 68, x + 68, Math.min(z, side), Math.max(z, side), y));
  }
  return {
    rule: 'lantern-lane-1', regionSize: 4096, arrival: 'arrival', parcels, nodes, edges, surfaces,
    regions: { '-1,-1': ['north'], '0,-1': ['north'], '-1,0': ['south'], '0,0': ['south'] },
  };
}

const failureText = (plan: StreetPlan) => inspectStreet(plan, rows).errors.join('\n');
const surface = (plan: StreetPlan, id: string) => plan.surfaces.find(s => s.id === id)!;

describe('P03 swept street oracle', () => {
  test('accepts real P02 counterparts, full-width joins and both directions on a hand-built street', () => {
    const plan = street();
    const r = inspectStreet(plan, [...rows, structuredClone(rows[0])]);
    expect(r.errors).toEqual([]);
    expect(r).toMatchObject({ reached: 2, composed: 2, traversals: 14, checkedTraversals: 14, maxGrade: 0.04,
      regionMemberships: 4, byKind: { connector: 2, crossing: 2, approach: 4 },
      roadFaces: 3, roadLongitudinalSeams: 6, roadCrossSections: 2, roadFreeEnds: 2, maxRoadLongitudinalGrade: 0.04 });
    expect(r.massProxies).toBeGreaterThan(2);
    expect(r.otherParts).toBeGreaterThan(r.massProxies);
  });

  test('oracle-01: catches a missed graph join with intact physical surfaces', () => {
    const plan = street();
    plan.edges = plan.edges.filter(e => e.kind !== 'crossing');
    const r = inspectStreet(plan, rows);
    expect(r.reached).toBe(1);
    expect(r.errors).toEqual([
      'arrival arrival: no marked road crossing is reachable in both directions',
      expect.stringMatching(/parcel south.*south-stop is unreachable/),
    ]);
  });

  test('oracle-02: rejects a centred 50 cm crossing despite a declared width of 120 cm', () => {
    const plan = street();
    for (const p of surface(plan, 'marked').corners) p[0] = Math.sign(p[0]) * 25;
    const r = inspectStreet(plan, rows);
    expect(r.reached).toBe(1);
    expect(r.checkedTraversals).toBe(14);
    expect(r.byKind.crossing).toBe(0);
    for (const direction of ['north-bank -> south-bank', 'south-bank -> north-bank']) {
      expect(r.errors).toContain(`crossing ${direction}: unsupported swept footprint (physical width or gap)`);
    }
  });

  test('oracle-03: road and apron support are not a marked road crossing', () => {
    const plan = street();
    surface(plan, 'marked').kind = 'apron';
    expect(failureText(plan)).toMatch(/crossing.*lacks physical marked support over a road/);
  });

  test('oracle-04: finds a 1 cm horizontal gap across a flat-to-graded join', () => {
    const plan = street();
    for (const p of surface(plan, 'north-pavement').corners) if (p[0] === -600) p[0]++;
    const r = inspectStreet(plan, rows);
    expect(r.reached).toBe(0);
    expect(r.errors).toContain('connector arrival -> bend: unsupported swept footprint (physical width or gap)');
    expect(r.errors).toContain('connector bend -> arrival: unsupported swept footprint (physical width or gap)');
  });

  test('oracle-05: catches a height discontinuity away from an otherwise supported centreline', () => {
    const plan = street();
    for (const v of surface(plan, 'north-pavement').corners) if (v[2] === -360) v[2] = -269;
    plan.surfaces.push(slab('raised-lip', 'pavement', -600, 900, -360, -269, 13));
    const errors = failureText(plan);
    expect(errors).toMatch(/pavement bend -> north-bank: surface height discontinuity at north-pavement\/raised-lip/);
    expect(errors).not.toMatch(/pavement bend -> north-bank: route height does not match/);
  });

  test('oracle-06: catches a joined and physically supported ramp over 5% in both directions', () => {
    const plan = street();
    plan.nodes.find(n => n.id === 'arrival')!.at[1] = -4;
    for (const id of ['west-landing', 'west-road', 'south-landing']) for (const v of surface(plan, id).corners) v[1] = -4;
    for (const id of ['ramp', 'ramp-road', 'south-ramp']) for (const v of surface(plan, id).corners) if (v[0] === -900) v[1] = -4;
    const r = inspectStreet(plan, rows);
    expect(r.maxGrade).toBeCloseTo(16 / 300);
    expect(r.errors).toContain('connector arrival -> bend: unsafe surface grade on ramp');
    expect(r.errors).toContain('connector bend -> arrival: unsafe surface grade on ramp');
    expect(r.errors.join('\n')).not.toMatch(/unsupported swept footprint|surface height discontinuity/);
  });

  test.each([
    { id: 'oracle-07a', z: -562, target: 'mass proxy', part: 'theatre' },
    { id: 'oracle-07b', z: -551, target: 'building part', part: 'vestibule-glass-sill' },
  ])('$id: measures a radius-only collision with an actual $target', ({ z, target, part }) => {
    const plan = street();
    const [a, b] = [-470, 280];
    const p = composeBuilding(rows[0].input, plot).parts.find(p => p.id === part)!;
    const leadingZ = -360 + p.at[2] + p.size[2] / 2;
    expect(z - leadingZ).toBeGreaterThan(0);
    expect(z - leadingZ).toBeLessThan(30);
    expect(p.at[1]).toBeLessThan(180);
    plan.surfaces.push(slab('test-blind-alley', 'apron', a - 35, b + 35, z - 35, z + 35, 12));
    plan.nodes.push({ id: 'start-of-alley', at: [a, 12, z] }, { id: 'end-of-alley', at: [b, 12, z] });
    plan.edges.push({ a: 'start-of-alley', b: 'end-of-alley', kind: 'pavement', width: 70 });
    const errors = inspectStreet(plan, rows).errors;
    if (part === 'vestibule-glass-sill') expect(errors.some(e => e.includes('hits mass proxy'))).toBe(false);
    for (const direction of ['start-of-alley -> end-of-alley', 'end-of-alley -> start-of-alley']) {
      expect(errors).toContain(`pavement ${direction}: swept body hits ${target} north ["p03-oracle","test-a"]/${part}`);
    }
  });

  test('oracle-08: recomposes the reversed facade and checks actual world threshold and stop', () => {
    const plan = street();
    const p = plan.parcels[1];
    p.door[0] += 2;
    p.stop[0] += 2;
    plan.nodes.find(n => n.id === p.terminal)!.at = [...p.stop];
    const errors = failureText(plan);
    expect(errors).toMatch(/parcel south.*wrong physical door anchor/);
    expect(errors).toMatch(/parcel south.*wrong exterior stop/);
  });

  test('oracle-09: checks reserved slot, group, collection and actual half-open region membership', () => {
    const plan = street();
    const p = plan.parcels[1];
    p.slot = 0;
    p.group = 'Mixed';
    p.collection = null;
    p.owner = [-1, 0];
    p.bounds[0]++;
    plan.regions['-1,-1'].push('north');
    delete plan.regions['-1,0'];
    const errors = failureText(plan);
    expect(errors).toMatch(/parcel south.*wrong primary-genre reservation/);
    expect(errors).toMatch(/parcel south.*wrong compatible collection/);
    expect(errors).toMatch(/parcel south.*duplicate block\/slot reservation/);
    expect(errors).toMatch(/parcel south.*bounds do not match transformed plot/);
    expect(errors).toMatch(/parcel south.*wrong owner/);
    expect(errors).toContain('region -1,-1: duplicate parcel north');
    expect(errors).toContain('region -1,0: missing intersecting parcel south');
  });

  test('oracle-10: reports identity equality violations even when plots remain structurally valid', () => {
    const plan = street();
    plan.parcels[1].key = plan.parcels[0].key;
    expect(failureText(plan)).toMatch(/parcel south.*duplicate media placement/);
    expect(failureText(plan)).toContain('["p03-oracle","test-b"]: authorised item has no parcel');
    const r = inspectStreet(street(), [rows[0], { ...rows[0], collection: 'conflict' }]);
    expect(r.errors).toContain('["p03-oracle","test-a"]: conflicting authorised input rows');
    expect(r.errors).toContain('parcel south ["p03-oracle","test-b"]: unauthorised media placement');
  });

  test('oracle-11: detects real foundation overlap even when claimed bounds are unchanged', () => {
    const plan = street();
    plan.parcels[1].origin[2] = -400;
    plan.parcels[1].facing = 1;
    expect(failureText(plan)).toMatch(/parcel south.*reserved footprint overlaps north/);
  });

  test('matches split collinear lane seams with different road and pavement subdivisions', () => {
    const plan = street();
    plan.surfaces = plan.surfaces.filter(s => s.id !== 'ramp-road' && s.id !== 'south-ramp');
    plan.surfaces.push(
      slab('ramp-road-a', 'road', -900, -750, -160, 160, 0, 6),
      slab('ramp-road-b', 'road', -750, -600, -160, 160, 6, 12),
      slab('south-ramp-a', 'pavement', -900, -800, 160, 360, 0, 4),
      slab('south-ramp-b', 'pavement', -800, -700, 160, 360, 4, 8),
      slab('south-ramp-c', 'pavement', -700, -600, 160, 360, 8, 12),
    );
    expect(inspectStreet(plan, rows)).toMatchObject({ errors: [], roadFaces: 4, roadLongitudinalSeams: 8,
      roadCrossSections: 3, roadFreeEnds: 2, maxRoadGrade: 0.04 });
  });

  test('oracle-12: finds a floating connector lane while the pedestrian graph still passes in both directions', () => {
    const plan = street();
    for (const p of surface(plan, 'ramp-road').corners) p[1] += 20;
    const r = inspectStreet(plan, rows);
    expect(r).toMatchObject({ reached: 2, traversals: 14, checkedTraversals: 14, roadCrossSections: 0, roadFreeEnds: 2 });
    expect(r.errors).toContain('road ramp-road: longitudinal seam height differs from pavement ramp');
    expect(r.errors).toContain('road ramp-road: longitudinal seam height differs from pavement south-ramp');
    expect(r.errors).toContain('road ramp-road: transverse seam height differs from road west-road');
    expect(r.errors).toContain('road ramp-road: transverse seam height differs from road road');
  });

  test('oracle-13: rejects an isolated steep face and an intermediate road gap without losing pedestrian reachability', () => {
    const plan = street();
    for (const p of surface(plan, 'ramp-road').corners) if (p[0] === -900) p[0] = -875;
    plan.surfaces.push(slab('isolated-apron', 'apron', 2100, 2200, -380, -280, 12, 18));
    const r = inspectStreet(plan, rows);
    expect(r).toMatchObject({ reached: 2, roadFreeEnds: 4, maxSurfaceGrade: 0.06 });
    expect(r.errors).toContain('road lane: expected 2 free ends, found 4');
    expect(r.errors).toContain('road lane: disconnected from west-road: ramp-road, road');
    expect(r.errors).toContain('surface isolated-apron: unsafe surface grade 0.06');
  });

  test.each(['empty', 'single', 'short', 'blocks', 'restricted'] as const)('certifies the complete synthetic %s plan', name => {
    const inputs = fixtures[name];
    const p = planStreet(inputs);
    const r = inspectStreet(p, inputs);
    expect(r.errors).toEqual([]);
    expect(r.reached).toBe(inputs.length);
    expect(r.traversals).toBe(p.edges.length * 2);
    if (name === 'blocks') {
      expect(r.maxGrade).toBeGreaterThan(0);
      expect(r.byKind.crossing).toBeGreaterThan(0);
      expect(r.byKind.connector).toBeGreaterThan(0);
      expect(r.testedPartPairs).toBeLessThan(p.edges.length * 30); // Not all parts against each route.
      expect(new Set(p.parcels.map(v => v.facing))).toEqual(new Set([1, -1]));
      expect(p.parcels.some(v => v.origin[0] < 0)).toBe(true);
      expect(p.parcels.some(v => v.origin[0] > 0)).toBe(true);
    }
  });
});
