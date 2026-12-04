import { chromium } from '@playwright/test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { networkProbe, storageProbe } from '../p01/audit.mjs';
import { origin, names } from '../p01/lab-guard.mjs';
import { check, round } from './live-guard.mjs';

export const tid = (page, id) => page.getByTestId(id);
export async function wait(predicate, message, timeout = 10_000) {
  const until = Date.now() + timeout;
  do { if (await predicate()) return; await sleep(50); } while (Date.now() < until);
  check(false, message);
}
export async function launch() {
  const home = mkdtempSync(join(tmpdir(), 'jt-p05-browse-'));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.P01_CHROMIUM ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--disable-background-networking'],
      env: { HOME: home, PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', XDG_CONFIG_HOME: home + '/config', XDG_CACHE_HOME: home + '/cache' },
    });
    return { browser, close: async () => { try { await browser.close(); } finally { rmSync(home, { recursive: true, force: true }); } } };
  } catch (error) { rmSync(home, { recursive: true, force: true }); throw error; }
}

function instrument({ graphics, world }) {
  const counts = { attempts: 0, failed: 0, created: 0, callbacks: 0, draws: 0, uploads: 0, loss: 0,
    fullscreenEnter: 0, fullscreenExit: 0, lockEntries: 0, keys: 0, pointers: 0 };
  let gl, backend = 'unobserved', retained;
  const isWorld = canvas => canvas?.getAttribute('data-testid') === 'street';
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...options) {
    const target = type === 'webgl2' && isWorld(this);
    if (target) counts.attempts++;
    if ((graphics === 'unavailable' && /^(?:experimental-)?webgl2?$/.test(type)) || (graphics === 'create-failure' && target)) {
      if (target) counts.failed++;
      return null;
    }
    const result = Reflect.apply(getContext, this, [type, ...options]);
    if (target && result && result !== gl) {
      gl = result;
      counts.created++;
      this.addEventListener('webglcontextlost', e => { if (e.isTrusted && result.isContextLost()) counts.loss++; }, {capture: true});
      const info = result.getExtension('WEBGL_debug_renderer_info');
      const renderer = info ? result.getParameter(info.UNMASKED_RENDERER_WEBGL) : result.getParameter(result.RENDERER);
      backend = /swiftshader/i.test(renderer) ? 'SwiftShader' : /llvmpipe/i.test(renderer) ? 'llvmpipe' : 'other';
    } else if (target && !result) counts.failed++;
    return result;
  };
  const originalRAF = window.requestAnimationFrame;
  window.requestAnimationFrame = function(callback) {
    // Only count callbacks scheduled by a chunk that contains Three or imports it.
    // Browser stacks and source URLs never leave the page.
    const stack = new Error().stack ?? '';
    if (!world.some(path => stack.includes(location.origin + '/web/' + path + ':'))) return originalRAF.call(this, callback);
    return originalRAF.call(this, t => { counts.callbacks++; callback(t); });
  };
  for (const [field, methods] of Object.entries({
    draws: ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'],
    uploads: ['bufferData', 'bufferSubData', 'texImage2D', 'texImage3D', 'texSubImage2D', 'texSubImage3D', 'texStorage2D', 'texStorage3D', 'compressedTexImage2D', 'compressedTexSubImage2D', 'compressedTexImage3D', 'compressedTexSubImage3D'],
  })) for (const name of methods) {
    const orig = WebGL2RenderingContext.prototype[name];
    if (typeof orig === 'function') WebGL2RenderingContext.prototype[name] = function(...args) {
      if (isWorld(this.canvas)) counts[field]++;
      return Reflect.apply(orig, this, args);
    };
  }
  addEventListener('keydown', e => { if (e.isTrusted) counts.keys++; }, true);
  addEventListener('pointerdown', e => { if (e.isTrusted) counts.pointers++; }, true);
  document.addEventListener('fullscreenchange', e => {
    if (!e.isTrusted) return;
    if (document.fullscreenElement?.contains(document.querySelector('video'))) counts.fullscreenEnter++;
    else if (!document.fullscreenElement) counts.fullscreenExit++;
  });
  document.addEventListener('pointerlockchange', e => { if (e.isTrusted && isWorld(document.pointerLockElement)) counts.lockEntries++; });
  window.p05Observation = {
    counters: () => ({ ...counts, backend, contextHealthy: !!gl && !gl.isContextLost() }),
    lose: () => {
      if (!gl || gl.isContextLost()) return false;
      const ext = gl.getExtension('WEBGL_lose_context');
      if (!ext) return false;
      ext.loseContext();
      return true;
    },
    video: (remember = false) => {
      const v = document.querySelector('video');
      if (!v) return null;
      if (remember) retained = { v, source: v.currentSrc, emptied: 0 };
      if (remember) v.addEventListener('emptied', () => { if (retained?.v === v) retained.emptied++; }, { once: true });
      return { playing: !v.paused && !v.ended, error: !!v.error, seeking: v.seeking, rate: v.playbackRate, time: v.currentTime,
        frames: v.getVideoPlaybackQuality().totalVideoFrames, fullscreen: !!document.fullscreenElement?.contains(v),
        sameElement: v === retained?.v, sameSource: !!v.currentSrc && v.currentSrc === retained?.source, emptied: retained?.emptied ?? 0 };
    },
  };
}

