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
const eyeHeightCm = 165;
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
const unavailableKeys = [key(251), '["p03-other","film-001"]', 'film-001'];
const sortHash = keys => sha256(JSON.stringify([...keys].sort()));
const safeId = id => known.has(id) ? id : null;
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const errors = [];
const evidence = {
  schema: 1, run: 1, pass: false, status: 'BLOCKED', nodeVersion: process.versions.node,
  capture: { viewport: view, drawingBuffer: [width, height], dpr: 1, jpegQuality: quality },
  checks: {}, states: {}, images: {}, maps: {}, anchors: {}, storage: {}, failures: [], priorFailures: [],
  descriptors: {}, descriptorDenials: {}, extents: {},
  smoke: { scope: 'Bounded headless SwiftShader only; elapsed measurements exclude descriptor audit', maxElapsedMs, cycles: [] },
  limits: {
    hardware: 'NOT TESTED', humanReview: 'NOT TESTED', movement: 'NOT TESTED', playback: 'NOT TESTED',
    network: 'Local static assets only; no Jellyfin or external network access.',
    artwork: 'Shared asset URLs do not identify films. Poster attribution uses the current-epoch Workshop request ledger.',
    anchors: 'Mounted door thresholds and plotted SVG markers; not player motion or on-screen occlusion tests.',
  },
};
let nodeDigests, nodeBuildingDigests;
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

async function readState(page, allowed = []) {
  return page.evaluate(allowed => {
    const app = window.p03;
    const catalogue = document.querySelector('#catalogue');
    const title = document.querySelector('#case-title');
    const plan = app.plan();
    const snapshot = app.snapshot();
    const target = snapshot.pose?.target;
    const visibleOptions = catalogue ? [...catalogue.options].filter(o => o.value || !o.disabled) : null;
    const subject = target && plan?.parcels.find(p => allowed.includes(p.key) && snapshot.ids.includes(p.key) &&
      p.door[0] === target[0] && p.door[2] === target[2]);
    const subjectOptions = subject ? visibleOptions?.filter(o => o.value === subject.key) : null;
    return {
      ...snapshot, plan, planJson: plan === null ? null : JSON.stringify(plan),
      dom: {
        fixture: document.querySelector('#fixture')?.value,
        selection: catalogue?.value,
        options: visibleOptions?.map(o => o.value) ?? null,
        enabled: catalogue ? !catalogue.matches(':disabled') : false,
        optionTitle: catalogue?.selectedOptions[0]?.label.trim(),
        title: title?.textContent.trim(),
        subject: subjectOptions?.length === 1 ? { key: subject.key, title: subjectOptions[0].label.trim() } : null,
        hasVisibleTitle: !!title?.getClientRects().length && !title.closest('[hidden], [inert], [aria-hidden="true"]'),
        stations: [...document.querySelectorAll('button[data-station]')].map(node => node.dataset.station),
        pressed: [...document.querySelectorAll('button[data-station][aria-pressed="true"]')].map(node => node.dataset.station),
      },
    };
  }, allowed);
}

async function state(page, test, fixture, phase = 'ready', options = {}) {
  const wanted = expected[fixture];
  const current = await readState(page, wanted);
  const { ids, plan, planJson, selected, station, epoch, discarded, requestedArt, slices, pose, dom } = current;
  const row = evidence.states[test] = { fixture, phase, epoch, discarded, slices, selected: safeId(selected), station,
    pose: publicPose(pose) };
  check(phase === 'ready' && wanted.length ? validPose(pose) : pose === null, test,
    'Expected a finite camera pose only for a ready, nonempty street');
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
  // Publish text only for a known authorised full key with a matching DOM option. The camera subject may differ from the selection.
  const inFixture = id => current.fixture === fixture && dom.fixture === fixture && current.phase === phase &&
    wanted.includes(id) && Array.isArray(ids) && ids.includes(id);
  if (inFixture(selected) && dom.selection === selected && dom.title === dom.optionTitle && publicTitle(dom.title)) {
    row.selectedTitle = dom.title;
  }
  if (phase === 'ready' && current.phase === 'ready' && row.pose && inFixture(dom.subject?.key) && publicTitle(dom.subject.title)) {
    row.subject = dom.subject;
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
    await noDescriptors(page, test, [...allKeys, ...unavailableKeys]);
  } else if (check(Array.isArray(plan?.parcels), test, 'No ready plan parcels')) {
    row.parcels = exactIDs(`${test}/parcels`, plan.parcels.map(parcel => parcel.key), wanted);
    if (validPose(pose)) row.eyeAnchor = checkEyeAnchor(test, pose, plan);
    row.planSha256 = sha256(planJson);
    check(row.planSha256 === nodeDigests[fixture], test, 'Browser plan hash does not match the Node plan',
      { actual: row.planSha256, expected: nodeDigests[fixture] });
  }
  return current;
}

