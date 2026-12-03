import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { chromium } from '@playwright/test';
import { storageProbe } from '../p01/audit.mjs';

export const width = 900;
export const height = 640;
export const view = { width: 1440, height: 1000 };
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

export function requireGate(ok, reason) {
  if (!ok) throw new Error(reason);
}

export async function staticWorkshop(root) {
  const files = new Map();
  async function walk(rel = '') {
    for (const entry of await readdir(join(root, rel), { withFileTypes: true })) {
      if (!/^[\w-][\w.-]*$/.test(entry.name)) continue;
      const path = rel + '/' + entry.name;
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile() && mime[extname(path)]) {
        const bytes = await readFile(join(root, path));
        requireGate(bytes.length > 0, `Empty Workshop asset: ${path}`);
        files.set(path, { bytes, mime: mime[extname(path)], sha256: sha256(bytes) });
      }
    }
  }
  await walk();
  const entry = files.has('/index.html') ? '/index.html' : '/p02.html';
  requireGate(files.has(entry), 'Build the static Workshop before browser capture');
  let origin;
  const server = createServer((req, res) => {
    // Do not normalize, proxy, serve symlinks, accept query strings or provide SPA fallbacks.
    const file = req.method === 'GET' && req.headers.host === new URL(origin).host && files.get(req.url);
    res.writeHead(file ? 200 : 404, file ? {
      'Content-Type': file.mime, 'Content-Length': file.bytes.length,
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
    } : { 'Content-Type': 'text/plain', 'Connection': 'close' });
    res.end(file ? file.bytes : 'Not found');
  });
  // The browser uses this same listener as a deny-only proxy for any non-Workshop origin.
  for (const event of ['connect', 'upgrade']) server.on(event, (_req, socket) => socket.destroy());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, entry, files, close: async () => {
    const closed = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    server.closeAllConnections();
    await closed;
  } };
}

function observeContextCreation() {
  const getContext = HTMLCanvasElement.prototype.getContext;
  const contexts = new Map();
  let lost = 0;
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const context = Reflect.apply(getContext, this, args);
    if (context && /^(?:experimental-)?webgl2?$/.test(args[0]) && !contexts.has(context)) {
      contexts.set(context, { canvas: this, type: args[0] });
      this.addEventListener('webglcontextlost', () => lost++);
    }
    return context;
  };
  window.p02Contexts = () => ({
    total: contexts.size, lost,
    previewWebGL2: [...contexts.values()].filter(x => x.type === 'webgl2' && x.canvas.id === 'preview').length,
  });
}

function observeStorageProperties() {
  let auditing = false;
  const audit = window.p01Audit;
  window.p01Audit = async () => {
    auditing = true;
    try { return await audit(); }
    finally { auditing = false; }
  };
  // Catch property-style storage use (localStorage.foo) as well as Storage methods.
  for (const key of ['localStorage', 'sessionStorage', 'cookieStore']) {
    const descriptor = Object.getOwnPropertyDescriptor(window, key);
    if (!descriptor?.get || !descriptor.configurable) continue;
    Object.defineProperty(window, key, { ...descriptor, get() {
      if (!auditing) void window.p01Access(`${key}.access`);
      return descriptor.get.call(this);
    } });
  }
}

