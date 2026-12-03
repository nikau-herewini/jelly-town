// Assemble the portable offline review atlas from a measured run, not a second render.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { cases } from '../../apps/workshop/fixtures/cases.ts';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';

const out = 'dist/p02-run';
const sha = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
const read = (name: string) => readFileSync(`${out}/${name}`);
const node = JSON.parse(read('node.json').toString());
const browser = JSON.parse(read('browser.json').toString());
assert.equal(
  browser.nodeEvidenceSha256,
  sha(read('node.json')),
  'Node and browser evidence belong to different runs',
);
assert.equal(browser.pass, true, 'Inspect failed evidence before preparing an atlas');
const flags = new Map<string, string>();
for (const group of browser.duplicateImages)
  for (const member of group.cases) {
    const others = group.cases
      .filter((m: { id: string }) => m.id !== member.id)
      .map((m: { id: string }) => m.id);
    flags.set(member.id, `${group.code}: repeated ${group.mode} sample with ${others.join(', ')}`);
  }
// Review prompts from inspection, not per-ID edits to a building or a verdict.
const look: Record<string, string> = {
  'gothic-02': 'Check whether the twin-spire frontage reads as a cinema rather than a church.',
  'industrial-11': 'Check the entrance identity under the barrel roof.',
  'storybook-cottage-05': 'Check whether the small lodge still reads as a cinema.',
};
const conditions: Record<number, string> = {
  1: 'Primary fixture',
  13: 'Duplicate title',
  14: 'Duplicate title',
  15: 'Long title',
  16: 'Non-ASCII title',
  17: 'No BlurHash',
  18: 'Stale image tag',
  19: 'Malformed BlurHash',
  20: 'Missing poster, title and year',
};
mkdirSync(`${out}/descriptors`, { recursive: true });
const data = cases.map((c) => {
  const b = composeBuilding(c.input, c.plot),
    json = JSON.stringify(b);
  assert.equal(sha(json), node.descriptors[c.id], `${c.id}: descriptor not from this capture`);
  writeFileSync(`${out}/descriptors/${c.id}.json`, json);
  for (const mode of ['silhouette', 'street']) {
    const key = `${mode}/${c.id}`;
    assert.equal(sha(read(key + '.jpg')), browser.images[key].sha256, key);
  }
  const flag = flags.get(c.id) || look[c.id] || '';
  return {
    id: c.id,
    family: c.family,
    title: b.title,
    note: [conditions[c.number], flag].filter(Boolean).join(' · '),
    flag: Boolean(flag),
  };
});
for (const [key, record] of Object.entries(browser.sheets))
  assert.equal(sha(read('sheets/' + key)), (record as { sha256: string }).sha256, key);
assert.equal(sha(read('lineup.jpg')), browser.images.lineup.sha256);
copyFileSync('docs/validation/P02-buildings/gallery/index.html', `${out}/index.html`);
writeFileSync(
  `${out}/plates.js`,
  'window.P02_ATLAS = ' + JSON.stringify({ revision: node.revision, cases: data }, null, 2) + ';\n',
);
console.log(
  'Verified 201 live captures and 10 contact sheets. Open dist/p02-run/index.html offline; exact synthetic descriptors are beside the captures.',
);
