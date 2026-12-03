// Independent headless oracle. Only synthetic project fixtures enter the report.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cases } from '../../apps/workshop/fixtures/cases.ts';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import { composeMovieBuilding } from '../../src/media/movie-building.ts';
import { inspectBuilding } from '../../apps/workshop/geometry.ts';
import type { Movie } from '../../src/media/contracts.ts';
import type { Case } from '../../apps/workshop/fixtures/cases.ts';
import { FAMILIES, type Building } from '../../src/generation/buildings/types.ts';

const sha = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
function generate(c: Case) {
  return composeBuilding(c.input, c.plot);
}
function production(c: Case, changed = false) {
  const { input: i, plot } = c;
  const movie: Movie = {
    id: c.id,
    title: i.title ?? '',
    genres: i.genres,
    year: i.year,
    primaryHash: i.art?.hash,
    primaryTag: i.art?.tag,
    runtimeTicks: 3_600_000_000,
    resumeTicks: changed ? 1_020_000_000 : 0,
    watched: changed,
  };
  // Future status overlays may carry favourite/quality; neither is a geometry input.
  const withOverlay = { ...movie, favourite: changed, quality: changed ? 'eco' : 'balanced' };
  return composeMovieBuilding(
    i.serverId,
    withOverlay,
    plot,
    i.art && { tag: i.art.tag, width: i.art.width, height: i.art.height, hashTag: i.art.hashTag },
  );
}
type Row = {
  id: string;
  family: Building['family'];
  composition: string;
  silhouetteGeometry: string;
  widthCm: number;
  parts: number;
  contacts: number;
  swatch: string;
  source: string;
  dc: number | null;
  diagnostics: string[];
  descriptor: string;
};
const descriptors: Record<string, string> = {},
  rows: Row[] = [],
  errors: { id: string; reason: string }[] = [];
const totals = {
  cases: cases.length,
  exceptions: 0,
  structuralErrors: 0,
  unexpectedFallbacks: 0,
  projectionDifferences: 0,
  statusDifferences: 0,
  reverseDifferences: 0,
  shuffleDifferences: 0,
  intendedContacts: 0,
};
const flags = (c: Case, b: Building) => {
  const expected: string[] = [];
  if (c.number === 20) {
    if (c.family === 'art-deco') expected.push('genre-missing');
    expected.push('title-missing', 'year-missing', 'poster-missing');
  } else if (c.number === 17) expected.push('hash-missing');
  else if (c.number === 18) expected.push('hash-stale');
  else if (c.number === 19) expected.push('hash-invalid');
  return expected.join() === b.diagnostics.join();
};
for (const c of cases) {
  try {
    const b = generate(c),
      digest = sha(b);
    descriptors[c.id] = digest;
    const inspected = inspectBuilding(b);
    totals.intendedContacts += inspected.intendedContacts;
    if (inspected.errors.length) {
      totals.structuralErrors += inspected.errors.length;
      for (const reason of inspected.errors) errors.push({ id: c.id, reason });
    }
    if (!flags(c, b)) {
      totals.unexpectedFallbacks++;
      errors.push({ id: c.id, reason: 'fallback diagnostics differ from predeclared cases' });
    }
    if (sha(production(c)) !== digest) {
      totals.projectionDifferences++;
      errors.push({ id: c.id, reason: 'media and Workshop descriptors differ' });
    }
    if (sha(production(c, true)) !== digest) {
      totals.statusDifferences++;
      errors.push({ id: c.id, reason: 'status mutation changed descriptor' });
    }
    if (b.family !== c.family) errors.push({ id: c.id, reason: 'unexpected family' });
    const silhouetteGeometry = sha(
      b.parts
        .filter((p) => p.use !== 'detail')
        .map((p) => JSON.stringify([p.shape, p.at, p.size]))
        .sort(),
    );
    rows.push({
      id: c.id,
      family: b.family,
      composition: b.composition,
      silhouetteGeometry,
      widthCm: b.plot.width,
      parts: b.parts.length,
      contacts: inspected.intendedContacts,
      swatch: b.palette.swatch,
      source: b.palette.source,
      dc: b.palette.dc,
      diagnostics: b.diagnostics,
      descriptor: digest,
    });
  } catch (e) {
    totals.exceptions++;
    errors.push({ id: c.id, reason: e instanceof Error ? e.message : 'unhandled exception' });
  }
}
// Explicit, stable permutation; not a locale-dependent title sort or another seed search.
const shuffled = cases
  .map((c, i) => ({ c, order: (i * 37 + 11) % 100 }))
  .sort((a, b) => a.order - b.order)
  .map((v) => v.c);
for (const [counter, order] of [
  ['reverseDifferences', [...cases].reverse()],
  ['shuffleDifferences', shuffled],
] as const) {
  for (const c of order) {
    try {
      if (sha(generate(c)) !== descriptors[c.id]) throw Error('unequal');
    } catch {
      totals[counter]++;
      errors.push({ id: c.id, reason: counter });
    }
  }
}
if (cases.length !== 100 || new Set(cases.map((c) => c.id)).size !== 100)
  errors.push({ id: 'batch', reason: 'wrong fixture inventory' });
const families = FAMILIES.map((family) => {
  const group = rows.filter((r) => r.family === family),
    nominal = group.filter((r) => !r.diagnostics.length),
    medium = nominal.filter((r) => r.widthCm === 1440);
  const count = (arr: typeof group, field: 'silhouetteGeometry' | 'composition') =>
    new Set(arr.map((v) => v[field])).size;
  if (group.length !== 20 || count(medium, 'silhouetteGeometry') < 3 || count(nominal, 'composition') < 3)
    errors.push({ id: family, reason: 'insufficient nominal same-family controls' });
  return {
    family,
    studies: group.length,
    nominal: nominal.length,
    recipes: count(nominal, 'composition'),
    silhouetteGeometries: count(group, 'silhouetteGeometry'),
    nominalMediumPlots: medium.length,
    nominalMediumGeometries: count(medium, 'silhouetteGeometry'),
  };
});
const stamped = {
  schema: 1,
  families,
  revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  node: process.versions.node,
  totals,
  errors,
  digest: sha(descriptors),
  descriptors,
  rows,
};
mkdirSync('dist/p02-run', { recursive: true });
writeFileSync('dist/p02-run/node.json', JSON.stringify(stamped, null, 2) + '\n');
console.log(JSON.stringify(totals));
if (errors.length) {
  console.error(JSON.stringify(errors.slice(0, 24)));
  process.exitCode = 1;
}