const finitePoint = point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);
const validPose = pose => finitePoint(pose?.eye) && finitePoint(pose?.target) && pose.eye.some((axis, i) => axis !== pose.target[i]);
const publicPose = pose => validPose(pose) ? { eye: pose.eye, target: pose.target } : null;
const publicTitle = title => typeof title === 'string' && title.length > 0 && !/[\u0000-\u001f\u007f-\u009f]/u.test(title);

function checkEyeAnchor(test, pose, plan) {
  const [x, y, z] = pose.eye;
  const floorCm = [x, y - eyeHeightCm, z];
  const walkIds = new Set((plan?.edges ?? []).filter(edge => ['pavement', 'connector', 'crossing'].includes(edge.kind))
    .flatMap(({ a, b }) => [a, b]));
  let nearest = null;
  for (const node of plan?.nodes ?? []) {
    if (!walkIds.has(node.id)) continue;
    const errorCm = Math.hypot(...node.at.map((axis, i) => axis - floorCm[i]));
    if (!nearest || errorCm < nearest.errorCm) nearest = { node: node.id, canonicalCm: node.at, errorCm };
  }
  const result = { eyeCm: pose.eye, eyeHeightCm, floorCm, nearest };
  check(nearest?.errorCm === 0, test, 'Camera eye minus 165 cm must coincide with a canonical walk node', result);
  return result;
}

async function descriptorDigest(page, test, fixture) {
  const wanted = expected[fixture];
  const result = await page.evaluate(async ids => {
    const encoder = new TextEncoder();
    const hash = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(value))))]
      .map(byte => byte.toString(16).padStart(2, '0')).join('');
    const failedIds = [];
    const missingIds = [];
    const wrongIdentityIds = [];
    const entries = [];
    for (const id of ids) {
      try {
        const descriptor = window.p03.describe(id);
        if (!descriptor) missingIds.push(id);
        else if (JSON.stringify(descriptor.identity) !== id) wrongIdentityIds.push(id);
        else entries.push([id, await hash(descriptor)]);
      } catch { failedIds.push(id); }
    }
    entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return { digest: await hash(entries), count: entries.length, missingIds, wrongIdentityIds, failedIds };
  }, wanted);
  const expectedDigest = nodeBuildingDigests[fixture];
  evidence.descriptors[test] = { fixture, digest: result.digest, expectedDigest, count: result.count };
  check(result.count === wanted.length, test, 'An authorised key did not return its building descriptor', {
    missingIds: result.missingIds, wrongIdentityIds: result.wrongIdentityIds, failedIds: result.failedIds,
  });
  check(result.digest === expectedDigest, test, 'Browser cumulative building hash does not match Node',
    { actual: result.digest, expected: expectedDigest });
  const allowed = new Set(wanted);
  await noDescriptors(page, test, [...allKeys.filter(id => !allowed.has(id)), ...unavailableKeys]);
}

async function noDescriptors(page, test, probes) {
  const result = await page.evaluate(ids => {
    const nonNullIds = [];
    const failedIds = [];
    for (const id of ids) {
      try { if (window.p03.describe(id) !== null) nonNullIds.push(id); }
      catch { failedIds.push(id); }
    }
    return { tested: ids.length, nonNullIds, failedIds };
  }, probes);
  evidence.descriptorDenials[test] = result;
  check(!result.nonNullIds.length && !result.failedIds.length, test,
    'Unavailable or held descriptor did not return null', result);
}

