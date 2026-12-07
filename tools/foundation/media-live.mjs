// Run from the checkout as the unprivileged owner of the available P05 lab.
// Use its original P01_LAB path, an up-to-date build:client, and ulimit -c 0.
// Stock defaults to Playwright Firefox plus the qualified lab FFmpeg libraries.
// B_STOCK_BROWSER=chromium selects Chromium explicitly. Neither engine is retried.
// No setup, installation, watched-state reset, or fallback server is performed here.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

process.umask(0o077);
const label = () => ({ status: 'BLOCKED' });
const evidence = { protocol: 'Checkpoint B real media', utc: new Date().toISOString(), status: 'BLOCKED',
  cases: { qualification: label(), stock: label(), direct: label(), hls: label(), tracks: label() } };
let unexpected = false;
// Report failure without strings from Playwright waiters or browser/network errors.
process.on('unhandledRejection', () => { unexpected = true; });

async function observe() {
  const { check, qualifyLab, reason, round } = await import('../p05/live-guard.mjs');
  const { origin, titles } = await import('../p01/lab-guard.mjs');
  const { advance, tid, video, wait } = await import('../p05/live-browser.mjs');
  const { playbackMark, verifyPlayback } = await import('../p05/live-media.mjs');
  const { clientBytes } = await import('./media-build.mjs');
  const { app, launch, login, logout, stockReader } = await import('./media-browser.mjs');
  const { measureTracks, trackTrafficUnchanged } = await import('./media-tracks.mjs');
  const { cases } = evidence;
  let lab, files, session, stockSession, oracle;

  async function step(out, fail, body) {
    try { await body(); out.status = 'PASS'; delete out.stage; return true; }
    catch (error) { out.status = fail; out.reason = reason(error); return false; }
  }

  async function select(h, id, title, out) {
    const { p, log } = h, expected = oracle.ids;
    const rows = p.locator('[data-testid^="movie-row-"]:visible');
    const visible = () => rows.evaluateAll(els => els.map(el => ({
      id: el.getAttribute('data-testid').slice('movie-row-'.length), title: el.querySelector('h2')?.textContent,
    })));
    const seen = new Set();
    let targetPage, page = 0;
    for (;; page++) {
      await rows.first().waitFor();
      const batch = await visible();
      check(batch.length > 0 && batch.length <= 24, 'visible movie page is not bounded');
      for (const row of batch) {
        check(expected.get(row.title) === row.id && !seen.has(row.id), 'unexpected, restricted or duplicated film in directory');
        seen.add(row.id);
        if (row.id === id) { targetPage = page; out.selectedOrdinal = seen.size; }
      }
      if (!await tid(p, 'pager-next').isEnabled()) break;
      check(seen.size < expected.size, 'extra pages after the expected catalogue');
      await tid(p, 'pager-next').click();
      await wait(async () => { const next = await visible(); return next.length && next[0].id !== batch[0].id; }, 'next movie page did not open');
    }
    await log.drain();
    const listed = new Set(log.pages.flatMap(batch => batch.items.map(row => row.id)));
    check(seen.size === expected.size && listed.size === expected.size && targetPage != null &&
      log.pages.every(batch => Number.isInteger(batch.limit) && batch.limit > 0 && batch.limit <= 24 &&
        batch.items.every(row => expected.get(row.title) === row.id)) && log.art.every(id => seen.has(id)),
    'stock, application and real catalogue membership did not agree');
    out.permittedFilms = seen.size;
    out.restrictedAbsent = true;
    for (; page > targetPage; page--) {
      const previous = (await visible())[0].id;
      await tid(p, 'pager-prev').click();
      await wait(async () => { const next = await visible(); return next.length && next[0].id !== previous; }, 'previous movie page did not open');
    }
    await tid(p, 'movie-select-' + id).click();
    await tid(p, 'details').getByRole('heading', { name: title, exact: true }).waitFor();
  }

  async function confirmedLogout(h) {
    const { p, log } = h;
    await logout(p);
    check(!await tid(p, 'details').isVisible() && !await p.locator('[data-testid^="movie-row-"]').count(), 'logout retained a prior catalogue or details');
    await log.drain();
    check(log.pages.every(batch => batch.items.every(row => oracle.ids.get(row.title) === row.id)),
      'a later catalogue response included an unpermitted film');
  }

  async function closeTrial(h, out) {
    const { p } = h;
    // Do not leave a failed trial intentionally playing. Keep its triggering phase and error.
    try {
      if (await tid(p, 'stop').isVisible()) {
        await tid(p, 'stop').click({ timeout: 3_000 });
        await tid(p, 'stop').waitFor({ state: 'hidden', timeout: 5_000 });
      }
      if (await tid(p, 'logout').isVisible()) await logout(p);
    } catch { out.cleanup = 'stop or logout not confirmed'; }
    try { await h.audit(out.audit = {}); out.audit.status = 'PASS'; }
    catch { out.audit.status = 'FAIL'; }
    await h.c.close().catch(() => { out.cleanup ??= 'context close not confirmed'; });
    if (!out.stage && (out.cleanup || out.audit.status === 'FAIL')) {
      out.stage = 'app-audit-and-cleanup';
      check(false, 'app audit or cleanup failed');
    }
  }

  async function trial(out, title, method, id, saved = null) {
    const h = await app(session.browser, lab, files, oracle.ids, id);
    const { p, log } = h;
    try {
      out.stage = 'reader-b-login';
      await login(h, lab);
      out.restrictedReader = true;
      out.stage = 'permitted-directory';
      await select(h, id, title, out);
      if (method === 'Transcode') check(out.selectedOrdinal > 1, 'encode film did not exercise a non-first movie');
      out.stage = saved == null ? 'real-playback' : 'fresh-context-resume';
      const mark = playbackMark(h);
      const control = saved == null ? 'play' : 'resume';
      await tid(p, control).click();
      // A real, visible, rate-1 native video must advance its time and decoded frames.
      await tid(p, 'video-host').locator('video').waitFor();
      if (saved != null) {
        await wait(async () => {
          const s = await video(p);
          return s && s.playing && !s.error && !s.seeking && s.frames > 0 && s.time > 1;
        }, 'fresh application did not decode its resumed video', 30_000);
        const observed = (await video(p)).time;
        out.resume = { stockSavedSeconds: round(saved), decodedSeconds: round(observed), deltaSeconds: round(Math.abs(observed - saved)) };
        check(Math.abs(observed - saved) <= 5, 'fresh application resume differed from stock position');
      }
      out.decoded = await advance(p, saved == null ? 30 : 3, saved == null ? 55_000 : 30_000);
      if (saved == null) {
        // Seek the original synthetic signal into the qualified lab's resume window.
        // This fixed position makes repeats independent of then-current watched/position state.
        out.stage = 'native-seek-and-progress';
        const v = tid(p, 'video-host').locator('video');
        await v.evaluate(el => { el.pause(); el.currentTime = 90; });
        await wait(async () => { const s = await video(p); return s && !s.playing && !s.seeking && !s.error && Math.abs(s.time - 90) <= 1; }, 'native seek did not reach the resume window', 20_000);
        await v.evaluate(el => el.play());
        out.afterSeek = await advance(p, 2);
      }
      await wait(async () => {
        await log.drain();
        return log.reports.slice(mark.reports).some(r => r.kind === 'progress' && r.paused === false && r.ticks >= 90e7);
      }, 'no playing progress report in the resume window', 15_000);
      const end = await video(p);
      out.stage = 'stop-and-report-correlation';
      check(end && end.playing && !end.error && !end.seeking && await tid(p, 'stop').isVisible(), 'video was not active at Stop');
      await tid(p, 'stop').click();
      await tid(p, 'stop').waitFor({ state: 'hidden' });
      await tid(p, 'details').getByRole('heading', { name: title, exact: true }).waitFor();
      const playback = await verifyPlayback(h, mark, id, method, { seek: saved == null, position: end.time });
      const requests = h.reportRequests.slice(mark.reqs).map(r => new URL(r.url()).pathname.split('/').at(-1).toLowerCase());
      check(playback.reports.some(r => r.kind === 'progress' && r.paused === false && r.seconds >= (saved ?? 90) - 2 &&
        r.seconds <= playback.stopSeconds + 2), 'playing progress did not match the observed time window');
      check(requests.every((r, i) => r === ({ start: 'playing', progress: 'progress', stop: 'stopped' })[playback.reports[i]?.kind]),
        'playback report requests were not ordered start, progress, stop');
      const { rendererAtStop: _, ...result } = playback;
      out.playback = result;
      out.stage = 'logout';
      await confirmedLogout(h);
      check(h.reportRequests.length === mark.reqs + requests.length && h.infoRequests.length === mark.info + 1,
        'playback issued another negotiation or report after Stop');
      delete out.stage;
    } finally { await closeTrial(h, out); }
  }

  async function trackTrial(out) {
    const title = titles[1], id = oracle.ids.get(title);
    out.stage = 'corroborated-encode-resume';
    const data = await oracle.details(title);
    const saved = data?.PlaybackPositionTicks / 1e7;
    const previousStop = cases.hls.reopened.playback.stopSeconds;
    check(data?.Played === false && Number.isFinite(saved) && saved > 0 && Math.abs(saved - previousStop) <= 5,
      'fresh stock details did not corroborate the Encode stop position');
    oracle.assertSafe();
    out.stage = 'track-app-context';
    const h = await app(session.browser, lab, files, oracle.ids, id, { tracks: true });
    try {
      out.stage = 'reader-b-login';
      await login(h, lab);
      out.restrictedReader = true;
      out.stage = 'permitted-directory';
      await select(h, id, title, out);
      check(out.selectedOrdinal > 1, 'encode film did not exercise a non-first movie');
      const stopped = await measureTracks(h, { id, title, saved, out });
      out.stage = 'track-logout';
      await confirmedLogout(h);
      check(trackTrafficUnchanged(h, stopped), 'track playback issued more traffic after Stop');
      delete out.stage;
    } finally { await closeTrial(h, out); }
  }

  try {
    if (!await step(cases.qualification, 'BLOCKED', async () => {
      cases.qualification.stage = 'client-build';
      files = clientBytes(evidence);
      lab = await qualifyLab(evidence, stage => { cases.qualification.stage = stage; });
      cases.qualification.stage = 'chromium-launch';
      session = await launch();
      const chromium = session.browser.version();
      check(/^\d+(?:\.\d+){1,3}$/.test(chromium), 'could not identify Chromium version');
      evidence.chromium = chromium;
    })) return;
    if (!await step(cases.stock, 'BLOCKED', async () => {
      cases.stock.stage = 'independent-stock-membership';
      const engine = process.env.B_STOCK_BROWSER ?? 'firefox';
      check(['chromium', 'firefox'].includes(engine), 'unknown stock browser');
      cases.stock.engine = engine;
      if (engine === 'firefox') stockSession = await launch(engine, lab);
      const browser = (stockSession ?? session).browser;
      cases.stock.browser = browser.version();
      oracle = await stockReader(browser, lab);
      cases.stock.restrictedReader = true;
      cases.stock.permittedFilms = ['Direct', 'Encode', 'No Poster'];
      cases.stock.restrictedAbsent = true;
    })) return;
    for (const [key, title, method] of [['direct', titles[0], 'DirectPlay'], ['hls', titles[1], 'Transcode']]) {
      const out = cases[key], id = oracle.ids.get(title);
      await step(out, 'FAIL', async () => {
        out.stage = 'application-playback';
        const logs = join(lab.dir, 'log');
        const encoders = () => readdirSync(logs, { withFileTypes: true }).filter(f => f.isFile() && /^FFmpeg\.Transcode-.*\.log$/.test(f.name)).map(f => f.name);
        const before = method === 'Transcode' ? new Set(encoders()) : null;
        await trial(out.initial = {}, title, method, id);
        if (before) {
          out.stage = 'independent-encoder-record';
          // Summarise only new private records. Never retain paths, command lines or log text.
          const added = encoders().filter(f => !before.has(f));
          const matched = added.filter(f => {
            const record = readFileSync(join(logs, f), 'utf8');
            return record.includes('P01 Encode.mkv') && /mpeg2video \(native\) -> h264 \(libx264\)/i.test(record) &&
              /Output #0, hls,/i.test(record) && /Video: h264/i.test(record);
          }).length;
          out.encoder = { newRecords: added.length, originalMpeg2ToH264Hls: matched };
          check(matched > 0, 'no new corroborating video encoder record');
        }
        const stop = out.initial.playback.stopSeconds;
        out.stage = 'independent-stock-position';
        const data = await oracle.details(title);
        const saved = data?.PlaybackPositionTicks / 1e7;
        out.stockSavedSeconds = round(saved);
        check(data?.Played === false && Number.isFinite(saved) && saved > 0 && Math.abs(saved - stop) <= 5,
          'independent stock details did not confirm the saved position');
        oracle.assertSafe();
        out.stage = 'fresh-application-resume';
        await trial(out.reopened = {}, title, method, id, saved);
        out.stage = 'independent-stock-resume';
        try {
          const stock = await oracle.resume(title);
          const stopAgain = out.reopened.playback.stopSeconds;
          out.stockResume = { savedSeconds: round(stock.savedSeconds), decodedSeconds: round(stock.observedSeconds),
            deltaSeconds: round(Math.abs(stock.observedSeconds - stopAgain)) };
          check(Math.abs(stock.savedSeconds - stopAgain) <= 5 && Math.abs(stock.observedSeconds - stopAgain) <= 5,
            'actual stock playback did not resume near the reported stop');
          oracle.assertSafe();
        } finally { await oracle.clearPlayback(); }
      });
    }
    if (cases.direct.status === 'PASS' && cases.hls.status === 'PASS') await step(cases.tracks, 'FAIL', () => trackTrial(cases.tracks));
    else cases.tracks.reason = 'requires passing Direct and HLS cases';
  } finally {
    if (oracle) await oracle.close().catch(() => { evidence.cleanup = 'stock context did not close'; });
    if (stockSession) await stockSession.close().catch(() => { evidence.cleanup = 'stock browser did not close'; });
    if (session) await session.close().catch(() => { evidence.cleanup = 'browser did not close'; });
  }
}

