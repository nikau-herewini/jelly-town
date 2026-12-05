import { posters } from '../workshop/fixtures/art-manifest.ts';
import type { Catalogue, MovieRow, Size } from './contracts.ts';

const SERVER = 'p04-studio';
const DIRECTORY_LIMIT = 24;
const GENRES = ['Crime', 'Science Fiction', 'Horror', 'Romance', 'Action'] as const;
const FAMILIES = ['art-deco', 'futuristic', 'gothic', 'storybook-cottage', 'industrial'] as const;
const COLLECTIONS = ['Arcade Reels', 'Breakwater Films', 'Clocktower Pictures', 'Dawn Matinees', 'Evening Screenings'];
const SUBJECTS = ['The Second Key', 'Station Without a Sky', 'The Empty Choir', 'Letters for Sunday', 'Night Express'];
const PLACES = ['Glass Harbour', 'Juniper Point', 'Rue des Étoiles', 'North Quay', 'Kōwhai Bay', 'Signal Hill', 'Île du Verre', '旧駅', 'Cedar Basin', 'Marrowgate', 'Copper Junction'];
const PEOPLE = ['Mara', 'Ari', 'Inez', 'June', 'Hana', 'Samir', 'Nico', 'Yuna', 'Félix', 'Nadia', 'Oskar', 'Pia', 'Leila'];
const MOTIVES = [
  'an archivist finds the missing page of a dock ledger tucked into an unclaimed coat',
  'a station mechanic hears a distress signal on a frequency that was closed thirty years ago',
  'a village sound engineer records an extra voice during a rehearsal in a boarded-up hall',
  'a night gardener opens a letter meant for someone who shared the same address decades before',
  'a relief driver discovers that the old freight bridge is due to close before the last train arrives',
];
const REELS = ['the ferry schedule', 'a faded timetable', 'a folded street plan', 'the theatre register', 'an unsigned postcard', 'a field recording', 'a broken station clock'];
const ENDINGS = ['the last ferry leaves at dawn', 'the streetlights start to fail in sequence', 'the council locks the public archive for the winter', 'a storm cuts off the coastal road', 'the projection booth opens for its final show'];
const LONG_TITLE = 'A Carefully Annotated Account of the Things We Left Behind on the Last Evening Before the Lights Went Out';

export function makeCatalogue(n: Size): Catalogue {
  const rows = Array.from({ length: n }, (_, i): MovieRow => {
    const ordinal = i + 1, serial = String(ordinal).padStart(5, '0');
    const family = i % GENRES.length, cycle = Math.floor(i / GENRES.length);
    const place = PLACES[cycle % PLACES.length];
    const person = PEOPLE[Math.floor(cycle / PLACES.length) % PEOPLE.length];
    const keepsake = REELS[Math.floor(cycle / PEOPLE.length) % REELS.length];
    const deadline = ENDINGS[Math.floor(cycle / REELS.length) % ENDINGS.length];
    const title = `${ordinal % 23 === 0 ? LONG_TITLE : SUBJECTS[family]}: ${place} / ${serial}`;
    const artId = ordinal % 19 === 0 ? null : `${FAMILIES[family]}-${cycle % 4 + 1}`;
    const print = artId === null ? undefined : posters[artId];
    const tag = print && `${print.tag}-${serial}`;
    return {
      input: {
        serverId: SERVER, itemId: `movie-${serial}`, title, genres: [GENRES[family]], year: 1948 + cycle % 77,
        ...(print && tag ? { art: { tag, width: print.width * 4, height: print.height * 4, hash: print.hash, hashTag: tag } } : {}),
      },
      collection: COLLECTIONS[Math.floor(i / 200) % COLLECTIONS.length],
      overview: `In ${place}, ${MOTIVES[family]}. When ${person} notices a discrepancy in ${keepsake}, the search moves from the market arcade to the old embankment. With only one witness left to ask, the pair must choose whether to share what they have learned before ${deadline}.`,
      artId,
    };
  });
  return { rows, byId: new Map(rows.map(row => [row.input.itemId, row])) };
}

export function directoryRows(c: Catalogue, query: string, offset = 0): MovieRow[] {
  const start = Number.isFinite(offset) ? Math.max(0, Math.trunc(offset)) : 0;
  const q = query.trim().normalize('NFC').toLowerCase();
  if (!q) return c.rows.slice(start, start + DIRECTORY_LIMIT);
  // The same exact-ID path serves the UI and the all-ordinal reconciliation.
  // Accept a full street key as well, without resolving another server's ID.
  const id = /^(?:\["p04-studio","(movie-\d{5})"\]|(movie-\d{5}))$/.exec(q);
  if (id) {
    const row = c.byId.get(id[1] ?? id[2]);
    return row && start === 0 ? [row] : [];
  }
  const matches: MovieRow[] = [];
  let skipped = 0;
  for (const row of c.rows) {
    if (row.input.title?.toLowerCase().includes(q) && skipped++ >= start) matches.push(row);
    if (matches.length === DIRECTORY_LIMIT) break;
  }
  return matches;
}
