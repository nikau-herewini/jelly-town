// Byte-level comparison with accepted synthetic P02 and static P06 evidence. No lab operations.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const p02 = 'docs/validation/P02-buildings',
  run = 'dist/p02-run';
const n = json(`${run}/node.json`),
  b = json(`${run}/browser.json`);
const golden = json(`${p02}/browser.json`),
  base = json(`${p02}/node.json`);
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const errors = [];
const check = (ok, msg) => {
  if (!ok) errors.push(msg);
};
check(
  n.revision === revision && b.nodeEvidenceSha256 === sha(readFileSync(`${run}/node.json`)),
  'Stale P02 capture',
);
check(n.errors.length === 0 && b.pass, 'P02 suite did not pass');
check(
  isDeepStrictEqual(base.descriptors, n.descriptors) && n.digest === base.digest,
  'P02 descriptor inventory changed',
);
check(isDeepStrictEqual(b.cycles, golden.cycles), 'P02 resource cycles changed');
check(
  isDeepStrictEqual(json(`${run}/isolation.json`), json(`${p02}/isolation.json`)),
  'P02 family isolation changed',
);
for (const [type, subdir, suffix] of [
  ['images', '', '.jpg'],
  ['sheets', 'sheets', ''],
]) {
  check(
    isDeepStrictEqual(Object.keys(golden[type]).sort(), Object.keys(b[type]).sort()),
    `P02 ${type} set changed`,
  );
  for (const [key, expected] of Object.entries(golden[type])) {
    check(
      b[type][key]?.sha256 === expected.sha256 &&
        sha(readFileSync(join(run, subdir, key + suffix))) === expected.sha256,
      `P02 ${type}: ${key}`,
    );
  }
}
// Same sorted [relativePath,digest-or-d] lines as the accepted P06 web receipt. Do not import the lab.
const tree = [];
function walk(dir = '') {
  for (const e of readdirSync(join('dist/p06', dir), { withFileTypes: true })) {
    const rel = join(dir, e.name);
    if (e.isDirectory()) {
      tree.push([rel, 'd']);
      walk(rel);
    } else if (e.isFile()) tree.push([rel, sha(readFileSync(join('dist/p06', rel)))]);
    else throw Error('Unexpected non-regular static output');
  }
}
walk();
tree.sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
const directories = tree.filter(([, v]) => v === 'd').length;
const payload = {
  files: tree.length - directories,
  directories,
  sha256: sha(tree.map((line) => JSON.stringify(line) + '\n').join('')),
};
check(
  isDeepStrictEqual(payload, json('docs/validation/P06-deployment/run.json').payload),
  'P06 payload differs from accepted receipt',
);
const chunks = json('dist/p03-build.json');
const ids = chunks.flatMap((c) => c.modules);
check(
  ids.includes('src/generation/streets/plan.ts') && ids.includes('src/rendering/street-preview/index.ts'),
  'Missing real planner/renderer',
);
check(
  ids.some((id) => id.startsWith('node_modules/three/')) &&
    !ids.some((id) =>
      /^apps\/client\/|^tools\/|^src\/(?:jellyfin|playback)\/|^node_modules\/(?:@jellyfin|axios|hls\.js)\//.test(
        id,
      ),
    ),
  'Unexpected Workshop graph',
);
const evidence = {
  revision,
  pass: !errors.length,
  p02: {
    descriptors: Object.keys(n.descriptors).length,
    descriptorInventory: n.digest,
    jpegs: Object.keys(b.images).length,
    sheets: Object.keys(b.sheets).length,
    cycles: b.cycles.length,
  },
  p06StaticPayload: payload,
  streetChunks: chunks.map((c) => c.file),
  errors,
};
mkdirSync('dist/p03-run', { recursive: true });
writeFileSync('dist/p03-run/regressions.json', JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence));
if (errors.length) process.exitCode = 1;
