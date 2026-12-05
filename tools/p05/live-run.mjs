import { cpus, totalmem, arch, release } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { api, controlLogin, names, origin, titles } from '../p01/lab-guard.mjs';
import { stock } from '../p01/stock.mjs';
import { app, advance, launch, login, matchDirectory, tid, video, wait } from './live-browser.mjs';
import { check, qualify, reason } from './live-guard.mjs';
import { continuity, healthyContinuity, openRow, playbackMark, playControl, verifyPlayback } from './live-media.mjs';
import { keyboardFlow } from './live-keyboard.mjs';
import { explore, spatialDetails } from './live-street.mjs';

const directTitle = titles[0], encodeTitle = titles[1];
async function preparePlaybackBaseline(lab, oracle, rec) {
  const movies = [[directTitle, 'Direct'], [encodeTitle, 'Encode']];
  const planned = [];
  const evidence = rec.setupOnlyPlaybackReset = {
    operation: 'P01 standard unplayed reset', scope: 'Reader B Direct and Encode only', movies: [],
  };
  const isValid = d => typeof d?.Played === 'boolean' && Number.isSafeInteger(d.PlaybackPositionTicks ?? 0) && (d.PlaybackPositionTicks ?? 0) >= 0;
  const isZero = d => isValid(d) && !d.Played && (d.PlaybackPositionTicks ?? 0) === 0;
  check(oracle.ids.size === 3 && titles.slice(0, 3).every(t => /^[a-f0-9]{32}$/i.test(oracle.ids.get(t))) &&
    new Set(oracle.ids.values()).size === 3, 'cannot tie reset scope to independent stock membership');
  for (const [title, alias] of movies) {
    const data = await oracle.details(title);
    check(isValid(data), 'stock did not expose usable baseline playback state');
    const observed = { alias, needed: !isZero(data), resetAccepted: false, stockZeroConfirmed: false };
    evidence.movies.push(observed);
    if (observed.needed) planned.push([oracle.ids.get(title), observed]);
  }
  if (planned.length) {
    lab.checkListener();
    const token = await controlLogin(lab.state, 'b');
    try {
      const b = await api('/Users/Me', { token });
      check(b?.Name === names.b && (!b.ServerId || b.ServerId === lab.state.serverId) &&
        b.Policy?.IsAdministrator === false && b.Policy.EnableAllFolders === false && b.Policy.EnabledFolders?.length === 1,
      'cannot confirm the restricted Reader B reset principal');
      for (const [item, observed] of planned) {
        lab.checkListener();
        await api('/UserPlayedItems/' + item, { method: 'DELETE', token });
        observed.resetAccepted = true;
      }
    } finally {
      lab.checkListener();
      await api('/Sessions/Logout', { method: 'POST', token });
    }
  }
  for (const [i, [title]] of movies.entries()) {
    evidence.movies[i].stockZeroConfirmed = isZero(await oracle.details(title));
    check(evidence.movies[i].stockZeroConfirmed, 'stock did not confirm a zero, unplayed setup baseline');
  }
}
function enterWithPointer(h) { return async (name, pass) => {
  await tid(h.p, 'username').fill(name);
  await tid(h.p, 'password').fill(pass);
  await tid(h.p, 'login').click();
}; }
async function focusIs(page, testId) {
  return page.evaluate(testId => document.activeElement?.getAttribute('data-testid') === testId, testId);
}
async function denied(h, id, output, injection) {
  const { p, log } = h;
  await openRow(p, id);
  const before = playbackMark(h);
  const initialFrames = (await video(p))?.frames ?? 0;
  await (await playControl(p)).click();
  await p.getByRole('alert').filter({ hasText: /playback|permitted|denied/i }).waitFor();
  await log.drain();
  check(injection.count === 1 && h.infoRequests.length - before.info === 1 &&
    h.reportRequests.length === before.reqs && h.media.length === before.media && ((await video(p))?.frames ?? 0) <= initialFrames,
  'denied playback negotiated unexpectedly, played media or sent playback reports');
  // Back can first return from the ticket/player surface to details.
  for (let i = 0; i < 2 && !await tid(p, 'row-' + id).isVisible(); i++) {
    await p.keyboard.press('Escape');
    await sleep(140);
  }
  await tid(p, 'row-' + id).waitFor();
  await wait(() => focusIs(p, 'row-' + id), 'denial did not restore directory row focus');
  output.injection = { intentionalHTTPStatus: 403, decodedAfterDenial: 0, directoryReturn: true };
  await openRow(p, id);
  injection.enabled = false;
  const retry = playbackMark(h);
  await (await playControl(p)).click();
  output.recovery = await advance(p, 2);
  await tid(p, 'stop').click();
  output.realPlaybackAfterDenial = await verifyPlayback(h, retry, id, 'DirectPlay');
}

