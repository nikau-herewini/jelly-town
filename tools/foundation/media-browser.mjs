import { chromium, firefox } from '@playwright/test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { origin, names, verifyIdentity } from '../p01/lab-guard.mjs';
import { networkProbe, storageProbe } from '../p01/audit.mjs';
import { stock } from '../p01/stock.mjs';
import { tid, wait } from '../p05/live-browser.mjs';
import { check } from '../p05/live-guard.mjs';
import { looksLikeRenderer } from './media-build.mjs';

const entry = '/web/index.html', authPath = '/users/authenticatebyname';
const read = new Set(['GET', 'HEAD', 'OPTIONS']);
const reportPath = /^\/sessions\/playing(?:\/progress|\/stopped)?$/i;
const infoPath = /^\/items\/([a-f0-9]{32})\/playbackinfo$/i;
const imagePath = /^\/items\/([a-f0-9]{32})\/images\/primary(?:\/\d+)?$/i;
const videoPath = /^\/videos\/([a-f0-9-]{32,36})\/(.+)$/i;
const subtitlePath = /^([a-f0-9-]{32,36})\/subtitles\/(\d+)\/(?:0\/)?stream\.(?:vtt|srt)$/i;
const credentialQuery = /^(?:api_?key|access_?token)$/i;
const compact = id => typeof id === 'string' ? id.replaceAll('-', '').toLowerCase() : '';
const contextOptions = { viewport: { width: 1280, height: 800 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: false };

export async function launch(engine = 'chromium', qualifiedLab) {
  const home = mkdtempSync(join(tmpdir(), 'jt-foundation-browser-'));
  try {
    const env = { HOME: home, PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', XDG_CONFIG_HOME: home + '/config', XDG_CACHE_HOME: home + '/cache' };
    const browser = engine === 'firefox' ? await firefox.launch({
      // The disposable host need not have a system H.264 decoder. Use the lab's
      // already pinned FFmpeg libraries for the independent stock Firefox process only.
      env: { ...env, LD_LIBRARY_PATH: [join(qualifiedLab.dir, 'sysroot/usr/lib/jellyfin-ffmpeg/lib'),
        join(qualifiedLab.dir, 'sysroot/usr/lib/x86_64-linux-gnu')].join(':') },
      proxy: { server: 'http://127.0.0.1:1', bypass: '127.0.0.1' },
      firefoxUserPrefs: { 'media.peerconnection.enabled': false, 'network.prefetch-next': false },
    }) : await chromium.launch({
      executablePath: process.env.P01_CHROMIUM ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
      env,
      // No direct connection outside the lab, including redirect hops that skip Playwright routes.
      args: ['--disable-background-networking', '--disable-quic', '--proxy-server=http://127.0.0.1:1',
        '--proxy-bypass-list=<-loopback>;127.0.0.1:18796', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    });
    return { browser, close: async () => { try { await browser.close(); } finally { rmSync(home, { recursive: true, force: true }); } } };
  } catch (error) { rmSync(home, { recursive: true, force: true }); throw error; }
}

function guardRoutes(c, lab, observation, files, selected, subtitleRequests) {
  // Never let a test cancel an encoder by an arbitrary or absent device ID.
  const header = req => req.headers().authorization ?? req.headers()['x-emby-authorization'];
  const deviceOf = req => /\bDeviceId="([^"\s]+)"/i.exec(header(req) ?? '')?.[1];
  const negotiated = new Map(), reads = new Set(), authenticated = new Set(), subtitleDeliveries = new Map();
  c.on('response', response => {
    const req = response.request(), u = new URL(req.url());
    if (u.origin !== origin || !response.ok()) return;
    if (u.pathname.toLowerCase() === authPath && deviceOf(req)) authenticated.add(deviceOf(req));
    if (!infoPath.test(u.pathname)) return;
    const work = response.json().then(body => {
      if (!body.PlaySessionId || !authenticated.has(deviceOf(req))) return;
      negotiated.set(body.PlaySessionId, deviceOf(req));
      if (!subtitleRequests || compact(infoPath.exec(u.pathname)[1]) !== selected) return;
      subtitleDeliveries.clear();
      const index = req.postDataJSON()?.SubtitleStreamIndex;
      if (!Number.isSafeInteger(index) || index < 0) return;
      for (const source of body.MediaSources ?? []) for (const stream of source.MediaStreams ?? []) {
        if (stream.Type !== 'Subtitle' || stream.IsExternal !== true || stream.Index !== index || typeof stream.DeliveryUrl !== 'string') continue;
        const url = new URL(stream.DeliveryUrl, origin);
        const movie = videoPath.exec(url.pathname), subtitle = movie && subtitlePath.exec(movie[2]);
        if (url.origin !== origin || url.username || url.password || url.hash || !subtitle || compact(movie[1]) !== selected ||
            compact(subtitle[1]) !== compact(source.Id) || Number(subtitle[2]) !== index) continue;
        for (const key of [...url.searchParams.keys()]) if (credentialQuery.test(key)) url.searchParams.delete(key);
        subtitleDeliveries.set(url.href, { play: body.PlaySessionId, source: source.Id, authorization: header(req) });
      }
    }).catch(() => {});
    reads.add(work); void work.finally(() => reads.delete(work));
  });
  return c.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname.toLowerCase(), m = req.method();
    const deny = field => { observation[field]++; return route.abort('blockedbyclient'); };
    if (u.origin !== origin || u.username || u.password) {
      observation.destination = ['data:', 'blob:', 'http:', 'https:', 'file:'].find(s => s === u.protocol) ?? 'other';
      return deny('external');
    }
    if (files) {
      if (looksLikeRenderer(u.pathname)) return deny('rendererRequests');
      const staticFile = files.get(u.pathname);
      const topIndex = p === entry && req.isNavigationRequest() && observation.indexResponses === 0;
      if (staticFile && m === 'GET' && !u.search && (p === entry ? topIndex : !req.isNavigationRequest())) {
        observation.staticResponses++;
        if (p === entry) observation.indexResponses++;
        return route.fulfill(staticFile);
      }
      if (req.resourceType() === 'script' || req.resourceType() === 'stylesheet' ||
          req.isNavigationRequest() || p.startsWith('/web/')) return deny('unexpectedStatic');
    }
    const scopedItem = id => !files || (!!id && compact(id) === selected);
    const auth = m === 'POST' && p === authPath;
    let allowed = false, subtitleDelivery;
    try {
      if (auth) {
        const b = Object.fromEntries(Object.entries(req.postDataJSON()).map(([k, v]) => [k.toLowerCase(), v]));
        allowed = b.username === names.b && b.pw === lab.state.passwords.b;
        if (allowed) await verifyIdentity(lab.dir, lab.state);
      } else if (read.has(m)) {
        const poster = imagePath.exec(p), video = videoPath.exec(p);
        allowed = !files || ['/system/info/public', '/users/me', '/items'].includes(p) ||
          (poster && observation.permitted.has(compact(poster[1]))) ||
          (video && scopedItem(video[1]) && /^(?:stream(?:\.mp4)?|(?:[\w.-]+\/)*[\w.-]+\.(?:m3u8|ts|m4s|mp4))$/.test(video[2]));
        if (!allowed && subtitleRequests && m === 'GET' && video && scopedItem(video[1]) && subtitlePath.test(video[2])) {
          // Allow only the selected, real PlaybackInfo delivery, with the same header binding.
          await Promise.all(reads);
          const delivery = subtitleDeliveries.get(u.href);
          if (delivery?.authorization && delivery.authorization === header(req)) {
            allowed = true;
            subtitleDelivery = delivery;
          }
        }
      } else if (m === 'DELETE' && p === '/videos/activeencodings') {
        await Promise.all(reads);
        const q = new Map([...u.searchParams].map(([k, v]) => [k.toLowerCase(), v]));
        const device = q.get('deviceid'), play = q.get('playsessionid');
        allowed = !!device && device === deviceOf(req) && authenticated.has(device) &&
          (play ? negotiated.get(play) === device : !files);
      } else if (m === 'POST') {
        allowed = p === '/sessions/logout' || (!files && /^\/sessions\/capabilities(?:\/full)?$/.test(p)) ||
          infoPath.test(p) && scopedItem(infoPath.exec(p)[1]) || reportPath.test(p) && scopedItem(req.postDataJSON()?.ItemId);
      }
      if (allowed) lab.checkListener();
    } catch { observation.guardError = true; allowed = false; }
    if (!allowed) {
      // Classify denials without retaining a path, query, identifier or payload.
      observation.deniedClass = ['sessions', 'users', 'useritems', 'userlibrary', 'displaypreferences', 'clientlog',
        'system', 'items', 'videos', 'quickconnect', 'socket', 'branding', 'plugins', 'web'].find(c => p.startsWith('/' + c + '/')) ?? 'other';
      return deny('unexpectedRequest');
    }
    if (subtitleDelivery) subtitleRequests.push({ req, play: subtitleDelivery.play, source: subtitleDelivery.source });
    return route.continue();
  });
}

