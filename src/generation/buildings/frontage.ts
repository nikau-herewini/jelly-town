import { sampler } from './samples.ts';
import type { Family, Panel, Sample } from './types.ts';

export const BUILDING_RULE = 'picture-houses-1';
export const DEFAULT_FAMILY: Family = 'art-deco';
export const ENTRANCE_CLEARANCE = { width: 136, height: 211 } as const;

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
export const cleanGenre = (genre: string) => genre.normalize('NFC').trim().toLowerCase();
export function matchFamily(primary: string | undefined): Family | undefined {
  return primary && Object.hasOwn(genres, primary) ? genres[primary] : undefined;
}

export function cinemaSample(family: Family, serverId: string, itemId: string): Sample {
  return sampler(family, BUILDING_RULE, serverId, itemId);
}

// The rest of each recipe lives with its family composer. These are only the
// choices needed to place the hall's front wall and its flush door panel.
const recipes: Record<Family, {
  centre: readonly number[]; edge: number | readonly number[];
  mirrorAt?: number; doorOffset: number; doorWidth: number; doorHeight: number;
}> = {
  'art-deco': { centre: [-76, -184, 0], edge: -226, doorOffset: 16, doorWidth: 176, doorHeight: 238 },
  futuristic: { centre: [-111, -131, 0], edge: [-266, -230, -216], mirrorAt: 1, doorOffset: 0, doorWidth: 174, doorHeight: 244 },
  gothic: { centre: [-128, 0, -96], edge: -227, mirrorAt: 2, doorOffset: 10, doorWidth: 168, doorHeight: 242 },
  'storybook-cottage': { centre: [-121, 28, -139], edge: [-246, -220, -234], mirrorAt: 1, doorOffset: -9, doorWidth: 168, doorHeight: 234 },
  industrial: { centre: [-110, 0, -130], edge: -250, mirrorAt: 2, doorOffset: 7, doorWidth: 174, doorHeight: 240 },
};

export type DoorFrontage = Omit<Panel, 'host'>;
export function selectFrontage(family: Family, sample: Sample) {
  const recipe = recipes[family];
  const choice = sample('composition', recipe.centre.length);
  const x = recipe.centre[choice];
  const hand = choice === recipe.mirrorAt ? -1 : 1;
  const z = typeof recipe.edge === 'number' ? recipe.edge : recipe.edge[choice];
  const door: DoorFrontage = { at: [x + hand * recipe.doorOffset, 0, z], width: recipe.doorWidth, height: recipe.doorHeight };
  return { choice, x, hand, door };
}