const webPath = u => u.pathname.startsWith('/web/') ? u.pathname.slice(5) : null;
const storageReads = new Set(['local.getItem.auth', 'local.getItem.other', 'session.getItem.auth', 'session.getItem.other',
  'idb.databases', 'cache.match', 'cache.keys', 'cache.has', 'sw.getRegistrations', 'cookie.read']);
const storageMutations = new Set(['idb.open', 'idb.deleteDatabase', 'cache.open', 'cache.delete', 'sw.register', 'opfs.getDirectory', 'cookie.write',
  ...['local', 'session'].flatMap(store => ['setItem', 'removeItem', 'clear'].flatMap(op => ['auth', 'other'].map(keyClass => `${store}.${op}.${keyClass}`))),
]);
export async function app(browser, lab, graphics, options = {}) {
  const privacy = { external: 0, blockedWrites: 0, credentialDiagnostics: 0 };
  lab.checkListener();
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'en-US',
    reducedMotion: options.reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block', acceptDownloads: false });
  try {
    // Keep all app traffic same-origin. Deny unplanned writes before they reach Jellyfin.
    await c.route('**/*', async r => {
      const req = r.request(), u = new URL(req.url()), p = u.pathname, m = req.method();
      if (u.origin !== origin) { privacy.external++; return r.abort(); }
      const allowed = ['GET', 'HEAD', 'OPTIONS'].includes(m) ||
        m === 'POST' && (/^\/(?:Users\/AuthenticateByName|Sessions\/Logout|Sessions\/Playing(?:\/Progress|\/Stopped)?)$/i.test(p) || /^\/Items\/[a-f0-9]{32}\/PlaybackInfo$/i.test(p)) ||
        m === 'DELETE' && p.toLowerCase() === '/videos/activeencodings';
      if (!allowed) { privacy.blockedWrites++; return r.abort(); }
      if (!['GET', 'HEAD', 'OPTIONS'].includes(m)) {
        try { lab.checkListener(); } catch { privacy.blockedWrites++; return r.abort(); }
      }
      if (options.route && await options.route(r, u)) return;
      return r.continue();
    });
    await c.addInitScript(instrument, { graphics, world: [...lab.entries].filter(([, e]) => e.world).map(([f]) => f) });
    // Keep counts across reloads. Only fixed operation categories may be recorded.
    const storage = { reads: {}, mutationsOrOpens: {}, unclassified: 0 };
    await c.exposeBinding('p01Access', (_source, kind) => {
      const bucket = storageReads.has(kind) ? storage.reads : storageMutations.has(kind) ? storage.mutationsOrOpens : null;
      if (bucket) bucket[kind] = (bucket[kind] ?? 0) + 1;
      else if (kind !== 'p05-audit-barrier') storage.unclassified++;
    });
    await c.addInitScript(storageProbe);
    const p = await c.newPage();
    p.setDefaultTimeout(10_000);
    const log = networkProbe(p, origin);
    const scripts = new Set(), responses = new Map(), media = [], infoRequests = [], reportRequests = [];
    let unknownScripts = 0;
    p.on('request', req => {
      const u = new URL(req.url()), pth = u.pathname, file = webPath(u);
      if (u.origin !== origin) return;
      if (lab.entries.has(file)) scripts.add(file);
      else if (req.resourceType() === 'script') unknownScripts++;
      if (/^\/Items\/[^/]+\/PlaybackInfo$/i.test(pth)) infoRequests.push(req);
      if (/^\/Sessions\/Playing(?:\/Progress|\/Stopped)?$/i.test(pth)) reportRequests.push(req);
    });
    p.on('response', r => {
      const u = new URL(r.url()), file = webPath(u), pth = u.pathname;
      if (u.origin !== origin) return;
      if (lab.entries.has(file)) responses.set(file, r.status());
      else if (r.request().resourceType() !== 'script' && /(?:java|ecma)script/i.test(r.headers()['content-type'] ?? '')) unknownScripts++;
      const match = /^\/Videos\/([^/]+)\/(.+)$/i.exec(pth);
      if (!match) return;
      const [, item, route] = match;
      const kind = /^stream(?:\.mp4)?$/i.test(route) ? 'direct' : /\.m3u8$/i.test(route) ? 'playlist' : /\.(?:ts|m4s|mp4)$/i.test(route) ? 'segment' : null;
      if (!kind) return;
      const q = new Map([...u.searchParams].map(([k, v]) => [k.toLowerCase(), v]));
      media.push({ kind, item, path: pth, source: q.get('mediasourceid'), session: q.get('playsessionid'),
        auth: !!r.request().headers().authorization, nativeKey: ['apikey', 'api_key', 'access_token'].some(k => q.has(k)), status: r.status() });
    });
    await p.goto(origin + '/web/p05.html');
    const h = { p, c, log, privacy, media, infoRequests, reportRequests, scripts, responses, lab, audit: async () => {
      await log.drain();
      privacy.credentialDiagnostics = log.problem.filter(s => s === 'credential-bearing diagnostic').length;
      const stores = await p.evaluate(async () => {
        const observed = await window.p01Audit();
        await window.p01Access('p05-audit-barrier');
        return { local: observed.local, session: observed.session, idb: observed.idb,
          cache: observed.cache, sw: observed.sw, opfs: observed.opfs };
      });
      const persistentKeys = stores.local + stores.session + (await c.cookies()).length;
      const clear = persistentKeys === 0 && ['idb', 'cache', 'sw', 'opfs'].every(k => stores[k] === 0);
      const requestInventory = {
        inventoriedScripts: scripts.size, threeScripts: [...scripts].filter(f => lab.entries.get(f).three).length,
        successfulThreeScripts: [...scripts].filter(f => lab.entries.get(f).three && responses.get(f) === 200).length,
        unknownScripts,
      };
      return { ...privacy, ...requestInventory, persistentKeys, storesClear: clear,
        storageAccess: { reads: { ...storage.reads }, mutationsOrOpens: { ...storage.mutationsOrOpens }, unclassified: storage.unclassified },
        otherDiagnostics: log.problem.length - privacy.credentialDiagnostics };
    } };
    return h;
  } catch (e) { await c.close().catch(() => {}); throw e; }
}