function holdPoster(ids) {
  let release, arm = false, read, settled = false;
  const gate = new Promise(r => { release = r; });
  const expected = new Set(ids.values());
  return {
    arm() { arm = true; }, release, observed: () => !!read, settled: () => settled,
    async route(route, u) {
      if (!arm || route.request().method() !== 'GET') return false;
      const match = /^\/Items\/([^/]+)\/Images\/Primary(?:\/\d+)?$/i.exec(u.pathname);
      if (!match || !expected.has(match[1])) return false;
      arm = false;
      try {
        const response = await route.fetch({ maxRedirects: 0, maxRetries: 0, timeout: 8_000 });
        if (!response.ok()) { await route.fulfill({ response }); return true; }
        // Buffer a successful real B poster response inside the Playwright process.
        const body = await response.body();
        if (!body.length || !response.headers()['content-type']?.startsWith('image/')) { await route.fulfill({ response, body }); return true; }
        read = true;
        await gate;
        await route.fulfill({ response, body });
      } catch { await route.abort().catch(() => {}); }
      finally { settled = true; }
      return true;
    },
  };
}

async function stale(h, hold, output) {
  const { p, lab } = h;
  hold.arm();
  try {
    await explore(h);
    await wait(() => hold.observed(), 'no real lazy world poster was held');
    const finished = p.waitForResponse(r => new URL(r.url()).pathname.toLowerCase() === '/sessions/logout');
    void finished.catch(() => {});
    await tid(p, 'logout').click();
    await tid(p, 'username').waitFor();
    const response = await finished;
    check(response.ok(), 'the real lab did not accept sign-out');
    const oldAuth = await response.request().headerValue('authorization');
    check(oldAuth, 'sign-out did not expose a request binding for validation');
    lab.checkListener();
    const invalid = await fetch(origin + '/Users/Me', { headers: { Authorization: oldAuth }, redirect: 'error', signal: AbortSignal.timeout(8_000) });
    check(invalid.status === 401, 'real server still accepted the signed-out session');
    await p.evaluate(() => {
      const hasOldView = () => !!document.querySelector('[data-testid="street"], [data-testid="preview"], [data-testid="details"], [data-testid^="row-"]');
      const focusIsOld = () => /^(?:street|details|preview|row-)/.test(document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid') ?? '');
      let anomalies = 0;
      const sample = () => { if (hasOldView() || focusIsOld()) anomalies++; };
      const observer = new MutationObserver(sample);
      observer.observe(document.body, { subtree: true, childList: true, attributes: true });
      document.addEventListener('focusin', sample);
      sample();
      window.p05LogoutObservation = () => {
        observer.disconnect(); document.removeEventListener('focusin', sample); sample(); return anomalies;
      };
    });
    hold.release();
    await wait(() => hold.settled(), 'held poster did not settle after sign-out');
    await sleep(1050);
    const staleUpdates = await p.evaluate(() => window.p05LogoutObservation());
    output.logout = { accepted: response.status(), oldSession: invalid.status, heldRealPoster: true, staleUpdates };
    check(staleUpdates === 0 && await tid(p, 'login').isVisible(), 'late world work revived old view or focus');
    await login(h, enterWithPointer(h));
    check(!await tid(p, 'street').count() && !await tid(p, 'preview').count() && !await tid(p, 'details').count() &&
      await focusIs(p, 'search'), 'fresh sign-in revived stale world state');
  } finally { hold.release(); }
}

export async function run(evidence) {
  const { cases } = evidence;
  async function test(key, body) {
    const rec = cases[key] = { status: 'FAIL' };
    try { await body(rec); rec.status = 'PASS'; return true; }
    catch (error) { if (key === 'preflight') rec.status = 'BLOCKED'; rec.reason = reason(error); return false; }
  }
  let lab, browserSession, oracle;
  const audits = evidence.audits = [];
  const get = (label, graphics = 'real', options, testBody, signIn = true) => test(label, async rec => {
    rec.stage = 'open-installed-entry';
    const h = await app(browserSession.browser, lab, graphics, options);
    h.reopen = async () => { await h.p.reload(); await login(h, enterWithPointer(h)); await matchDirectory(h, oracle.ids); };
    try {
      if (signIn) {
        rec.stage = 'reader-b-sign-in';
        await login(h, enterWithPointer(h));
        rec.stage = 'stock-directory-reconciliation';
        await matchDirectory(h, oracle.ids);
      }
      rec.stage = 'browser-trial';
      await testBody(h, rec);
      delete rec.stage;
    } finally {
      // A failed assertion must not intentionally leave a synthetic movie playing.
      // Use the same real controls. Keep the keyboard-only trials keyboard-only.
      try {
        if (await tid(h.p, 'stop').isVisible()) {
          if (signIn) await tid(h.p, 'stop').click({ timeout: 3000 });
          else await h.p.keyboard.press('Escape');
          await tid(h.p, 'stop').waitFor({ state: 'hidden', timeout: 5000 });
        }
      } catch { rec.cleanup = 'stop not confirmed'; }
      try { audits.push({ case: label, ...await h.audit() }); }
      catch { audits.push({ case: label, unreadable: true }); }
      await h.c.close().catch(() => { rec.cleanup ??= 'context close not confirmed'; });
      // Preserve the original stage on a failed body. Never pass an otherwise
      // successful trial with an unconfirmed teardown.
      if (!rec.stage && rec.cleanup) check(false, rec.cleanup);
    }
  });
  try {
    if (!await test('preflight', async rec => {
      lab = await qualify(evidence, stage => { rec.stage = stage; });
      rec.stage = 'chromium-launch';
      browserSession = await launch();
      const chromium = browserSession.browser.version();
      check(lab.safeVersion(chromium), 'unrecognized Chromium version');
      evidence.environment = { node: process.versions.node, chromium, architecture: arch(), kernel: /^\d+\.\d+\.\d+/.exec(release())?.[0] ?? null,
        logicalCPUs: cpus().length, ramGiB: Math.round(totalmem() / 1024 ** 3), viewport: [1280, 800], deviceScaleFactor: 1,
        physicalDisplay: 'NOT TESTED', power: 'NOT TESTED', controls: 'Chromium automation' };
      delete rec.stage;
    })) return;
    if (!await test('stock-b', async rec => {
      lab.checkListener();
      oracle = await stock(browserSession.browser, lab.state, 'b');
      rec.permittedAliases = ['Direct', 'Encode', 'No Poster'];
      rec.independentStockMembership = true;
      await preparePlaybackBaseline(lab, oracle, rec);
    })) return;
    for (const [label, title, method] of [['i3-direct', directTitle, 'DirectPlay'], ['i3-encode', encodeTitle, 'Transcode']]) {
      await get(label, 'real', { reduced: method === 'Transcode' }, async (h, rec) => {
        const id = oracle.ids.get(title);
        rec.reducedMotion = await h.p.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
        check(rec.reducedMotion === (method === 'Transcode'), 'browser motion preference did not match the trial');
        await explore(h);
        await continuity(h, () => spatialDetails(h, oracle.ids, id), id, method, oracle, rec);
      });
    }
    const direct = oracle.ids.get(directTitle), injection = { count: 0, enabled: true };
    await get('i3-direct-healthy-return', 'real', {}, async (h, rec) => {
      await explore(h);
      await healthyContinuity(h, oracle.ids, direct, rec);
    });
    await get('i3-denied', 'real', { async route(route, url) {
      if (!injection.enabled || url.pathname.toLowerCase() !== `/items/${direct.toLowerCase()}/playbackinfo` || route.request().method() !== 'POST') return false;
      injection.count++;
      await route.fulfill({ status: 403 });
      return true;
    } }, (h, rec) => denied(h, direct, rec, injection));
    const hold = holdPoster(oracle.ids);
    await get('i3-stale-world', 'real', { route: hold.route }, (h, rec) => stale(h, hold, rec));
    await get('i4-clean', 'unavailable', {}, (h, rec) => keyboardFlow(h, oracle.ids, rec, false), false);
    await get('i4-create-failure', 'create-failure', {}, (h, rec) => keyboardFlow(h, oracle.ids, rec, true), false);
    await test('privacy', async rec => {
      check(audits.length === 7 && audits.every(a => !a.unreadable && !a.external && !a.blockedWrites && !a.credentialDiagnostics &&
        !a.otherDiagnostics && !a.unknownScripts && a.storesClear && !a.storageAccess.unclassified &&
        !Object.values(a.storageAccess.mutationsOrOpens).some(Boolean)), 'unexpected transport, script, storage or diagnostic observation');
      rec.verifiedAppContexts = audits.length;
    });
  } finally {
    if (oracle) await oracle.close().catch(() => { evidence.interrupted = 'stock context did not close'; });
    if (browserSession) await browserSession.close().catch(() => { evidence.interrupted = 'browser or private profile did not close'; });
  }
}