function observeGraphics() {
  let attempts = 0;
  for (const K of [globalThis.HTMLCanvasElement, globalThis.OffscreenCanvas]) {
    const original = K?.prototype.getContext;
    if (original) K.prototype.getContext = function(type, ...args) {
      if (/^(?:experimental-)?webgl2?$|^webgpu$/i.test(type)) attempts++;
      return Reflect.apply(original, this, [type, ...args]);
    };
  }
  if (globalThis.GPU?.prototype.requestAdapter) {
    const original = GPU.prototype.requestAdapter;
    GPU.prototype.requestAdapter = function(...args) { attempts++; return Reflect.apply(original, this, args); };
  }
  // Same sample contract as the P05 native video observation. Do not inject playback or a clock.
  window.p05Observation = {
    counters: () => ({ attempts, backend: 'unobserved' }),
    video: () => {
      const v = document.querySelector('[data-testid="video-host"] video');
      if (!v) return null;
      return { playing: !v.paused && !v.ended, error: !!v.error, seeking: v.seeking, rate: v.playbackRate,
        time: v.currentTime, frames: v.getVideoPlaybackQuality().totalVideoFrames };
    },
  };
}

const counters = () => ({ external: 0, unexpectedRequest: 0, unexpectedStatic: 0, rendererRequests: 0, staticResponses: 0, indexResponses: 0, sockets: 0, redirects: 0 });
function authResponse(r) { const u = new URL(r.url()); return u.origin === origin && u.pathname.toLowerCase() === authPath && r.request().method() === 'POST'; }
async function readerB(response, lab) {
  check(response.ok(), 'real Reader B authentication failed');
  const auth = await response.json(), user = auth?.User;
  check(auth?.ServerId === lab.state.serverId && user?.Name === names.b && user.Policy?.IsAdministrator === false &&
    user.Policy.EnableAllFolders === false && user.Policy.EnabledFolders?.length === 1 && /^[a-f0-9]{32}$/i.test(user.Id),
  'authenticated account is not the restricted synthetic Reader B');
  return user.Id;
}

