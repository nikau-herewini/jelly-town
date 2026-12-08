import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { check, hash } from '../p05/live-guard.mjs';

const mime = { js: 'text/javascript', css: 'text/css', html: 'text/html' };
export const looksLikeRenderer = path => /(?:^|[\W_])(?:three|webgl|renderer|rendering|generation|world|street)(?:[\W_]|$)/i.test(path);

function regular(path) {
  const absolute = resolve(path);
  check(realpathSync(path) === absolute && lstatSync(path).isFile(), 'client build contains a link or non-file');
  return readFileSync(path);
}

export function clientBytes(out) {
  const root = 'dist/client';
  check(existsSync(`${root}/index.html`) && existsSync('dist/client-build.json'), 'build the static client before the live observer');
  check(readdirSync(root).sort().join(',') === 'client-assets,index.html', 'unexpected client payload at root');
  const inventoryBytes = regular('dist/client-build.json');
  const inventory = JSON.parse(inventoryBytes);
  check(Array.isArray(inventory) && inventory.length > 0, 'build the static client before the live observer');
  const files = new Map(), javascript = new Set();
  function add(file, body) {
    check(!files.has('/web/' + file), 'duplicate client output');
    files.set('/web/' + file, { body, contentType: mime[file.split('.').at(-1)] });
  }
  for (const chunk of inventory) {
    check(/^client-assets\/[\w-]+\.js$/.test(chunk.file) && !looksLikeRenderer(chunk.file) &&
      Array.isArray(chunk.modules) && chunk.modules.every(m => typeof m === 'string' && !looksLikeRenderer(m) && m !== 'src/media/movie-building.ts') &&
      Array.isArray(chunk.imports) && Array.isArray(chunk.lazy), 'unexpected module in the media build inventory');
    const body = regular(`${root}/${chunk.file}`);
    check(body.length === chunk.bytes && hash(body) === chunk.sha256, 'client build and script inventory do not match');
    add(chunk.file, body);
    javascript.add(chunk.file);
  }
  check(inventory.every(chunk => [...chunk.imports, ...chunk.lazy].every(dep => javascript.has(dep))) &&
    inventory.some(chunk => chunk.modules.some(m => m.startsWith('node_modules/hls.js/'))), 'incomplete media build graph');
  const index = regular(`${root}/index.html`);
  check(index.includes('data-jelly-town-entry="client"'), 'client build is not the drop-in index');
  add('index.html', index);
  for (const name of readdirSync(`${root}/client-assets`)) {
    const file = 'client-assets/' + name;
    if (name === 'notices.md' || javascript.has(file)) continue;
    check(/^[\w-]+\.css$/.test(name) && !looksLikeRenderer(file), 'unclassified client output');
    add(file, regular(`${root}/${file}`));
  }
  const payload = [...files].sort(([a], [b]) => a.localeCompare(b)).map(([, { body }]) => hash(body));
  out.build = { checkout: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    lockSha256: hash(regular('package-lock.json')), servedPayloadSha256: hash(payload.join('\n')),
    inventorySha256: hash(inventoryBytes), allowedStaticFiles: files.size };
  return files;
}
