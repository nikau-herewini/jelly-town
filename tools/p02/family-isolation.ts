// A T20 contributor rehearsal, in a disposable source copy. Do not patch the checkout.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { cases } from '../../apps/workshop/fixtures/cases.ts';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import { inspectBuilding } from '../../apps/workshop/geometry.ts';
const scratch = mkdtempSync(join(tmpdir(), 'jt-p02-isolation-'));
try {
  cpSync(resolve('src/generation/buildings'), scratch + '/buildings', { recursive: true });
  const file = scratch + '/buildings/families/art-deco.ts',
    src = readFileSync(file, 'utf8');
  const before = "'marquee-light', 'light'",
    after = "'marquee-light', 'accent'";
  assert.equal(src.split(before).length, 2, 'The rehearsal needs an exact, unique Art Deco marquee finish');
  writeFileSync(file, src.replace(before, after));
  const { composeBuilding: edited }: { composeBuilding: typeof composeBuilding } = await import(
    pathToFileURL(scratch + '/buildings/compose.ts').href
  );
  let changed = 0,
    unaffected = 0;
  for (const c of cases) {
    const original = composeBuilding(c.input, c.plot),
      copy = edited(c.input, c.plot);
    if (c.family === 'art-deco') {
      const lamp = original.parts.find((p) => p.id === 'marquee-light');
      assert.equal(lamp?.role, 'light');
      lamp!.role = 'accent';
      changed++;
    } else unaffected++;
    assert.deepEqual(original, copy, c.id + ' changed outside the intended finish');
    assert.deepEqual(inspectBuilding(copy).errors, []);
  }
  const result = {
    operation: 'Change only the Art Deco marquee light finish in a temporary copy of one family module',
    changed,
    unaffected,
    otherDescriptorDifferences: 0,
    structuralErrors: 0,
  };
  writeFileSync('dist/p02-run/isolation.json', JSON.stringify(result, null, 2) + '\n');
  console.log(`Isolation: ${changed} intended single-field edits, ${unaffected} other buildings unchanged.`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
