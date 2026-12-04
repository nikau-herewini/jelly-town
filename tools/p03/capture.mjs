import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import {
  height, inspectJPEG, launchCapture, sha256, staticWorkshop, storageSnapshot, view, width,
} from '../p02/capture-lib.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = join(root, 'dist/p03-run');
const browserFile = join(out, 'browser.json');
const entry = '/street.html';
const timeout = 12_000;
const maxElapsedMs = 150_000;
const quality = 0.84;
const fixtures = ['empty', 'single', 'short', 'blocks', 'restricted'];
const stations = ['arrival', 'crossing', 'connector', 'far', 'frontage'];
const key = number => JSON.stringify(['p03-studio', `film-${String(number).padStart(3, '0')}`]);
const allKeys = Array.from({ length: 250 }, (_, i) => key(i + 1));
const denied = new Set(allKeys.filter((_, i) => (i + 1) % 7 === 0));
const expected = {
  empty: [], single: allKeys.slice(0, 1), short: allKeys.slice(0, 12), blocks: allKeys,
  restricted: allKeys.filter(id => !denied.has(id)),
};
const known = new Set(allKeys);
const sortHash = keys => sha256(JSON.stringify([...keys].sort()));
const safeId = id => known.has(id) ? id : null;
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const errors = [];
const evidence = {
  schema: 1, run: 1, pass: false, status: 'BLOCKED', nodeVersion: process.versions.node,
  capture: { viewport: view, drawingBuffer: [width, height], dpr: 1, jpegQuality: quality },
  checks: {}, states: {}, images: {}, maps: {}, anchors: {}, storage: {}, failures: [], priorFailures: [],
  smoke: { scope: 'Bounded headless SwiftShader only', maxElapsedMs, cycles: [] },
  limits: {
    hardware: 'NOT TESTED', humanReview: 'NOT TESTED', movement: 'NOT TESTED', playback: 'NOT TESTED',
    network: 'Local static assets only; no Jellyfin or external network access.',
    artwork: 'Shared asset URLs do not identify films. Poster attribution uses the current-epoch Workshop request ledger.',
    anchors: 'Mounted door thresholds and plotted SVG markers; not player motion or on-screen occlusion tests.',
  },
};
let nodeDigests;
let server, browser;
let inputsPresent = false;

function check(ok, test, rule, details = {}) {
  if (!ok) evidence.failures.push({ id: `B${evidence.run}-${evidence.failures.length + 1}`, test, rule, ...details });
  return ok;
}

function need(ok, test, rule, details) {
  if (!check(ok, test, rule, details)) throw new RecordedFailure();
}
class RecordedFailure extends Error {}

function exception(error, test) {
  if (error instanceof RecordedFailure) return;
  // Do not publish process/browser logs, call logs, response bodies, URLs, or machine paths.
  const kind = ['TimeoutError', 'TypeError', 'SyntaxError'].includes(error?.name) ? error.name : 'Error';
  const code = ['ENOENT', 'EACCES', 'EADDRINUSE'].includes(error?.code) ? error.code : undefined;
  check(false, test, 'Operation did not complete', { kind, code });
}

async function section(name, run) {
  const start = evidence.failures.length;
  try { await run(); }
  catch (error) { exception(error, name); }
  evidence.checks[name] = evidence.failures.length === start ? 'PASS' : 'FAIL';
}

function exactIDs(test, list, wanted) {
  if (!check(Array.isArray(list), test, 'Expected an ID list')) return;
  const have = new Set(list);
  const allow = new Set(wanted);
  const missingIds = wanted.filter(id => !have.has(id));
  const unexpectedIds = [...have].filter(id => known.has(id) && !allow.has(id));
  const invalid = list.filter(id => !known.has(id)).length;
  const seen = new Set();
  const repeatedIds = new Set();
  for (const id of list) {
    if (seen.has(id) && known.has(id)) repeatedIds.add(id);
    seen.add(id);
  }
  check(!missingIds.length && !unexpectedIds.length && !invalid && have.size === list.length,
    test, 'Full IDs must match exactly once', { missingIds, unexpectedIds, invalid, repeatedIds: [...repeatedIds] });
  return { count: list.length, sha256: invalid ? null : sortHash(list) };
}

