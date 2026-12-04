// Execute with: umask 077; ulimit -c 0; npm run build:p05; node tools/p05/fixture.mjs
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { arch, cpus, totalmem } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { inputDigest } from './fingerprint.ts';
import { barrier, entry, fixtureServer, movies, posterDesigns, serverId, sha256 } from './fixture-server.mjs';
import { ax, fresh, id, launchFixture, rasterPosters, screenshot, stage, stats, storage, tabTo, viewport } from './fixture-browser.mjs';
import { approach, copperPath, drag, errorAt, facePavement, pavement, pose, previewTiming, reachPavement, readyStreet, startX, startZ, thresholds,
  trackPreview, travel, traverse, turn, walkToZ } from './fixture-paths.mjs';

process.umask(0o077);
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = join(root, 'dist/p05-fixture');
const args = process.argv.slice(2);
const diagnostic = args.length === 1 ? /^--case=(I[1-5]-[a-zA-Z0-9-]+)$/.exec(args[0])?.[1] : undefined;
if (args.length && !diagnostic) throw new Error('Usage: fixture.mjs [--case=ID]');
const reportFile = join(out, diagnostic ? `diagnostic-${diagnostic}.json` : 'evidence.json');
const report = {
  schema: 1, run: 1, status: 'BLOCKED', suite: 'P05 synthetic built browser',
  coverage: diagnostic ? { mode: 'DIAGNOSTIC ONLY', selectedCase: diagnostic } : { mode: 'FULL' },
  fixture: { server: serverId, rows: movies, year: 2026, genre: 'Crime', rule: 'lantern-lane-1', thresholds, pavement },
  viewport: { ...viewport, dpr: 1 }, cases: {}, images: {}, failures: [], priorFailures: [],
  scope: {
    I1: 'Built selection, 20 actual-input pavement crossings, focus and explicit action. The walk suite separately exercises deterministic frame rates.',
    I2: 'Desktop keyboard/mouse automation, native headless Chromium pointer lock and canvas focus events. Controlled denial and window blur/return are injected.',
    I3: 'Synthetic HTTP negotiation failure, media HTTP failure, GL loss, and stale async work. No decoded video, real lab playback, or saved position measured.',
    I4: 'Keyboard automation and browser AX tree. Human keyboard-only: NOT TESTED. Named screen reader/browser: NOT TESTED. Human accessibility verdict open.',
    I5: 'Portable JPEGs of the built viewport; human visual ratings: NOT TESTED.',
    limits: 'No physical display, power measurement, physical alt-tab, speech, motion comfort, hardware benchmark, or real Jellyfin verification.',
  },
};
let server, browserHandle;
let currentCase = 'inputs', checkpoint = 'setup';
const checkAt = value => { checkpoint = value; };
const selector = value => `[data-testid="${value}"]`;
const show = (page, name) => expect(id(page, name)).toBeVisible();
const hidden = (page, name) => expect(id(page, name)).toBeHidden();
const focus = (page, name) => expect(id(page, name)).toBeFocused();
const click = (page, name) => id(page, name).click();
const value = (requests, label) => requests.filter(r => r.label === label);
const focusVisible = state => state.visible && state.focusVisible && (state.outline || state.shadow);
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function failure(error) {
  const kind = ['TimeoutError', 'TypeError', 'SyntaxError', 'Error', 'AssertionError'].includes(error?.name) ? error.name : 'Error';
  report.failures.push({ case: currentCase, checkpoint, kind, ...(error?.fixtureLeg ? { leg: error.fixtureLeg } : {}) });
  if (process.env.P05_FIXTURE_DEBUG === '1') console.error(error);
  console.log(`FAIL ${currentCase}: ${checkpoint} (${kind})`);
}

