// Compare rebuilt P02 and historical P06 bytes, then check the current media client. No lab operations.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
// Same sorted [relativePath,digest-or-d] lines as the accepted P06 receipt.
function staticTree(root) {
  const tree = [];
  function walk(dir = '') {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        tree.push([rel, 'd']);
        walk(rel);
      } else if (entry.isFile()) tree.push([rel, sha(readFileSync(join(root, rel)))]);
      else throw Error(`Unexpected non-regular static output: ${rel}`);
    }
  }
  walk();
  return tree.sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}
function receipt(tree) {
  const directories = tree.filter(([, v]) => v === 'd').length;
  return {
    files: tree.length - directories,
    directories,
    sha256: sha(tree.map((line) => JSON.stringify(line) + '\n').join('')),
  };
}

// Immutable measured source and accepted receipt. Rebuild with that source's lockfile,
// in a clean temporary tree. Never read dist/p06 from this checkout for the byte gate.
const p06Revision = '4e9852d47c0878d9717e725baeeeee91b639c4c8';
const p06EvidenceRevision = 'e929311db979922ce8a937aa972d1290fa790e8f';
const p06EvidencePath = 'docs/validation/P06-deployment/run.json';
const p06Expected = JSON.parse(execFileSync('git', ['show', `${p06EvidenceRevision}:${p06EvidencePath}`], { encoding: 'utf8' })).payload;
check(isDeepStrictEqual(json(p06EvidencePath).payload, p06Expected), 'Recorded P06 receipt changed');
function rebuildP06() {
  const cwd = mkdtempSync(join(tmpdir(), 'jt-p06-regression-'));
  try {
    const source = execFileSync('git', ['archive', p06Revision, '--',
      'apps/client', 'src', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'LICENSE']);
    execFileSync('tar', ['-x', '-C', cwd], { input: source });
    execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd, stdio: ['ignore', 2, 2] });
    execFileSync('npm', ['run', 'build:p06'], { cwd, stdio: ['ignore', 2, 2] });
    return receipt(staticTree(join(cwd, 'dist/p06')));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
const payload = rebuildP06();
check(isDeepStrictEqual(payload, p06Expected), 'Rebuilt historical P06 payload differs from accepted receipt');

// Verify current static files and the graph inventory against the built output, not the P06 digest.
const clientRoot = 'dist/client';
const clientTree = staticTree(clientRoot);
const clientFiles = new Map(clientTree);
const clientChunks = json('dist/client-build.json');
const clientChunkMap = new Map(clientChunks.map((chunk) => [chunk.file, chunk]));
check(clientFiles.has('index.html') && clientFiles.get('client-assets') === 'd' &&
  clientFiles.has('client-assets/notices.md') && clientTree.some(([file]) => file.endsWith('.css')) &&
  clientTree.every(([file, digest]) => digest === 'd' ? file === 'client-assets' :
    file === 'index.html' || file === 'client-assets/notices.md' || /^client-assets\/[\w-]+-[\w-]{8,}\.(?:css|js)$/.test(file)),
  'Unexpected client static file inventory');
check(isDeepStrictEqual(clientChunks.map((c) => c.file), clientTree.filter(([file]) => file.endsWith('.js')).map(([file]) => file)),
  'Client chunk inventory does not match the static files');
for (const c of clientChunks) {
  check(c.sha256 === clientFiles.get(c.file) && c.bytes === readFileSync(join(clientRoot, c.file)).byteLength,
    `Client chunk bytes differ from inventory: ${c.file}`);
  for (const list of [c.modules, c.imports, c.lazy]) {
    check(isDeepStrictEqual(list, [...list].sort()), `Unsorted client graph inventory: ${c.file}`);
  }
  check([...c.imports, ...c.lazy].every((file) => clientChunkMap.has(file)), `External client chunk import: ${c.file}`);
  check(!c.modules.some((id) => /\/(?:generation|rendering|interaction|world|workshop|benchmark|tests|fixtures|tools|three)\//.test('/' + id)),
    `Non-media module in client chunk: ${c.file}`);
}
const clientHtml = readFileSync(join(clientRoot, 'index.html'), 'utf8');
const clientScript = clientHtml.match(/<script type="module"[^>]* src="\.\/(client-assets\/[\w-]+\.js)"/);
check(clientHtml.includes('data-jelly-town-entry="client"') && clientChunkMap.has(clientScript?.[1]),
  'Client document does not load the production entry with a relative URL');
const eager = new Set();
function addEager(file) {
  if (eager.has(file) || !clientChunkMap.has(file)) return;
  eager.add(file);
  clientChunkMap.get(file).imports.forEach(addEager);
}
addEager(clientScript?.[1]);
const hls = clientChunks.filter((c) => c.modules.some((id) => id.startsWith('node_modules/hls.js/')));
check(hls.length > 0 && hls.every((c) => !eager.has(c.file)) &&
  [...eager].some((file) => clientChunkMap.get(file).lazy.some((edge) => hls.some((c) => c.file === edge))),
  'Client HLS is not lazy');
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
  p06Revision,
  p06StaticPayload: payload,
  clientStaticPayload: receipt(clientTree),
  clientChunks: clientChunks.map((c) => c.file),
  streetChunks: chunks.map((c) => c.file),
  errors,
};
mkdirSync('dist/p03-run', { recursive: true });
writeFileSync('dist/p03-run/regressions.json', JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence));
if (errors.length) process.exitCode = 1;
