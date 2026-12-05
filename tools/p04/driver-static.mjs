import { createHash } from 'node:crypto';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, posix } from 'node:path';
import { inflateSync } from 'node:zlib';
import { inputDigest } from './fingerprint.ts';
import { posters } from '../../apps/workshop/fixtures/art-manifest.ts';
import { makeCatalogue } from '../../apps/benchmark/model-catalogue.ts';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const fileName = value => typeof value === 'string' && value.split('/').every(part => /^[\w][\w.-]*$/.test(part));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png',
  '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.md': 'text/plain; charset=utf-8' };
const sourceArts = ['art-deco', 'futuristic', 'gothic', 'storybook-cottage', 'industrial']
  .flatMap(name => [1, 2, 3, 4].map(index => `${name}-${index}`));
function correctPrint(design, item, tag) {
  if (!/^movie-\d{5}$/.test(item ?? '') || !posters[design]) return false;
  const ordinal = Number(item.slice(6));
  const designIndex = Math.floor((ordinal - 1) / 5) % 4 + (ordinal - 1) % 5 * 4;
  return ordinal >= 1 && ordinal <= 20000 && ordinal % 19 !== 0 && sourceArts[designIndex] === design &&
    tag === `${posters[design].tag}-${item.slice(6)}`;
}
const png = bytes => bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
  bytes.toString('ascii', 12, 16) === 'IHDR' ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)] : [];