export async function stockReader(browser, lab) {
  const observation = counters();
  let c, p, login;
  try {
    lab.checkListener();
    // Let P01 drive the unmodified official client. No built-byte override in this context.
    const oracle = await stock({ async newContext() {
      c = await browser.newContext(contextOptions);
      // The stock UI can use REST without its optional remote-control socket.
      await c.routeWebSocket('**/*', async ws => { await ws.close(); });
      return {
        route: async (...args) => { await c.route(...args); await guardRoutes(c, lab, observation); },
        close: () => c.close(),
        newPage: async () => {
          p = await c.newPage();
          login = p.waitForResponse(authResponse);
          void login.catch(() => {});
          return p;
        },
      };
    } }, lab.state, 'b');
    await readerB(await login, lab);
    const assertSafe = () => {
      check(!observation.external, `stock attempted an external destination (${observation.destination})`);
      check(!observation.guardError, 'stock request guard could not verify the request');
      check(!observation.unexpectedRequest, `stock attempted an unapproved operation (${observation.deniedClass})`);
    };
    assertSafe();
    check(oracle.ids.size === 3 && new Set(oracle.ids.values()).size === 3, 'stock membership did not contain three distinct films');
    return { ...oracle, assertSafe, clearPlayback: () => p.goto('about:blank') };
  } catch (error) { await c?.close().catch(() => {}); throw error; }
}

