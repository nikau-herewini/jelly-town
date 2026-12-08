import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, readdirSync, readlinkSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { api, origin, readPrivate, requireLab, requireListener, titles, verifyIdentity } from '../p01/lab-guard.mjs';
import { inputDigest } from './fingerprint.ts';

export class GateFailure extends Error {}
export function check(condition, label) { if (!condition) throw new GateFailure(label); }
export function reason(error) {
  return error instanceof GateFailure ? error.message : error?.name === 'TimeoutError' ? 'browser condition timed out' : 'runner or integration error';
}
export const round = n => Number.isFinite(n) ? +n.toFixed(3) : null;
export const hash = b => createHash('sha256').update(b).digest('hex');
async function fileHash(path) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest('hex');
}
function file(path) {
  check(realpathSync(path) === resolve(path) && statSync(path).isFile(), 'not a regular file in the expected tree');
  return readFileSync(path);
}
function walk(root) {
  return readdirSync(root, { withFileTypes: true }).flatMap(d => {
    const path = join(root, d.name);
    check(d.isDirectory() || d.isFile(), 'unexpected file type in input tree');
    return d.isDirectory() ? walk(path) : [path];
  });
}
const safeVersion = s => /^\d+(?:\.\d+){1,3}$/.test(s);
async function served(path) {
  const r = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
  check(r.ok, 'installed static file not served successfully');
  return Buffer.from(await r.arrayBuffer());
}
function argFor(args, key) { return args[args.indexOf(key) + 1]; }

export async function qualifyLab(out, stage = () => {}) {
  stage('owner-and-attestation');
  check(/^Max core file size\s+0\s/m.test(readFileSync('/proc/self/limits', 'utf8')), 'set ulimit -c 0 before running');
  check(process.getuid() !== 0, 'run as the unprivileged lab owner');
  const dir = requireLab();
  check(relative(process.cwd(), dir).startsWith('../') && (statSync(dir).mode & 0o777) === 0o700, 'lab is not private and outside the checkout');
  const state = readPrivate(dir, 'accounts.json');
  check(existsSync(join(dir, 'p05-fresh.json')), 'missing the private fresh-lab attestation');
  const provenance = readPrivate(dir, 'p05-fresh.json');
  check(provenance.serverId === state.serverId && provenance.wizardIncomplete === true &&
    /^[a-f0-9]{64}$/.test(provenance.stockIndexSha256) &&
    !['measurement.json', 'p01-entry-owned'].some(f => existsSync(join(dir, f))),
  'missing a fresh P05 lab attestation or found an earlier P01 installation or run');
  check(existsSync(join(dir, 'p05-entry-owned')) &&
    readPrivate(dir, 'p05-entry-owned').stockIndexSha256 === provenance.stockIndexSha256,
  'guarded P05 installation record did not match the attested stock entry');
  check(/^[a-f0-9]{32}$/i.test(state.serverId) && /^Jelly Town P01 [a-f0-9]{10}$/.test(state.serverName) &&
    /^[A-Za-z0-9_-]{32}$/.test(state.passwords?.b), 'not a P01-style synthetic account record');
  stage('listener-and-identity');
  await verifyIdentity(dir, state);
  const pid = Number(file(join(dir, 'server.pid')).toString().trim());
  const args = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
  const web = join(dir, 'sysroot/usr/share/jellyfin/web');
  const ffmpeg = join(dir, 'sysroot/usr/lib/jellyfin-ffmpeg/ffmpeg');
  check(readlinkSync(`/proc/${pid}/exe`) === join(dir, 'sysroot/usr/lib/jellyfin/bin/jellyfin') &&
    argFor(args, '--webdir') === web && argFor(args, '--ffmpeg') === ffmpeg &&
    ['data', 'config', 'log', 'cache'].every(n => args.includes('--' + n + 'dir') && argFor(args, '--' + n + 'dir') === join(dir, n)),
  'owned listener arguments do not match the disposable lab');
  const info = await api('/System/Info/Public');
  check(info?.Version === '12.4.0' && info.Id === state.serverId && info.ServerName === state.serverName && info.StartupWizardCompleted === true,
    'lab version or identity changed');
  stage('pinned-packages');
  const manifest = file('tools/p01/lab/manifest.txt');
  for (const line of manifest.toString().split('\n').filter(s => s.trim() && !s.startsWith('#'))) {
    const [, , , archive, digest] = line.trim().split(/\s+/);
    const path = join(dir, 'download', archive);
    check(realpathSync(path) === path && await fileHash(path) === digest, 'pinned package archive did not match');
  }
  stage('stock-and-original-media');
  check(hash(file(join(web, 'index.html'))) === provenance.stockIndexSha256 &&
    hash(await served('/web/index.html')) === provenance.stockIndexSha256, 'stock entry bytes changed');
  const fixtures = readPrivate(dir, 'fixtures.json');
  check(fixtures.length === titles.length, 'incomplete P01 fixture record');
  for (const [i, title] of titles.entries()) {
    const f = fixtures[i], extension = i === 1 ? '.mkv' : '.mp4';
    const path = join(dir, 'media', i === 3 ? 'Restricted' : 'Shared', title, title + extension);
    check(f.title === title && Math.abs(Number(f.format?.duration) - 360) <= 1 &&
      f.streams?.some(s => s.codec_type === 'video' && s.codec_name === (i === 1 ? 'mpeg2video' : 'h264') && s.width === 320 && s.height === 180) &&
      f.streams?.some(s => s.codec_type === 'audio' && s.codec_name === 'aac') && realpathSync(path) === path &&
      statSync(path).size === f.bytes && await fileHash(path) === f.sha256, 'original media fixture did not match');
  }
  out.lab = { freshWizardAttested: true, ownedLoopback: true, server: '12.4.0', stockWeb: '12.4.0', pinnedManifestSha256: hash(manifest), originalSignals: true };
  return { dir, state, web, checkListener: () => requireListener(dir) };
}