export async function launchCapture(server, errors, evidence) {
  const home = await mkdtemp(join(tmpdir(), 'jt-p02-capture-'));
  const executablePath = process.env.P02_CHROMIUM ?? '/usr/bin/chromium';
  let browser;
  async function close() {
    try { await browser?.close(); }
    finally { await rm(home, { recursive: true, force: true }); }
  }
  try {
    browser = await chromium.launch({
      executablePath,
      env: {
        HOME: home, TMPDIR: home, XDG_CONFIG_HOME: join(home, 'config'), XDG_CACHE_HOME: join(home, 'cache'),
        PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8',
      },
      args: [
        '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        '--disable-quic', '--disable-background-networking', '--force-color-profile=srgb',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
        `--proxy-server=${server.origin}`, `--proxy-bypass-list=<-loopback>;${new URL(server.origin).host}`,
      ],
    });
    evidence.chromium = browser.version();
    const context = await browser.newContext({
      viewport: view, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC',
      serviceWorkers: 'block', reducedMotion: 'reduce', acceptDownloads: false,
    });
    const pending = new Set();
    const network = evidence.network = { responses: {}, blockedRequests: 0, blockedSockets: 0, failedStaticRequests: 0 };
    const memoryURL = url => url.protocol === 'data:' || (url.protocol === 'blob:' && [server.origin, 'null'].includes(url.origin));
    const store = evidence.storageCalls = {};
    const reportURL = url => {
      const target = new URL(url);
      return target.origin === server.origin ? target.pathname : `external ${target.protocol} request`;
    };
    await context.exposeFunction('p01Access', key => { store[key] = (store[key] ?? 0) + 1; });
    // Instrument before the entry script runs; the P01 audit itself does not count as app access.
    await context.addInitScript({ content: `(${storageProbe})(); (${observeStorageProperties})(); (${observeContextCreation})();` });
    await context.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      if (memoryURL(url)) return route.continue(); // Embedded assets and montage pixels never use the network.
      if (url.origin === server.origin && !url.search && req.method() === 'GET' && server.files.has(url.pathname))
        return route.continue();
      network.blockedRequests++;
      errors.push(`Blocked unexpected ${req.method()} ${reportURL(req.url())}`);
      return route.abort('blockedbyclient');
    });
    await context.routeWebSocket('**/*', socket => {
      network.blockedSockets++;
      errors.push('Blocked a WebSocket attempt');
      return socket.close();
    });
    context.on('requestfailed', req => {
      const url = new URL(req.url());
      if (url.origin === server.origin && !url.search && req.method() === 'GET' && server.files.has(url.pathname)) {
        network.failedStaticRequests++;
        errors.push(`Static request failed: ${url.pathname} (${req.failure()?.errorText ?? 'unknown cause'})`);
      }
    });
    context.on('response', res => {
      const url = new URL(res.url());
      if (memoryURL(url)) return;
      const file = server.files.get(url.pathname);
      const job = (async () => {
        requireGate(url.origin === server.origin && file, 'Unexpected HTTP response');
        requireGate(res.status() === 200 && !res.fromServiceWorker(), `${url.pathname}: unexpected HTTP status/source`);
        requireGate(res.headers()['content-type'] === file.mime, `${url.pathname}: incorrect MIME type`);
        const body = await res.body();
        requireGate(body.length === file.bytes.length && sha256(body) === file.sha256, `${url.pathname}: HTTP body differs from built asset`);
        const row = network.responses[url.pathname.slice(1)] ??= { count: 0, bytes: body.length, sha256: file.sha256 };
        row.count++;
      })().catch(error => errors.push(error.message)).finally(() => pending.delete(job));
      pending.add(job);
    });
    context.on('page', page => {
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => errors.push(`Page error: ${error.message}`));
      page.on('console', msg => { if (msg.type() === 'error') errors.push(`Console error: ${msg.text()}`); });
      page.on('crash', () => errors.push('Browser page crashed'));
    });
    const page = await context.newPage();
    const montage = await context.newPage(); // Canvas2D only. Never navigate to the Workshop here.
    return { page, montage, close, drain: async () => {
      while (pending.size) await Promise.all([...pending]);
    } };
  } catch (error) {
    await close();
    throw error;
  }
}

export async function storageSnapshot(page) {
  const snapshot = await page.evaluate(() => window.p01Audit());
  snapshot.cookies = (await page.context().cookies()).length;
  requireGate(Object.keys(snapshot.calls).length === 0 && snapshot.authFields.length === 0 &&
    ['local', 'session', 'idb', 'cache', 'sw', 'opfs', 'cookies'].every(k => snapshot[k] === 0),
  `Unexpected storage use or residue: ${JSON.stringify(snapshot)}`);
  return snapshot;
}

export async function inspectJPEG(page, bytes) {
  const { signature, ...metrics } = await page.evaluate(async ({ base64, width, height }) => {
    const image = new Image();
    image.src = 'data:image/jpeg;base64,' + base64;
    await image.decode();
    if (image.width !== width || image.height !== height) throw new Error(`Unexpected JPEG size ${image.width} x ${image.height}`);
    const canvas = document.createElement('canvas');
    canvas.width = 90;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const samples = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const bins = [];
    const light = new Set();
    let chromatic = 0;
    for (let at = 0; at < samples.length; at += 4) {
      const [r, g, b] = samples.subarray(at, at + 3);
      if (Math.max(r, g, b) - Math.min(r, g, b) > 12) chromatic++;
      light.add(Math.round((r * 0.21 + g * 0.72 + b * 0.07) / 8));
      bins.push(r >> 4, g >> 4, b >> 4);
    }
    return { signature: bins, luminanceLevels: light.size, chromaticFraction: chromatic / (samples.length / 4) };
  }, { base64: bytes.toString('base64'), width, height });
  return { sha256: sha256(bytes), pixelSha256: sha256(Buffer.from(signature)), ...metrics };
}

export async function contactSheet(page, family, mode, tiles) {
  const jpeg = await page.evaluate(async ({ family, mode, tiles }) => {
    const cellW = 233, cellH = 188, thumbW = 225, thumbH = 160;
    const canvas = document.createElement('canvas');
    canvas.width = 4 * cellW + 24;
    canvas.height = 5 * cellH + 66;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#111923';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f3f7fa';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(`${family}  /  ${mode}`, 16, 28);
    const images = await Promise.all(tiles.map(async ({ base64 }) => {
      const image = new Image();
      image.src = 'data:image/jpeg;base64,' + base64;
      await image.decode();
      return image;
    }));
    tiles.forEach(({ id, flag }, i) => {
      const x = 16 + (i % 4) * cellW;
      const y = 42 + Math.floor(i / 4) * cellH;
      ctx.drawImage(images[i], x, y, thumbW, thumbH);
      ctx.fillStyle = '#f3f7fa';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(id, x, y + 175);
      if (flag) {
        ctx.fillStyle = '#ffda82';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(flag, x + thumbW, y + 175, thumbW - ctx.measureText(id).width - 8);
        ctx.textAlign = 'left';
      }
    });
    ctx.fillStyle = '#bfcbd4';
    ctx.font = '11px sans-serif';
    ctx.fillText('S / C number: repeated image sample. See browser.json for the group and exact JPEG comparison.', 16, canvas.height - 12);
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  }, { family, mode, tiles });
  return Buffer.from(jpeg, 'base64');
}
