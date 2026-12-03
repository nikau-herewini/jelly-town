import { describe, expect, test } from 'vitest';
import { fields, fnv1a, sampler } from '../../src/generation/buildings/samples.ts';
import { decodeDc, palette } from '../../src/generation/buildings/palette.ts';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import { cases } from '../../apps/workshop/fixtures/cases.ts';
import { posters } from '../../apps/workshop/fixtures/art-manifest.ts';

describe('published encoding and named choices', () => {
  test('FNV-1a vectors and length-delimited Unicode/absent/empty fields', () => {
    const u = new TextEncoder();
    expect(fnv1a(u.encode(''))).toBe(0x811c9dc5);
    expect(fnv1a(u.encode('foobar'))).toBe(0xbf9cf968);
    const b = fields([undefined, '', 'É', '駅']);
    expect(Buffer.from(b).toString('hex')).toBe('0001000000000100000002c3890100000003e9a785');
    expect(fnv1a(b)).toBe(0xe495744a);
    expect(fields(['ab', 'c'])).not.toEqual(fields(['a', 'bc']));
    expect(fields(['e\u0301'])).not.toEqual(fields(['é'])); // opaque IDs are not text labels
  });
  test('adding a detail cannot advance or reseed an earlier choice', () => {
    const pick = sampler('gothic', 'picture-houses-1', 'p02-studio', 'gothic-01');
    expect(pick('composition', 3)).toBe(0);
    expect(pick('bay/2', 256)).toBe(137);
    pick('a future optional detail', 77);
    expect(pick('roof', 100)).toBe(57);
    expect(pick('bay/2', 256)).toBe(137);
    expect(() => pick('x', 0)).toThrow();
  });
});
describe('art is identity and colour, never a geometry seed', () => {
  test('decode the actual DC for every original poster, reject illegal AC/DC and component counts', () => {
    for (const p of Object.values(posters)) expect(decodeDc(p.hash)).toBe(p.dc);
    for (const hash of ['', '~~~~~~', '0000~!', '00~~~~', '100000~~', 'x00000'])
      expect(decodeDc(hash)).toBeNull();
  });
  test('valid black is not missing; stale, bad and absent hashes use the family fallback', () => {
    const base = { width: 2, height: 3, tag: 'a', hashTag: 'a', hash: '000000' };
    expect(palette('gothic', base, [])).toMatchObject({ dc: 0, swatch: 'night', source: 'tagged-dc' });
    for (const [art, reason] of [
      [{ ...base, hashTag: 'b' }, 'hash-stale'],
      [{ ...base, hash: '??' }, 'hash-invalid'],
      [{ ...base, hash: undefined }, 'hash-missing'],
      [undefined, 'poster-missing'],
    ] as const) {
      const notes: string[] = [];
      expect(palette('art-deco', art, notes).source).toBe('family');
      expect(notes).toEqual([reason]);
    }
  });
  test('display text is NFC, missing metadata has explicit defaults and equal titles never merge IDs', () => {
    const read = (n: number) => composeBuilding(cases[n - 1].input, cases[n - 1].plot);
    expect(read(13).identity).not.toEqual(read(14).identity);
    expect(read(13).title).toBe(read(14).title);
    expect(read(16).title).toBe(cases[15].input.title!.normalize('NFC'));
    expect(read(20)).toMatchObject({ family: 'art-deco', title: 'Untitled film', art: null });
    expect(read(20).diagnostics.sort()).toEqual([
      'genre-missing',
      'poster-missing',
      'title-missing',
      'year-missing',
    ]);
    expect(() => composeBuilding({ ...cases[0].input, serverId: '' }, cases[0].plot)).toThrow();
    expect(() => composeBuilding(cases[0].input, { ...cases[0].plot, width: 200 })).toThrow();
  });
  test('art or title replacement and unrelated genre labels do not reroll massing', () => {
    for (const c of cases) {
      const b = composeBuilding(c.input, c.plot);
      const d = composeBuilding(
        { ...c.input, title: 'Other title', art: undefined, genres: [...c.input.genres, 'unranked'] },
        c.plot,
      );
      expect([d.composition, d.parts, d.clearance]).toEqual([b.composition, b.parts, b.clearance]);
    }
  });
});