async function section(name, options, run) {
  if (diagnostic && name !== diagnostic) return;
  currentCase = name;
  checkAt('open-cold-context');
  const data = report.cases[name] = { status: 'FAIL' };
  const fixture = server.reset();
  const { page, context, transport } = await fresh(browserHandle.browser, server.origin, options);
  const a = await context.newCDPSession(page);
  try {
    await page.goto(server.origin + entry);
    await run({ ...fixture, page, data, a, context });
    checkAt('same-origin-request-inventory');
    expect(transport.outside).toBe(0);
    expect(fixture.requests.filter(request => request.label.startsWith('unexpected') || request.label === 'server-error')).toEqual([]);
    checkAt('memory-only-state');
    data.storage = { ...await storage(page), browserCookies: (await context.cookies()).length };
    expect(Object.values(data.storage).every(v => !v)).toBe(true);
    checkAt('uncaught-browser-errors');
    const s = await stats(page);
    expect(s.errors).toBe(0);
    expect(s.unhandled).toBe(0);
    data.status = 'PASS';
    console.log(`PASS ${name}`);
  } catch (error) { failure(error); }
  finally {
    data.requests = fixture.requests;
    data.foreignRequestsBlocked = transport.outside;
    try { data.browser = await stats(page); } catch { /* failed boot, so no document sample */ }
    for (const gate of [fixture.controls.chunk, fixture.controls.poster]) gate?.open();
    await context.close();
  }
}

async function signIn(page, restricted = false, keys = false) {
  const name = restricted ? 'reader-b' : 'reader-a';
  await show(page, 'username');
  if (keys) {
    await tabTo(page, id(page, 'username'));
    await page.keyboard.type(name);
    await page.keyboard.press('Tab');
    await focus(page, 'password');
    await page.keyboard.type('fixture-password');
    await tabTo(page, id(page, 'login'));
    await page.keyboard.press('Enter');
  } else {
    await id(page, 'username').fill(name);
    await id(page, 'password').fill('fixture-password');
    await click(page, 'login');
  }
  await show(page, 'row-matinee-02');
  await focus(page, 'search');
  const expected = restricted ? [movies[1]] : movies;
  expect(await page.getByTestId(/^row-matinee-/).count()).toBe(expected.length);
  for (const m of expected) await expect(id(page, `row-${m.id}`)).toContainText(m.title);
  await hidden(page, 'street');
}

async function world(page) {
  await click(page, 'explore');
  return readyStreet(page);
}

async function aimed(page, movie) {
  const p = await approach(page, movie.id);
  expect(errorAt(p, thresholds[movie.id]), 'measured camera faces selected threshold').toBeLessThan(12);
  await expect(id(page, 'preview')).toContainText(movie.title);
  await hidden(page, 'details');
  await focus(page, 'street');
  return p;
}

async function rejectStale(page, oldButton) {
  await page.keyboard.press('e'); // actual world action after selection cleared
  await hidden(page, 'details');
  if (oldButton) {
    // A stale detached DOM node is not an app test hook. This extra input is synthetic.
    await oldButton.evaluate(button => button.click());
    await hidden(page, 'details');
    await oldButton.dispose();
  }
}

async function enterByKeys(page, name, key = 'Enter') {
  await show(page, name);
  await tabTo(page, id(page, name));
  await page.keyboard.press(key);
}

const axId = (page, a, name, rules) => ax(page, a, selector(name), rules);

