import type { Building, BuildingInput, Family, Plot } from './types.ts';
import { composeForm } from './families/index.ts';
import { PALETTE_RULE, palette } from './palette.ts';
import { sampler } from './samples.ts';

export const BUILDING_RULE = 'picture-houses-1';
const genres: Record<string, Family> = {
  crime: 'art-deco',
  classic: 'art-deco',
  'science fiction': 'futuristic',
  horror: 'gothic',
  mystery: 'gothic',
  romance: 'storybook-cottage',
  animation: 'storybook-cottage',
  action: 'industrial',
};
export function composeBuilding(input: BuildingInput, plot: Plot): Building {
  if (!input.serverId || !input.itemId) throw Error('Stable server and item identity required');
  if (![1200, 1440, 1800].includes(plot.width) || plot.depth !== 1400 || plot.height !== 1600)
    throw RangeError('Unsupported P02 plot envelope');
  const diagnostics: string[] = [];
  const primary = input.genres[0]?.normalize('NFC').trim().toLowerCase();
  const family = primary && Object.hasOwn(genres, primary) ? genres[primary] : 'art-deco';
  if (!primary || !Object.hasOwn(genres, primary))
    diagnostics.push(primary ? 'genre-unknown' : 'genre-missing');
  const name = input.title?.normalize('NFC').trim();
  if (!name) diagnostics.push('title-missing');
  const period = !Number.isInteger(input.year) ? 'unknown' : input.year! < 1980 ? 'early' : 'late';
  if (period === 'unknown') diagnostics.push('year-missing');
  const art =
    input.art &&
    input.art.tag &&
    [input.art.width, input.art.height].every((n) => Number.isSafeInteger(n) && n > 0)
      ? input.art
      : undefined;
  const form = composeForm(family, {
    plot,
    period,
    sample: sampler(family, BUILDING_RULE, input.serverId, input.itemId),
  });
  return {
    schema: 'cinema-cm-1',
    rules: { building: BUILDING_RULE, palette: PALETTE_RULE },
    identity: [input.serverId, input.itemId],
    family,
    plot: { width: plot.width, depth: plot.depth, height: plot.height },
    ...form,
    title: name || 'Untitled film',
    art: art ? { tag: art.tag, width: art.width, height: art.height } : null,
    palette: palette(family, art, diagnostics),
    diagnostics,
    clearance: { x: form.door.at[0], z0: form.door.at[2], z1: 0, width: 136, height: 211 },
    colliders: form.parts.filter((p) => p.use === 'mass').map((p) => p.id),
    silhouette: form.parts.filter((p) => p.use !== 'detail').map((p) => p.id),
  };
}