const isSafeStorageCall = k => k === 'local.getItem.auth' || k === 'local.removeItem.auth';
export async function app(browser, lab, files, ids, id, { tracks = false } = {}) {
  lab.checkListener();
  const c = await browser.newContext(contextOptions);
  try {
    const observation = { ...counters(), permitted: new Set([...ids.values()].map(compact)) };
    const subtitleRequests = tracks ? [] : null;
    let storageCalls = 0, unexpectedStorageCalls = 0;
    await guardRoutes(c, lab, observation, files, compact(id), subtitleRequests);
    await c.routeWebSocket('**/*', async ws => { observation.sockets++; await ws.close(); });
    await c.exposeBinding('p01Access', (_src, kind) => {
      if (kind === 'foundation-barrier') return;
      storageCalls++;
      if (!isSafeStorageCall(kind)) unexpectedStorageCalls++;
    });
    await c.addInitScript(storageProbe);
    await c.addInitScript(observeGraphics);
    const p = await c.newPage();
    p.setDefaultTimeout(12_000);
    const log = networkProbe(p, origin), infoRequests = [], reportRequests = [], media = [];
    p.on('request', req => {
      const u = new URL(req.url());
      if (u.origin !== origin) return;
      if (infoPath.test(u.pathname)) infoRequests.push(req);
      if (reportPath.test(u.pathname)) reportRequests.push(req);
    });
    p.on('response', r => {
      const u = new URL(r.url());
      if (u.origin !== origin) return;
      if (r.status() >= 300 && r.status() < 400 && r.status() !== 304) observation.redirects++;
      const match = videoPath.exec(u.pathname);
      if (!match) return;
      const [, item, route] = match;
      const kind = /^stream(?:\.mp4)?$/i.test(route) ? 'direct' : /\.m3u8$/i.test(route) ? 'playlist' : /\.(?:ts|m4s|mp4)$/i.test(route) ? 'segment' : null;
      if (!kind) return;
      const q = new Map([...u.searchParams].map(([k, v]) => [k.toLowerCase(), v]));
      media.push({ kind, item, path: u.pathname, source: q.get('mediasourceid'), session: q.get('playsessionid'),
        auth: !!r.request().headers().authorization, nativeKey: ['apikey', 'api_key', 'access_token'].some(k => q.has(k)), status: r.status() });
    });
    await p.goto(origin + entry);
    return { p, c, log, infoRequests, reportRequests, media, subtitleRequests, async audit(out) {
      await log.drain();
      const stores = await p.evaluate(async () => {
        const { local, session, idb, cache, sw, opfs } = await window.p01Audit();
        await window.p01Access('foundation-barrier');
        return { local, session, idb, cache, sw, opfs };
      });
      const { attempts } = await p.evaluate(() => window.p05Observation.counters());
      const { permitted: _, ...counts } = observation;
      Object.assign(out, counts, { webglOrWebgpuAttempts: attempts, storageCalls, unexpectedStorageCalls,
        diagnostics: log.problem.length, stores, cookies: (await c.cookies()).length });
      check(out.indexResponses === 1 && out.staticResponses > 1 && !out.webglOrWebgpuAttempts && !out.rendererRequests &&
        !out.unexpectedStatic && !out.external && !out.unexpectedRequest && !out.sockets && !out.redirects && !out.diagnostics &&
        !out.unexpectedStorageCalls && !out.cookies && Object.values(stores).every(n => n === 0),
      'renderer, transport, storage or diagnostic audit failed');
    } };
  } catch (error) { await c.close().catch(() => {}); throw error; }
}

export async function login(h, lab) {
  const { p } = h;
  const auth = p.waitForResponse(authResponse);
  void auth.catch(() => {});
  const me = p.waitForResponse(r => r.ok() && new URL(r.url()).origin === origin && new URL(r.url()).pathname.toLowerCase() === '/users/me');
  void me.catch(() => {});
  await tid(p, 'login-username').fill(names.b);
  await tid(p, 'login-password').fill(lab.state.passwords.b);
  await tid(p, 'login-remember').setChecked(false);
  await tid(p, 'login-submit').click();
  const id = await readerB(await auth, lab);
  const user = await (await me).json();
  check(user?.Id === id && user.Name === names.b && user.Policy?.IsAdministrator === false && user.Policy.EnableAllFolders === false &&
    user.Policy.EnabledFolders?.length === 1 && (!user.ServerId || user.ServerId === lab.state.serverId), 'application is not bound to real Reader B');
  await wait(async () => (await tid(p, 'account-name').textContent())?.includes(names.b), 'restricted account did not open the directory');
  check(!await tid(p, 'official-dashboard').isVisible(), 'administrative link exposed to Reader B');
}

export async function logout(p) {
  const reply = p.waitForResponse(r => new URL(r.url()).origin === origin && new URL(r.url()).pathname.toLowerCase() === '/sessions/logout' && r.request().method() === 'POST');
  void reply.catch(() => {});
  await tid(p, 'logout').click();
  await tid(p, 'login-submit').waitFor();
  check((await reply).ok(), 'real lab did not accept logout');
}
