import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices, expect } from '@playwright/test';

process.umask(0o077);
const files = join(fileURLToPath(new URL('../../', import.meta.url)), 'dist', 'p05-review');
const original = join(files, '..', 'p05-fixture');
const captures = ['normal', 'reduce'].flatMap(mode => ['establishing', 'preview', 'details'].map(view => `${mode}-${view}.jpg`));
assert.deepEqual((await readdir(join(files, 'captures'))).sort(), [...captures].sort());
for (const stem of captures) {
  assert.deepEqual(await readFile(join(files, 'captures', stem)), await readFile(join(original, stem)));
}

const mime = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', jpg: 'image/jpeg', mp4: 'video/mp4' };
const prefix = '/review/';
const server = createServer(async (request, response) => {
  const name = request.url?.startsWith(prefix) ? request.url.slice(prefix.length) || 'index.html' : '';
  const type = mime[name.split('.').at(-1)];
  const allowed = /^(?:index\.html|captures\/[A-Za-z0-9_-]+\.jpg|assets\/[A-Za-z0-9_-]+\.(?:css|js|mp4))$/.test(name);
  if (!allowed || !type || !['GET', 'HEAD'].includes(request.method)) { response.writeHead(404).end(); return; }
  try {
    const body = await readFile(join(files, name));
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
    const common = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' };
    if (range) {
      const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : body.length - 1, body.length - 1);
      if (start > end || !Number.isSafeInteger(start)) {
        response.writeHead(416, { ...common, 'Content-Range': `bytes */${body.length}` }).end();
        return;
      }
      response.writeHead(206, { ...common, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${body.length}` })
        .end(request.method === 'HEAD' ? undefined : body.subarray(start, end + 1));
    } else response.writeHead(200, { ...common, 'Content-Length': body.length }).end(request.method === 'HEAD' ? undefined : body);
  } catch { response.writeHead(404).end(); }
});

const home = await mkdtemp(join(tmpdir(), 'p05-review-browser-'));
let browser;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const url = origin + prefix;
  const config = join(home, 'config');
  await mkdir(config);
  browser = await chromium.launch({ executablePath: process.env.P01_CHROMIUM || process.env.CHROMIUM_BIN || '/usr/bin/chromium',
    env: { HOME: home, TMPDIR: home, PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8',
      XDG_CONFIG_HOME: config, XDG_CACHE_HOME: join(home, 'cache') } });

  async function open(options, withPage) {
    const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
    const requests = [], outside = [], pageErrors = [];
    try {
      await context.route('**/*', route => {
        const requested = new URL(route.request().url());
        if (requested.origin !== origin || !requested.pathname.startsWith(prefix)) {
          outside.push(requested.origin);
          return route.abort();
        }
        requests.push(requested.pathname.slice(prefix.length));
        return route.continue();
      });
      const page = await context.newPage();
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.goto(url);
      await withPage(page, requests);
      assert.deepEqual(outside, [], 'review must not request anything outside its static mount');
      assert.deepEqual(pageErrors, [], 'uncaught browser errors');
      await expect(page.locator('#review-error')).toBeHidden();
      assert.deepEqual(await context.cookies(), []);
      assert.deepEqual(await page.evaluate(async () => [localStorage.length, sessionStorage.length,
        (await indexedDB.databases()).length, (await caches.keys()).length]), [0, 0, 0, 0]);
    } finally { await context.close(); }
  }

  async function allCaptures(page, requests) {
    await expect(page.getByRole('heading', { name: 'Normal motion' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Reduced motion' })).toBeVisible();
    assert.deepEqual(await page.locator('.capture-grid img').evaluateAll(images => images.map(img => [
      new URL(img.src).pathname.split('/').at(-1), img.naturalWidth, img.naturalHeight,
    ])), captures.map(file => [file, 1280, 800]));
    assert.ok(captures.every(file => requests.includes(`captures/${file}`)));
    assert.ok(!requests.some(file => /(?:practice-|world-|hls-|\.mp4$)/.test(file)), 'practice and playback must be lazy');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }

  await open(devices['iPhone 13'], async (page, requests) => {
    await allCaptures(page, requests);
    await page.locator('.capture-grid a').last().tap();
    const viewer = page.getByRole('dialog');
    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole('heading', { name: 'Reduced motion / Film details' })).toBeVisible();
    await viewer.getByRole('button', { name: 'Original pixels' }).tap();
    assert.equal(await page.locator('#capture-image').evaluate(scroll => scroll.scrollWidth), 1280);
    await viewer.getByRole('button', { name: 'Close' }).tap();
    await expect(viewer).toBeHidden();
  });
  console.log('PASS phone touch viewer: six original captures, local requests only.');

  await open({ viewport: { width: 1280, height: 800 } }, async (page, requests) => {
    const key = name => page.keyboard.press(name);
    async function tabTo(target) {
      for (let i = 0; i < 24; i++) {
        if (await target.evaluate(node => node === document.activeElement)) return;
        await key('Tab');
      }
      await expect(target).toBeFocused({ timeout: 1000 });
    }
    await allCaptures(page, requests);
    const first = page.locator('.capture-grid a').first();
    await tabTo(first);
    await key('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await key('Escape');
    await expect(first).toBeFocused();

    const start = page.getByRole('button', { name: 'Start optional practice' });
    await tabTo(start);
    await key('Enter');
    await expect(page.getByTestId('search')).toBeFocused();
    const row = page.getByTestId('row-practice-2');
    await expect(row).toBeVisible();
    await tabTo(row);
    await key('Enter');
    const details = page.getByRole('heading', { name: 'Projection Leader', exact: true });
    await expect(details).toBeFocused();
    await tabTo(page.getByTestId('play'));
    await key('Enter');
    const video = page.locator('video');
    await expect(video).toBeVisible();
    await page.waitForFunction(() => {
      const v = document.querySelector('video');
      return v && v.currentTime > .2 && v.getVideoPlaybackQuality().totalVideoFrames >= 3;
    });
    const played = await video.evaluate(v => ({ t: v.currentTime, frames: v.getVideoPlaybackQuality().totalVideoFrames,
      duration: v.duration, path: new URL(v.currentSrc).pathname, width: v.videoWidth }));
    assert.ok(played.duration >= 8 && played.duration <= 12 && played.width > 0);
    assert.match(played.path, /^\/review\/assets\/leader-[A-Za-z0-9_-]+\.mp4$/);
    await page.waitForFunction(({ t, frames }) => {
      const v = document.querySelector('video');
      return v && v.currentTime > t + .6 && v.getVideoPlaybackQuality().totalVideoFrames > frames;
    }, played);
    await tabTo(page.getByTestId('stop'));
    await key('Enter');
    await expect(details).toBeFocused();
    await expect(video).toBeHidden();
    await tabTo(page.getByTestId('back'));
    await key('Enter');
    await expect(row).toBeFocused();
    await tabTo(page.getByRole('button', { name: 'End practice' }));
    await key('Enter');
    await expect(start).toBeFocused();
    assert.ok(requests.some(file => file.includes('practice-')) && requests.some(file => file.endsWith('.mp4')));
    assert.ok(!requests.some(file => /(?:world-|hls-)/.test(file)), 'directory practice must not load world or HLS');
  });
  console.log('PASS desktop keyboard: six captures, native decoded frames and advancing time, Stop, Back, focus return, local requests only.');
  console.log('Automation only. No human, accessibility, or Jellyfin playback verdict.');
} finally {
  try { await browser?.close(); } finally {
    if (server.listening) {
      await new Promise((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections(); });
      assert.equal(server.listening, false);
    }
    await rm(home, { recursive: true, force: true });
  }
}
