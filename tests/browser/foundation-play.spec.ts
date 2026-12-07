// Exercise the emitted client on the shared P01 preview origin. All Jellyfin
// requests are mocked. Only the browser and tracked P05 reel decode real media.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const reelPath = fileURLToPath(new URL('../../apps/interaction-review/leader.mp4', import.meta.url));
const ticks = 10_000_000;
const resume = ticks * 1.2;
const reader = 'Screening guest';
const replacement = 'Second guest';
const movie = 'film-10';
const other = 'film-02';
const rows = Array.from({ length: 12 }, (_, i) => {
  const number = String(i + 1).padStart(2, '0');
  return { Id: `film-${number}`, Name: `Fixture film ${number}`, RunTimeTicks: 10 * ticks,
    UserData: { PlaybackPositionTicks: number === '10' ? resume : 0 } };
});
const accounts = [
  { name: reader, id: 'guest-a', token: 'guest-a-token', movies: rows },
  { name: replacement, id: 'guest-b', token: 'guest-b-token', movies: [{ Id: 'second-film', Name: 'Another library' }] },
];

interface Chunk { file: string; modules: string[] }
interface Negotiation { id: string; token: string; session: string; audioIndex?: number; source?: string }
interface Report {
  kind: 'start' | 'progress' | 'stop'; token: string; ItemId: string; MediaSourceId: string;
  PlaySessionId: string; PositionTicks: number; PlaybackStartTimeTicks?: number; PlayMethod?: string;
}
interface Audit { graphics: string[]; writes: string[]; blockedOrigins: string[] }
interface FixtureWindow extends Window {
  foundationAudit?: Audit;
  foundationVideo?: HTMLVideoElement;
}