function unfilteredRGB(bytes, [width, height]) {
  if (bytes[24] !== 8 || bytes[25] !== 2 || bytes[28] !== 0 || !width || !height) return null;
  const data = [];
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    if (length + offset + 12 > bytes.length) return null;
    if (bytes.toString('ascii', offset + 4, offset + 8) === 'IDAT') data.push(bytes.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  const stride = width * 3 + 1;
  const raw = inflateSync(Buffer.concat(data), { maxOutputLength: stride * height });
  return raw.length === stride * height && Array.from({ length: height }, (_, y) => raw[y * stride]).every(x => x === 0) ? raw : null;
}
function exactExpansion(source, target, sourceDims, targetDims) {
  try {
    const [width, height] = sourceDims;
    const src = unfilteredRGB(source, sourceDims), dest = unfilteredRGB(target, targetDims);
    if (!src || !dest) return false;
    const srcStride = width * 3 + 1, dstStride = width * 12 + 1;
    for (let dy = 0; dy < height * 4; dy++) {
      const sy = Math.floor(dy / 4) * srcStride + 1;
      for (let dx = 0; dx < width * 4; dx++) {
        const to = dy * dstStride + dx * 3 + 1, from = sy + Math.floor(dx / 4) * 3;
        if ([0, 1, 2].some(c => dest[to + c] !== src[from + c])) return false;
      }
    }
    return true;
  } catch { return false; }
}
const script = file => /\.m?js$/.test(file);
const image = file => file.endsWith('.png');
const normalize = value => typeof value === 'string' ? value.replace(/^\.?\//, '') : '';
const rendererSignature = /Error creating WebGL context|THREE\.WebGLRenderer|WebGLRenderer: Context Lost|THREE\.WebGLProgram/;

export async function loadBuild(root, check) {
  const directory = join(root, 'dist/p04');
  if (!(await lstat(directory)).isDirectory()) throw new Error('build-directory');
  const declaredBytes = await readFile(join(root, 'dist/p04-build.json'));
  const sourceBytes = await readFile(join(root, 'dist/p04-source.json'));
  const provenance = JSON.parse(sourceBytes);
  const currentSha256 = inputDigest(process.cwd());
  const source = { receiptSha256: sha256(sourceBytes), sha256: /^[0-9a-f]{64}$/.test(provenance?.sha256) ? provenance.sha256 : null, currentSha256 };
  check('build matches current source fingerprint', source.sha256 === currentSha256, source);
  const declared = JSON.parse(declaredBytes);
  if (!Array.isArray(declared)) throw new Error('build-inventory-format');
  const files = await readdir(directory, { withFileTypes: true, recursive: true });
  const assets = new Map();
  for (const entry of files) {
    if (entry.isDirectory()) continue;
    const file = join(entry.parentPath, entry.name).slice(directory.length + 1);
    const type = mime[posix.extname(file)];
    if (!entry.isFile() || !fileName(file) || !type) {
      check('no unsupported build file', false);
      continue;
    }
    const bytes = await readFile(join(directory, file));
    assets.set(file, { bytes, type, record: { file, bytes: bytes.length, sha256: sha256(bytes) } });
  }
  if (!assets.has('index.html')) throw new Error('build-entry');
  const inv = new Map();
  for (const row of declared) {
    const file = normalize(row?.file);
    if (!fileName(file) || inv.has(file) || !assets.has(file) || !Array.isArray(row?.imports) ||
      !Array.isArray(row?.lazy) || typeof row?.three !== 'boolean') {
      check('valid unique build inventory record', false);
      continue;
    }
    const asset = assets.get(file);
    check('inventory matches built bytes', row.sha256 === asset.record.sha256 && row.bytes === asset.record.bytes, file);
    const edges = {};
    for (const key of ['imports', 'lazy']) {
      edges[key] = row[key].map(normalize).filter(edge => fileName(edge) && assets.has(edge));
      check('inventory edge resolves in static build', edges[key].length === row[key].length, { file, kind: key });
    }
    inv.set(file, { ...edges, three: row.three });
  }
  const html = assets.get('index.html').bytes.toString();
  const entrypoints = [...html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)]
    .map(([, href]) => normalize(href)).filter(file => script(file));
  check('local HTML script entrypoints inventoried', entrypoints.length > 0 && entrypoints.every(file => inv.has(file)));
  const reachable = (roots, lazy) => {
    const seen = new Set();
    while (roots.length) {
      const file = roots.pop();
      if (seen.has(file)) continue;
      seen.add(file);
      const row = inv.get(file);
      if (row) roots.push(...row.imports, ...(lazy ? row.lazy : []));
    }
    return seen;
  };
  const eager = reachable([...entrypoints], false), all = reachable([...entrypoints], true);
  let three = 0;
  for (const [file, asset] of assets) {
    const row = inv.get(file);
    const signature = script(file) && rendererSignature.test(asset.bytes.toString());
    asset.record.three = !!row?.three || signature;
    if (row) Object.assign(asset.record, { imports: row.imports, lazy: row.lazy, declaredThree: row.three });
    if (script(file)) check('script inventory and graph closure', !!row && all.has(file) && (!signature || row.three), file);
    if (asset.record.three) {
      check('Three reachable only through lazy edge', all.has(file) && !eager.has(file), file);
      three++;
    }
  }
  check('Three exists in lazy build graph', three > 0);
  const originals = new Set();
  const designHashes = new Set();
  for (const [file, asset] of assets) {
    if (!image(file)) continue;
    const stem = posix.basename(file, '.png');
    const design = sourceArts.find(name => stem === name || stem.startsWith(`${name}-`) || stem.startsWith(`${name}.`));
    const dims = png(asset.bytes);
    if (!design) {
      check('only original P02 designs in PNG pool', false, file);
      continue;
    }
    const original = await readFile(join(root, `apps/workshop/fixtures/art/${design}.png`));
    const dimsOriginal = png(original);
    Object.assign(asset.record, { design, originalSha256: sha256(original), dimensions: dims, originalDimensions: dimsOriginal });
    check('each P02 design has one 4x PNG', sha256(original) === posters[design]?.sha256 && !originals.has(design) && dims.length === 2 && dimsOriginal.length === 2 &&
      dims.every((dim, i) => dim > 0 && dim === 4 * dimsOriginal[i]) && exactExpansion(original, asset.bytes, dimsOriginal, dims), file);
    originals.add(design);
    designHashes.add(asset.record.sha256);
  }
  check('20 distinct 4x PNGs', originals.size === 20 && designHashes.size === 20);
  // All families, all print variants and absent art before opening a browser. Keep
  // ordinal selection independent of the app while checking it against real row tags.
  const controls = makeCatalogue(100).rows;
  check('per-item print selector admits only the correct design and exact source tag', controls.every(({ input, artId }) =>
    sourceArts.every(design => correctPrint(design,input.itemId,input.art?.tag) === (design === artId)) &&
    !correctPrint(artId,input.itemId,'wrong-tag')));
  const leaderHash = sha256(await readFile(join(root, 'apps/interaction-review/leader.mp4')));
  const videos = [...assets.values()].filter(asset => asset.type === 'video/mp4');
  check('exact original P05 leader', videos.length === 1 && videos[0].record.sha256 === leaderHash);
  return { assets, source, declaredSha256: sha256(declaredBytes), files: [...assets.values()].map(x => x.record).sort((a, b) => a.file.localeCompare(b.file)) };
}

// No disk lookups from a request. Only fixed, verified build buffers are served.
export async function serve(assets) {
  const requests = [];
  let origin;
  const sockets = new Set();
  const server = createServer((req, res) => {
    let path, valid = false, itemId;
    try {
      if (/^\/(?!\/)[\w./?=&%-]*$/.test(req.url) && req.headers.host === new URL(origin).host) {
        const url = new URL(req.url, origin);
        path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const design = assets.get(path)?.record;
        if (design?.design) {
          const item = url.searchParams.get('item');
          if (/^movie-\d{5}$/.test(item ?? '') && [...url.searchParams.keys()].length === 2) {
            valid = correctPrint(design.design, item, url.searchParams.get('tag'));
            if (valid) itemId = item;
          }
        } else valid = !url.search || (path === 'index.html' && /^\?size=(100|1000|5000|20000)$/.test(url.search));
      }
    } catch { /* Reject malformed requests without logging their contents. */ }
    const credentialed = !!(req.headers.cookie || req.headers.authorization || req.headers['proxy-authorization']);
    const asset = valid && !credentialed ? assets.get(path) : undefined;
    const readable = req.method === 'GET' || req.method === 'HEAD';
    let status = credentialed ? 403 : !readable ? 405 : asset ? 200 : path === 'favicon.ico' && valid ? 204 : 404;
    let start = 0, end = asset ? asset.bytes.length - 1 : -1;
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
        "img-src 'self' blob: data:", "media-src 'self' blob:", "font-src 'self'", "connect-src 'self'", "worker-src 'none'",
        "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"].join('; ') };
    if (asset && readable) {
      headers['Content-Type'] = asset.type;
      if (asset.type === 'video/mp4') headers['Accept-Ranges'] = 'bytes';
      if (req.headers.range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if (asset.type !== 'video/mp4' || !match || !(match[1] || match[2])) status = 416;
        else {
          if (match[1]) {
            start = Number(match[1]);
            if (match[2]) end = Math.min(end, Number(match[2]));
          } else start = Math.max(0, asset.bytes.length - Number(match[2]));
          status = start <= end && Number.isSafeInteger(start) && Number.isSafeInteger(end) ? 206 : 416;
        }
        headers['Content-Range'] = status === 206 ? `bytes ${start}-${end}/${asset.bytes.length}` : `bytes */${asset.bytes.length}`;
      }
    }
    const body = status === 200 || status === 206 ? asset.bytes.subarray(start, end + 1) : Buffer.alloc(0);
    headers['Content-Length'] = body.length;
    const receipt = { file: asset?.record.file ?? (status === 204 ? 'favicon.ico' : null), method: readable ? req.method : 'other',
      status, bytes: req.method === 'HEAD' ? 0 : body.length, finished: false, credentialed };
    if (itemId) receipt.itemId = itemId;
    if (status === 206) receipt.range = [start, end];
    requests.push(receipt);
    res.once('finish', () => { receipt.finished = true; });
    res.writeHead(status, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  server.on('connection', socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  server.on('upgrade', (_, socket) => socket.destroy());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, requests, async close() {
    const closed = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    for (const socket of sockets) socket.destroy();
    await closed;
    return { listenerClosed: !server.listening && server.address() === null };
  } };
}
