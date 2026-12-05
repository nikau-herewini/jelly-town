import { chromium } from '@playwright/test';
import { mkdtemp, mkdir, rm, lstat, writeFile } from 'node:fs/promises';
import { tmpdir, platform, release, arch, totalmem } from 'node:os';
import { join } from 'node:path';
import { sha256 } from './driver-static.mjs';

export const viewport = { width: 1280, height: 720 };
export const routeTimeout = 12 * 60_000;
export const stepTimeout = 45_000;
export const software = /swiftshader|llvmpipe|softpipe|lavapipe|software|warp|microsoft basic render|unknown/i;
const microsoftSoftwareDevice = /0x0*8c\b/i;
const privatePath = /(?:[a-z][a-z0-9+.-]*:\/\/|[\\]|\/(?:home|Users|workspace|root|tmp|var|etc|data|app)\/|(?:\.\.\/)|[\w.-]+@[\w.-]+\.[a-z]{2,}|\b(?:token|apikey|password|authorization|cookie)\s*[:=])/i;
export const safeText = value => typeof value === 'string' && value.length <= 320 &&
  /^[\p{L}\p{N}_ ., :/()<>+'#&=;%!?-]+$/u.test(value) && !privatePath.test(value) && !/^\s*[~/]/.test(value) ? value : '[redacted]';

// Keep all numeric/structured app receipts, but never emit raw stack traces,
// paths, URLs, headers or unexpected text from a browser error.
export function safeReceipt(value, key = '', depth = 0) {
  if (depth > 20) return '[depth limit]';
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    if (/^\["p04-studio","movie-\d{5}"\]$/.test(value)) return value;
    return /^(errors?|message|stack)$/i.test(key) && !/^(?:(?:boot|browse|loading-street|street|running|ran|presenting|complete): |W[1-4]: |P04 |[a-z][a-z\d-]{0,60}$)/.test(value)
      ? '[redacted diagnostic]' : safeText(value);
  }
  if (Array.isArray(value)) return value.map(item => safeReceipt(item, key, depth + 1));
  if (typeof value !== 'object' || value === undefined) return null;
  return Object.fromEntries(Object.entries(value).filter(([name]) => /^[\w .,:+-]{1,120}$/.test(name) &&
    !/^(env|origin|url|href|sourceUrl|stack|cookie|authorization|token|apiKey|password|headers|path)$/i.test(name))
    .map(([name, item]) => [name, safeReceipt(item, name, depth + 1)]));
}

export async function launch({ headed }) {
  const home = await mkdtemp(join(tmpdir(), 'p04-browser-'));
  const env = { HOME: home, PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', TMPDIR: home,
    XDG_CONFIG_HOME: join(home, 'config'), XDG_CACHE_HOME: join(home, 'cache'), XDG_DATA_HOME: join(home, 'data'),
    XDG_RUNTIME_DIR: join(home, 'runtime') };
  if (headed) {
    // Hardware must use a new browser profile, not the desktop user's profile.
    // Inherit only the display connection for an explicitly selected trial.
    for (const name of ['DISPLAY', 'XAUTHORITY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR']) {
      if (process.env[name]) env[name] = process.env[name];
    }
  }
  let browser;
  try {
    await Promise.all(Object.values(env).filter(value => value.startsWith(`${home}/`)).map(path => mkdir(path, { mode: 0o700 })));
    browser = await chromium.launch({ executablePath: process.env.P04_CHROMIUM ?? '/usr/bin/chromium', env,
      headless: !headed, args: ['--no-proxy-server', '--disable-background-networking', '--mute-audio',
        '--window-size=1280,800', '--force-device-scale-factor=1', ...(headed ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])] });
    return { browser, build: { version: safeText(browser.version()), platform: platform(), release: safeText(release()), arch: arch(),
      hostRamMiB: Math.round(totalmem() / 1048576), headed, privateHome: true }, async close() {
      try { await browser.close(); } finally { await rm(home, { recursive: true, force: true }); }
      return { browserClosed: !browser.isConnected(), privateHomeRemoved: await lstat(home).then(() => false, error => error.code === 'ENOENT') };
    } };
  } catch (error) {
    await rm(home, { recursive: true, force: true });
    throw error;
  }
}