async function invoke(page, method, ...args) {
  return page.evaluate(async ({ method, args, timeout }) => {
    let timer;
    try {
      const operation = Promise.resolve().then(() => method === 'ready' ? window.p03.ready
        : method === 'selectUnavailable' ? window.p03.select(...args) : window.p03[method](...args));
      return await Promise.race([
        method === 'selectUnavailable' ? operation.then(() => 'returned', () => 'rejected') : operation.then(() => null),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('P03 operation timeout')), timeout); }),
      ]);
    } finally { clearTimeout(timer); }
  }, { method, args, timeout });
}

async function ready(page) {
  await page.waitForFunction(() => !!window.p03?.ready, undefined, { timeout });
  await invoke(page, 'ready');
}

async function readState(page) {
  return page.evaluate(() => {
    const app = window.p03;
    const catalogue = document.querySelector('#catalogue');
    const title = document.querySelector('#case-title');
    const plan = app.plan();
    return {
      ...app.snapshot(), plan, planJson: plan === null ? null : JSON.stringify(plan),
      dom: {
        fixture: document.querySelector('#fixture')?.value,
        selection: catalogue?.value,
        options: catalogue ? [...catalogue.options].filter(o => o.value || !o.disabled).map(o => o.value) : null,
        enabled: catalogue ? !catalogue.matches(':disabled') : false,
        optionTitle: catalogue?.selectedOptions[0]?.label.trim(),
        title: title?.textContent.trim(),
        hasVisibleTitle: !!title?.getClientRects().length && !title.closest('[hidden], [inert], [aria-hidden="true"]'),
        stations: [...document.querySelectorAll('button[data-station]')].map(node => node.dataset.station),
        pressed: [...document.querySelectorAll('button[data-station][aria-pressed="true"]')].map(node => node.dataset.station),
      },
    };
  });
}

async function state(page, test, fixture, phase = 'ready', options = {}) {
  const current = await readState(page);
  const { ids, plan, planJson, selected, station, epoch, discarded, requestedArt, slices, dom } = current;
  const wanted = expected[fixture];
  const row = evidence.states[test] = { fixture, phase, epoch, discarded, slices, selected: safeId(selected), station };
  check(current.fixture === fixture && dom.fixture === fixture, test, 'API and DOM fixture must match');
  check(current.phase === phase, test, 'Wrong readiness phase');
  check(Number.isSafeInteger(epoch) && epoch >= 0 && Number.isSafeInteger(discarded) && discarded >= 0,
    test, 'Epoch and discard counters must be nonnegative integers');
  row.directory = exactIDs(`${test}/directory`, ids, wanted);
  row.options = exactIDs(`${test}/options`, dom.options, wanted);
  check(Number.isSafeInteger(slices) && slices >= 0, test, 'Generation slice count must be a nonnegative integer');
  if (check(Array.isArray(requestedArt), test, 'Current-epoch poster request ledger is missing')) {
    const asked = new Set(requestedArt);
    const disallowed = [...asked].filter(id => known.has(id) && !wanted.includes(id));
    const invalid = requestedArt.filter(id => !known.has(id)).length;
    row.art = { requests: requestedArt.length, uniqueIds: asked.size, sha256: invalid ? null : sortHash(asked) };
    check(!disallowed.length && !invalid, test, 'Poster load attributed to an unauthorised ID', { disallowed, invalid });
  }
  check(wanted.length ? wanted.includes(selected) : selected === null, test,
    'Selection must be authorised or empty', { selected: safeId(selected) });
  check(dom.selection === (selected ?? ''), test, 'Selected option does not match selection', { selected: safeId(selected) });
  if (wanted.length) {
    check(dom.enabled && dom.hasVisibleTitle, test, 'Directory and selected title must be usable');
    check(!!dom.title && dom.title === dom.optionTitle, test,
      'Selected title does not match the selected option label', { selected: safeId(selected) });
  }
  if ('selected' in options) check(selected === options.selected, test, 'Selection did not take effect or was not preserved',
    { selected: safeId(selected), expected: safeId(options.selected) });
  check(stations.every(name => dom.stations.includes(name)) && dom.stations.length === stations.length,
    test, 'Missing or duplicate station buttons');
  if (options.station) check(station === options.station && dom.pressed.length === 1 && dom.pressed[0] === station,
    test, 'Current station and pressed button must match the requested station', { expectedStation: options.station });
  if (phase === 'directory') {
    check(plan === null, test, 'Held directory must not expose a plan');
    const anchors = await readAnchors(page);
    exactIDs(`${test}/mounted`, anchors.mounted?.map(a => a.key), []);
    exactIDs(`${test}/map`, anchors.map?.map(a => a.key), []);
  } else if (check(Array.isArray(plan?.parcels), test, 'No ready plan parcels')) {
    row.parcels = exactIDs(`${test}/parcels`, plan.parcels.map(parcel => parcel.key), wanted);
    row.planSha256 = sha256(planJson);
    check(row.planSha256 === nodeDigests[fixture], test, 'Browser plan hash does not match the Node plan',
      { actual: row.planSha256, expected: nodeDigests[fixture] });
  }
  return current;
}