async function readAnchors(page) {
  return page.evaluate(() => ({ map: window.p03.mapAnchors(), mounted: window.p03.anchors(),
    reportedEntries: window.p03.stats()?.entries ?? null }));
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
  const { map, mounted, reportedEntries } = await readAnchors(page);
  const parcels = new Map((current.plan?.parcels ?? []).map(parcel => [parcel.key, parcel]));
  const projected = coordinates(`${test}/map`, map, parcels, 'map');
  const rendered = coordinates(`${test}/mounted`, mounted, parcels, 'mounted');
  if (visible) check(rendered.length > 0 && rendered.length === reportedEntries, test,
    'Every mounted entry must have a measured threshold', { measured: rendered.length, reportedEntries });
  if (selected) check(rendered.some(a => a.key === selected), test, 'Selected building threshold is not mounted', { key: selected });
  const thresholds = { reportedEntries };
  if (far) {
    const maxBlock = Math.max(0, ...[...parcels.values()].map(parcel => parcel.block));
    const mountedBlocks = [...new Set(rendered.map(a => a.block))];
    const atTarget = rendered.find(({ block, measuredCm: [x, , z] }) => block === maxBlock && validPose(current.pose)
      && Math.hypot(current.pose.target[0] - x, current.pose.target[2] - z) <= 1);
    Object.assign(thresholds, { maxBlock, mountedBlocks, targetKey: atTarget?.key ?? null });
    check(maxBlock > 1 && mountedBlocks.includes(maxBlock), test, 'No rendered threshold in the last occupied block',
      { maxBlock, mountedBlocks });
    check(!!atTarget, test, 'Far camera target is not aligned with a mounted threshold in the last block', { maxBlock });
  }
  evidence.anchors[test] = {
    map: { count: projected.length, maxErrorCm: Math.max(0, ...projected.map(a => a.errorCm)) },
    thresholds, rendered,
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

async function readView(page, { image = false, map = true } = {}) {
  return page.evaluate(({ image, map, quality }) => {
    const app = window.p03;
    const { fixture, station, selected, epoch, pose } = app.snapshot();
    const pressed = document.querySelector('button[data-station][aria-pressed="true"]')?.dataset.station;
    const whole = document.querySelector('#extent')?.getAttribute('aria-pressed');
    const canvas = document.querySelector('#preview');
    const svg = document.querySelector('#street-map');
    const camera = svg.querySelector('[data-camera], circle[fill="none"]');
    return {
      fixture, station, selected, epoch, pose, pressed, whole,
      map: map ? { xml: svg.outerHTML, svg: svg instanceof SVGSVGElement, content: svg.childElementCount,
        mode: svg.dataset.mode,
        viewBox: svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number),
        cameraXZ: camera ? [Number(camera.getAttribute('cx')), Number(camera.getAttribute('cy'))] : null } : null,
      image: image ? { jpeg: canvas.toDataURL('image/jpeg', quality), actual: [canvas.width, canvas.height], dpr: devicePixelRatio } : null,
    };
  }, { image, map, quality });
}

async function jpeg(page, montage, test, save = true, current = null) {
  // Read the pose, actual map, and drawing buffer in one browser task. Do not pair a later redraw.
  const frame = await readView(page, { image: true, map: save });
  const { jpeg, actual, dpr } = frame.image;
  const [w, h] = actual;
  need(jpeg.startsWith('data:image/jpeg;base64,') && w === width && h === height && dpr === 1,
    test, 'Expected JPEG from the 900 x 640 drawing buffer at DPR 1', { actual, dpr });
  const bytes = Buffer.from(jpeg.split(',')[1], 'base64');
  const row = { ...(await inspectJPEG(montage, bytes)), bytes: bytes.length };
  if (save) {
    check(validPose(frame.pose) && frame.station === frame.pressed && frame.whole === 'false' && frame.map.mode === 'detail', test,
      'JPEG did not record a valid pose at the selected station with the map in station zoom');
    const markerErrorCm = validPose(frame.pose) && frame.map.cameraXZ
      ? Math.hypot(frame.pose.eye[0] - frame.map.cameraXZ[0], frame.pose.eye[2] - frame.map.cameraXZ[1]) : null;
    check(markerErrorCm !== null && markerErrorCm <= 1, test, 'SVG camera marker differs from the recorded eye by more than 1 cm',
      { markerErrorCm });
    check(current && current.fixture === frame.fixture && current.station === frame.station && current.epoch === frame.epoch &&
      current.selected === frame.selected && JSON.stringify(current.pose) === JSON.stringify(frame.pose), test,
      'JPEG did not capture the audited fixture, station, selection, and pose');
    row.view = { fixture: frame.fixture, station: frame.station, selected: safeId(frame.selected), epoch: frame.epoch,
      pose: publicPose(frame.pose), cameraXZ: frame.map.cameraXZ, markerErrorCm, map: `${test}.svg` };
    if (validPose(frame.pose)) row.view.eyeAnchor = checkEyeAnchor(`${test}/jpeg`, frame.pose, current?.plan);
    await writeFile(join(out, `${test}.jpg`), bytes);
    await saveSVG(frame.map, test);
    evidence.images[test] = row;
  }
  check(row.luminanceLevels >= 7 && row.chromaticFraction >= 0.01, test, 'Drawing buffer is blank or lacks detail', row);
  return row;
}

async function saveSVG(data, test, save = true) {
  check(data.svg && data.content > 0, test, 'Street map must be a populated SVG');
  const row = { sha256: sha256(data.xml), bytes: Buffer.byteLength(data.xml), viewBox: data.viewBox };
  if (save) {
    const bytes = data.xml + '\n';
    await writeFile(join(out, `${test}.svg`), bytes);
    evidence.maps[test] = { ...row, sha256: sha256(bytes), bytes: Buffer.byteLength(bytes) };
  }
  return row;
}

async function svg(page, test, save = true) {
  return saveSVG((await readView(page)).map, test, save);
}

async function extentMaps(page, test, plan) {
  const button = page.locator('#extent');
  const start = await readView(page);
  await button.click();
  const whole = await readView(page);
  await button.click();
  const restored = await readView(page);
  await saveSVG(whole.map, `${test}-whole`);
  const fingerprint = frame => JSON.stringify([frame.fixture, frame.station, frame.selected, frame.epoch, frame.pose]);
  check(start.whole === 'false' && whole.whole === 'true' && restored.whole === 'false' &&
    start.map.mode === 'detail' && whole.map.mode === 'whole' && restored.map.mode === 'detail', test,
    'Extent control did not switch from station zoom to whole street and back');
  check(fingerprint(start) === fingerprint(whole) && fingerprint(start) === fingerprint(restored), test,
    'Changing the map extent changed the camera or selection');
  check(start.map.xml === restored.map.xml && start.map.xml !== whole.map.xml, test,
    'Extent control did not restore the exact station map after showing the whole street');
  const box = whole.map.viewBox;
  const [x, z, w, h] = box ?? [];
  const usable = box?.length === 4 && box.every(Number.isFinite) && w > 0 && h > 0;
  const inside = (x0, z0, x1 = x0, z1 = z0) => usable && x0 >= x && z0 >= z && x1 <= x + w && z1 <= z + h;
  const clippedIds = plan.parcels.filter(p => !inside(...p.bounds)).map(p => p.key);
  const clippedSurfaces = plan.surfaces.filter(s => s.corners.some(([px, , pz]) => !inside(px, pz))).map(s => s.id);
  check(usable && !clippedIds.length && !clippedSurfaces.length, test,
    'Whole map does not enclose all parcels and street surfaces', { clippedIds, clippedSurfaces });
  evidence.extents[test] = { fixture: start.fixture, station: start.station, stationViewBox: start.map.viewBox,
    wholeViewBox: box, restoredViewBox: restored.map.viewBox, wholeMap: `${test}-whole.svg` };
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

async function releaseObserved(page, baseline, { decodeOutcome = null } = {}) {
  return page.evaluate(async ({ epoch, selected, station, pose, timeout, authorised, keys, unavailable, decodeOutcome }) => {
    const valid = new Set(authorised);
    const known = new Set(keys);
    const outside = new Set();
    const breachedDescriptors = new Set();
    let samples = 0, invalidSamples = 0, badStateSamples = 0, overlayChanges = 0, handle, timer;
    let uncaughtErrors = 0, unhandledRejections = 0;
    const onError = () => { uncaughtErrors++; };
    const onRejection = () => { unhandledRejections++; };
    const cover = document.querySelector('#cover');
    const overlay = JSON.stringify([cover?.hidden, cover?.textContent]);
    function sample() {
      if (decodeOutcome && JSON.stringify([cover?.hidden, cover?.textContent]) !== overlay) overlayChanges++;
      samples++;
      const app = window.p03;
      const now = app.snapshot();
      if (now.epoch !== epoch || now.fixture !== 'restricted' || now.phase !== 'ready' ||
          now.selected !== selected || now.station !== station || JSON.stringify(now.pose) !== pose) badStateSamples++;
      for (const id of unavailable) {
        try { if (app.describe(id) !== null) breachedDescriptors.add(id); }
        catch { breachedDescriptors.add(id); }
      }
      const options = [...document.querySelectorAll('#catalogue option')].filter(o => o.value || !o.disabled).map(o => o.value);
      const planKeys = (app.plan()?.parcels ?? []).map(p => p.key);
      const mapKeys = app.mapAnchors().map(a => a.key);
      if (![planKeys, mapKeys, now.ids, options].every(ids => ids.length === valid.size && new Set(ids).size === valid.size)) {
        badStateSamples++;
      }
      const ids = [...now.ids, ...options, ...now.requestedArt, ...app.anchors().map(a => a.key), ...mapKeys, ...planKeys];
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
    if (decodeOutcome) {
      observer.observe(cover, { childList: true, subtree: true, attributes: true, characterData: true });
      window.addEventListener('error', onError);
      window.addEventListener('unhandledrejection', onRejection);
    }
    try {
      frame();
      const decode = decodeOutcome ? window.__p03AuditDecode : null;
      if (decodeOutcome && !decode) throw new Error('Decode control is not installed');
      const release = window.p03.release();
      const waiting = decode ? Promise.all([release.then(() => true, () => false), decode.originalRelease]) : release;
      // The observer is armed before the optional callback opens the old decode gate.
      decode?.unblock(decodeOutcome);
      const outcomes = await Promise.race([waiting, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('P03 release timeout')), timeout);
      })]);
      if (decode) await new Promise(resolve => setTimeout(resolve, 0));
      sample();
      return { samples, invalidSamples, badStateSamples, outside: [...outside], breachedDescriptors: [...breachedDescriptors],
        ...(decode ? { overlayChanges, uncaughtErrors, unhandledRejections,
          joinedReleaseResolved: outcomes[0], originalReleaseResolved: outcomes[1] } : {}) };
    } finally {
      clearTimeout(timer);
      cancelAnimationFrame(handle);
      observer.disconnect();
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    }
  }, { epoch: baseline.epoch, selected: baseline.selected, station: baseline.station, pose: JSON.stringify(baseline.pose), timeout,
    authorised: expected.restricted, keys: allKeys, unavailable: [...denied, ...unavailableKeys], decodeOutcome });
}