function instruments({ size, files }) {
  const stats = { glRequests: 0, glContexts: 0, glLosses: 0, calls: 0, triangles: 0, uploads: 0, bitmapsStarted: 0,
    bitmapsDone: 0, bitmapsFailed: 0, bitmapsClosed: 0, bitmapsOpen: 0, bitmapsPeak: 0, jobsPeak: 0, frames: 0,
    maxRows: 0, errors: 0, rejections: 0, cspViolations: 0, offscreenAttempts: 0 };
  const marks = {};
  const actions = { search: 0, titleSearch: 0, panel: 0, interiorPanel: 0, back: 0, street: 0, route: 0, presentation: 0 };
  let gl, camera, canvas, program, batchProgram, visibilityArmed = false;
  const allowedFiles = new Set(files);
  const visibility = [], stationEvents = [], presentation = { samples: [] };
  const contexts = new WeakSet(), bitmaps = new WeakSet();
  const selected = `movie-${String(size).padStart(5, '0')}`;
  const test = name => document.querySelector(`[data-testid="${name}"]`);
  const rows = () => test('movies')?.querySelectorAll('button[data-item-id]');
  const selectedRow = () => [...(rows() ?? [])].find(row => row.dataset.itemId === selected);
  const shown = node => !!node?.getClientRects().length && getComputedStyle(node).visibility === 'visible';
  const observeRows = () => { stats.maxRows = Math.max(stats.maxRows, rows()?.length ?? 0); };
  function paint(name, condition, start = 0) {
    const attempt = () => {
      if (!condition()) return;
      observer.disconnect();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (condition()) marks[name] = performance.now() - start;
        else observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      }));
    };
    const observer = new MutationObserver(attempt);
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    queueMicrotask(attempt);
  }
  new MutationObserver(observeRows).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-item-id'] });
  paint('browse', () => shown(test('search')) && !test('search').disabled && shown(test('street-open')) &&
    !test('street-open').disabled && [...(rows() ?? [])].some(shown));
  document.addEventListener('input', event => {
    if (event.isTrusted && event.target === test('search') && event.target.value) {
      const key = event.target.value === selected ? 'search' : 'titleSearch';
      actions[key]++;
      paint(key, () => shown(selectedRow()), performance.now());
    }
  }, true);
  document.addEventListener('click', event => {
    if (!event.isTrusted) return;
    const node = event.target.closest?.('[data-testid], button[data-item-id]');
    if (node?.dataset.itemId === selected || node?.dataset.itemId === 'movie-00013') {
      const key = node.dataset.itemId === selected ? 'panel' : 'interiorPanel';
      actions[key]++;
      paint(key, () => shown(test('details')) && shown(test('back')) && document.getElementById('card-id')?.textContent === node.dataset.itemId, performance.now());
    }
    if (node === test('back')) actions.back++;
    if (node === test('street-open')) {
      actions.street++;
      marks.streetClickAt = performance.now();
      paint('street', () => document.documentElement.dataset.stage === 'street' && stats.calls > 0, marks.streetClickAt);
    }
    if (node === test('run-route')) actions.route++;
    if (node === test('presentation')) {
      actions.presentation++;
      armVideo();
    }
  }, true);
  const anomalies = () => {
    if (visibilityArmed && (!document.hasFocus() || document.visibilityState !== 'visible'))
      visibility.push({ visible: document.visibilityState === 'visible', focused: document.hasFocus() });
  };
  window.addEventListener('blur', anomalies);
  document.addEventListener('visibilitychange', anomalies);
  window.addEventListener('error', event => { if (event instanceof ErrorEvent) stats.errors++; });
  window.addEventListener('unhandledrejection', () => { stats.rejections++; });
  window.addEventListener('securitypolicyviolation', () => { stats.cspViolations++; });
  window.addEventListener('p04-station', event => {
    const { name, repeat, size: stationSize, eye, feet, cell, key, address, yaw, pitch } = event.detail ?? {};
    // A Lambert program can optimize viewMatrix out. The drawn instanced batches
    // have no mesh transform except the shared 0.01 metre/cm parent scale.
    // Read the retained uniform of the actual instanced draw, not an app pose.
    camera = null;
    if (gl && batchProgram && !gl.isContextLost() && gl.isProgram(batchProgram)) {
      const location = gl.getUniformLocation(batchProgram, 'modelViewMatrix');
      const m = location && gl.getUniform(batchProgram, location);
      const scale = 0.01;
      if (m?.length === 16 && [0, 4, 8].every(i => Math.abs(Math.hypot(m[i], m[i + 1], m[i + 2]) - scale) < 1e-6))
        camera = { via: 'instanced modelViewMatrix', position: [0, 4, 8].map(i => -(m[i] * m[12] + m[i + 1] * m[13] + m[i + 2] * m[14]) / scale),
          facing: [-m[2] / scale, -m[6] / scale, -m[10] / scale] };
    }
    stationEvents.push({ name, repeat, size: stationSize, camera, calls: stats.calls, eye, feet, cell, key, address, yaw, pitch });
  });
  function intercept(proto, name, observe) {
    const method = proto?.[name];
    if (typeof method !== 'function') return;
    proto[name] = function (...args) {
      const result = Reflect.apply(method, this, args);
      observe(this, result, args);
      return result;
    };
  }
  intercept(window.OffscreenCanvas?.prototype, 'getContext', (_, __, [type]) => {
    if (/webgl/.test(type)) stats.offscreenAttempts++;
  });
  intercept(HTMLCanvasElement.prototype, 'getContext', (element, result, [type]) => {
    if (!/^(?:experimental-)?webgl2?$/.test(type)) return;
    stats.glRequests++;
    if (result && !contexts.has(result)) {
      contexts.add(result);
      stats.glContexts++;
      canvas = element;
      gl = result;
      element.addEventListener('webglcontextlost', () => stats.glLosses++);
    }
  });
  for (const proto of [window.WebGL2RenderingContext?.prototype, window.WebGLRenderingContext?.prototype]) {
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      intercept(proto, name, (context, _, [mode, p1, p2, p3, p4]) => {
        if (!contexts.has(context)) return;
        stats.calls++;
        if (name.includes('Instanced') && context === gl) batchProgram = program;
        const count = name.includes('Arrays') ? p2 : p1;
        const instances = name.includes('Instanced') ? (name.includes('Arrays') ? p3 : p4) : 1;
        if (mode === 4) stats.triangles += Math.floor(count / 3) * instances;
        if (mode === 5 || mode === 6) stats.triangles += Math.max(count - 2, 0) * instances;
      });
    }
    for (const name of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'compressedTexImage2D', 'compressedTexSubImage2D']) {
      intercept(proto, name, context => { if (contexts.has(context)) stats.uploads++; });
    }
    intercept(proto, 'useProgram', (context, _, [value]) => { if (context === gl) program = value; });
  }
  const create = window.createImageBitmap;
  if (typeof create === 'function') window.createImageBitmap = async function (...args) {
    stats.bitmapsStarted++;
    stats.jobsPeak = Math.max(stats.jobsPeak, stats.bitmapsStarted - stats.bitmapsDone - stats.bitmapsFailed);
    try {
      const bitmap = await Reflect.apply(create, this, args);
      bitmaps.add(bitmap);
      stats.bitmapsDone++;
      stats.bitmapsOpen++;
      stats.bitmapsPeak = Math.max(stats.bitmapsPeak, stats.bitmapsOpen);
      return bitmap;
    } catch (error) {
      stats.bitmapsFailed++;
      throw error;
    }
  };
  intercept(window.ImageBitmap?.prototype, 'close', bitmap => {
    if (bitmaps.delete(bitmap)) {
      stats.bitmapsOpen--;
      stats.bitmapsClosed++;
    }
  });
  // Count app RAF callbacks independently. Probe paint marks use the native RAF.
  const nativeRaf = window.requestAnimationFrame.bind(window);
  function requestAnimationFrame(callback) { return nativeRaf(callback); }
  window.requestAnimationFrame = callback => nativeRaf(time => { stats.frames++; callback(time); });
  function armVideo() {
    let video;
    let rvfc = 0;
    let fullscreenEntered = false;
    function sample() {
      const candidate = document.querySelector('video');
      if (!video && candidate) {
        video = candidate;
        const frame = () => { rvfc++; if (video.isConnected && document.documentElement.dataset.stage === 'presenting') video.requestVideoFrameCallback(frame); };
        video.requestVideoFrameCallback?.(frame);
      }
      const fullscreen = !!video && !!document.fullscreenElement && document.fullscreenElement.contains(video);
      const url = video?.currentSrc ? new URL(video.currentSrc) : null;
      if (fullscreen) fullscreenEntered = true;
      if (presentation.samples.length < 200 && (fullscreen || fullscreenEntered || candidate)) {
        presentation.samples.push({ at: performance.now(), fullscreen, sameVideo: !!video && video === candidate,
          time: video?.currentTime ?? null, decodedFrames: video?.getVideoPlaybackQuality().totalVideoFrames ?? null, rvfc,
          file: url?.origin === location.origin && allowedFiles.has(url.pathname.slice(1)) ? url.pathname.slice(1) : null,
          paused: video?.paused ?? null, readyState: video?.readyState ?? null, dimensions: video ? [video.videoWidth, video.videoHeight] : null,
          calls: stats.calls, frames: stats.frames, uploads: stats.uploads, focused: document.hasFocus(), visible: document.visibilityState === 'visible' });
      }
      if (fullscreenEntered && !fullscreen || presentation.samples.length >= 200 || document.documentElement.dataset.stage === 'error') clearInterval(timer);
    }
    const timer = setInterval(sample, 75);
    document.addEventListener('fullscreenchange', sample, true);
    sample();
  }
  window.__p04Witness = { stats, actions, marks, visibility, stationEvents, presentation,
    armVisibility() { visibilityArmed = true; anomalies(); },
    snapshot() {
      observeRows();
      const debug = gl && !gl.isContextLost() && gl.getExtension('WEBGL_debug_renderer_info');
      const observedGL = gl && !gl.isContextLost() ? { webgl2: gl instanceof WebGL2RenderingContext,
        version: gl.getParameter(gl.VERSION), vendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : null,
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null, drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        canvas: [canvas.width, canvas.height], cssSize: [canvas.getBoundingClientRect().width, canvas.getBoundingClientRect().height], attached: canvas.isConnected } : null;
      return { ...stats, inFlightBitmaps: stats.bitmapsStarted - stats.bitmapsDone - stats.bitmapsFailed, camera, gl: observedGL,
        viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, focused: document.hasFocus(), visible: document.visibilityState === 'visible',
        fullscreen: !!document.fullscreenElement, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        rows: rows()?.length ?? 0, actions, marks, visibility, stationEvents, presentation };
    } };
}