async function readAnchors(page) {
  return page.evaluate(() => ({ map: window.p03.mapAnchors(), mounted: window.p03.anchors() }));
}

function coordinates(test, anchors, parcels, dimensions) {
  if (!check(Array.isArray(anchors), test, 'No anchor list')) return [];
  exactIDs(`${test}/identities`, anchors.map(a => a.key), dimensions === 'map'
    ? [...parcels.keys()]
    : [...new Set(anchors.map(a => a.key).filter(id => parcels.has(id)))]);
  return anchors.flatMap(({ key: id, at }) => {
    const parcel = parcels.get(id);
    if (!parcel) return [];
    const door = dimensions === 'map' ? [parcel.door[0], parcel.door[2]] : parcel.door;
    if (!check(Array.isArray(at) && at.length === door.length && at.every(Number.isFinite), test,
      'Missing or invalid measured coordinates', { key: id })) return [];
    const errorCm = Math.hypot(...at.map((axis, i) => axis - door[i]));
    const record = { key: id, block: parcel.block, facing: parcel.facing, expectedCm: door, measuredCm: at, errorCm };
    check(errorCm <= 1, test, 'Measured door anchor differs by more than 1 cm', record);
    return [record];
  });
}

async function inspectAnchors(page, test, current, { visible = false, far = false, selected = null } = {}) {
  const { map, mounted } = await readAnchors(page);
  const parcels = new Map((current.plan?.parcels ?? []).map(parcel => [parcel.key, parcel]));
  const projected = coordinates(`${test}/map`, map, parcels, 'map');
  const rendered = coordinates(`${test}/mounted`, mounted, parcels, 'mounted');
  if (visible) check(rendered.length > 0, test, 'No rendered door thresholds');
  if (selected) check(rendered.some(a => a.key === selected), test, 'Selected building threshold is not mounted', { key: selected });
  if (far) {
    const maxBlock = Math.max(0, ...[...parcels.values()].map(parcel => parcel.block));
    check(maxBlock > 1 && rendered.some(a => a.block > 0 && a.block * 2 >= maxBlock), test,
      'No rendered threshold in a distant block', { maxBlock, mountedBlocks: [...new Set(rendered.map(a => a.block))] });
  }
  evidence.anchors[test] = {
    map: { count: projected.length, maxErrorCm: Math.max(0, ...projected.map(a => a.errorCm)) },
    rendered,
  };
  return rendered;
}

async function contexts(page, test, expectedTotal) {
  const seen = await page.evaluate(() => window.p02Contexts());
  check(seen.total === expectedTotal && seen.previewWebGL2 === expectedTotal && seen.lost === 0, test,
    'Unexpected successful or lost WebGL contexts', { seen });
  (evidence.contexts ??= {})[test] = seen;
}

async function storage(page, test) {
  try { evidence.storage[test] = await storageSnapshot(page); }
  catch { check(false, test, 'Storage access, residue, or unreadable storage snapshot'); }
}

async function jpeg(page, montage, test, save = true) {
  const data = await page.locator('#preview').evaluate((canvas, quality) => ({
    image: canvas.toDataURL('image/jpeg', quality), actual: [canvas.width, canvas.height], dpr: devicePixelRatio,
  }), quality);
  const [w, h] = data.actual;
  need(data.image.startsWith('data:image/jpeg;base64,') && w === width && h === height && data.dpr === 1,
    test, 'Expected JPEG from the 900 x 640 drawing buffer at DPR 1', { actual: data.actual, dpr: data.dpr });
  const bytes = Buffer.from(data.image.split(',')[1], 'base64');
  const row = { ...(await inspectJPEG(montage, bytes)), bytes: bytes.length };
  if (save) {
    await writeFile(join(out, `${test}.jpg`), bytes);
    evidence.images[test] = row;
  }
  check(row.luminanceLevels >= 7 && row.chromaticFraction >= 0.01, test, 'Drawing buffer is blank or lacks detail', row);
  return row;
}