async function keyboardDirectory({ page, data, a, requests }, graphicsFailure) {
  data.ax = {};
  checkAt('keyboard-login');
  data.ax.username = await axId(page, a, 'username', { role: /^textbox$/, name: /user/i });
  data.ax.password = await axId(page, a, 'password', { role: /^textbox$/, name: /password/i });
  data.ax.login = await axId(page, a, 'login', { role: /^button$/, name: /sign|log/i });
  await signIn(page, false, true);
  data.ax.search = await axId(page, a, 'search', { role: /^(searchbox|textbox)$/, name: /find|search|filter/i });
  data.ax.directoryStatus = await ax(page, a, '.register [role="status"]', { role: /^status$/ });
  expect(data.ax.directoryStatus.live).toBe('polite');
  checkAt('default-path-skips-three-and-webgl');
  const requestedThree = () => value(requests, 'build').filter(request => report.build.files.find(f => f.file === request.file && (f.three || f.rendererCode)));
  expect(requestedThree()).toEqual([]);
  expect((await stats(page)).graphicsAttempts).toBe(0);
  expect(await page.locator('canvas').count()).toBe(0);
  if (graphicsFailure) {
    checkAt('keyboard-opt-in-and-renderer-fallback');
    await enterByKeys(page, 'explore');
    await show(page, 'alert');
    await focus(page, 'search');
    data.ax.rendererFailure = await axId(page, a, 'alert', { role: /^alert$/ });
    expect(data.ax.rendererFailure.live).toBe('assertive');
    expect((await stats(page)).graphicsAttempts).toBeGreaterThan(0);
    expect((await stats(page)).graphicsContexts).toBe(0);
    expect(requestedThree().length).toBeGreaterThan(0);
    await hidden(page, 'street');
  }
  checkAt('keyboard-non-first-row-and-visible-focus');
  const name = 'row-matinee-02';
  await tabTo(page, id(page, name));
  data.ax.row = await axId(page, a, name, { role: /^button$/, name: /Night at the Rialto/ });
  expect(focusVisible(data.ax.row)).toBe(true);
  // Real reverse and forward Tab preserve the keyboard path.
  await page.keyboard.press('Shift+Tab');
  expect(await stage(page)).not.toBe(name);
  await page.keyboard.press('Tab');
  await focus(page, name);
  await page.keyboard.press('Enter');
  await expect(id(page, 'details')).toContainText(movies[1].title);
  data.ax.details = await ax(page, a, ':focus', { role: /^heading$/, name: /Night at the Rialto/ });
  data.ax.back = await axId(page, a, 'back', { role: /^button$/, name: /back.*directory/i });
  checkAt('keyboard-play-and-native-failed-request');
  data.ax.play = await axId(page, a, 'play', { role: /^button$/, name: /play/i });
  await enterByKeys(page, 'play', 'Space');
  await expect.poll(() => value(requests, 'playback-info').length).toBe(1);
  expect(value(requests, 'playback-info')[0]).toMatchObject({ movie: 'matinee-02', status: 200 });
  await expect.poll(() => value(requests, 'stream-unavailable').length).toBeGreaterThan(0);
  await show(page, 'alert');
  data.ax.failedMedia = await axId(page, a, 'alert', { role: /^alert$/ });
  expect(data.ax.failedMedia.live).toBe('assertive');
  checkAt('keyboard-back-to-initiating-row');
  await page.keyboard.press('Escape');
  await expect(id(page, 'details')).toContainText(movies[1].title);
  await page.keyboard.press('Escape');
  await focus(page, name);
  data.ax.restored = await axId(page, a, name, { role: /^button$/, name: /Night at the Rialto/ });
  expect(focusVisible(data.ax.restored)).toBe(true);
  if (!graphicsFailure) expect(requestedThree()).toEqual([]);
}