async function fixture(page: Page, origin: string, prefix: string, manifestStatus?: number) {
  const output = join(dist, 'client');
  const inventory: Chunk[] = JSON.parse(readFileSync(join(dist, 'client-build.json'), 'utf8'));
  const scripts = new Map(inventory.map(chunk => [chunk.file, chunk]));
  const styles = new Set(readdirSync(join(output, 'client-assets')).filter(file => file.endsWith('.css'))
    .map(file => `client-assets/${file}`));
  const reel = readFileSync(reelPath);
  const entry = `${prefix}/web/index.html`;
  const web = `${prefix}/web/`;
  const requestedScripts = new Set<string>();
  const unexpected: string[] = [];
  const reports: Report[] = [];
  const negotiations: Negotiation[] = [];
  const released: string[] = [];
  const logoutTokens: string[] = [];
  const state = { manifestRequests: 0, streamRequests: 0, holdStop: undefined as Promise<void> | undefined };
  const pageErrors: string[] = [];

  await page.addInitScript(authKey => {
    const audit: Audit = { graphics: [], writes: [], blockedOrigins: [] };
    (window as FixtureWindow).foundationAudit = audit;
    document.addEventListener('securitypolicyviolation', event => {
      if (/^https?:\/\//.test(event.blockedURI)) {
        const blocked = new URL(event.blockedURI).origin;
        if (blocked !== location.origin) audit.blockedOrigins.push(blocked);
      }
    });
    // Observe attempts, including an unsuccessful context request. Do not stub
    // capabilities or the native video/fullscreen APIs.
    function tap(target: object, name: string, log: (...args: unknown[]) => void) {
      const members = target as Record<string, unknown>;
      const original = members[name];
      if (typeof original !== 'function') return;
      members[name] = function (this: unknown, ...args: unknown[]) {
        log.apply(this, args);
        return Reflect.apply(original, this, args);
      };
    }
    const context = (kind: unknown) => {
      if (typeof kind === 'string' && /webgl|webgpu/i.test(kind)) audit.graphics.push(kind);
    };
    tap(HTMLCanvasElement.prototype, 'getContext', context);
    if (typeof OffscreenCanvas !== 'undefined') tap(OffscreenCanvas.prototype, 'getContext', context);
    if (navigator.gpu) tap(Object.getPrototypeOf(navigator.gpu), 'requestAdapter', () => audit.graphics.push('requestAdapter'));
    for (const method of ['setItem', 'removeItem', 'clear']) {
      tap(Storage.prototype, method, function (this: unknown, key) {
        if (method === 'removeItem' && this === localStorage && key === authKey) return;
        audit.writes.push(`Storage.${method}`);
      });
    }
    for (const [target, methods] of [
      [globalThis.IDBFactory?.prototype, ['open', 'deleteDatabase']],
      [globalThis.CacheStorage?.prototype, ['open', 'delete']],
      [globalThis.StorageManager?.prototype, ['getDirectory']],
      [globalThis.ServiceWorkerContainer?.prototype, ['register']],
    ] as const) {
      if (target) for (const method of methods) tap(target, method, () => audit.writes.push(method));
    }
    const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    if (cookie?.set) Object.defineProperty(Document.prototype, 'cookie', {
      ...cookie,
      set(this: Document, value: string) { audit.writes.push('cookie'); cookie.set!.call(this, value); },
    });
  }, `jelly-town.auth.v1:${origin}${prefix}`);

  page.on('request', request => {
    const url = new URL(request.url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== origin) {
      unexpected.push(`foreign origin ${url.origin}`);
    }
  });
  page.on('pageerror', error => pageErrors.push(error.name));
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    const reject = () => {
      unexpected.push(`${method} ${url.pathname}`);
      return route.abort();
    };
    if (url.origin !== origin || !url.pathname.startsWith(`${prefix}/`)) return reject();
    if (url.pathname.startsWith(web)) {
      if (method !== 'GET' || url.search || request.headers().authorization) return reject();
      if (url.pathname === entry) return route.fulfill({ path: join(output, 'index.html') });
      const file = url.pathname.slice(web.length);
      if (!scripts.has(file) && !styles.has(file)) return reject();
      if (scripts.has(file)) requestedScripts.add(file);
      return route.fulfill({ path: join(output, file) });
    }
    const path = url.pathname.slice(prefix.length);
    const auth = request.headers().authorization ?? '';
    const nativeToken = url.searchParams.get('ApiKey');
    if (nativeToken && !/^\/Videos\/[^/]+\/stream$/.test(path)) return reject();
    const token = /\bToken="([^"]+)"/.exec(auth)?.[1] || nativeToken;
    if (path === '/System/Info/Public' && method === 'GET' && !token) {
      return route.fulfill({ json: { Id: 'fixture-server', ProductName: 'Jellyfin Server' } });
    }
    if (path === '/Users/AuthenticateByName' && method === 'POST' && !token) {
      const account = accounts.find(a => a.name === request.postDataJSON()?.Username);
      if (!account) return reject();
      return route.fulfill({ json: { AccessToken: account.token, ServerId: 'fixture-server' } });
    }
    const account = accounts.find(a => a.token === token);
    if (!account) return reject();
    if (path === '/Users/Me' && method === 'GET') {
      return route.fulfill({ json: { Id: account.id, Name: account.name, Policy: { IsAdministrator: false } } });
    }
    if (path === '/Items' && method === 'GET' && url.searchParams.get('userId') === account.id) {
      const offset = Number(url.searchParams.get('startIndex')), limit = Number(url.searchParams.get('limit'));
      if (!Number.isInteger(offset) || limit <= 0) return reject();
      return route.fulfill({ json: { Items: account.movies.slice(offset, offset + limit), TotalRecordCount: account.movies.length } });
    }
    const negotiate = /^\/Items\/([^/]+)\/PlaybackInfo$/.exec(path);
    if (negotiate && method === 'POST' && url.searchParams.get('userId') === account.id &&
        account.movies.some(row => row.Id === negotiate[1])) {
      const id = negotiate[1];
      const body = request.postDataJSON();
      const useHls = manifestStatus !== undefined;
      expect(body.EnableDirectPlay).toBe(!useHls);
      const session = `screening-${negotiations.length + 1}`;
      negotiations.push({ id, token: account.token, session, audioIndex: body.AudioStreamIndex, source: body.MediaSourceId });
      const media = useHls ? { SupportsTranscoding: true, TranscodingSubProtocol: 'hls',
        TranscodingUrl: `${prefix}/Videos/${id}/master.m3u8?api_key=omit-this` }
        : { Container: 'mp4', Protocol: 'File', SupportsDirectPlay: true };
      return route.fulfill({ json: { PlaySessionId: session, MediaSources: [{ ...media, Id: `source-${id}`,
        MediaStreams: [{ Index: 1, Type: 'Audio', DisplayTitle: 'Reel audio' },
          { Index: 2, Type: 'Audio', DisplayTitle: 'Fixture audio option' }] }] } });
    }
    const manifest = /^\/Videos\/([^/]+)\/master\.m3u8$/.exec(path);
    if (manifest && method === 'GET' && manifestStatus !== undefined && !url.search && auth &&
        negotiations.some(plan => plan.id === manifest[1] && plan.token === account.token)) {
      state.manifestRequests++;
      return route.fulfill({ status: manifestStatus, contentType: 'text/plain', body: 'Fixture delivery failure' });
    }
    const stream = /^\/Videos\/([^/]+)\/stream$/.exec(path);
    if (stream && method === 'GET' && manifestStatus === undefined && !auth &&
        url.searchParams.get('mediaSourceId') === `source-${stream[1]}` &&
        negotiations.some(plan => plan.id === stream[1] && plan.token === account.token)) {
      state.streamRequests++;
      const headers = { 'accept-ranges': 'bytes', 'content-type': 'video/mp4' };
      const range = request.headers().range;
      if (!range) return route.fulfill({ headers, body: reel });
      const bytes = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!bytes) return reject();
      const start = Number(bytes[1]), end = bytes[2] ? Math.min(Number(bytes[2]), reel.length - 1) : reel.length - 1;
      if (start > end) return route.fulfill({ status: 416, headers: { 'content-range': `bytes */${reel.length}` } });
      return route.fulfill({ status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${reel.length}` },
        body: reel.subarray(start, end + 1) });
    }
    const kind = path === '/Sessions/Playing' ? 'start' : path === '/Sessions/Playing/Progress' ? 'progress' :
      path === '/Sessions/Playing/Stopped' ? 'stop' : null;
    if (kind && method === 'POST') {
      const body = request.postDataJSON() as Omit<Report, 'kind' | 'token'>;
      const plan = negotiations.find(n => n.session === body.PlaySessionId);
      if (!plan || plan.id !== body.ItemId || plan.token !== token || body.MediaSourceId !== `source-${plan.id}`) return reject();
      reports.push({ ...body, kind, token: account.token });
      const hold = state.holdStop;
      if (kind === 'stop' && hold) return hold.then(() => route.fulfill({ status: 204 }));
      return route.fulfill({ status: 204 });
    }
    if (path === '/Videos/ActiveEncodings' && method === 'DELETE' && manifestStatus !== undefined) {
      const plan = negotiations.find(n => n.session === url.searchParams.get('playSessionId') && n.token === token);
      if (!plan) return reject();
      released.push(plan.session);
      return route.fulfill({ status: 204 });
    }
    if (path === '/Sessions/Logout' && method === 'POST') {
      logoutTokens.push(account.token);
      return route.fulfill({ status: 204 });
    }
    return reject();
  });

  async function assertAudit(hls: boolean) {
    expect(unexpected).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as FixtureWindow).foundationAudit))
      .toEqual({ graphics: [], writes: [], blockedOrigins: [] });
    const loaded = [...requestedScripts].map(file => scripts.get(file)!);
    expect(loaded.some(chunk => chunk.modules.includes('apps/client/entry.tsx'))).toBe(true);
    expect(loaded.some(chunk => chunk.modules.some(module => /^node_modules\/hls\.js\//.test(module)))).toBe(hls);
    const world = loaded.flatMap(chunk => chunk.modules).filter(module =>
      /(?:^|[/._-])(?:three|world|generation|rendering|interaction|renderer|benchmark|workshop|webgl)(?:[/._-]|$)/i.test(module));
    expect(world).toEqual([]);
  }
  return { entry, state, negotiations, reports, released, logoutTokens, assertAudit };
}

async function login(page: Page, name = reader) {
  await page.getByTestId('login-username').fill(name);
  await page.getByTestId('login-password').fill('fixture-password');
  await expect(page.getByTestId('login-remember')).not.toBeChecked();
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('account-name')).toHaveText(`Signed in as ${name}`);
  await expect(page.getByTestId('official-dashboard')).toHaveCount(0);
}

async function select(page: Page, id: string) {
  await page.getByTestId(`movie-select-${id}`).click();
  await expect(page).toHaveURL(/#\/details$/);
  await expect(page.getByTestId('details')).toBeVisible();
}

async function frames(page: Page) {
  // Two increasing video-frame-callback timestamps are actual decoded frames,
  // unlike a playing event or currentTime alone. Fail promptly if none arrive.
  return page.locator('video').evaluate(el => new Promise<{ first: number; last: number }>((resolve, reject) => {
    const video = el as HTMLVideoElement;
    let first = -1, handle = 0;
    const timeout = setTimeout(() => {
      video.cancelVideoFrameCallback(handle);
      reject(new Error('The native video did not present advancing frames'));
    }, 6_000);
    const observe: VideoFrameRequestCallback = (_now, frame) => {
      if (first >= 0 && frame.mediaTime > first) {
        clearTimeout(timeout);
        resolve({ first, last: frame.mediaTime });
      } else {
        first = frame.mediaTime;
        handle = video.requestVideoFrameCallback(observe);
      }
    };
    handle = video.requestVideoFrameCallback(observe);
  }));
}

function currentVideo(page: Page) {
  return page.locator('video').evaluate(el => (window as FixtureWindow).foundationVideo === el);
}

function position(page: Page) {
  return page.locator('video').evaluate((el, scale) => (el as HTMLVideoElement).currentTime * scale, ticks);
}

test('root production client decodes the reel, keeps one video across views, and drains the old account', async ({ page, baseURL }) => {
  const f = await fixture(page, baseURL!, '');
  await page.goto(f.entry);
  await expect(page.locator('html')).toHaveAttribute('data-jelly-town-entry', 'client');
  await login(page);
  await expect(page.getByTestId('pager-status')).toHaveText('Rows 1-12 of 12');
  await expect(page.getByRole('heading', { name: 'Movie directory' })).toBeVisible();
  await f.assertAudit(false);
  await page.locator('video').evaluate(el => { (window as FixtureWindow).foundationVideo = el as HTMLVideoElement; });

  await select(page, movie);
  await page.getByTestId('resume').click();
  await expect(page.getByTestId('playback-method')).toHaveText('Method: DirectPlay');
  const initial = await frames(page);
  expect(initial.first).toBeGreaterThanOrEqual(resume / ticks - 0.1);
  await expect.poll(() => f.reports.find(r => r.kind === 'start')).toMatchObject({
    ItemId: movie, MediaSourceId: `source-${movie}`, PlaySessionId: 'screening-1',
    PlaybackStartTimeTicks: resume, PlayMethod: 'DirectPlay', token: accounts[0].token,
  });
  expect(f.reports[0].PositionTicks).toBeGreaterThanOrEqual(resume);

  await page.getByTestId('back').click();
  await expect(page).toHaveURL(/#\/movies$/);
  await select(page, other);
  await expect(page.getByTestId('details').getByRole('heading')).toHaveText('Fixture film 02');
  expect(await currentVideo(page)).toBe(true);
  const background = await frames(page);
  expect(background.last).toBeGreaterThan(initial.last);
  expect(f.negotiations).toHaveLength(1);
  expect(f.reports.filter(r => r.kind === 'stop')).toEqual([]);

  const full = page.getByTestId('fullscreen');
  await full.click();
  await expect(full).toHaveText('Exit fullscreen');
  expect(await page.evaluate(() => document.fullscreenElement?.contains(document.querySelector('video')))).toBe(true);
  expect(await currentVideo(page)).toBe(true);
  await full.click();
  await expect(full).toHaveText('Enter fullscreen');
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
  expect(await currentVideo(page)).toBe(true);
  expect((await frames(page)).last).toBeGreaterThan(background.last);

  await page.getByTestId('back').click();
  await expect(page.getByTestId('details')).toHaveCount(0);
  await select(page, movie);
  // Make a real native seek to get a progress report without waiting for the
  // throttle to elapse or consuming the ten-second reel before track selection.
  await page.locator('video').evaluate(el => { (el as HTMLVideoElement).currentTime += 0.4; });
  await expect.poll(() => f.reports.some(r => r.kind === 'progress' && r.PlaySessionId === 'screening-1' &&
    r.PositionTicks >= resume + 0.3 * ticks)).toBe(true);
  const beforeSwitch = await position(page);
  await page.getByTestId('audio-track').selectOption('2');
  await expect.poll(() => f.negotiations[1]).toMatchObject({ id: movie, audioIndex: 2, source: `source-${movie}` });
  await expect.poll(() => f.reports.find(r => r.kind === 'start' && r.PlaySessionId === 'screening-2'))
    .toMatchObject({ ItemId: movie, PlayMethod: 'DirectPlay' });
  const switched = f.reports.find(r => r.kind === 'start' && r.PlaySessionId === 'screening-2')!;
  expect(switched.PlaybackStartTimeTicks).toBeGreaterThan(resume + 0.2 * ticks);
  expect(Math.abs(switched.PlaybackStartTimeTicks! - beforeSwitch)).toBeLessThan(ticks);
  const oldStop = f.reports.find(r => r.kind === 'stop' && r.PlaySessionId === 'screening-1')!;
  expect(Math.abs(oldStop.PositionTicks - switched.PlaybackStartTimeTicks!)).toBeLessThan(ticks / 2);
  expect(f.reports.indexOf(oldStop)).toBeLessThan(f.reports.indexOf(switched));
  expect(await currentVideo(page)).toBe(true);
  expect((await frames(page)).first * ticks).toBeGreaterThan(switched.PlaybackStartTimeTicks! - 0.15 * ticks);

  await page.getByTestId('stop').click();
  await expect(page.getByTestId('stop')).toBeHidden();
  await expect.poll(() => f.reports.find(r => r.kind === 'stop' && r.PlaySessionId === 'screening-2')?.PositionTicks)
    .toBeGreaterThan(switched.PlaybackStartTimeTicks!);
  expect(await page.locator('video').getAttribute('src')).toBeNull();
  expect(f.state.streamRequests).toBeGreaterThan(0);

  await page.getByTestId('play').click();
  await expect.poll(() => f.reports.some(r => r.kind === 'start' && r.PlaySessionId === 'screening-3')).toBe(true);
  let unblock!: () => void;
  f.state.holdStop = new Promise<void>(resolve => { unblock = resolve; });
  try {
    await page.getByTestId('logout').click();
    await expect.poll(() => f.reports.find(r => r.kind === 'stop' && r.PlaySessionId === 'screening-3')?.token)
      .toBe(accounts[0].token);
    await login(page, replacement);
    await expect(page.getByTestId('movie-select-second-film')).toBeVisible();
    await expect(page.getByTestId(`movie-select-${movie}`)).toHaveCount(0);
    expect(await currentVideo(page)).toBe(false);
    expect(await page.locator('video').getAttribute('src')).toBeNull();
    expect(await page.evaluate(() => (window as FixtureWindow).foundationVideo?.isConnected)).toBe(false);
    expect(f.logoutTokens).toEqual([]);
  } finally {
    unblock();
  }
  await expect.poll(() => f.logoutTokens).toEqual([accounts[0].token]);
  await expect(page.getByTestId('account-name')).toHaveText(`Signed in as ${replacement}`);
  await f.assertAudit(false);
});

for (const status of [403, 401, 503]) {
  test(`prefixed production client handles a pre-playing HLS manifest ${status}`, async ({ page, baseURL }) => {
    const f = await fixture(page, baseURL!, '/family', status);
    await page.goto(f.entry);
    await expect(page.locator('html')).toHaveAttribute('data-jelly-town-entry', 'client');
    await login(page);
    await expect(page.getByTestId('pager-status')).toHaveText('Rows 1-12 of 12');
    await f.assertAudit(false); // hls.js and world code must not load for browsing.
    await select(page, movie);
    await page.getByTestId('resume').click();
    if (status === 403) {
      await expect(page.getByTestId('notice')).toHaveText('Playback was denied for this item.');
      await expect(page).toHaveURL(/#\/movies$/);
      await expect(page.getByTestId(`movie-select-${movie}`)).toHaveCount(0);
      await expect(page.getByTestId('movie-list').getByRole('heading')).toHaveText(rows.filter(row => row.Id !== movie).map(row => row.Name));
      await expect(page.getByTestId('account-name')).toContainText(reader);
    } else if (status === 401) {
      await expect(page.getByTestId('login-error')).toContainText('Session expired');
      await expect(page.getByTestId('movie-list')).toHaveCount(0);
      await expect(page.locator('video')).toHaveCount(0);
    } else {
      await expect(page.getByTestId('playback-error')).toContainText('Network error while loading stream.');
      await expect(page.getByTestId('account-name')).toContainText(reader);
      await page.getByTestId('back').click();
      await expect(page.getByTestId(`movie-select-${movie}`)).toBeVisible();
    }
    await expect.poll(() => f.released).toEqual(['screening-1']);
    expect(f.state.manifestRequests).toBeGreaterThan(0);
    expect(f.reports).toEqual([]);
    expect(f.logoutTokens).toEqual([]);
    await f.assertAudit(true);
  });
}