export async function cold(browser, origin, size, files) {
  const allowed = new Set([...files, 'favicon.ico']);
  const context = await browser.newContext({ viewport, screen: viewport, deviceScaleFactor: 1, reducedMotion: 'no-preference',
    serviceWorkers: 'block', acceptDownloads: false, locale: 'en-US' });
  try {
    const transport = { outside: 0, sockets: 0, unexpectedPages: 0, requestFailed: 0, unauthorizedResponses: 0, responses: [] };
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      transport.outside++;
      return route.abort('blockedbyclient');
    });
    await context.routeWebSocket(/.*/, route => { transport.sockets++; route.close(); });
    await context.addInitScript(instruments, { size, files });
    const page = await context.newPage();
    context.on('page', extra => { if (extra !== page) { transport.unexpectedPages++; extra.close().catch(() => {}); } });
    page.setDefaultTimeout(stepTimeout);
    transport.mediaCancellation = 0;
    page.on('requestfailed', request => {
      if (request.resourceType() === 'media' && request.failure()?.errorText === 'net::ERR_ABORTED') transport.mediaCancellation++;
      else transport.requestFailed++;
    });
    page.on('response', response => {
      const url = new URL(response.url());
      if (url.origin !== origin) { transport.unauthorizedResponses++; return; }
      const type = response.request().resourceType();
      const count = Number(response.headers()['content-length']);
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      transport.responses.push({ file: allowed.has(file) ? file : null, type,
        status: response.status(), bytes: Number.isFinite(count) ? count : null, noStore: response.headers()['cache-control'] === 'no-store',
        serviceWorker: response.fromServiceWorker() });
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    // CDP includes repeated data: images (e.g. Chromium's native media controls).
    // Distinguish embedded image bytes from cold or cached app/network assets.
    const classes = new Map();
    cdp.on('Network.requestWillBeSent', ({ requestId, request, type }) => {
      classes.set(requestId, type === 'Image' && /^data:image\/(svg\+xml|png|webp)[;,]/i.test(request.url) ? 'embeddedImage' : 'networkOrUnknown');
    });
    transport.cacheHits = 0;
    transport.embeddedImageCacheHits = 0;
    cdp.on('Network.requestServedFromCache', ({ requestId }) => {
      if (classes.get(requestId) === 'embeddedImage') transport.embeddedImageCacheHits++;
      else transport.cacheHits++;
    });
    await cdp.send('Performance.enable');
    return { context, page, cdp, transport, files: [...allowed] };
  } catch (error) {
    await context.close();
    throw error;
  }
}

