import { describe, expect, it } from 'vitest';
import { edits, fixtures, mediaKey } from '../../apps/workshop/fixtures/streets.ts';
import { buildStreet, planStreet } from '../../src/generation/streets/plan.ts';
import { indexParcel, parcelQuery } from '../../src/generation/streets/regions.ts';
import { PROFILE, type Rect, type StreetRow } from '../../src/generation/streets/types.ts';

const row = (itemId: string, primary?: string, collection?: string, serverId = 'unit-studio'): StreetRow => ({
  input: { serverId, itemId, genres: primary === undefined ? [] : [primary] }, collection,
});

function overlaps(a: Rect, b: Rect): boolean {
  return Math.max(a[0], b[0]) < Math.min(a[2], b[2]) && Math.max(a[1], b[1]) < Math.min(a[3], b[3]);
}

function byKey<T extends { key: string }>(entries: T[]): Map<string, T> {
  return new Map(entries.map((e) => [e.key, e]));
}

describe('P03 canonical catalogue and pair reservations', () => {
  it('does not invent a parcel, surface, node or arrival for an empty catalogue', () => {
    expect(planStreet([])).toEqual({ rule: 'lantern-lane-1', regionSize: 4096, arrival: null, parcels: [], nodes: [], edges: [], surfaces: [], regions: {} });
  });

  it('uses full opaque identities, not display text, item ID alone, or ambiguous joins', () => {
    const rows = [row('a', 'Crime'), row('a', 'Crime', undefined, 'other-studio'), row('b/c', 'Crime', undefined, 'a'), row('c', 'Crime', undefined, 'a/b')];
    for (const r of rows) r.input.title = 'Common title';
    const plan = planStreet([...rows, ...rows.map(r => structuredClone(r))]);
    expect(plan.parcels.map(p => p.key)).toEqual(rows.map(mediaKey).sort());
  });

  it('rejects conflicts with the full ID regardless of arrival order', () => {
    const original: StreetRow = {
      ...row('alpha', 'Crime', 'Lantern'),
      input: { ...row('alpha', 'Crime').input, title: 'The Lantern', year: 1960, art: { tag: 'p', width: 300, height: 480, hash: 'hash', hashTag: 'p' } },
    };
    const conflicts = [
      { ...original, collection: 'Harbour' },
      { ...original, input: { ...original.input, genres: ['Horror', 'Crime'] } },
      { ...original, input: { ...original.input, year: 2000 } },
      { ...original, input: { ...original.input, title: 'The Harbour' } },
      { ...original, input: { ...original.input, art: { ...original.input.art!, hashTag: 'old-p' } } },
    ];
    for (const altered of conflicts) {
      for (const ordered of [[original, altered], [altered, original]]) {
        expect(() => planStreet(ordered)).toThrow(`Conflicting street row metadata: ${mediaKey(original)}`);
      }
    }
  });

  it('ranks group, collection and full key without locale, and pads each group to a pair', () => {
    const rows = [
      row('b', 'Crime', 'Night'), row('a', 'Horror', 'Night'), row('A', 'Classic', 'Night'),
      row('z', 'Crime', 'Festival'), row('mixed', undefined), row('science', ' SCIENCE FICTION '),
      row('action', 'Action'), row('romance', 'Animation'),
      { ...row('unknown', 'Travelogue'), input: { ...row('unknown', 'Travelogue').input, genres: ['Travelogue', 'Crime'] } },
    ];
    expect(planStreet(rows).parcels.map(p => [p.group, p.collection, JSON.parse(p.key)[1], p.block, p.slot])).toEqual([
      ['Crime', 'Festival', 'z', 0, 0], ['Crime', 'Night', 'A', 0, 1], ['Crime', 'Night', 'b', 0, 2],
      ['Science Fiction', null, 'science', 0, 4], ['Horror', 'Night', 'a', 0, 6],
      ['Romance', null, 'romance', 1, 0], ['Action', null, 'action', 1, 2],
      ['Mixed', null, 'mixed', 1, 4], ['Mixed', null, 'unknown', 1, 5],
    ]);
  });

  it('publishes the same complete plan for cooperative builds and fixed orders with repeated pages', () => {
    const rows = fixtures.blocks;
    const oddsFirst = [...rows.filter((_, i) => i % 2 === 1), ...rows.filter((_, i) => i % 2 === 0)];
    const pageCopies = Array.from({ length: Math.ceil(rows.length / 19) }, (_, i) => rows.slice(i * 19, (i + 1) * 19))
      .reverse().flatMap(p => [...p, ...p]);
    const roundRobin = Array.from({ length: rows.length }, (_, i) => rows[(i * 37) % rows.length]);
    const canonical = planStreet(rows);
    for (const permuted of [[...rows].reverse(), oddsFirst, pageCopies, roundRobin, [...rows.slice(31), ...rows.slice(0, 31)]]) {
      expect(planStreet(permuted)).toEqual(canonical);
    }
    const build = buildStreet(pageCopies);
    let step = build.next();
    let yields = 0;
    while (!step.done) {
      expect(step.value).toBeUndefined();
      yields++;
      step = build.next();
    }
    const blocks = Math.max(...canonical.parcels.map(p => p.block)) + 1;
    expect(yields).toBeGreaterThanOrEqual(blocks);
    expect(step.value).toEqual(canonical);
    expect(planStreet(fixtures.restricted).parcels.map(p => p.key).sort()).toEqual(fixtures.restricted.map(mediaKey).sort());
  });
});

