// Non-live Playwright driver for the development-only P04 static diagnostic.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBuild, serve, sha256 } from './driver-static.mjs';
import { capture, cold, launch, qualifyGL, residual, routeTimeout, safeReceipt, safeText, snapshot, stepTimeout } from './driver-browser.mjs';
import { sizes, verifyEye, verifyMedia, verifyReceipt, verifyRoute, verifyStats, verifyTransport } from './driver-verify.mjs';

const help = `P04: node tools/p04/browser.mjs [--size=100|1000|5000|20000] [--headed --hardware-metadata FILE]
Default: private headless SwiftShader, four sizes, three fresh contexts each. Hardware verdict BLOCKED.
Build dist/p04 first. --size selects a diagnostic subset, not the full gate. No live or remote modes.
For a reference attempt, run on a named laptop with its real integrated GPU, on a visible desktop.
Keep Chromium foreground and unoccluded. Use a fixed power mode; no virtual display or remoting.
Supply a JSON object with device, cpu, ramGiB (number), os, gpu, gpuKind ("integrated"), driver,
rendererEvidence (specific fragment of the unmasked renderer), powerMode, thermals ("unknown" allowed),
and foregroundConfirmed (true). Include no serial numbers, usernames, paths or credentials.
Confirm real WebGL2 hardware and the driver independently before an attempt. Unknown/software backends,
wrong viewport or DPR and loss of visibility or focus cannot qualify. Do not treat vendor as proof.
The independent hardware reviewer must corroborate the operator metadata, backend, foreground setup,
and full evidence before accepting any hardware result. This runner never certifies hardware.
Evidence: dist/p04-run/browser.json with immutable per-run copies and 1280 x 720 JPEGs.`;
const root = fileURLToPath(new URL('../..', import.meta.url));
const checkIn = list => (name, pass, actual) => {
  list.push({ name, pass: !!pass, ...(actual === undefined ? {} : { actual: safeReceipt(actual) }) });
};
const stopped = error => error?.name === 'TimeoutError' ? 'timeout' :
  ['ENOENT', 'EACCES', 'EEXIST'].includes(error?.code) ? error.code : 'failed';
const ensure = (value, code) => { if (!value) throw new Error(code); };
const waitStage = async (page, stage, timeout = stepTimeout) => {
  await page.waitForFunction(want => [want, 'error'].includes(document.documentElement.dataset.stage), stage, { timeout, polling: 100 });
  return page.evaluate(() => document.documentElement.dataset.stage);
};

async function options(raw) {
  const selected = raw.filter(arg => arg.startsWith('--size='));
  ensure(selected.length <= 1 && selected.every(arg => sizes.map(n => `--size=${n}`).includes(arg)), 'invalid size');
  const headed = raw.includes('--headed');
  const index = raw.indexOf('--hardware-metadata');
  const file = index < 0 ? null : raw[index + 1];
  const remaining = raw.filter((arg, i) => i !== index && !(index >= 0 && i === index + 1) && arg !== '--headed' && !selected.includes(arg));
  ensure(remaining.length === 0 && raw.filter(x => x === '--headed').length <= 1 && headed === !!file &&
    (index < 0 || file && !file.startsWith('--')), 'invalid arguments');
  let metadata = null;
  if (file) {
    const data = JSON.parse(await readFile(file, 'utf8'));
    const text = ['device', 'cpu', 'os', 'gpu', 'driver', 'rendererEvidence', 'powerMode', 'thermals'];
    const other = ['ramGiB', 'gpuKind', 'foregroundConfirmed'];
    ensure(data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length === text.length + other.length &&
      text.every(key => safeText(data[key]) === data[key] && data[key].trim().length >= (key === 'rendererEvidence' ? 5 : 2)) &&
      data.gpuKind === 'integrated' && data.foregroundConfirmed === true && Number.isFinite(data.ramGiB) && data.ramGiB >= 1 && data.ramGiB <= 1024 &&
      ['device', 'cpu', 'os', 'gpu', 'driver', 'rendererEvidence', 'powerMode'].every(key => !/^(unknown|auto|n\/a|none)$/i.test(data[key].trim())),
    'invalid hardware metadata');
    metadata = data;
  }
  return { headed, metadata, sizes: selected.length ? [Number(selected[0].split('=')[1])] : sizes };
}

