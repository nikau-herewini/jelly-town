import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  closeSync, constants, copyFileSync, cpSync, fstatSync, lstatSync, mkdirSync,
  openSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync,
} from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { requireLab } from '../../p01/lab-guard.mjs';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
let p01, root;
const pin = '12.4+deb12';
const assets = 'p06-assets';
const sha = data => createHash('sha256').update(data).digest('hex');
const save = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const read = path => JSON.parse(file(path).toString());
function requireThat(condition, message) { if (!condition) throw new Error(message); }
function dir(path) {
  requireThat(lstatSync(path).isDirectory() && realpathSync(path) === path, `Not a real directory: ${path}`);
}
function file(path) {
  // Do not consume symlinks or special files, including a FIFO in a build output.
  requireThat(lstatSync(path).isFile(), `Not a regular file: ${path}`);
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    requireThat(fstatSync(fd).isFile(), `Not a regular file: ${path}`);
    return readFileSync(fd);
  } finally { closeSync(fd); }
}
function exists(path) { return !!lstatSync(path, { throwIfNoEntry: false }); }
function absent(path) { requireThat(!exists(path), `Reserved path already exists: ${path}`); }
function run(cmd, args) { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim(); }

// Receipts use POSIX relative paths, including empty directories. No timestamps,
// absolute paths, UID, mode, or host info participate in the content digest.
function inventory(root) {
  dir(root);
  const entries = new Map();
  function walk(prefix) {
    for (const name of readdirSync(join(root, prefix))) {
      const rel = prefix ? `${prefix}/${name}` : name;
      const path = join(root, rel);
      if (lstatSync(path).isDirectory()) {
        entries.set(rel, 'd');
        walk(rel);
      } else entries.set(rel, sha(file(path)));
    }
  }
  walk('');
  return entries;
}
function digest(entries) {
  const ordered = [...entries].sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  const directories = ordered.filter(([, value]) => value === 'd').length;
  return { files: ordered.length - directories, directories, sha256: sha(ordered.map(entry => JSON.stringify(entry) + '\n').join('')) };
}
function same(a, b, message) { requireThat(JSON.stringify(a) === JSON.stringify(b), message); }
function packageRecord(name, arch) {
  const rows = file(join(repo, 'tools/p01/lab/manifest.txt')).toString().split('\n')
    .map(line => line.split('\t')).filter(row => row[0] === 'jellyfin' && row[1] === name);
  const [[, , version, filename, hash] = []] = rows;
  requireThat(rows.length === 1 && version === pin && filename === `${name}_${pin}_${arch}.deb` && /^[a-f0-9]{64}$/.test(hash), `Unexpected ${name} manifest pin`);
  return { name, version, architecture: arch, filename, sha256: hash };
}
function verifiedPackage(record) {
  dir(p01); dir(join(p01, 'download'));
  const bytes = file(join(p01, 'download', record.filename));
  requireThat(sha(bytes) === record.sha256, `P01 package hash mismatch: ${record.name}`);
  return bytes;
}
function extractStock(stage) {
  const server = packageRecord('jellyfin-server', 'amd64');
  const web = packageRecord('jellyfin-web', 'all');
  verifiedPackage(server);
  const deb = join(stage, web.filename);
  writeFileSync(deb, verifiedPackage(web), { flag: 'wx' });
  for (const [field, expected] of [['Package', web.name], ['Version', web.version], ['Architecture', web.architecture]]) {
    requireThat(run('dpkg-deb', ['-f', deb, field]) === expected, `Unexpected package ${field}`);
  }
  const extraction = join(stage, 'extraction');
  run('dpkg-deb', ['-x', deb, extraction]); // No package installation or maintainer scripts.
  const webdir = join(stage, 'web');
  renameSync(join(extraction, 'usr/share/jellyfin/web'), webdir);
  const entries = inventory(webdir);
  requireThat(entries.has('index.html') && entries.get('index.html') !== 'd', 'Stock index missing');
  for (const reserved of [assets, 'official', 'stock.html', 'p01.html', 'p01-assets']) absent(join(webdir, reserved));
  const notices = [...entries.keys()].filter(path => /\.LICENSE\.txt$/i.test(path)).length;
  requireThat(notices > 0, 'Stock notices missing');
  const copyright = file(join(extraction, 'usr/share/doc/jellyfin-web/copyright'));
  requireThat(/GPL/.test(copyright.toString()), 'Stock package copyright missing GPL information');
  return { server, web, tree: digest(entries), notices, copyrightSha256: sha(copyright) };
}