async function svg(page, test, save = true) {
  const data = await page.locator('#street-map').evaluate(map => ({
    xml: map.outerHTML, svg: map instanceof SVGSVGElement, content: map.childElementCount,
  }));
  check(data.svg && data.content > 0, test, 'Street map must be a populated SVG');
  const row = { sha256: sha256(data.xml), bytes: Buffer.byteLength(data.xml) };
  if (save) {
    await writeFile(join(out, `${test}.svg`), data.xml + '\n');
    evidence.maps[test] = { ...row, sha256: sha256(data.xml + '\n'), bytes: row.bytes + 1 };
  }
  return row;
}

async function selectWithKeyboard(page, test, wanted) {
  const catalogue = page.locator('#catalogue');
  // Home also protects against the browser preserving the select's position on reload.
  await catalogue.press('Home');
  const { first, next } = await catalogue.evaluate(node => ({ first: node.options[0]?.value, next: node.options[1]?.value }));
  need(wanted.includes(first) && wanted.includes(next) && first !== next, test, 'No distinct authorised second option');
  await catalogue.press('ArrowDown');
  await page.waitForFunction(next => window.p03.snapshot().selected === next, next, { timeout });
  check(await catalogue.evaluate(node => node === document.activeElement), test, 'Keyboard selection did not keep focus');
  return next;
}

async function chooseFixture(page, name) {
  await page.locator('#fixture').selectOption(name);
  await page.waitForFunction(name => {
    const { fixture, phase } = window.p03.snapshot();
    return fixture === name && phase === 'ready';
  }, name, { timeout });
}

async function releaseObserved(page, baseline) {
  return page.evaluate(async ({ epoch, selected, station, timeout, authorised, keys }) => {
    const valid = new Set(authorised);
    const known = new Set(keys);
    const outside = new Set();
    let samples = 0, invalidSamples = 0, badStateSamples = 0, handle, timer;
    function sample() {
      samples++;
      const app = window.p03;
      const now = app.snapshot();
      if (now.epoch !== epoch || now.fixture !== 'restricted' || now.phase !== 'ready' ||
          now.selected !== selected || now.station !== station) badStateSamples++;
      const options = [...document.querySelectorAll('#catalogue option')].filter(o => o.value || !o.disabled).map(o => o.value);
      const plan = app.plan();
      if (!plan || plan.parcels.length !== valid.size || now.ids.length !== valid.size || options.length !== valid.size) badStateSamples++;
      const ids = [...now.ids, ...options, ...now.requestedArt, ...app.anchors().map(a => a.key),
        ...app.mapAnchors().map(a => a.key), ...(plan?.parcels ?? []).map(p => p.key)];
      if (ids.some(id => !known.has(id))) invalidSamples++;
      for (const id of ids) if (known.has(id) && !valid.has(id)) outside.add(id);
    }
    function frame() {
      sample();
      handle = requestAnimationFrame(frame);
    }
    // Observe DOM commits and frames, not just the values after the old job settles.
    const observer = new MutationObserver(sample);
    observer.observe(document.querySelector('#catalogue'), { childList: true, subtree: true, attributes: true });
    observer.observe(document.querySelector('#street-map'), { childList: true, subtree: true, attributes: true });
    try {
      frame();
      await Promise.race([window.p03.release(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('P03 release timeout')), timeout);
      })]);
      sample();
      return { samples, invalidSamples, badStateSamples, outside: [...outside] };
    } finally {
      clearTimeout(timer);
      cancelAnimationFrame(handle);
      observer.disconnect();
    }
  }, { epoch: baseline.epoch, selected: baseline.selected, station: baseline.station, timeout,
    authorised: expected.restricted, keys: allKeys });
}

async function counters(page, test) {
  const row = await page.evaluate(() => {
    const { geometries, textures, programs, calls, triangles } = window.p03.stats();
    return { geometries, textures, programs, calls, triangles };
  });
  check(['geometries', 'textures', 'programs', 'calls', 'triangles'].every(k => Number.isSafeInteger(row[k]) && row[k] >= 0),
    test, 'Missing or invalid renderer counts');
  check(row.calls > 0 && row.triangles > 0, test, 'Renderer did not draw street geometry');
  return row;
}