export async function qualify(out, stage = () => {}) {
  const { dir, state, web, checkListener } = await qualifyLab(out, stage);
  stage('fresh-build-inventory');
  const build = 'dist/p05';
  const inventoryPath = 'dist/p05-build.json', sourcePath = 'dist/p05-source.json';
  check(existsSync(inventoryPath) && existsSync(sourcePath) && existsSync(build), 'fresh P05 build, source fingerprint or chunk inventory missing');
  const sourceSha256 = inputDigest(process.cwd());
  check(JSON.parse(file(sourcePath)).sha256 === sourceSha256, 'rebuild P05 after the latest source changes');
  const inventoryBytes = file(inventoryPath);
  const inventory = JSON.parse(inventoryBytes);
  check(Array.isArray(inventory) && inventory.length > 0, 'missing chunk inventory');
  const entries = new Map();
  for (const chunk of inventory) {
    check(typeof chunk.file === 'string' && /^(?:[\w.-]+\/)*[\w.-]+\.js$/.test(chunk.file) &&
      !chunk.file.split('/').some(p => p === '.' || p === '..') && !entries.has(chunk.file) &&
      /^[a-f0-9]{64}$/.test(chunk.sha256) && Number.isInteger(chunk.bytes) && chunk.bytes > 0 &&
      Array.isArray(chunk.imports) && Array.isArray(chunk.lazy) && typeof chunk.three === 'boolean', 'invalid chunk inventory');
    entries.set(chunk.file, { ...chunk, world: chunk.three });
  }
  for (const chunk of entries.values()) check([...chunk.imports, ...chunk.lazy].every(f => entries.has(f)), 'unmapped script dependency');
  // Tags come from the build, and world importers reach a Three-containing chunk.
  for (let i = 0; i < entries.size; ++i) for (const chunk of entries.values()) {
    if (chunk.imports.some(f => entries.get(f).world)) chunk.world = true;
  }
  check([...entries.values()].some(e => e.three), 'inventory omitted the Three modules');
  const paths = walk(build).map(f => relative(build, f)).filter(f => !f.startsWith('.vite/'));
  check(paths.includes('p05.html') && paths.filter(f => f.endsWith('.js')).length === entries.size &&
    [...entries.keys()].every(f => paths.includes(f)), 'build and chunk inventory differ');
  check(paths.every(f => /^(?:[\w-]+\/)*[\w.-]+$/.test(f) && (f === 'p05.html' || f.startsWith('p05-assets/'))), 'unexpected build payload');
  stage('installed-and-served-bytes');
  const hashes = [];
  for (const path of paths.sort()) {
    const bytes = file(join(build, path));
    const digest = hash(bytes), chunk = entries.get(path);
    if (chunk) check(bytes.length === chunk.bytes && digest === chunk.sha256, 'chunk does not match inventory bytes');
    check(bytes.equals(file(join(web, path))) && bytes.equals(await served('/web/' + path)), 'served or installed P05 bytes differ from the fresh build');
    hashes.push(digest);
  }
  const git = execFileSync('git', ['rev-parse', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim();
  check(/^[0-9a-f]{40}$/.test(git), 'could not identify source revision');
  const lock = file('package-lock.json');
  const dependencies = JSON.parse(lock).packages;
  const versions = ['@jellyfin/sdk', 'three', '@playwright/test'].map(d => dependencies['node_modules/' + d]?.version);
  check(versions.every(safeVersion), 'missing locked dependency versions');
  out.build = { revision: git, sourceSha256, payloadSha256: hash(hashes.join('\n')), inventorySha256: hash(inventoryBytes), lockSha256: hash(lock),
    sdk: versions[0], three: versions[1], playwright: versions[2], files: paths.length, javascript: entries.size, threeChunks: [...entries.values()].filter(e => e.three).length };
  return { dir, state, entries, checkListener, safeVersion };
}