export async function snapshot(run) {
  const [sample, { metrics }] = await Promise.all([
    run.page.evaluate(files => ({ app: window.p04Report ?? null, independent: window.__p04Witness.snapshot(),
      resources: performance.getEntriesByType('resource').map(resource => {
        const url = new URL(resource.name);
        return { file: url.origin === location.origin && files.includes(url.pathname.slice(1)) ? url.pathname.slice(1) : null, type: resource.initiatorType,
          decodedBytes: resource.decodedBodySize, transferredBytes: resource.transferSize, worker: resource.workerStart > 0 };
      }) }), run.files), run.cdp.send('Performance.getMetrics')]);
  return safeReceipt({ ...sample, cdp: Object.fromEntries(metrics.filter(({ name }) => ['JSHeapUsedSize', 'JSHeapTotalSize', 'Documents', 'Nodes',
    'LayoutCount', 'Frames', 'TaskDuration', 'ScriptDuration', 'LayoutDuration', 'ProcessTime'].includes(name)).map(({ name, value }) => [name, value])) });
}

export async function residual(run) {
  return { ...await run.page.evaluate(async () => ({ local: localStorage.length, session: sessionStorage.length,
    db: (await indexedDB.databases()).length, cache: (await caches.keys()).length, cookie: Number(!!document.cookie),
    workers: (await navigator.serviceWorker.getRegistrations()).length, controllingWorker: Number(!!navigator.serviceWorker.controller) })),
  browserCookies: (await run.context.cookies()).length };
}