if ([process.env.DEBUG, process.env.PWDEBUG, process.env.NODE_DEBUG, process.env.NODE_DEBUG_NATIVE].some(Boolean)) {
  evidence.reason = 'disable browser and Node debug options';
} else {
  try { await observe(); }
  catch { evidence.reason = 'observer or dependency failure'; }
}
if (unexpected) evidence.reason = 'unhandled observer failure';
const statuses = Object.values(evidence.cases).map(c => c.status);
evidence.status = evidence.cleanup || statuses.includes('FAIL') ? 'FAIL' :
  evidence.reason || statuses.includes('BLOCKED') ? 'BLOCKED' : 'PASS';
try {
  for (const dir of ['dist', 'dist/foundation-live']) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (realpathSync(dir) !== resolve(dir)) throw new Error();
  }
  const filename = `dist/foundation-live/run-${randomUUID()}.json`;
  writeFileSync(filename, JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(`Checkpoint B: ${evidence.status}`);
} catch {
  console.error('Checkpoint B: BLOCKED - could not write private evidence');
  process.exitCode = 1;
}
for (const [key, rec] of Object.entries(evidence.cases)) console.log(`${key}: ${rec.status}${rec.reason ? ` - ${rec.reason}` : ''}`);
if (evidence.status !== 'PASS') process.exitCode = 1;