async function installDecodeGate(page) {
  await page.evaluate(() => {
    const proto = HTMLImageElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'decode');
    if (window.__p03AuditDecode || typeof descriptor?.value !== 'function') throw new Error('Decode control cannot be installed');
    let open, calls = 0, decoded = 0, failed = 0, injected = 0, unblocked = false, releaseFinished = false;
    const gate = new Promise(resolve => { open = resolve; });
    const restore = () => Object.defineProperty(proto, 'decode', descriptor);
    const unblock = (outcome = 'success') => {
      try { restore(); }
      finally {
        if (!unblocked) {
          unblocked = true;
          open(outcome);
        }
      }
    };
    const control = window.__p03AuditDecode = {
      restore, unblock,
      status: () => ({ calls, decoded, failed, injected, unblocked, releaseFinished, restored: proto.decode === descriptor.value }),
      originalRelease: null,
    };
    try {
      Object.defineProperty(proto, 'decode', { ...descriptor, value: function (...args) {
        const native = Reflect.apply(descriptor.value, this, args);
        calls++;
        return native.then(async value => {
          decoded++;
          if (await gate === 'rejected' && injected === 0) {
            injected++;
            throw new Error('Synthetic stale-decode rejection');
          }
          return value;
        }, async error => {
          failed++;
          await gate;
          throw error;
        });
      } });
      // Start release now, but leave the returned promise pending in the page while Node changes fixture.
      control.originalRelease = window.p03.release().then(() => {
        releaseFinished = true;
        return true;
      }, () => {
        releaseFinished = true;
        return false;
      });
    } catch (error) {
      unblock();
      delete window.__p03AuditDecode;
      throw error;
    }
  });
}

