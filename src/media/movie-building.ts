import type { Movie } from './contracts.ts';
import { composeBuilding } from '../generation/buildings/compose.ts';
import type { Plot } from '../generation/buildings/types.ts';

// Pure seam for a future town consumer. Not imported by the P01/P06 media entry.
// Image dimensions come from the authorised decoded source, never from a URL in a descriptor.
export function composeMovieBuilding(
  serverId: string,
  movie: Movie,
  plot: Plot,
  image?: { tag: string; width: number; height: number; hashTag?: string },
) {
  const art =
    image && image.tag === movie.primaryTag
      ? {
          tag: image.tag,
          width: image.width,
          height: image.height,
          hash: movie.primaryHash,
          hashTag: image.hashTag ?? movie.primaryTag,
        }
      : undefined;
  return composeBuilding(
    { serverId, itemId: movie.id, title: movie.title, genres: movie.genres, year: movie.year, art },
    plot,
  );
}
