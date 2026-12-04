// The corpus is a synthetic authorised catalogue, not a permission filter for live media.
import type { StreetRow } from '../../../src/generation/streets/types.ts';
import { cases } from './cases.ts';
import { posters } from './art-manifest.ts';

export const names = ['empty', 'single', 'short', 'blocks', 'restricted'] as const;
export type FixtureName = (typeof names)[number];
export const mediaKey = (r: StreetRow) => JSON.stringify([r.input.serverId, r.input.itemId]);
const slug = (n: number) => `film-${String(n).padStart(3, '0')}`;
const artwork = new Map(Object.entries(posters).map(([id, p]) => [p.tag, id]));
export const posterId = (r: StreetRow) => (r.input.art ? (artwork.get(r.input.art.tag) ?? null) : null);

function movie(n: number): StreetRow {
  const family = (n - 1) % 5,
    cycle = Math.floor((n - 1) / 5);
  const { input } = cases[family * 20 + (cycle % 20)];
  const title = n === 6 || n === 7 ? 'Sunday Matinee' : input.title;
  const genres = n === 12 ? [] : n % 31 === 0 ? ['Travelogue', 'Crime'] : [...input.genres];
  const collection = cycle % 5 < 2 ? 'lantern-prints' : cycle % 5 > 2 ? 'harbour-reels' : undefined;
  return {
    input: { ...input, genres, title, serverId: 'p03-studio', itemId: slug(n) },
    ...(collection ? { collection } : {}),
  };
}
const catalogue = Array.from({ length: 250 }, (_, i) => movie(i + 1));
export const fixtures: Record<FixtureName, StreetRow[]> = {
  empty: [],
  single: [{ input: { serverId: 'p03-studio', itemId: slug(1), genres: [] } }],
  short: catalogue.slice(0, 12),
  blocks: catalogue,
  restricted: catalogue.filter((_, i) => (i + 1) % 7 !== 0),
};

// All edit cases are constructed from scratch. They never read an earlier plan.
const control = (n: number, genre: string): StreetRow => {
  const r = movie(n);
  return { ...r, input: { ...r.input, genres: [genre] } };
};
const crime = Array.from({ length: 8 }, (_, i) => control(i + 1, 'Crime'));
const romance = Array.from({ length: 8 }, (_, i) => control(i + 21, 'Romance'));
const spare = [...crime.slice(0, 5), ...romance.slice(0, 4)];
const filled = [...spare, control(9, 'Crime')];
const full = [...crime, ...romance];
export const edits = [
  { name: 'capacity-add', before: spare, after: filled, affected: ['Crime'], kind: 'capacity' },
  { name: 'capacity-remove', before: filled, after: spare, affected: ['Crime'], kind: 'capacity' },
  {
    name: 'full-block',
    before: full,
    after: [...full, control(9, 'Crime')],
    affected: ['Crime'],
    kind: 'observe',
  },
  {
    name: 'new-group',
    before: full,
    after: [...full, control(10, 'Action')],
    affected: ['Action'],
    kind: 'observe',
  },
  {
    name: 'changed-genre',
    before: full,
    after: full.map((r, i) => (i === 1 ? control(2, 'Romance') : r)),
    affected: ['Crime', 'Romance'],
    kind: 'observe',
  },
  {
    name: 'display-status',
    before: full,
    after: full.map((r) => ({
      ...r,
      input: { ...r.input, title: 'Revised listing' },
      favourite: true,
      resumeTicks: 192e6,
    })),
    affected: [],
    kind: 'same',
  },
];