async function restrictedViewFingerprint(page, test, current) {
  await inspectAnchors(page, test, current, { visible: true });
  const frame = await page.evaluate(async () => {
    const gl = document.querySelector('#preview').getContext('webgl2');
    if (!gl || gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) !== null) throw new Error('Preview drawing buffer unavailable');
    const rgba = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Preview pixel read failed');
    const app = window.p03;
    const map = document.querySelector('#street-map').outerHTML;
    const cover = document.querySelector('#cover');
    const overlay = { hidden: cover.hidden, text: cover.textContent };
    const anchors = { mounted: app.anchors(), map: app.mapAnchors() };
    const digest = await crypto.subtle.digest('SHA-256', rgba);
    return { dimensions: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      pixelsSha256: [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join(''), map, anchors, overlay };
  });
  check(frame.dimensions[0] === width && frame.dimensions[1] === height, test, 'Unexpected late-art drawing buffer dimensions');
  const sorted = rows => [...rows].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const row = evidence.states[test];
  return { pixelsSha256: frame.pixelsSha256, mapSha256: sha256(frame.map),
    overlayHidden: frame.overlay.hidden, overlaySha256: sha256(frame.overlay.text),
    mountedAnchorsSha256: sha256(JSON.stringify(sorted(frame.anchors.mounted))),
    mapAnchorsSha256: sha256(JSON.stringify(sorted(frame.anchors.map))),
    selected: row.selected, planKeySetSha256: row.parcels?.sha256, requestedArtSetSha256: row.art?.sha256 };
}