export async function login(h, enter) {
  const { p, lab } = h;
  const response = p.waitForResponse(r => new URL(r.url()).origin === origin && new URL(r.url()).pathname.toLowerCase() === '/users/authenticatebyname');
  void response.catch(() => {});
  await enter(names.b, lab.state.passwords.b);
  const r = await response;
  check(r.ok(), 'restricted stock principal sign-in failed');
  const auth = await r.json();
  check(auth.ServerId === lab.state.serverId && auth.User?.Name === names.b && auth.User?.Policy?.IsAdministrator === false &&
    auth.User.Policy.EnableAllFolders === false && auth.User.Policy.EnabledFolders?.length === 1, 'not the restricted synthetic Reader B');
  await tid(p, 'search').waitFor();
}
export async function matchDirectory(h, ids) {
  const { p, log } = h;
  const expected = new Set(ids.values());
  await wait(async () => {
    await log.drain();
    return [...expected].every(id => log.pages.some(batch => batch.items.some(i => i.id === id)));
  }, 'catalogue did not return all stock IDs');
  await wait(() => p.locator('[data-testid^="row-"]').count().then(n => n === expected.size), 'directory did not expose the stock row count');
  const actual = await p.locator('[data-testid^="row-"]').evaluateAll(els => els.map(e => e.getAttribute('data-testid').slice(4)));
  check(new Set(actual).size === actual.length && actual.every(id => expected.has(id)) && log.pages.every(b => b.items.every(i => ids.get(i.title) === i.id)) &&
    log.art.every(id => expected.has(id)), 'directory, API or artwork IDs differed from stock');
  return actual;
}
export const counters = p => p.evaluate(() => window.p05Observation.counters());
export const video = (p, remember = false) => p.evaluate(save => window.p05Observation.video(save), remember);
export async function advance(p, seconds, timeout = 30_000) {
  await wait(async () => { const s = await video(p); return s && s.playing && !s.seeking && s.frames > 0 && s.time > 0 && s.rate === 1; }, 'no real decoded video', timeout);
  const a = await video(p);
  await wait(async () => { const b = await video(p); return b && b.playing && !b.seeking && b.time >= a.time + seconds && b.frames > a.frames && b.rate === 1; }, 'video frames and playback time did not advance', timeout);
  const b = await video(p);
  return { seconds: round(b.time - a.time), frames: b.frames - a.frames };
}