async function evidence(root, report) {
  const dir = join(root, 'dist/p04-run');
  await mkdir(dir, { mode: 0o700, recursive: true });
  const id = `run-${randomUUID()}`;
  const archive = join(dir, id);
  await mkdir(archive, { mode: 0o700 });
  report.archive = `${id}/browser.json`;
  const latest = join(dir, 'browser.json');
  try {
    const prior = await readFile(latest);
    let archived = false;
    try {
      const { archive: file } = JSON.parse(prior);
      archived = /^run-[0-9a-f-]+\/browser\.json$/.test(file) && prior.equals(await readFile(join(dir, file)));
    } catch { /* Preserve any report without an identical archived copy. */ }
    if (!archived) await writeFile(join(dir, `prior-${sha256(prior)}.json`), prior, { flag: 'wx', mode: 0o600 }).catch(error => {
      if (error.code !== 'EEXIST') throw error;
    });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const atomic = async (destination, bytes) => {
    const tmp = `${destination}.${id}.tmp`;
    await writeFile(tmp, bytes, { mode: 0o600 });
    await rename(tmp, destination);
  };
  return { path: archive, id, async save() {
    const text = `${JSON.stringify(report, null, 2)}\n`;
    await atomic(join(archive, 'browser.json'), text);
    await atomic(latest, text);
  } };
}

async function runTrial(browser, server, build, config, trial, output) {
  const { size, coldIndex } = trial;
  const check = checkIn(trial.checks);
  const lastId = `movie-${String(size).padStart(5, '0')}`;
  let run, final, step = 'context', pinned = false;
  const start = server.requests.length;
  const currentRequests = () => server.requests.slice(start);
  const showProgress = stage => console.log(`P04 ${size} cold ${coldIndex}/3: ${stage}`);
  const checkpoint = async name => {
    final = await snapshot(run);
    trial.checkpoints[name] = final;
    return final;
  };
  const move = async (name, timeout) => {
    step = name;
    showProgress(name);
    const stage = await waitStage(run.page, name, timeout);
    const receipt = await checkpoint(name);
    verifyReceipt(check, receipt.app, size, build.source.sha256, name);
    await output.save();
    ensure(stage === name, 'unexpected-stage');
    return receipt;
  };
  const evidenceImage = async name => {
    const file = `${size}-${name}.jpg`;
    trial.images[name] = await capture(run.page, join(output.path, file), `${output.id}/${file}`);
  };
  try {
    run = await cold(browser, server.origin, size, [...build.assets.keys()]);
    const { page, context, transport } = run;
    const id = name => page.getByTestId(name);
    const rows = id('movies').locator('button[data-item-id]');
    if (coldIndex === 3) await context.exposeBinding('p04StationCapture', async (caller, station) => {
      ensure(caller.page === page && caller.frame === page.mainFrame() && station?.size === size && station?.name === 'far' &&
        station?.repeat === 'warmup' && !trial.images.far, 'invalid-capture-hook');
      const observed = await page.evaluate(() => window.__p04Witness.snapshot().stationEvents.at(-1));
      check('far capture hook after actual warm-up draw', observed?.name === 'far' && observed?.repeat === 'warmup' && observed?.calls > 0);
      verifyEye(check, 'far JPEG', observed);
      await evidenceImage('far');
    });
    step = 'navigation';
    await page.goto(`${server.origin}/?size=${size}`, { waitUntil: 'domcontentloaded', timeout: stepTimeout });
    pinned = true;
    await page.bringToFront();
    await page.evaluate(() => window.__p04Witness.armVisibility());
    await move('browse');
    await page.waitForFunction(() => Number.isFinite(window.__p04Witness.marks.browse));
    const browse = await checkpoint('directory');
    check('visible interactive browse and actual bounded row count', await id('search').isVisible() && await id('street-open').isEnabled() &&
      browse.independent.rows > 0 && browse.independent.rows <= 24 && browse.app.maxRows === browse.independent.maxRows);
    step = 'search';
    await id('search').fill(lastId);
    const result = rows.filter({ hasText: lastId });
    await result.waitFor({ state: 'visible' });
    await page.waitForFunction(() => Number.isFinite(window.__p04Witness.marks.search) && Number.isFinite(window.p04Report.searchMs) &&
      window.p04Report.queryMeasurements.at(-1)?.keyClass === 'id');
    const search = await checkpoint('search');
    check('exact last ID arrived through real directory search', await result.count() === 1 && await result.getAttribute('data-item-id') === lastId &&
      search.independent.rows === 1 && search.independent.actions.search === 1 && search.app.queryMeasurements.some(q =>
        q.keyClass === 'id' && q.chars === lastId.length && q.rows === 1));
    step = 'details';
    await result.click();
    await id('details').waitFor({ state: 'visible' });
    await page.waitForFunction(() => Number.isFinite(window.__p04Witness.marks.panel) && Number.isFinite(window.p04Report.panelMs));
    const panel = await checkpoint('details');
    const panelId = await id('details').locator('#card-id').textContent();
    const title = await id('details').locator('#film-title').textContent();
    const overview = await id('details').locator('#card-summary').textContent();
    check('clicked real result and painted its populated detail', panelId === lastId && panel.app.lastPanelId === lastId &&
      title?.trim().length > 0 && overview?.trim().length >= 40 && panel.independent.actions.panel === 1, { panelId, titleChars: title.length, overviewChars: overview.length });
    await output.save();
    step = 'back';
    await id('back').click();
    await id('details').waitFor({ state: 'hidden' });
    await page.waitForFunction(want => document.activeElement?.dataset?.itemId === want, lastId);
    check('Back from filtered last title focused its actual row', await result.evaluate(el => el === document.activeElement));
    step = 'title search';
    ensure(!!title?.trim(), 'empty-title');
    await id('search').fill(title);
    await result.waitFor({ state: 'visible' });
    await page.waitForFunction(() => Number.isFinite(window.__p04Witness.marks.titleSearch) &&
      window.p04Report.queryMeasurements.at(-1)?.keyClass === 'title');
    const titleSearch = await checkpoint('titleSearch');
    check('full visible title exercised the separate title scan and found the same row', await result.count() === 1 &&
      await result.getAttribute('data-item-id') === lastId && titleSearch.independent.rows === 1 &&
      titleSearch.independent.actions.titleSearch === 1 && titleSearch.app.queryMeasurements.some(q =>
        q.keyClass === 'title' && q.chars === title.length && q.rows === 1));
    step = 'clear search';
    await id('search').fill('');
    await page.waitForFunction(() => window.p04Report.queryMeasurements.at(-1)?.query === 'all' && document.querySelector('[data-testid="search"]').value === '');
    const beforeStreet = await checkpoint('beforeStreet');
    check('Back restored browse and clearing search restored original results', beforeStreet.independent.actions.back === 1 &&
      beforeStreet.independent.rows === browse.independent.rows && beforeStreet.independent.maxRows <= 24 && beforeStreet.app.maxRows <= 24 &&
      await rows.first().getAttribute('data-item-id') === 'movie-00001');
    step = 'interior film';
    const middle = rows.filter({ hasText: 'movie-00013' });
    await middle.click();
    await page.waitForFunction(() => Number.isFinite(window.__p04Witness.marks.interiorPanel) && window.p04Report.lastPanelId === 'movie-00013');
    // Let the app's independent two-paint measurement commit for this selection.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const interior = await checkpoint('interior');
    check('interior cached film opened without a spatial jump', interior.independent.actions.interiorPanel === 1 &&
      await id('details').isVisible() && await id('details').locator('#card-id').textContent() === 'movie-00013' &&
      (await id('details').locator('#card-summary').textContent()).length >= 40);
    await id('back').click();
    await page.waitForFunction(() => document.activeElement?.dataset?.itemId === 'movie-00013');
    check('Back from interior film focused its actual row', await middle.evaluate(el => el === document.activeElement) && await id('details').isHidden());
    const eager = currentRequests();
    check('no Three, GL, poster or reel activity before real opt-in', eager.length > 0 && transport.outside === 0 &&
      eager.every(request => !build.assets.get(request.file)?.record.three && !/\.(?:png|mp4)$/.test(request.file ?? '')) &&
      interior.independent.glRequests === 0 && interior.independent.offscreenAttempts === 0 && interior.independent.bitmapsStarted === 0);
    step = 'opt-in';
    await id('street-open').click();
    const street = await move('street');
    await page.waitForFunction(() => Number.isFinite(window.__p04Witness.marks.street));
    const paintedStreet = await checkpoint('streetPainted');
    const observer = paintedStreet.independent;
    const app = paintedStreet.app;
    const marks = observer.marks;
    trial.clocks = { independent: { browseMs: marks.browse, streetFromOptInMs: marks.street, streetMs: marks.streetClickAt + marks.street,
      idSearchMs: marks.search, titleSearchMs: marks.titleSearch, panelMs: marks.panel, interiorPanelMs: marks.interiorPanel },
      application: { browseMs: app.browseMs, streetFromOptInMs: app.streetFromOptInMs, streetMs: app.streetMs,
        idSearchMs: search.app.queryMeasurements.at(-1)?.ms, titleSearchMs: titleSearch.app.queryMeasurements.at(-1)?.ms, panelMs: panel.app.panelMs, interiorPanelMs: interior.app.panelMs } };
    for (const [clock, cap, inclusive] of [['browseMs', 30000, true], ['streetFromOptInMs', 30000, true], ['streetMs', 30000, true],
      ['idSearchMs', 300, false], ['titleSearchMs', 300, false], ['panelMs', 200, false], ['interiorPanelMs', 200, false]]) {
      const target = value => Number.isFinite(value) && value > 0 && (inclusive ? value <= cap : value < cap);
      check(`${clock}: separate application and independent paint clocks against target`, target(trial.clocks.independent[clock]) &&
        target(trial.clocks.application[clock]), { independent: trial.clocks.independent[clock], application: trial.clocks.application[clock], targetMs: cap });
    }
    const fetched = currentRequests();
    check('street opt-in fetched lazy Three and real PNG asset bytes', observer.actions.street === 1 && observer.glContexts === 1 &&
      observer.calls > 0 && observer.uploads > 0 && observer.triangles > 0 && observer.bitmapsDone > 0 &&
      fetched.some(request => request.status === 200 && build.assets.get(request.file)?.record.three) &&
      fetched.some(request => request.status === 200 && build.assets.get(request.file)?.record.design) &&
      !fetched.some(request => request.file?.endsWith('.mp4')));
    verifyStats(check, trial, 'initial arrival', app.home);
    const home = observer.stationEvents.find(x => x.name === 'home' && x.repeat === 'initial');
    verifyEye(check, 'initial arrival', home);
    check('built extent and initial address agree with rendered index', app.extent?.parcels === size && app.extent.occupiedCells > 0 &&
      app.extent.farCell && app.extent.farId && app.extent.midId && `["p04-studio","${app.extent.homeId}"]` === home?.key &&
      home?.size === size && home.cell === '-1,-1' && app.home?.keys?.includes(home.key));
    check('application device receipt matches independent actual GL', app.device?.renderer === observer.gl?.renderer &&
      app.device?.version === observer.gl?.version && app.device?.vendor === observer.gl?.vendor);
    if (coldIndex === 3) {
      step = 'home capture';
      await evidenceImage('home');
      await output.save();
      step = 'run route';
      await id('run-route').click();
      const ran = await move('ran', routeTimeout);
      check('real route control and both eye-level images', ran.independent.actions.route === 1 && !!trial.images.home && !!trial.images.far);
      verifyRoute(check, trial, street, ran);
      check('no reel network fetch before presentation opt-in', !currentRequests().some(request => request.file?.endsWith('.mp4')));
      step = 'presentation click';
      await id('presentation').click();
      const complete = await move('complete');
      verifyMedia(check, trial, ran, complete, build.files.find(asset => asset.file.endsWith('.mp4'))?.file);
    }
  } catch (error) {
    trial.failure = { step, kind: stopped(error) };
    check('complete expected case phases', false, trial.failure);
    if (run && pinned) try { await checkpoint('adverse'); } catch { /* A prior checkpoint remains available. */ }
  } finally {
    if (run) {
      if (pinned) try { trial.stores = await residual(run); } catch { trial.stores = null; }
      check('no residual storage, cookies or service workers', !!trial.stores && Object.values(trial.stores).every(count => count === 0), trial.stores);
      if (final) {
        const actual = final.independent;
        trial.graphics = qualifyGL(actual, config.headed, config.metadata);
        if (config.headed) {
          const matches = actual.gl?.renderer?.toLowerCase().includes(config.metadata.rendererEvidence.toLowerCase());
          trial.graphics.metadataMatches = !!matches;
          trial.graphics.candidate &&= !!matches && !final.app?.foregroundInterruptions;
        }
        check('real WebGL2 1280 x 720 buffering and DPR1, with no context loss', trial.graphics.webgl2 && trial.graphics.dimensions &&
          actual.glLosses === 0 && actual.gl?.attached && actual.offscreenAttempts === 0 && (config.headed || trial.graphics.usingSoftware));
        check('no independent browser errors', actual.errors === 0 && actual.rejections === 0 && actual.cspViolations === 0);
        const comparable = final.app?.circuits?.at(-1)?.confirmedReturn ?? final.app?.home;
        check('independent peak witnesses do not exceed declared resource peaks', actual.bitmapsPeak <= comparable?.peak?.bitmaps &&
          actual.jobsPeak <= comparable?.peak?.activeJobs && actual.maxRows <= final.app?.maxRows && actual.maxRows <= 24);
      }
      try { await run.context.close(); trial.contextClosed = !browser.contexts().includes(run.context); }
      catch { trial.contextClosed = false; }
      check('cold context closed', trial.contextClosed);
      trial.transport = run.transport;
      trial.requests = currentRequests();
      verifyTransport(check, trial, run.transport, trial.requests, build.assets, final);
    }
  }
  trial.result = trial.checks.every(x => x.pass) ? 'PASS' : 'FAIL';
  showProgress(`${trial.result} (${trial.checks.filter(x => !x.pass).length} failed checks)`);
  await output.save();
}

async function main() {
  let config;
  try { config = await options(process.argv.slice(2)); }
  catch { console.error(`P04: invalid command or hardware metadata. Use --help.`); process.exitCode = 2; return; }
  process.chdir(root);
  process.umask(0o077);
  const report = { schema: 'p04-browser-1', sizes: config.sizes, fullScope: config.sizes.length === sizes.length, state: 'RUNNING',
    conditions: { node: process.version, cold: 'three nonpersistent contexts per size; context routing, CDP disabled cache and HTTP no-store',
      measurement: 'application clocks and independent browser observations; no forced GC; GL counters are calls, not VRAM',
      screenshots: 'home and far per size; far pauses warmup only, never timing-eligible repeats',
      browser: config.headed ? 'explicit headed candidate' : 'private headless SwiftShader' },
    hardware: { eco: 'BLOCKED', balanced: 'NOT TESTED', reviewer: 'separate dedicated review required', metadata: config.metadata },
    checks: [], cases: [] };
  const check = checkIn(report.checks);
  const output = await evidence(root, report);
  let server, runner, interrupted = false;
  const signal = () => { interrupted = true; };
  process.once('SIGINT', signal);
  process.once('SIGTERM', signal);
  const started = Date.now();
  const ticker = setInterval(() => console.log(`P04 still running (${Math.floor((Date.now() - started) / 1000)} s elapsed)`), 15_000);
  ticker.unref();
  try {
    await output.save();
    console.log('P04: verify built files, source provenance and media bytes');
    const build = await loadBuild(root, check);
    report.build = { source: build.source, inventorySha256: build.declaredSha256, files: build.files };
    ensure(report.checks.every(x => x.pass), 'build validation');
    server = await serve(build.assets);
    runner = await launch(config);
    report.environment = runner.build;
    console.log(`P04: Chromium ${runner.build.version} (${report.conditions.browser}); hardware is BLOCKED`);
    for (const size of config.sizes) for (let coldIndex = 1; coldIndex <= 3 && !interrupted; coldIndex++) {
      const trial = { size, coldIndex, checkpoints: {}, images: {}, checks: [] };
      report.cases.push(trial);
      await runTrial(runner.browser, server, build, config, trial, output);
    }
    check('independent cold browser trials completed', !interrupted && report.cases.length === config.sizes.length * 3);
    if (config.headed) {
      report.hardware.candidateForReview = report.fullScope && report.cases.every(c => c.result === 'PASS' && c.graphics?.candidate);
      report.hardware.ecoClockTargetsMet = report.hardware.candidateForReview && report.cases.filter(c => c.coldIndex === 3)
        .every(c => c.distributions.filter(d => d.protocolTimingRepeat).length === 3 &&
          c.distributions.filter(d => d.protocolTimingRepeat).every(d => d.meetsEcoNumbersOnly));
    }
  } catch (error) {
    check('runner reached normal closeout', false, { kind: stopped(error) });
  } finally {
    clearInterval(ticker);
    const closeout = {};
    if (runner) {
      try { closeout.browser = await runner.close(); } catch { closeout.browser = null; }
      check('browser and private profile closed', closeout.browser?.browserClosed && closeout.browser?.privateHomeRemoved, closeout.browser);
    }
    if (server) {
      try { closeout.server = await server.close(); } catch { closeout.server = null; }
      check('static loopback listener closed', closeout.server?.listenerClosed, closeout.server);
      check('all server requests belong to the captured contexts', server.requests.length ===
        report.cases.reduce((count, trial) => count + (trial.requests?.length ?? 0), 0));
    }
    report.closeout = closeout;
    report.state = !interrupted && report.checks.every(c => c.pass) && report.cases.every(c => c.result === 'PASS') ? 'PASS' : 'FAIL';
    await output.save();
    for (const { name } of report.checks.filter(c => !c.pass)) console.error(`P04: ${name}`);
    console.log(`P04 ${report.state}; hardware BLOCKED; dist/p04-run/browser.json`);
    if (report.state !== 'PASS') process.exitCode = 1;
  }
}

if (process.argv.length === 3 && process.argv[2] === '--help') console.log(help);
else if (spawnSync('/bin/sh', ['-c', 'ulimit -c'], { encoding: 'utf8' }).stdout?.trim() !== '0') {
  // Re-exec without a shell-expanded argument string. All descendants inherit the zero limit.
  const argv = ['/bin/sh', '-c', 'ulimit -c 0 && exec "$@"', 'p04', process.execPath, ...process.argv.slice(1)];
  if (process.execve) process.execve('/bin/sh', argv, process.env);
  else process.exitCode = spawnSync('/bin/sh', argv.slice(1), { stdio: 'inherit' }).status ?? 1;
} else await main().catch(() => { console.error('P04: could not write the private evidence or complete runner setup'); process.exitCode = 1; });
