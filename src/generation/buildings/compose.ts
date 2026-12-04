import type { Building, BuildingInput, Plot } from './types.ts';
import { composeForm } from './families/index.ts';
import { BUILDING_RULE, DEFAULT_FAMILY, ENTRANCE_CLEARANCE, cinemaSample, cleanGenre, matchFamily } from './frontage.ts';
import { PALETTE_RULE, palette } from './palette.ts';

export { BUILDING_RULE } from './frontage.ts';

export function composeBuilding(input: BuildingInput, plot: Plot): Building {
  if (!input.serverId || !input.itemId) throw Error('Stable server and item identity required');
  if (![1200, 1440, 1800].includes(plot.width) || plot.depth !== 1400 || plot.height !== 1600)
    throw RangeError('Unsupported P02 plot envelope');
  const diagnostics: string[] = [];
  const [genre] = input.genres;
  const primary = genre == null ? undefined : cleanGenre(genre);
  const matched = matchFamily(primary);
  const family = matched ?? DEFAULT_FAMILY;
  if (!matched) diagnostics.push(primary ? 'genre-unknown' : 'genre-missing');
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
    sample: cinemaSample(family, input.serverId, input.itemId),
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
    clearance: { x: form.door.at[0], z0: form.door.at[2], z1: 0, ...ENTRANCE_CLEARANCE },
    colliders: form.parts.filter((p) => p.use === 'mass').map((p) => p.id),
    silhouette: form.parts.filter((p) => p.use !== 'detail').map((p) => p.id),
  };
}