function payload(expectedLayout) {
  const dist = join(repo, 'dist/p06');
  const entries = inventory(dist);
  requireThat(entries.get(assets) === 'd' && entries.has('index.html') && entries.get('index.html') !== 'd', 'Expected dist/p06/index.html and p06-assets/');
  const allowed = new Map();
  for (const [rel, value] of entries) {
    if (rel === '.vite' && value === 'd' || rel === '.vite/manifest.json' && value !== 'd') continue; // Never served.
    const bundle = /^p06-assets\/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8,}\.(?:js|css)$/.test(rel);
    requireThat(rel === 'index.html' || rel === assets || value !== 'd' && (bundle || rel === `${assets}/notices.md`), `Disallowed build entry: ${rel}`);
    allowed.set(rel, value);
  }
  const entry = file(join(dist, 'index.html')).toString();
  const references = [...entry.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)].map(match => match[1]);
  requireThat(references.some(ref => ref.endsWith('.js')), 'Missing entry script');
  for (const ref of references) {
    requireThat(ref.startsWith(`./${assets}/`) && allowed.has(ref.slice(2)), `Unexpected entry resource: ${ref}`);
  }
  const entryScripts = references.filter(ref => ref.endsWith('.js')).map(ref => file(join(dist, ref)).toString()).join('\n');
  const layouts = [['official', './official/index.html#/dashboard'], ['fallback', './stock.html#/dashboard']]
    .filter(([, href]) => entryScripts.includes(href));
  requireThat(layouts.length === 1, 'Missing or ambiguous administration link in the entry build');
  const layout = layouts[0][0];
  requireThat(!expectedLayout || layout === expectedLayout, `Build is for ${layout}, not ${expectedLayout}`);
  const notices = file(join(dist, assets, 'notices.md')).toString();
  const packages = read(join(repo, 'package-lock.json')).packages;
  const bundled = [...notices.matchAll(/^## (\S+) - (\S+) \(([^\n]+)\)$/gm)].map(([, name, version, license]) => {
    const locked = packages[`node_modules/${name}`];
    requireThat(locked?.version === version && locked?.license === license, `Unexpected notice metadata: ${name}`);
    return { name, version, license };
  });
  for (const expected of ['@jellyfin/sdk', 'axios', 'hls.js', 'react', 'react-dom', 'scheduler']) {
    requireThat(bundled.some(({ name }) => name === expected), `Missing bundled dependency notice: ${expected}`);
  }
  return { dist, allowed, layout, notices: { sha256: sha(notices), bundled } };
}

function privateDir(path) {
  dir(path);
  const stat = lstatSync(path);
  requireThat(stat.uid === process.getuid() && (stat.mode & 0o7777) === 0o700, `Expected an owner-only lab directory: ${path}`);
}
function stageAt(operation) {
  const stage = join(root, operation);
  mkdirSync(stage); // Fail if any entry exists. Do not replace it.
  return stage;
}
function checkStage(stage) {
  privateDir(stage);
  const receipt = read(join(stage, 'receipt.json'));
  requireThat(receipt.schema === 1, 'Invalid stage receipt');
  same(digest(inventory(join(stage, 'web'))), receipt.tree, `Stage contents changed: ${stage}`);
  return receipt;
}
function candidateName(name, payloadDigest) {
  const canonical = join(root, name);
  if (!exists(canonical)) return name;
  const prior = checkStage(canonical);
  return prior.payload?.sha256 === payloadDigest ? name : `${name}-${payloadDigest}`;
}
function report(stage, result, reused = false) {
  const receipt = { schema: 1, ...result };
  const receiptPath = join(stage, 'receipt.json');
  if (reused) same(checkStage(stage), receipt, `Stage receipt changed: ${stage}`);
  else save(receiptPath, receipt);
  console.log(JSON.stringify({ ...receipt, reused, webdir: join(stage, 'web'), receipt: receiptPath }, null, 2));
}

