import { chromium } from '@playwright/test';
import { mkdtempSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { names, titles } from '../p01/lab-guard.mjs';
import { storageProbe } from '../p01/audit.mjs';
import { check, digest } from './control.mjs';
export async function launch() {
  const home = mkdtempSync(join(tmpdir(), 'jt-p06-chrome-'));
  const browser = await chromium.launch({
    executablePath:
      process.env.P01_CHROMIUM ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    env: {
      HOME: home,
      PATH: '/usr/local/bin:/usr/bin:/bin',
      LANG: 'C.UTF-8',
      XDG_CONFIG_HOME: home + '/config',
      XDG_CACHE_HOME: home + '/cache',
    },
    args: [
      '--disable-quic',
      '--disable-background-networking',
      '--proxy-server=http://127.0.0.1:18995',
      '--proxy-bypass-list=<-loopback>;127.0.0.1:18798;127.0.0.1:18799',
    ],
  });
  return {
    browser,
    close: async () => {
      try {
        await browser.close();
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  };
}
export async function profile(browser, base, web, normalHttpCache = false) {
  const host = new URL(base),
    prefix = host.pathname.replace(/\/$/, ''),
    c = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      locale: 'en-US',
    });
  let label = 'stock';
  const rows = {};
  const jobs = new Set();
  const bucket = () =>
    (rows[label] ??= {
      requests: 0,
      external: 0,
      outsidePrefix: 0,
      credentialBoundary: 0,
      credentialNavigation: 0,
      externalSockets: 0,
      uncaught: 0,
      credentialDiagnostic: 0,
      assets: {},
      calls: {},
      otherDocumentCalls: {},
      externalInitiators: {},
      workerResponses: 0,
      publicInfo: 0,
      verifiedUser: 0,
      playlist: 0,
      segments: new Set(),
      reports: [],
      logouts: 0,
    });
  // A previous stock document can still run code while the next navigation starts.
  // Classify accesses inside the issuing document, not from the latest test step or tab URL.
  await c.exposeBinding('p06StoreAccess', (_src, k, isCandidate) => {
    const b = bucket(),
      counts = isCandidate ? b.calls : b.otherDocumentCalls;
    counts[k] = (counts[k] ?? 0) + 1;
  });
  await c.addInitScript(() => {
    window.p01Access = (k) =>
      window.p06StoreAccess(k, document.documentElement?.dataset.jellyTownEntry === 'p06');
  });
  await c.addInitScript(storageProbe);
  const okUrl = (u) =>
    u.origin === host.origin &&
    (!prefix || u.pathname === prefix || u.pathname.startsWith(prefix + '/'));
  // Playwright interception disables the HTTP cache. Leave it off in the stock-used
  // profile; Chromium's closed proxy still blocks non-lab destinations.
  if (!normalHttpCache)
    await c.route('**/*', (r) => {
      const u = new URL(r.request().url());
      return okUrl(u) ? r.continue() : r.abort('blockedbyclient');
    });
  await c.routeWebSocket('**/*', (ws) => {
    const u = new URL(ws.url());
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    if (okUrl(u)) ws.connectToServer();
    else {
      bucket().externalSockets++;
      ws.close();
    }
  });
  c.on('request', (r) => {
    const u = new URL(r.url());
    if (!['http:', 'https:'].includes(u.protocol)) return;
    const b = bucket();
    b.requests++;
    const tokenQuery = [...u.searchParams.keys()].some((k) => /^(?:api_?key|access_?token)$/i.test(k));
    if (u.origin !== host.origin) {
      b.external++;
      let src;
      try {
        src = new URL(r.frame().url());
      } catch {
        const worker = r.serviceWorker();
        if (worker) src = new URL(worker.url());
      }
      const who =
        src?.origin === host.origin &&
        src.pathname.startsWith(prefix + '/web/') &&
        (src.pathname.includes('/official/') || src.pathname.endsWith('/stock.html'))
          ? 'retained-official'
          : 'other';
      b.externalInitiators[who] = (b.externalInitiators[who] ?? 0) + 1;
    } else if (!okUrl(u)) b.outsidePrefix++;
    if (
      !okUrl(u) &&
      (r.headers().authorization ||
        r.headers()['x-emby-token'] ||
        tokenQuery ||
        /[?&](?:api_?key|access_token)=/i.test(r.headers().referer ?? ''))
    )
      b.credentialBoundary++;
    if (r.isNavigationRequest() && (tokenQuery || u.username || u.password)) b.credentialNavigation++;
  });
  c.on('response', (r) => {
    const u = new URL(r.url()),
      b = bucket(),
      app = label === 'app';
    if (!okUrl(u)) return;
    if (r.fromServiceWorker()) b.workerResponses++;
    const p = u.pathname.slice(prefix.length),
      mime = (r.headers()['content-type'] ?? '').toLowerCase();
    if (p === '/Sessions/Logout' && r.status() === 204) b.logouts++;
    if (!app || !r.ok()) return;
    const job = (async () => {
      if (p === '/System/Info/Public' && mime.includes('json')) b.publicInfo++;
      if (p === '/Users/Me' && mime.includes('json')) b.verifiedUser++;
      if (
        p === '/web/' ||
        p === '/web/index.html' ||
        /^\/web\/p06-assets\/[\w.-]+\.(?:css|js)$/.test(p)
      ) {
        const rel = p.includes('p06-assets/') ? p.slice('/web/'.length) : 'index.html';
        const kind = rel.endsWith('.html') ? 'html' : rel.endsWith('.css') ? 'css' : 'script';
        const validMime =
          kind === 'script' ? /javascript|ecmascript/.test(mime) : mime.includes('text/' + kind);
        const bytes = await r.body();
        const byteMatch = digest(bytes) === digest(readFileSync(join(web, rel)));
        const prev = b.assets[rel];
        b.assets[rel] = {
          validMime: validMime && prev?.validMime !== false,
          byteMatch: byteMatch && prev?.byteMatch !== false,
        };
      }
      if (/^\/videos\/.*\.(?:m3u8|ts|m4s)$/i.test(p) && r.request().headers().authorization) {
        if (p.endsWith('.m3u8')) b.playlist++;
        else b.segments.add(p);
      }
      if (/^\/Sessions\/Playing(?:\/Progress|\/Stopped)?$/i.test(p) && r.status() === 204)
        b.reports.push(p.split('/').at(-1));
    })();
    jobs.add(job);
    job.catch(() => (b.assetReadError = true)).finally(() => jobs.delete(job));
  });
  c.on('page', (pg) => {
    pg.setDefaultTimeout(8000);
    const inspect = (t) => {
      if (/[?&](?:api_?key|access_token)=[^\s&]+|Token="[^"\s]+"/i.test(t))
        bucket().credentialDiagnostic++;
    };
    pg.on('pageerror', (e) => {
      inspect(e.message);
      bucket().uncaught++;
    });
    pg.on('console', (m) => {
      inspect(m.text());
      inspect(m.location().url ?? '');
    });
  });
  return {
    c,
    base,
    web,
    normalHttpCache,
    rows,
    setLabel: (v) => {
      label = v;
    },
    drain: async () => {
      await Promise.allSettled([...jobs]);
    },
    summary(name) {
      const b = rows[name];
      if (!b) return null;
      return { ...b, segments: b.segments.size };
    },
  };
}
export const tid = (pg, k) => pg.getByTestId(k);
export async function login(pg, state, role, remember = false) {
  await tid(pg, 'login-username').fill(names[role]);
  await tid(pg, 'login-password').fill(state.passwords[role]);
  await tid(pg, 'login-remember').setChecked(remember);
  await tid(pg, 'login-submit').click();
  await wait(
    async () => (await tid(pg, 'account-name').allTextContents()).some((n) => n.includes(names[role])),
    'Expected account did not sign in',
  );
}
export async function logout(pg) {
  const response = pg.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/Sessions/Logout') && r.request().method() === 'POST',
    { timeout: 8000 },
  );
  await tid(pg, 'logout').click();
  check((await response).status() === 204, 'Sign-out not confirmed');
  await tid(pg, 'login-submit').waitFor();
}
export async function wait(fn, msg, ms = 8000) {
  const end = Date.now() + ms;
  do {
    if (await fn()) return;
    await sleep(80);
  } while (Date.now() < end);
  check(false, msg);
}
export async function stockLogin(pg, base, state, role = 'b', mayRestoreStock = false) {
  let step = 'stock entry';
  try {
    const doc = await pg.goto(base + '/web/index.html', { waitUntil: 'domcontentloaded' });
    check(doc?.ok(), 'Stock entry HTTP failure');
    step = 'stock login form';
    const name = pg.locator('#txtManualName:visible');
    const manual = pg.locator('.btnManual:visible');
    // The static Manual button can be visible before getPublicUsers settles.
    // Clicking it then races stock's async switch back to the account picker.
    const loadedPicker = pg.locator('#divUsers [data-userid]:visible').first();
    const library = pg.locator('a[title="P01 Shared Library"]:visible').first();
    const ready = name.or(loadedPicker);
    await (mayRestoreStock ? ready.or(library) : ready).first().waitFor({ timeout: 12000 });
    const restoredStockSession = mayRestoreStock && (await library.isVisible());
    if (!restoredStockSession) {
      if (!(await name.isVisible())) await manual.click();
      await name.fill(names[role]);
      const pw = pg.locator('#txtManualPassword:visible');
      await pw.fill(state.passwords[role]);
      step = 'stock authentication';
      const [response] = await Promise.all([
        pg.waitForResponse(
          (r) =>
            r.url().split('?')[0].toLowerCase() === (base + '/Users/AuthenticateByName').toLowerCase() &&
            r.request().method() === 'POST',
          { timeout: 12000 },
        ),
        pw.press('Enter'),
      ]);
      check(
        response.ok() && (await response.json()).User?.Name === names[role],
        'Restored stock login failed',
      );
    }
    step = 'stock library navigation';
    await library.click({ timeout: 12000 });
    step = 'stock movie card';
    await pg.locator('#moviesPage a[title="P01 Encode"]:visible').first().waitFor({ timeout: 12000 });
    return {
      actualStockLibrary: true,
      successfulStockSignIn: !restoredStockSession,
      restoredStockSession,
    };
  } catch (e) {
    if (e.safe) throw e;
    check(false, 'Failed at ' + step + ' (' + e.name + ')');
  }
}
export async function residue(pg) {
  const s = await pg.evaluate(() => window.p01Audit());
  s.cookies = (await pg.context().cookies()).length;
  delete s.calls;
  return s;
}
export async function appGates(h, pg, state) {
  if (h.normalHttpCache) await pg.goto('about:blank'); // Keep the same origin stores, SW and HTTP cache.
  h.setLabel('app');
  await pg.goto(h.base + (h.normalHttpCache ? '/web/index.html' : '/web/'));
  await tid(pg, 'login-submit').waitFor();
  check(
    (await pg.locator('html').getAttribute('data-jelly-town-entry')) === 'p06',
    'Wrong document at replacement entry',
  );
  const baseline = await residue(pg);
  check(baseline.authFields.length === 0, 'JT restored or retained an unexpected record');
  check(!(await tid(pg, 'login-remember').isChecked()), 'Remember was enabled by default');
  await login(pg, state, 'b');
  await tid(pg, 'movie-list').getByText(titles[0], { exact: true }).waitFor();
  const memory = await residue(pg);
  check(memory.local === baseline.local && !memory.authFields.length, 'Default sign-in persisted');
  await pg.reload();
  await tid(pg, 'login-submit').waitFor();
  await login(pg, state, 'b', true);
  await tid(pg, 'movie-list').getByText(titles[0], { exact: true }).waitFor();
  await pg
    .locator('[data-testid="poster"]')
    .first()
    .evaluate((i) => i.decode());
  const saved = await residue(pg);
  check(
    saved.local === baseline.local + 1 && saved.authFields.join(',') === 'deviceId,serverId,token',
    'Opt-in was not isolated from stock state',
  );
  await tid(pg, 'pager-next').click();
  await tid(pg, 'movie-list').getByText(titles[1], { exact: true }).waitFor();
  await pg.locator('[data-testid^="movie-select-"]').first().click();
  await tid(pg, 'details').waitFor();
  const detailsHash = new URL(pg.url()).hash;
  check(!!detailsHash && !/[a-f\d]{32}/i.test(detailsHash), 'Missing or item-bearing view fragment');
  await pg.goBack();
  await tid(pg, 'details').waitFor({ state: 'hidden' });
  await pg.goForward();
  await tid(pg, 'details').waitFor();
  await pg.reload();
  await tid(pg, 'account-name').waitFor();
  await tid(pg, 'movie-list').getByText(titles[0], { exact: true }).waitFor();
  check(!(await tid(pg, 'details').isVisible()), 'Reload restored prior selection');
  await tid(pg, 'pager-next').click();
  await tid(pg, 'movie-list').getByText(titles[1], { exact: true }).waitFor();
  await pg.locator('[data-testid^="movie-select-"]').first().click();
  await tid(pg, 'play').or(tid(pg, 'resume')).click();
  const video = pg.locator('video');
  await pg.waitForFunction(
    () => {
      const v = document.querySelector('video');
      return v && !v.paused && v.readyState >= 3 && v.getVideoPlaybackQuality().totalVideoFrames >= 4;
    },
    null,
    { timeout: 18000 },
  );
  const first = await video.evaluate((v) => [
    v.currentTime,
    v.getVideoPlaybackQuality().totalVideoFrames,
  ]);
  await pg.waitForFunction((t) => document.querySelector('video').currentTime >= t + 3, first[0], {
    timeout: 10000,
  });
  const last = await video.evaluate((v) => [
    v.currentTime,
    v.getVideoPlaybackQuality().totalVideoFrames,
  ]);
  await tid(pg, 'stop').click();
  await wait(() => h.rows.app?.reports.includes('Stopped'), 'No accepted stop');
  await logout(pg);
  await h.drain();
  const end = await residue(pg);
  check(!end.authFields.length, 'Remembered credential survived logout');
  for (const k of ['local', 'session', 'cookies', 'idb', 'cache', 'sw', 'opfs'])
    check(end[k] !== null && baseline[k] === end[k], 'Unexpected persistent store residue');
  const b = h.summary('app');
  check(
    last[1] - first[1] > 24 && b.playlist && b.segments >= 2 && b.reports.includes('Playing'),
    'No corroborated HLS delivery and frame progression',
  );
  check(
    !b.external &&
      !b.outsidePrefix &&
      !b.credentialBoundary &&
      !b.credentialNavigation &&
      !b.externalSockets &&
      !b.uncaught &&
      !b.credentialDiagnostic,
    'Unexpected JT destination, diagnostic or credential use',
  );
  check(
    b.calls['local.setItem.auth'] === 1 &&
      b.calls['local.removeItem.auth'] >= 1 &&
      Object.keys(b.calls).every((k) =>
        ['local.setItem.auth', 'local.getItem.auth', 'local.removeItem.auth'].includes(k),
      ),
    'Unexpected app persistent API access',
  );
  check(
    b.publicInfo >= 2 &&
      b.verifiedUser >= 2 &&
      b.assets['index.html'] &&
      readdirSync(join(h.web, 'p06-assets'))
        .filter((p) => /\.(?:css|js)$/.test(p))
        .every((p) => b.assets['p06-assets/' + p]) &&
      Object.keys(b.assets).some((p) => /\/hls-.*\.js/.test(p)) &&
      Object.keys(b.assets).some((p) => p.endsWith('.css')) &&
      Object.values(b.assets).every((x) => x.validMime && x.byteMatch) &&
      !b.assetReadError,
    'Missing or incorrect installed resource',
  );
  return {
    baseline,
    end,
    detailsHash,
    defaultForgottenOnReload: true,
    normalHttpCache: h.normalHttpCache,
    rememberedAuthOnly: true,
    logout: 204,
    frames: last[1] - first[1],
    advancedSeconds: +(last[0] - first[0]).toFixed(3),
    ...b,
  };
}
