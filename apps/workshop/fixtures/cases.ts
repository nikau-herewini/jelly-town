import { FAMILIES } from '../../../src/generation/buildings/types.ts';
import type { BuildingInput, Family, Plot } from '../../../src/generation/buildings/types.ts';
import { posters } from './art-manifest.ts';

export const familyNames: Record<Family, string> = {
  'art-deco': 'Art Deco',
  futuristic: 'Futuristic',
  gothic: 'Gothic',
  'storybook-cottage': 'Storybook cottage',
  industrial: 'Industrial',
};
const primary: Record<Family, string> = {
  'art-deco': 'Crime',
  futuristic: 'Science Fiction',
  gothic: 'Horror',
  'storybook-cottage': 'Romance',
  industrial: 'Action',
};
const titles: Record<Family, string[]> = {
  'art-deco': [
    'Velvet Express',
    'The Brass Ticket',
    'Moon over Meridian',
    'Night Porter',
    'The Rialto Key',
    'House of Pearl',
    'After the Parade',
    'Golden Hour',
    'The Fifth Carriage',
    'Eastbound at Eight',
    'The Usher',
    'The Lantern Hotel',
  ],
  futuristic: [
    'Quiet Orbit',
    'The Amber Satellite',
    'Return to Argo',
    'Beacon Nine',
    'The Comet Post',
    'Two Moons Apart',
    'Solar Letters',
    'Signal at Dawn',
    'Blue Meridian',
    'The Far Harbour',
    'Observer One',
    'The Paper Astronaut',
  ],
  gothic: [
    'The Bell at Dusk',
    'Rookwood',
    'Under the Black Pines',
    'The Sleepwalker',
    'Last Light at Briar',
    'The Night Garden',
    'An Amber Window',
    'The Winter Guest',
    'The Hollow Stair',
    'Crescent Hill',
    'The Violet Hour',
    'The Watch at Greyford',
  ],
  'storybook-cottage': [
    'The Windmill Post',
    'Apricot Lane',
    'A Picnic for Two',
    'The Orchard Gate',
    'Midsummer Wish',
    'Green Glass Sky',
    'The Lantern Maker',
    'Letters from Fern',
    'Clover and Honey',
    'Little Orchard',
    'The Applecart',
    'On Juniper Hill',
  ],
  industrial: [
    'Tide Shift',
    'The Rivet Line',
    'Copper Freight',
    'The High Crane',
    'Red Gantry',
    'The Shipwright',
    'Midnight Dispatch',
    'Port of Amber',
    'The Glassworks',
    'The Last Foundry',
    'Signalman',
    'Low Water',
  ],
};
export type Case = {
  id: string;
  family: Family;
  number: number;
  plot: Plot;
  input: BuildingInput;
  posterId: string | null;
};
export const cases: Case[] = FAMILIES.flatMap((family) =>
  Array.from({ length: 20 }, (_, i) => {
    const n = i + 1,
      id = family + '-' + String(n).padStart(2, '0'),
      posterId = n === 20 ? null : family + '-' + ((i % 4) + 1);
    const image = posterId ? posters[posterId] : null;
    const title =
      n <= 12
        ? titles[family][i]
        : n <= 14
          ? 'The Last Showing'
          : n === 15
            ? 'At the End of the Evening, the Last Train Waited Under a Sky Full of Paper Lanterns'
            : n === 16
              ? 'E\u0301toiles à l’aube · Łódź'
              : n === 20
                ? undefined
                : ['A Letter in Winter', 'Second Print', 'One More Crossing'][n - 17];
    const input: BuildingInput = {
      serverId: 'p02-studio',
      itemId: id,
      title,
      genres: n === 20 && family === 'art-deco' ? [] : [primary[family], n % 2 ? 'Adventure' : 'Drama'],
      year: n === 20 ? undefined : 1935 + ((i * 17) % 87),
    };
    if (image)
      input.art = {
        tag: image.tag,
        width: image.width,
        height: image.height,
        hash: n === 17 ? undefined : n === 19 ? '@bad!' : image.hash,
        hashTag: n === 18 ? 'retired-image-tag' : image.tag,
      };
    return {
      id,
      family,
      number: n,
      input,
      plot: { width: [1440, 1440, 1440, 1200, 1800][i % 5], depth: 1400, height: 1600 },
      posterId,
    };
  }),
);