export function qualifyGL(independent, headed, metadata) {
  const gl = independent.gl;
  const dimensions = independent.viewport.join(',') === '1280,720' && independent.dpr === 1 &&
    sameDrawSize(gl?.drawingBuffer) && sameDrawSize(gl?.canvas) && sameDrawSize(gl?.cssSize) && !independent.reduced;
  const usingSoftware = !!gl?.renderer && (software.test(gl.renderer) || microsoftSoftwareDevice.test(gl.renderer));
  const genuine = !!gl?.renderer && gl.renderer !== '[redacted]' && !!gl.vendor && gl.vendor !== '[redacted]' &&
    !usingSoftware && /\b(?:Intel|AMD|Radeon|Apple|Qualcomm|Adreno|Mali|ARM)\b/i.test(gl.renderer);
  return { dimensions, mode: headed ? 'headed' : 'headless', webgl2: !!gl?.webgl2, usingSoftware,
    foreground: independent.visible && independent.focused && !independent.visibility.length,
    candidate: !!(headed && metadata && genuine && gl?.webgl2 && dimensions && gl.attached &&
      independent.visible && independent.focused && !independent.visibility.length), verdict: 'BLOCKED' };
}
const sameDrawSize = value => value?.join(',') === '1280,720';

export async function capture(page, path, file) {
  const bytes = await page.screenshot({ type: 'jpeg', quality: 88, animations: 'allow', scale: 'css', timeout: stepTimeout });
  if (bytes.readUInt16BE(0) !== 0xffd8) throw new Error('not-a-jpeg');
  let size;
  for (let offset = 2; offset + 8 < bytes.length && bytes[offset] === 0xff; ) {
    const marker = bytes[offset + 1];
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      size = [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
      break;
    }
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  if (!sameDrawSize(size)) throw new Error('jpeg-size');
  await writeFile(path, bytes, { mode: 0o600, flag: 'wx' });
  return { file, size, bytes: bytes.length, sha256: sha256(bytes) };
}