async function run() {
  try {
    const prior = JSON.parse(await readFile(browserFile, 'utf8'));
    if (prior.schema === evidence.schema && Number.isSafeInteger(prior.run)) {
      evidence.run = prior.run + 1;
      evidence.priorFailures = prior.priorFailures ?? [];
      if (prior.failures?.length) evidence.priorFailures.push({ run: prior.run, nodeEvidenceSha256: prior.nodeEvidenceSha256, failures: prior.failures });
    }
  } catch (error) { if (error?.code !== 'ENOENT') throw error; }
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const dirty = !!execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim();
  evidence.source = { head, dirty };
  const nodeBytes = await readFile(join(out, 'node.json'));
  evidence.nodeEvidenceSha256 = sha256(nodeBytes);
  nodeDigests = JSON.parse(nodeBytes).planDigests;
  need(fixtures.every(name => isDigest(nodeDigests?.[name])), 'inputs', 'Node evidence must contain a SHA-256 for every fixture');
  // staticWorkshop currently requires an index.html; the build provides an identical alias.
  server = await staticWorkshop(join(root, 'dist/street-workshop'));
  need(server.files.has(entry) && server.files.get(entry).sha256 === server.files.get(server.entry)?.sha256,
    'inputs', 'Build the Street Workshop and its matching index.html alias before capture');
  browser = await launchCapture(server, errors, evidence);
  inputsPresent = true;
  const { page, montage } = browser;
  await page.goto(server.origin + entry, { waitUntil: 'load', timeout });
  await ready(page);

  let defaultSelected, defaultImage;
  await section('initial', async () => {
    const current = await state(page, 'initial-short', 'short', 'ready', { station: 'arrival' });
    defaultSelected = current.selected;
    const { version, renderer } = await page.evaluate(() => window.p03.environment());
    evidence.webgl = { version, renderer };
    check(/WebGL 2/i.test(version) && /SwiftShader/i.test(renderer), 'initial', 'Expected software SwiftShader WebGL 2');
    await contexts(page, 'initial', 1);
    await inspectAnchors(page, 'short-arrival', current, { visible: true });
    defaultImage = await jpeg(page, montage, 'short-arrival');
    await svg(page, 'short');
    await storage(page, 'initial');
  });

  await section('held-directory', async () => {
    await invoke(page, 'load', 'short', { hold: true });
    const first = await state(page, 'short-held', 'short', 'directory');
    const selected = await selectWithKeyboard(page, 'held-keyboard', expected.short);
    await state(page, 'short-held-selected', 'short', 'directory', { selected });
    await invoke(page, 'release');
    const ready = await state(page, 'short-released', 'short', 'ready', { selected });
    check(first.epoch === ready.epoch, 'short-released', 'Release must publish the same directory epoch');
    await page.locator('button[data-station="frontage"]').click();
    await page.waitForFunction(() => window.p03.snapshot().station === 'frontage', undefined, { timeout });
    const frontage = await state(page, 'short-click-frontage', 'short', 'ready', { selected, station: 'frontage' });
    await inspectAnchors(page, 'short-frontage', frontage, { visible: true, selected });
    await jpeg(page, montage, 'short-frontage');
  });

  await section('empty-and-single', async () => {
    for (const name of ['empty', 'single']) {
      await chooseFixture(page, name);
      const current = await state(page, name, name);
      await inspectAnchors(page, name, current);
      for (const station of stations) {
        await invoke(page, 'station', station);
        await state(page, `${name}-${station}`, name, 'ready', { selected: expected[name][0] ?? null });
      }
    }
  });

  await section('blocks-smoke', async () => {
    const start = performance.now();
    await invoke(page, 'load', 'blocks');
    evidence.smoke.blocksLoadMs = Math.round(performance.now() - start);
    const current = await state(page, 'blocks', 'blocks');
    check(current.slices >= Math.ceil(expected.blocks.length / 8), 'blocks', 'Large fixture did not yield at block scale');
    await svg(page, 'blocks');
    for (let i = 0; i < 2; i++) {
      const cycle = { number: i + 1, stations: {} };
      evidence.smoke.cycles.push(cycle);
      for (const station of ['arrival', 'crossing', 'connector', 'far']) {
        const at = performance.now();
        await invoke(page, 'station', station);
        const test = `blocks-${station}-${i + 1}`;
        const elapsedMs = Math.round(performance.now() - at);
        const counts = await counters(page, test);
        cycle.stations[station] = { elapsedMs, counts };
        if (i === 0) {
          const live = await state(page, test, 'blocks', 'ready', { station });
          await inspectAnchors(page, test, live, { visible: true, far: station === 'far' });
          if (station !== 'arrival') await jpeg(page, montage, `blocks-${station}`);
        } else {
          const first = evidence.smoke.cycles[0].stations;
          for (const resource of ['geometries', 'textures', 'programs']) {
            const warmPeak = Math.max(...Object.values(first).map(row => row.counts[resource]));
            check(counts[resource] <= warmPeak, test, 'Resource count exceeded the first cycle peak',
              { resource, warmPeak, current: counts[resource] });
          }
          const previous = first[station].counts;
          check(counts.calls === previous.calls && counts.triangles === previous.triangles, test,
            'Draw counts changed for the same station');
        }
      }
      await contexts(page, `blocks-cycle-${i + 1}`, 1);
    }
    const near = current.plan?.parcels.filter(parcel => parcel.block === 0) ?? [];
    for (const facing of [1, -1]) {
      const test = `frontage-facing-${facing}`;
      const parcel = near.find(parcel => parcel.facing === facing);
      if (!check(!!parcel, test, 'No sampled parcel in the opposite orientation')) continue;
      await invoke(page, 'select', parcel.key);
      await invoke(page, 'station', 'frontage');
      const frontage = await state(page, test, 'blocks', 'ready', { selected: parcel.key, station: 'frontage' });
      await inspectAnchors(page, test, frontage, { visible: true, selected: parcel.key });
    }
  });

  await section('restricted-stale-job', async () => {
    const staleId = key(7);
    const current = await readState(page);
    if (current.fixture !== 'blocks' || current.phase !== 'ready') await invoke(page, 'load', 'blocks');
    await invoke(page, 'select', staleId);
    await invoke(page, 'station', 'frontage');
    const before = await state(page, 'before-restriction', 'blocks', 'ready', { selected: staleId });
    await inspectAnchors(page, 'before-restriction', before, { visible: true, selected: staleId });
    await invoke(page, 'load', 'blocks', { hold: true });
    const stale = await state(page, 'stale-blocks-held', 'blocks', 'directory');
    await invoke(page, 'load', 'restricted');
    const restricted = await state(page, 'restricted-before-release', 'restricted');
    await inspectAnchors(page, 'restricted-before-release', restricted, { visible: true });
    check(restricted.requestedArt?.length > 0, 'restricted-before-release', 'No restricted poster loads were exercised');
    const image = await jpeg(page, montage, 'restricted-before-release', false);
    const map = await svg(page, 'restricted');
    check(restricted.epoch > stale.epoch && stale.epoch > before.epoch, 'restricted-before-release', 'Switch must advance the epoch');
    const observed = evidence.restrictedRelease = await releaseObserved(page, restricted);
    check(observed.samples >= 2 && !observed.invalidSamples && !observed.badStateSamples && !observed.outside.length,
      'restricted-release', 'Stale identity or view state appeared during release', observed);
    const after = await state(page, 'restricted-after-release', 'restricted', 'ready', {
      selected: restricted.selected, station: restricted.station,
    });
    check(after.epoch === restricted.epoch && after.discarded > restricted.discarded, 'restricted-after-release',
      'The older job was not observed to be discarded');
    await inspectAnchors(page, 'restricted-after-release', after, { visible: true });
    check((await svg(page, 'restricted-after-release', false)).sha256 === map.sha256, 'restricted-after-release', 'Old job changed the SVG map');
    check((await jpeg(page, montage, 'restricted-after-release', false)).pixelSha256 === image.pixelSha256,
      'restricted-after-release', 'Old job changed the displayed view');
    const unavailable = await invoke(page, 'selectUnavailable', staleId);
    const deniedSelection = await state(page, 'restricted-denied-select', 'restricted', 'ready', { selected: after.selected });
    evidence.states['restricted-denied-select'].attempt = { key: staleId, result: unavailable };
    await inspectAnchors(page, 'restricted-denied-select', deniedSelection);
    await contexts(page, 'before-reload', 1);
    await storage(page, 'before-reload');
  });

  await section('reload', async () => {
    await page.reload({ waitUntil: 'load', timeout });
    await ready(page);
    await state(page, 'reload-short', 'short', 'ready', { selected: defaultSelected, station: 'arrival' });
    await contexts(page, 'reload', 1);
    const image = await jpeg(page, montage, 'reload-short', false);
    check(image.pixelSha256 === defaultImage?.pixelSha256, 'reload-short', 'Reload did not restore the default drawing buffer');
    await storage(page, 'after-reload');
  });

  await section('no-webgl', async () => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return /^(?:experimental-)?webgl2?$/.test(type) ? null : Reflect.apply(original, this, [type, ...args]);
      };
    });
    await page.reload({ waitUntil: 'load', timeout });
    await ready(page);
    const current = await state(page, 'no-webgl-short', 'short', 'ready', { station: 'arrival' });
    await contexts(page, 'no-webgl', 0);
    const mounted = await inspectAnchors(page, 'no-webgl-short', current);
    check(mounted.length === 0, 'no-webgl-short', 'No-WebGL fallback reported mounted geometry');
    await chooseFixture(page, 'blocks');
    await state(page, 'no-webgl-blocks', 'blocks');
    const selected = await selectWithKeyboard(page, 'no-webgl-keyboard', expected.blocks);
    await state(page, 'no-webgl-selected', 'blocks', 'ready', { selected });
    await storage(page, 'no-webgl');
  });

  await section('visual-evidence', async () => {
    const required = ['short-arrival', 'blocks-crossing', 'blocks-connector', 'blocks-far'];
    check(required.every(name => !!evidence.images[name]), 'visual-evidence', 'Missing required camera captures');
    check(new Set(required.map(name => evidence.images[name]?.pixelSha256).filter(Boolean)).size >= 3,
      'visual-evidence', 'Expected at least three distinct drawing buffers');
    check(['short', 'blocks', 'restricted'].every(name => !!evidence.maps[name]), 'visual-evidence', 'Missing SVG map exports');
  });

  await section('network-and-storage', async () => {
    await browser.drain();
    const { responses, blockedRequests, blockedSockets, failedStaticRequests } = evidence.network;
    check(responses[entry.slice(1)]?.count === 3, 'network-and-storage', 'Expected verified HTML for initial load and both reloads');
    check(Object.entries(responses).some(([path, row]) => path.endsWith('.js') && row.count === 3), 'network-and-storage',
      'Expected a verified JavaScript asset on each load');
    check(blockedRequests === 0 && blockedSockets === 0 && failedStaticRequests === 0, 'network-and-storage',
      'Unexpected requests, sockets, or failed static assets');
    check(Object.keys(evidence.storageCalls).length === 0, 'network-and-storage', 'App used a storage API');
    const kinds = {};
    for (const error of errors) {
      const kind = ['Page error', 'Console error', 'Blocked unexpected', 'Blocked a WebSocket', 'Static request failed',
        'Browser page crashed'].find(prefix => error.startsWith(prefix)) ?? 'HTTP integrity error';
      kinds[kind] = (kinds[kind] ?? 0) + 1;
    }
    check(errors.length === 0, 'network-and-storage', 'Browser or network reported errors', { kinds });
  });
}