describe('P03 signed spatial index', () => {
  it('finds the same straddler on both sides of zero with one owner and no double return', () => {
    const plan = planStreet(fixtures.single);
    const [p] = plan.parcels;
    const [x0, z0, x1, z1] = p.bounds;
    expect(x0).toBeLessThan(0);
    expect(x1).toBeGreaterThan(0);
    expect(p.owner).toEqual([-1, -1]);
    expect(plan.regions['-1,-1']).toEqual([p.id]);
    expect(plan.regions['0,-1']).toEqual([p.id]);
    for (const [lo, hi] of [[-1, 0], [0, 1], [-1, 1]]) expect(parcelQuery(plan, [lo, z0, hi, z1])).toEqual([p]);
    expect(parcelQuery(plan, [x0 - 1, z0, x0, z1])).toEqual([]);
    expect(parcelQuery(plan, [x1, z0, x1 + 1, z1])).toEqual([]);
    expect(parcelQuery(plan, [x0, z1, x1, z1 + 1])).toEqual([]);
    expect(parcelQuery(plan, [0, z0, 0, z1])).toEqual([]);
  });

  it('uses half-open extent membership at a populated negative seam, not truncation toward zero', () => {
    // An independent index control west of -4096 and north of -8192. Only bounds matter to a query.
    const plan = planStreet(fixtures.short);
    const [west, across, east] = plan.parcels;
    west.bounds = [-4200, -8300, -4096, -8192];
    across.bounds = [-4097, -8193, -4095, -8191];
    east.bounds = [-4096, -8192, -4000, -8100];
    plan.parcels = [west, across, east];
    plan.regions = {};
    for (const p of plan.parcels) indexParcel(plan.regions, p);
    expect(plan.regions['-2,-3']).toEqual([west.id, across.id]);
    expect(plan.regions['-1,-2']).toEqual([across.id, east.id]);
    expect(plan.regions['-2,-2']).toEqual([across.id]);
    expect(plan.regions['-1,-3']).toEqual([across.id]);
    for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
      const x = -4096 + dx, z = -8192 + dz;
      const q: Rect = [x, z, x + 1, z + 1];
      expect(parcelQuery(plan, q)).toEqual(plan.parcels.filter(p => overlaps(p.bounds, q)));
    }
  });

  it('matches exhaustive overlap at signed cell boundaries, including very large bounds', () => {
    const plan = planStreet(fixtures.blocks);
    const size = PROFILE.regionSize;
    for (const p of plan.parcels) expect(p.owner).toEqual([Math.floor(p.origin[0] / size), Math.floor(p.origin[2] / size)]);
    const probes: Rect[] = [[-1e12, -1e12, 1e12, 1e12], [-1e12, -1e12, -1e11, -1e11]];
    for (let i = -2; i <= 72; i++) {
      for (const d of [-1, 0, 1]) {
        for (const z of [-size, 0, size]) {
          const x = size * i + d;
          probes.push([x, z - 1, x + 1, z + 1], [x, -size, x + 2060, size]);
        }
      }
    }
    for (const rect of probes) expect(parcelQuery(plan, rect)).toEqual(plan.parcels.filter(p => overlaps(p.bounds, rect)));
  });
});

describe('P03 growth', () => {
  it('fits the declared add/remove within Crime reservation without displacing unrelated parcels', () => {
    for (const edit of edits.filter(e => e.kind === 'capacity')) {
      const before = planStreet(edit.before), after = planStreet(edit.after);
      const later = byKey(after.parcels);
      for (const p of before.parcels.filter(p => p.group !== 'Crime')) expect(later.get(p.key), `${edit.name}: ${p.key}`).toEqual(p);
      expect(after.parcels).toHaveLength(edit.after.length);
    }
  });

  it('extends the spine when a full group grows, with stable widths and a fixed arrival', () => {
    const edit = edits.find(e => e.name === 'full-block')!;
    const before = planStreet(edit.before), after = planStreet(edit.after);
    const old = byKey(before.parcels);
    expect(Math.max(...after.parcels.map(p => p.block))).toBeGreaterThan(Math.max(...before.parcels.map(p => p.block)));
    expect(after.arrival).toEqual(before.arrival);
    for (const p of after.parcels) if (old.has(p.key)) expect(p.plot).toEqual(old.get(p.key)!.plot);
    const nodes = new Map(after.nodes.map(n => [n.id, n.at]));
    const connectors = after.edges.filter(e => e.kind === 'connector');
    expect(connectors).toHaveLength(8);
    for (const { a, b, width } of connectors) {
      const [x0, y0, z0] = nodes.get(a)!, [x1, y1, z1] = nodes.get(b)!;
      const grade = Math.abs(y1 - y0) / Math.hypot(x1 - x0, z1 - z0);
      expect(grade).toBeGreaterThan(0);
      expect(grade).toBeLessThanOrEqual(PROFILE.maxGrade);
      expect(width).toBe(Math.floor(360 * (x1 - x0) / Math.hypot(x1 - x0, z1 - z0)));
    }
  });

  it('ignores display and status edits for layout and geometric anchors', () => {
    const edit = edits.find(e => e.kind === 'same')!;
    expect(planStreet(edit.after)).toEqual(planStreet(edit.before));
  });
});