function main() {
  process.umask(0o077);
  requireThat(process.getuid?.() > 0, 'Use an unprivileged lab user');
  const [command, layout, ...rest] = process.argv.slice(2);
  requireThat(!rest.length && (['assemble', 'reapply'].includes(command) ? ['official', 'fallback'].includes(layout) : layout === undefined) &&
    ['init', 'audit', 'assemble', 'backup', 'restore', 'reinstall', 'reapply'].includes(command),
  'Usage: node tools/p06/lab/web.mjs init|audit|assemble <official|fallback>|backup|restore|reinstall|reapply <official|fallback>');
  if (command === 'audit') {
    const { allowed, layout, notices } = payload();
    console.log(JSON.stringify({ layout, tree: digest(allowed), paths: [...allowed.keys()].sort(), notices, releaseClearance: false }, null, 2));
    return;
  }
  p01 = requireLab();
  requireThat(isAbsolute(p01) && relative(repo, p01).startsWith('../'), 'P01_LAB must be absolute and outside this checkout');
  privateDir(p01);
  root = join(p01, 'p06-web');
  if (command === 'init' && !exists(root)) {
    mkdirSync(root);
    const stage = stageAt('pristine');
    const stock = extractStock(stage);
    save(join(root, 'lab.json'), { schema: 1, pin });
    report(stage, { operation: command, stock, tree: stock.tree });
    return;
  }
  privateDir(root);
  same(read(join(root, 'lab.json')), { schema: 1, pin }, 'Invalid P06 lab marker');
  const pristine = join(root, 'pristine');
  dir(pristine);
  const { stock } = read(join(pristine, 'receipt.json'));
  const stockWeb = join(pristine, 'web');
  const stockEntries = inventory(stockWeb);
  same(digest(stockEntries), stock.tree, 'Pristine tree changed');
  same(stock.server, packageRecord('jellyfin-server', 'amd64'), 'Server manifest changed');
  same(stock.web, packageRecord('jellyfin-web', 'all'), 'Web manifest changed');

  if (command === 'init') {
    verifiedPackage(stock.server);
    verifiedPackage(stock.web);
    report(pristine, { operation: command, stock, tree: stock.tree }, true);
  } else if (command === 'backup') {
    const destination = join(root, command);
    if (exists(destination)) return report(destination, { operation: command, stock, tree: stock.tree }, true);
    const stage = stageAt(command);
    const webdir = join(stage, 'web');
    cpSync(stockWeb, webdir, { force: false, errorOnExist: true, recursive: true });
    const tree = digest(inventory(webdir));
    same(tree, stock.tree, 'Backup digest mismatch');
    report(stage, { operation: command, stock, tree });
  } else if (command === 'restore') {
    const backup = join(root, 'backup');
    dir(backup);
    const backupWeb = join(backup, 'web');
    const receipt = read(join(backup, 'receipt.json'));
    same(receipt.stock, stock, 'Backup package receipt mismatch');
    same(receipt.tree, stock.tree, 'Backup tree receipt mismatch');
    same(digest(inventory(backupWeb)), stock.tree, 'Backup contents changed');
    const destination = join(root, command);
    if (exists(destination)) return report(destination, { operation: command, stock, tree: stock.tree }, true);
    const stage = stageAt(command);
    const webdir = join(stage, 'web');
    cpSync(backupWeb, webdir, { force: false, errorOnExist: true, recursive: true });
    const tree = digest(inventory(webdir));
    same(tree, stock.tree, 'Restore digest mismatch');
    report(stage, { operation: command, stock, tree });
  } else if (command === 'reinstall') {
    const destination = join(root, command);
    if (exists(destination)) {
      verifiedPackage(stock.server);
      verifiedPackage(stock.web);
      return report(destination, { operation: 'same-pin-reinstall', versionUpgrade: false, stock, tree: stock.tree }, true);
    }
    const stage = stageAt(command);
    const extracted = extractStock(stage);
    same(extracted, stock, 'Reinstall extraction differs from the original pin');
    report(stage, { operation: 'same-pin-reinstall', versionUpgrade: false, stock: extracted, tree: extracted.tree });
  } else {
    const { dist, allowed, notices } = payload(layout);
    const payloadTree = digest(allowed);
    const previous = join(root, candidateName(layout, payloadTree.sha256));
    let source = stockWeb;
    if (command === 'reapply') {
      const reinstall = join(root, 'reinstall');
      dir(reinstall);
      const receipt = read(join(reinstall, 'receipt.json'));
      requireThat(receipt.operation === 'same-pin-reinstall' && receipt.versionUpgrade === false, 'Invalid reinstall receipt');
      same(receipt.stock, stock, 'Reinstall receipt does not match baseline');
      source = join(reinstall, 'web');
      same(digest(inventory(source)), stock.tree, 'Reinstalled stock changed');
      same(checkStage(previous).payload, payloadTree, 'Reapply requires the exact original layout payload');
    }
    const name = command === 'reapply' ? candidateName(`reapply-${layout}`, payloadTree.sha256) : candidateName(layout, payloadTree.sha256);
    const expected = new Map();
    if (layout === 'official') {
      expected.set('official', 'd');
      for (const [rel, value] of stockEntries) expected.set(`official/${rel}`, value);
    } else {
      for (const [rel, value] of stockEntries) expected.set(rel === 'index.html' ? 'stock.html' : rel, value);
    }
    for (const [rel, value] of allowed) {
      requireThat(!expected.has(rel), `Payload collides with stock: ${rel}`);
      expected.set(rel, value);
    }
    const tree = digest(expected);
    if (command === 'reapply') same(tree, checkStage(previous).tree, 'Reapplied tree does not match original assembly');
    const result = { operation: command, layout, stockSource: command === 'reapply' ? 'same-pin-reinstall' : 'pristine', stock, payload: payloadTree, notices, tree };
    const destination = join(root, name);
    if (exists(destination)) return report(destination, result, true);
    const stage = stageAt(name);
    const webdir = join(stage, 'web');
    if (layout === 'official') {
      mkdirSync(webdir);
      cpSync(source, join(webdir, 'official'), { force: false, errorOnExist: true, recursive: true });
    } else {
      cpSync(source, webdir, { force: false, errorOnExist: true, recursive: true });
      renameSync(join(webdir, 'index.html'), join(webdir, 'stock.html'));
    }
    for (const [rel, value] of allowed) {
      if (value === 'd') mkdirSync(join(webdir, rel));
      else copyFileSync(join(dist, rel), join(webdir, rel), constants.COPYFILE_EXCL);
    }
    same(digest(inventory(webdir)), tree, 'Assembled tree differs from the stock and payload inventories');
    report(stage, result);
  }
}

try { main(); } catch (error) {
  console.error(`P06 lab: ${error.message}`);
  process.exitCode = 1;
}