async function lateArtControl(page, outcome) {
  const keyBeforeRestriction = key(7);
  const id = `late-art-${outcome}`;
  const report = evidence.lateArt ??= {
    scope: 'Supplemental synthetic controls, not real authorisation; the rejection is injected after a real successful decode, not a natural network fault',
    cases: {},
  };
  const trial = report.cases[id] = { id, outcome, key: keyBeforeRestriction };
  await invoke(page, 'load', 'blocks', { hold: true });
  await invoke(page, 'select', keyBeforeRestriction);
  const held = await state(page, `${id}-blocks-held`, 'blocks', 'directory', { selected: keyBeforeRestriction });
  try {
    await installDecodeGate(page);
    await page.waitForFunction(({ id, epoch }) => {
      const snapshot = window.p03.snapshot();
      const status = window.__p03AuditDecode.status();
      return snapshot.epoch === epoch && snapshot.phase === 'directory' && snapshot.selected === id &&
        snapshot.requestedArt.includes(id) && status.decoded > 0 && !status.releaseFinished;
    }, { id: keyBeforeRestriction, epoch: held.epoch }, { timeout });
    trial.inFlight = await page.evaluate(id => {
      const { epoch, requestedArt } = window.p03.snapshot();
      return { ...window.__p03AuditDecode.status(), epoch, requestedKey: requestedArt.includes(id) };
    }, keyBeforeRestriction);
    need(trial.inFlight.requestedKey && trial.inFlight.decoded > 0 && !trial.inFlight.unblocked &&
      !trial.inFlight.releaseFinished && !trial.inFlight.failed, `${id}-in-flight`,
      'Old frontage must have a real successful decode still held and a ledger request for the selected full key', trial.inFlight);

    // Future calls use native decode. Only the old promises remain gated while the new view becomes ready.
    await page.evaluate(() => window.__p03AuditDecode.restore());
    await invoke(page, 'load', 'restricted');
    const before = await state(page, `${id}-restricted-before`, 'restricted', 'ready', { station: 'arrival' });
    trial.heldAcrossSwitch = await page.evaluate(() => window.__p03AuditDecode.status());
    need(before.epoch > held.epoch && before.requestedArt?.length > 0 && trial.heldAcrossSwitch.restored &&
      !trial.heldAcrossSwitch.unblocked && !trial.heldAcrossSwitch.releaseFinished &&
      trial.heldAcrossSwitch.calls === trial.inFlight.calls, `${id}-switch`,
      'Restricted view must load its own art with native decode while old art is still held', trial.heldAcrossSwitch);
    trial.before = await restrictedViewFingerprint(page, `${id}-restricted-before`, before);
    trial.before.discardedPaints = before.discardedPaints;
    trial.before.discardedPlans = before.discarded;
    check(trial.before.overlayHidden, `${id}-overlay`, 'Restricted preview was already obscured before release');

    const observed = trial.observed = await releaseObserved(page, before, { decodeOutcome: outcome });
    check(observed.samples >= 2 && !observed.invalidSamples && !observed.badStateSamples && !observed.outside.length &&
      !observed.breachedDescriptors.length && !observed.overlayChanges, `${id}-release`,
      'Old art changed the current identity, descriptor, view state, or overlay', observed);
    check(observed.originalReleaseResolved && observed.joinedReleaseResolved && !observed.uncaughtErrors &&
      !observed.unhandledRejections, `${id}-exception`, 'Old artwork exception escaped the stale draw', {
        originalReleaseResolved: observed.originalReleaseResolved, joinedReleaseResolved: observed.joinedReleaseResolved,
        uncaughtErrors: observed.uncaughtErrors, unhandledRejections: observed.unhandledRejections,
      });
    trial.completed = await page.evaluate(() => window.__p03AuditDecode.status());
    check(trial.completed.releaseFinished && !trial.completed.failed && trial.completed.injected === (outcome === 'rejected' ? 1 : 0),
      `${id}-injection`, 'The expected native/injected decode outcome was not exercised', trial.completed);
    const after = await state(page, `${id}-restricted-after`, 'restricted', 'ready', { selected: before.selected, station: before.station });
    trial.after = await restrictedViewFingerprint(page, `${id}-restricted-after`, after);
    trial.after.discardedPaints = after.discardedPaints;
    trial.after.discardedPlans = after.discarded;
    const paintDelta = after.discardedPaints - before.discardedPaints;
    check(after.epoch === before.epoch && after.discarded === before.discarded && Number.isSafeInteger(before.discardedPaints) &&
      Number.isSafeInteger(after.discardedPaints) && (outcome === 'success' ? paintDelta > 0 : paintDelta >= 0), `${id}-discard`,
      'Expected a separate cancelled paint counter and no additional stale plan discard', {
        beforePaints: before.discardedPaints, afterPaints: after.discardedPaints, beforePlans: before.discarded, afterPlans: after.discarded,
      });
    const changed = Object.keys(trial.before).filter(key => !key.startsWith('discarded') && trial.before[key] !== trial.after[key]);
    check(!changed.length, `${id}-fingerprint`, 'Old art changed the restricted scene, map, overlay, selection, or permitted identities', { changed });
  } finally {
    trial.cleanup = await page.evaluate(() => {
      const control = window.__p03AuditDecode;
      if (!control) return { installed: false };
      // Restore and open even after a failed check, HTML decode failure, or release timeout.
      try {
        control.unblock();
        return { installed: true, ...control.status() };
      } finally { delete window.__p03AuditDecode; }
    });
    check(!trial.cleanup.installed || (trial.cleanup.restored && trial.cleanup.unblocked), `${id}-cleanup`,
      'Native image decode was not restored');
  }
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
  const node = JSON.parse(nodeBytes);
  nodeDigests = node.planDigests;
  nodeBuildingDigests = Object.fromEntries(fixtures.map(name => [name, node.cases?.[name]?.buildingHash]));
  need(fixtures.every(name => isDigest(nodeDigests?.[name]) && isDigest(nodeBuildingDigests[name])),
    'inputs', 'Node evidence must contain plan and building SHA-256 digests for every fixture');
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
    defaultImage = await jpeg(page, montage, 'short-arrival', true, current);
    await svg(page, 'short');
    await extentMaps(page, 'short', current.plan);
    await storage(page, 'initial');
  });
  await section('initial-descriptors', () => descriptorDigest(page, 'short', 'short'));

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
    await jpeg(page, montage, 'short-frontage', true, frontage);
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
      await descriptorDigest(page, name, name);
    }
  });

  await section('blocks-smoke', async () => {
    const start = performance.now();
    await invoke(page, 'load', 'blocks');
    evidence.smoke.blocksLoadMs = Math.round(performance.now() - start);
    const current = await state(page, 'blocks', 'blocks');
    check(current.slices >= Math.ceil(expected.blocks.length / 8), 'blocks', 'Large fixture did not yield at block scale');
    await svg(page, 'blocks');
    await extentMaps(page, 'blocks', current.plan);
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
        const live = await state(page, test, 'blocks', 'ready', { station });
        if (i === 0) {
          await inspectAnchors(page, test, live, { visible: true, far: station === 'far' });
          if (station !== 'arrival') await jpeg(page, montage, `blocks-${station}`, true, live);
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
  await section('blocks-descriptors', () => descriptorDigest(page, 'blocks', 'blocks'));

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
    await noDescriptors(page, 'restricted-before-release', [...denied, ...unavailableKeys]);
    const image = await jpeg(page, montage, 'restricted-before-release', false);
    const map = await svg(page, 'restricted');
    check(restricted.epoch > stale.epoch && stale.epoch > before.epoch, 'restricted-before-release', 'Switch must advance the epoch');
    const observed = evidence.restrictedRelease = await releaseObserved(page, restricted);
    check(observed.samples >= 2 && !observed.invalidSamples && !observed.badStateSamples && !observed.outside.length
      && !observed.breachedDescriptors.length, 'restricted-release', 'Stale identity, descriptor, or view state appeared during release', observed);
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
  await section('restricted-descriptors', () => descriptorDigest(page, 'restricted', 'restricted'));
  await section('late-art-success', () => lateArtControl(page, 'success'));
  await section('late-art-rejected', () => lateArtControl(page, 'rejected'));

  await section('reload', async () => {
    await page.reload({ waitUntil: 'load', timeout });
    await ready(page);
    await state(page, 'reload-short', 'short', 'ready', { selected: defaultSelected, station: 'arrival' });
    await contexts(page, 'reload', 1);
    const image = await jpeg(page, montage, 'reload-short', false);
    check(image.pixelSha256 === defaultImage?.pixelSha256, 'reload-short', 'Reload did not restore the default drawing buffer');
    await storage(page, 'after-reload');
  });
  await section('reload-descriptors', () => descriptorDigest(page, 'reload-short', 'short'));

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
    check(['short', 'blocks', 'restricted', 'short-whole', 'blocks-whole'].every(name => !!evidence.maps[name]),
      'visual-evidence', 'Missing SVG map exports');
    for (const name of [...required, 'short-frontage']) {
      const [fixture, station] = name.split('-');
      const frame = evidence.images[name]?.view;
      check(!!frame?.pose && frame.fixture === fixture && frame.station === station &&
        frame.map === `${name}.svg` && !!evidence.maps[name], name, 'Missing pose or paired JPEG/SVG at the fixed station');
    }
    check([...fixtures, 'reload-short'].every(name => !!evidence.descriptors[name]), 'visual-evidence',
      'Missing cumulative browser building digests');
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
  evidence.runElapsedMs = Math.round(performance.now() - started);
  evidence.smoke.elapsedMs = (evidence.smoke.blocksLoadMs ?? 0) + evidence.smoke.cycles
    .reduce((total, cycle) => total + Object.values(cycle.stations).reduce((sum, row) => sum + row.elapsedMs, 0), 0);
  evidence.pass = inputsPresent && evidence.failures.length === 0;
  evidence.status = evidence.pass ? 'PASS' : inputsPresent ? 'FAIL' : 'BLOCKED';
  await writeFile(browserFile, JSON.stringify(evidence, null, 2) + '\n');
}
console.log(`P03 browser ${evidence.status}. Evidence: dist/p03-run/browser.json`);
for (const { id, test, rule } of evidence.failures.slice(0, 12)) console.error(`${id} ${test}: ${rule}`);
if (!evidence.pass) process.exitCode = 1;