async function waitForGate(gate) {
  let timer;
  try { await Promise.race([gate.arrived, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Fixture gate not reached')), 8_000); })]); }
  finally { clearTimeout(timer); }
}

async function invalidationWatch(page) {
  await page.evaluate(() => {
    const data = { commits: 0, oldRow: 0, oldDetails: 0, oldFocus: 0, oldStreet: 0 };
    const inspect = () => {
      data.commits++;
      const has = key => !!document.querySelector(`[data-testid="${key}"]`);
      if (has('row-matinee-01') || has('row-matinee-03')) data.oldRow++;
      if (has('details') || has('preview')) data.oldDetails++;
      if (has('street')) data.oldStreet++;
      const current = document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid');
      if (['street', 'row-matinee-01', 'row-matinee-03', 'open-preview', 'play', 'preview'].includes(current)) data.oldFocus++;
    };
    const observer = new MutationObserver(inspect);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    document.addEventListener('focusin', inspect);
    inspect();
    window.__p05Fixture.stopInvalidationWatch = () => {
      inspect();
      observer.disconnect();
      document.removeEventListener('focusin', inspect);
      return data;
    };
  });
}

async function finishInvalidation(page, data) {
  data.invalidation = await page.evaluate(() => window.__p05Fixture.stopInvalidationWatch());
  expect(data.invalidation.commits).toBeGreaterThanOrEqual(2);
  expect(data.invalidation).toMatchObject({ oldRow: 0, oldDetails: 0, oldFocus: 0, oldStreet: 0 });
  await focus(page, 'search');
  await show(page, 'row-matinee-02');
  await hidden(page, 'row-matinee-01');
  await hidden(page, 'row-matinee-03');
}

async function run() {
  await mkdir(out, { recursive: true, mode: 0o700 });
  try {
    const previous = JSON.parse(await readFile(reportFile, 'utf8'));
    report.run = previous.run + 1;
    report.priorFailures = previous.priorFailures ?? [];
    if (previous.failures.length) {
      const historical = `${diagnostic ? `diagnostic-${diagnostic}` : 'evidence'}-run-${previous.run}.json`;
      await writeFile(join(out, historical), JSON.stringify(previous, null, 2) + '\n', { mode: 0o600 });
      report.priorFailures.push({ run: previous.run, report: historical, failures: previous.failures });
    }
  } catch (error) { if (error?.code !== 'ENOENT') throw error; }
  checkAt('source-matches-built-inputs');
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const builtSource = JSON.parse(await readFile(join(root, 'dist/p05-source.json'), 'utf8'));
  report.source = { head: git('rev-parse', 'HEAD'), dirty: !!git('status', '--porcelain'),
    sha256: inputDigest(root), builtSha256: builtSource.sha256 };
  expect(report.source.sha256).toBe(report.source.builtSha256);
  const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));
  report.environment = { arch: arch(), node: process.versions.node, npm: execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim(),
    versions: Object.fromEntries(['@jellyfin/sdk', 'three', '@playwright/test'].map(name => [name, lock.packages[`node_modules/${name}`].version])),
    cpu: cpus()[0]?.model, cpuCount: cpus().length, ramMiB: Math.round(totalmem() / 2 ** 20), display: 'headless, no physical display assumed' };
  const buildBytes = await readFile(join(root, 'dist/p05-build.json'));
  const build = JSON.parse(buildBytes);
  checkAt('private-browser');
  browserHandle = await launchFixture();
  Object.assign(report.environment, { chromium: browserHandle.version, chromiumBuild: browserHandle.build, chromiumHeadless: true });
  checkAt('original-portrait-pngs');
  const posters = await rasterPosters(browserHandle.browser, posterDesigns);
  report.fixture.posters = Object.fromEntries(Object.entries(posters).map(([id, bytes]) => [id, { width: 320, height: 480,
    contentType: 'image/png', bytes: bytes.length, sha256: sha256(bytes) }]));
  checkAt('static-server-build-identity');
  server = await fixtureServer(join(root, 'dist/p05'), posters);
  report.build = { manifestSha256: sha256(buildBytes), files: server.inventory };
  expect(build).toEqual(expect.any(Array));
  expect(server.inventory.filter(file => file.three).length).toBeGreaterThan(0);
  const manifestName = file => file.replace(/^\/?(?:web\/)?/, '');
  for (const file of server.inventory.filter(f => f.file.endsWith('.js'))) {
    const fromManifest = build.find(row => manifestName(row.file) === file.file);
    expect(fromManifest).toMatchObject({ bytes: file.bytes, sha256: file.sha256, three: file.three });
    if (file.rendererCode) expect(file.three).toBe(true);
  }
  expect(build.length).toBe(server.inventory.filter(f => f.file.endsWith('.js')).length);
  report.status = 'FAIL';

  await section('I1-passive-browser-replay', {}, async ({ page, data, requests }) => {
    checkAt('sign-in-and-spawn');
    await signIn(page);
    const spawn = await world(page);
    expect(Math.abs(spawn.x - startX)).toBeLessThan(3);
    expect(Math.abs(spawn.y - 165)).toBeLessThan(3);
    expect(Math.abs(spawn.z - startZ)).toBeLessThan(3);
    checkAt('unactivated-adjacent-pavement-passes');
    await reachPavement(page);
    await trackPreview(page);
    const [west, east] = [thresholds['matinee-01'][0], thresholds['matinee-03'][0]];
    const crossings = [];
    data.replay = { targetPasses: 20, physicalPasses: 0, crossings };
    for (let i = 0; i < 20; i++) {
      const eastbound = i % 2 === 0;
      checkAt(`unactivated-pavement-crossing-${i + 1}`);
      const start = await pose(page);
      const end = eastbound ? await traverse(page, east + 40) : await traverse(page, west - 40, 's');
      crossings.push({ pass: i + 1, direction: eastbound ? 'east' : 'west', fromCm: [start.x, start.z], toCm: [end.x, end.z] });
      expect(eastbound ? start.x : end.x).toBeLessThan(west);
      expect(eastbound ? end.x : start.x).toBeGreaterThan(east);
      expect(Math.abs(end.z - pavement)).toBeLessThan(20);
      data.replay.physicalPasses++;
    }
    checkAt('twenty-crossings-no-details-watch-or-play');
    const recorded = await page.evaluate(() => window.__p05Fixture.stopPreviewTracker());
    Object.assign(data.replay, { sampleCount: recorded.samples.length,
      fullDetails: recorded.transitions.filter(t => t.details).length, fullWatch: recorded.transitions.filter(t => t.watch).length,
      nativePlayEvents: recorded.playEvents, nativePlayingEvents: recorded.playingEvents,
      negotiations: value(requests, 'playback-info').length, playStarts: value(requests, 'playing').length });
    expect(data.replay).toMatchObject({ physicalPasses: 20, fullDetails: 0, fullWatch: 0, nativePlayEvents: 0, nativePlayingEvents: 0,
      negotiations: 0, playStarts: 0 });
    expect(recorded.samples.every(sample => Math.abs(100 * sample.z - pavement) < 20)).toBe(true);
    await hidden(page, 'details');
  });

  await section('I1-deliberate-doors', {}, async ({ page, data, requests, a }) => {
    checkAt('sign-in-and-spawn');
    await signIn(page);
    await world(page);
    await reachPavement(page);
    data.doors = {};
    for (const [i, m] of [movies[0], movies[2]].entries()) {
      checkAt(`deliberate-dwell-and-focus-${m.id}`);
      if (i) await facePavement(page);
      await traverse(page, thresholds[m.id][0]);
      await hidden(page, 'preview');
      await trackPreview(page);
      await aimed(page, m);
      const timing = data.doors[m.id] = await previewTiming(page, m);
      expect(timing).toMatchObject({ focusStayedOnStreet: true, wrongTitles: 0, detailsTransitions: 0, previewAppearances: 1 });
      // A sample window, not proof of the exact 450 ms threshold. Kernel owns exact dwell.
      expect(timing.latestDwellMs).toBeGreaterThanOrEqual(450);
      const oldButton = await id(page, 'open-preview').elementHandle();
      if (!i) {
        checkAt('look-away-clears-and-stale-action-does-not-open');
        await turn(page, 90);
        await hidden(page, 'preview');
        await rejectStale(page, oldButton);
        await aimed(page, m);
      } else {
        checkAt('retreat-clears-and-stale-action-does-not-open');
        const begin = await pose(page);
        const [x, y, z] = thresholds[m.id];
        const retreat = await walkToZ(page, z + 585, 's');
        timing.retreatRangeCm = Math.hypot(retreat.x - x, retreat.y - y, retreat.z - z);
        expect(timing.retreatRangeCm).toBeGreaterThan(550);
        await hidden(page, 'preview');
        await rejectStale(page, oldButton);
        await walkToZ(page, begin.z + 6, 'w');
        await aimed(page, m);
      }
      checkAt(`explicit-details-back-${m.id}`);
      if (!i) {
        await click(page, 'capture');
        await expect.poll(async () => (await stats(page)).locked).toBe(true);
        await aimed(page, m);
      }
      await page.keyboard.press('e');
      await expect(id(page, 'details')).toContainText(m.title);
      timing.detailsAX = await ax(page, a, ':focus', { role: /^heading$/, name: new RegExp(m.title) });
      expect(focusVisible(timing.detailsAX)).toBe(true);
      if (!i) await expect.poll(async () => (await stats(page)).lockTransitions)
        .toEqual([{ locked: true, trusted: true }, { locked: false, trusted: true }]);
      const stopped = await pose(page);
      await page.keyboard.down('w');
      await sleep(230);
      await page.keyboard.up('w');
      expect(travel(stopped, await pose(page))).toBeLessThan(1);
      expect((await stats(page)).locked).toBe(false);
      await page.keyboard.press('Escape');
      await focus(page, 'street');
      expect((await stats(page)).locked).toBe(false);
    }
    expect(value(requests, 'playback-info')).toEqual([]);
  });

  await section('I2-native-lock-unlock-blur', {}, async ({ page, data }) => {
    checkAt('sign-in-and-spawn');
    await signIn(page);
    await world(page);
    checkAt('native-pointer-lock');
    await click(page, 'capture');
    await expect.poll(async () => (await stats(page)).locked).toBe(true);
    await focus(page, 'street');
    await expect.poll(async () => (await stats(page)).lockTransitions).toContainEqual({ locked: true, trusted: true });
    checkAt('release-lock-with-key-held');
    const lockedAt = await pose(page);
    await page.keyboard.down('w');
    try {
      await expect.poll(async () => travel(lockedAt, await pose(page))).toBeGreaterThan(8);
      await page.evaluate(() => document.exitPointerLock());
      await expect.poll(async () => (await stats(page)).locked).toBe(false);
      await sleep(90);
      const before = await pose(page);
      await sleep(260);
      expect(travel(before, await pose(page))).toBeLessThan(1);
    } finally { await page.keyboard.up('w'); }
    await expect.poll(async () => (await stats(page)).lockTransitions).toContainEqual({ locked: false, trusted: true });
    checkAt('trusted-canvas-blur-held-key-and-return');
    await focus(page, 'street');
    const prior = (await stats(page)).surfaceBlurs.length;
    const ready = await pose(page);
    await page.keyboard.down('w');
    try {
      await expect.poll(async () => travel(ready, await pose(page))).toBeGreaterThan(8);
      await page.keyboard.press('Tab');
      await expect(id(page, 'street')).not.toBeFocused();
      const blur = (await stats(page)).surfaceBlurs.slice(prior);
      expect(blur).toEqual([{ trusted: true }]);
      const stopped = await pose(page);
      await page.keyboard.press('Shift+Tab');
      await focus(page, 'street');
      await sleep(260);
      data.canvasReturnJumpCm = travel(stopped, await pose(page));
      expect(data.canvasReturnJumpCm).toBeLessThan(1);
    } finally { await page.keyboard.up('w'); }
    checkAt('synthetic-window-blur-for-two-second-gap');
    const resumed = await pose(page);
    await page.keyboard.down('w');
    try {
      await expect.poll(async () => travel(resumed, await pose(page))).toBeGreaterThan(8);
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      const stopped = await pose(page);
      const before = await stats(page);
      await sleep(2_000);
      const after = await stats(page);
      data.injectedWindowBlur = { trusted: after.blurs.at(-1)?.trusted, drawCalls: after.drawCalls - before.drawCalls,
        uploads: after.uploads - before.uploads };
      expect(data.injectedWindowBlur).toEqual({ trusted: false, drawCalls: 0, uploads: 0 });
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await sleep(260);
      data.windowReturnJumpCm = travel(stopped, await pose(page));
      expect(data.windowReturnJumpCm).toBeLessThan(1);
    } finally { await page.keyboard.up('w'); }
  });

  for (const reduced of [false, true]) {
    await section(`I2-capture-refusal-drag-${reduced ? 'reduce' : 'normal'}`,
      { denyCapture: true, reducedMotion: reduced ? 'reduce' : 'no-preference' }, async ({ page, data }) => {
        checkAt('sign-in-and-spawn');
        await signIn(page);
        const spawn = await world(page);
        checkAt('injected-pointer-lock-denial-keeps-street-usable');
        await click(page, 'capture');
        await focus(page, 'street');
        const s = await stats(page);
        expect(s).toMatchObject({ lockRequests: 1, injectedDenials: 1, locked: false, reduced });
        expect(s.lockTransitions).toEqual([]);
        checkAt('mouse-drag-and-keyboard-turn');
        await drag(page, 100, 0);
        await expect.poll(async () => (await pose(page)).yaw - spawn.yaw).toBeCloseTo(18, 0);
        const turned = await turn(page, spawn.yaw);
        expect(Math.abs(turned.yaw - spawn.yaw)).toBeLessThan(10);
        data.look = { before: spawn, afterDragAndTurn: turned };
        expect(travel(spawn, turned)).toBeLessThan(1);
        expect(Math.abs(turned.y - 165)).toBeLessThan(1);
      });
  }

  await section('I3-injected-playback-403', {}, async ({ page, controls, requests, data, a }) => {
    checkAt('format-and-authorship-of-denied-negotiation');
    controls.playback = 403;
    await signIn(page);
    await click(page, 'row-matinee-02');
    await click(page, 'play');
    await show(page, 'alert');
    data.alert = await axId(page, a, 'alert', { role: /^alert$/ });
    expect(data.alert.live).toBe('assertive');
    expect(value(requests, 'playback-info')).toEqual([{ method: 'POST', label: 'playback-info', status: 403, movie: 'matinee-02' }]);
    expect(value(requests, 'playing').length + value(requests, 'stream-unavailable').length).toBe(0);
    checkAt('back-and-use-directory-after-denial');
    for (let i = 0; i < 2 && !await id(page, 'search').isVisible(); i++) await page.keyboard.press('Escape');
    await show(page, 'search');
    await click(page, 'row-matinee-03');
    await expect(id(page, 'details')).toContainText(movies[2].title);
    await page.keyboard.press('Escape');
    await focus(page, 'row-matinee-03');
  });

  await section('I3-native-context-loss', {}, async ({ page, data, a }) => {
    checkAt('native-renderer-ready');
    await signIn(page);
    await world(page);
    checkAt('force-actual-WEBGL-lose-context');
    data.extensionInvoked = await page.evaluate(() => {
      const gl = window.__p05Fixture.data.gl;
      const ext = gl?.getExtension('WEBGL_lose_context');
      ext?.loseContext();
      return !!ext;
    });
    expect(data.extensionInvoked).toBe(true);
    await expect.poll(async () => (await stats(page)).realLoss).toBe(1);
    checkAt('renderer-loss-recovers-directory-and-focus');
    await show(page, 'alert');
    await focus(page, 'search');
    data.alert = await axId(page, a, 'alert', { role: /^alert$/ });
    expect(data.alert.live).toBe('assertive');
    await hidden(page, 'street');
    await click(page, 'row-matinee-02');
    await expect(id(page, 'details')).toContainText(movies[1].title);
  });

  await section('I3-context-loss-filtered-back', {}, async ({ page, data }) => {
    checkAt('filter-excludes-copper-ticket');
    await signIn(page);
    await id(page, 'search').fill('Night at the Rialto');
    await hidden(page, 'row-matinee-01');
    await show(page, 'row-matinee-02');
    checkAt('open-copper-details-from-street');
    await world(page);
    await copperPath(page);
    await expect(id(page, 'preview')).toContainText(movies[0].title);
    await page.keyboard.press('e');
    await expect(id(page, 'details')).toContainText(movies[0].title);
    checkAt('actual-gl-loss-preserves-details');
    await page.evaluate(() => window.__p05Fixture.data.gl?.getExtension('WEBGL_lose_context')?.loseContext());
    await expect.poll(async () => (await stats(page)).realLoss).toBe(1);
    await show(page, 'alert');
    await expect(id(page, 'details')).toContainText(movies[0].title);
    checkAt('back-focus-is-visible-even-when-origin-row-is-filtered');
    await page.keyboard.press('Escape');
    await show(page, 'search');
    data.back = { focus: await stage(page), originRowVisible: await id(page, 'row-matinee-01').isVisible() };
    expect(data.back).toEqual({ focus: 'search', originRowVisible: false });
    await expect(id(page, 'search')).toHaveValue('Night at the Rialto');
  });

  await section('I3-stale-three-import-logout', {}, async ({ page, controls, data, requests }) => {
    checkAt('hold-actual-lazy-chunk-across-logout');
    await signIn(page);
    const gate = controls.chunk = barrier();
    await click(page, 'explore');
    await waitForGate(gate);
    await click(page, 'logout');
    await signIn(page, true);
    await invalidationWatch(page);
    checkAt('release-old-lazy-chunk-and-check-current-state');
    gate.open();
    await expect.poll(() => value(requests, 'build').some(r => r.file.includes('three-world'))).toBe(true);
    await sleep(420);
    await finishInvalidation(page, data);
    expect((await stats(page)).graphicsContexts).toBe(0);
    data.heldRequests = gate.count;
  });

  await section('I3-stale-poster-http-logout', {}, async ({ page, controls, data, requests }) => {
    checkAt('hold-actual-poster-response-across-logout');
    await signIn(page);
    const gate = controls.poster = { ...barrier(), id: 'matinee-01' };
    await click(page, 'explore');
    await waitForGate(gate);
    await click(page, 'logout');
    await signIn(page, true);
    await invalidationWatch(page);
    checkAt('release-old-poster-response-and-check-current-state');
    gate.open();
    await expect.poll(() => value(requests, 'poster').some(r => r.movie === gate.id)).toBe(true);
    await sleep(420);
    await finishInvalidation(page, data);
    data.heldRequests = gate.count;
  });

  await section('I3-expired-session-from-world-poster', {}, async ({ page, controls, requests, data }) => {
    checkAt('world-poster-401-expires-account');
    controls.posterStatus = { id: 'matinee-01', status: 401 };
    await signIn(page);
    await click(page, 'explore');
    await show(page, 'username');
    await hidden(page, 'street');
    await hidden(page, 'preview');
    await hidden(page, 'details');
    expect(await page.getByTestId(/^row-matinee-/).count()).toBe(0);
    expect(value(requests, 'poster')).toContainEqual({ method: 'GET', label: 'poster', status: 401, movie: 'matinee-01' });
    checkAt('fresh-restricted-account-after-server-invalidation');
    await signIn(page, true);
    await invalidationWatch(page);
    await sleep(220);
    await finishInvalidation(page, data);
  });

  await section('I3-stale-decoded-poster-logout', { gateBitmap: true }, async ({ page, data }) => {
    checkAt('hold-native-bitmap-across-logout');
    await signIn(page);
    await page.evaluate(() => { window.__p05Fixture.data.bitmapGate = true; });
    await click(page, 'explore');
    await expect.poll(async () => (await stats(page)).bitmapHeld).toBeGreaterThan(0);
    await click(page, 'logout');
    await signIn(page, true);
    await invalidationWatch(page);
    checkAt('release-old-already-decoded-bitmap-and-check-state');
    const before = await stats(page);
    await page.evaluate(() => window.__p05Fixture.release());
    await expect.poll(async () => (await stats(page)).bitmapReleased).toBe(before.bitmapHeld);
    await sleep(420);
    await finishInvalidation(page, data);
    const after = await stats(page);
    expect(after.uploads).toBe(before.uploads);
    expect(after.drawCalls).toBe(before.drawCalls);
    data.release = { held: before.bitmapHeld, released: after.bitmapReleased, lateDrawCalls: after.drawCalls - before.drawCalls,
      lateUploads: after.uploads - before.uploads };
  });

  await section('I4-default-keyboard-no-graphics', { noGraphics: true }, ctx => keyboardDirectory(ctx, false));
  await section('I4-opt-in-keyboard-renderer-failure', { noGraphics: true }, ctx => keyboardDirectory(ctx, true));

  for (const motion of ['normal', 'reduce']) {
    await section(`I5-${motion}`, { reducedMotion: motion === 'reduce' ? 'reduce' : 'no-preference' }, async ({ page, data }) => {
      checkAt('fixed-street-and-establishing-image');
      await signIn(page);
      const spawn = await world(page);
      expect((await stats(page)).reduced).toBe(motion === 'reduce');
      await expect.poll(async () => (await stats(page)).uploads).toBeGreaterThan(0);
      await sleep(370);
      const capture = async (view, extra) => {
        const name = `${motion}-${view}`;
        report.images[name] = { ...await screenshot(page, out, diagnostic ? `diagnostic-${name}` : name), view, motion, ...extra };
      };
      await capture('establishing', { poseCm: spawn });
      checkAt('fixed-copper-ticket-preview-image');
      const at = await copperPath(page);
      await expect(id(page, 'preview')).toContainText(movies[0].title);
      await focus(page, 'street');
      await capture('preview', { movie: movies[0].id, poseCm: at });
      checkAt('fixed-copper-ticket-details-image');
      await page.keyboard.press('e');
      await expect(id(page, 'details')).toContainText(movies[0].title);
      await show(page, 'street');
      await expect.poll(() => id(page, 'details').locator('img')
        .evaluateAll(nodes => nodes.some(image => image.complete && image.naturalWidth === 320 && image.naturalHeight === 480))).toBe(true);
      await capture('details', { movie: movies[0].id, poseCm: await pose(page) });
      data.count = 3;
    });
  }
  currentCase = 'inputs';
  checkAt('source-and-manifest-still-match-after-run');
  expect(inputDigest(root)).toBe(report.source.sha256);
  expect(sha256(await readFile(join(root, 'dist/p05-build.json')))).toBe(report.build.manifestSha256);
  if (diagnostic) {
    currentCase = diagnostic;
    checkAt('diagnostic-case-exists');
    expect(report.cases[diagnostic]).toBeDefined();
    return;
  }
  currentCase = 'I5-integrity';
  checkAt('all-six-distinct-views-present');
  const images = Object.values(report.images);
  expect(images.length).toBe(6);
  for (const motion of ['normal', 'reduce']) expect(new Set(images.filter(v => v.motion === motion).map(v => v.sha256)).size).toBe(3);
}

try { await run(); }
catch (error) { failure(error); }
finally {
  currentCase = 'cleanup';
  checkAt('close-browser-and-private-listener');
  try {
    try { await browserHandle?.close(); }
    finally { report.listenerClosed = server ? await server.close() : null; }
    if (server && !report.listenerClosed) throw new Error('Fixture listener did not close');
  } catch (error) { failure(error); }
  if (report.status !== 'BLOCKED' && !report.failures.length) report.status = 'PASS';
  await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(`${report.status}${diagnostic ? ' (diagnostic only)' : ''} dist/p05-fixture/${diagnostic ? `diagnostic-${diagnostic}.json` : 'evidence.json'}`);
  if (report.status !== 'PASS') process.exitCode = 1;
}