const started = performance.now();
let watchdog;
let stage = 'inputs-or-startup';
try {
  await mkdir(out, { recursive: true });
  await Promise.race([run(), new Promise((_, reject) => {
    watchdog = setTimeout(() => {
      stage = 'elapsed-smoke';
      check(false, stage, 'Headless capture exceeded its bounded elapsed time', { maxElapsedMs });
      reject(new RecordedFailure());
    }, maxElapsedMs);
  })]);
} catch (error) { exception(error, stage); }
finally {
  clearTimeout(watchdog);
  for (const resource of [browser, server]) {
    try { await resource?.close(); }
    catch (error) { exception(error, 'cleanup'); }
  }
  evidence.smoke.elapsedMs = Math.round(performance.now() - started);
  evidence.pass = inputsPresent && evidence.failures.length === 0;
  evidence.status = evidence.pass ? 'PASS' : inputsPresent ? 'FAIL' : 'BLOCKED';
  await writeFile(browserFile, JSON.stringify(evidence, null, 2) + '\n');
}
console.log(`P03 browser ${evidence.status}. Evidence: dist/p03-run/browser.json`);
for (const { id, test, rule } of evidence.failures.slice(0, 12)) console.error(`${id} ${test}: ${rule}`);
if (!evidence.pass) process.exitCode = 1;
