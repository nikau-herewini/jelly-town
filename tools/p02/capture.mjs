import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  contactSheet, height, inspectJPEG, launchCapture, requireGate, sha256,
  staticWorkshop, storageSnapshot, view, width,
} from './capture-lib.mjs';

// These are the fixed EXPERIMENT.md inputs, independent of what the browser or Node emits.
const families = ['art-deco', 'futuristic', 'gothic', 'storybook-cottage', 'industrial'];
const ids = families.flatMap(family => Array.from({ length: 20 }, (_, i) => `${family}-${String(i + 1).padStart(2, '0')}`));
const modes = ['silhouette', 'street'];
const flags = {
  '01': 'primary', '13': 'duplicate title', '14': 'duplicate title', '15': 'long title',
  '16': 'Unicode title', '17': 'no hash', '18': 'stale hash', '19': 'bad hash', '20': 'missing metadata',
};
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = join(root, 'dist/p02-run');
const evidence = {
  schema: 1, pass: false, capture: { viewport: view, canvas: { width, height }, dpr: 1, jpegQuality: 84 },
  descriptors: {}, reloadDescriptors: {}, palette: {}, cycles: [], images: {}, sheets: {},
  duplicateImages: [], distinctSilhouetteImagesByFamily: {}, retries: 0, failures: [],
};
const errors = evidence.failures;
let step = 'inputs';
let server, browser;

function portable(message) {
  return message.replaceAll(root, '').replaceAll(process.env.P02_CHROMIUM ?? '/usr/bin/chromium', '<chromium>')
    .replace(/https?:\/\/127\.0\.0\.1:\d+/g, '<workshop>')
    .replace(/\/\S*jt-p02-capture-[\w-]+\S*/g, '<private-browser>')
    .split('\n').slice(0, 3).join(' ');
}

function diagnostic(error, name = step) {
  errors.push(`${name}: ${portable(error?.message ?? String(error))}`);
}

function check(condition, message) {
  if (!condition) errors.push(`${step}: ${message}`);
}

function validateKeys(keys, label) {
  const missing = ids.filter(id => !keys.includes(id));
  const extra = keys.filter(id => !ids.includes(id));
  requireGate(keys.length === ids.length && !missing.length && !extra.length,
    `${label} fixture set mismatch: ${keys.length} IDs; missing=${missing.join(',')}; unexpected=${extra.join(',')}`);
}

async function readDescriptors(page, expected, output) {
  const data = await page.evaluate(() => ({
    ids: window.p02.ids, descriptors: window.p02.descriptors().map(descriptor => JSON.stringify(descriptor)),
  }));
  validateKeys(data.ids, 'Workshop gallery');
  const parsed = data.descriptors.map(json => [JSON.parse(json), sha256(json)]);
  validateKeys(parsed.map(([descriptor]) => descriptor.identity[1]), 'Workshop descriptors');
  for (const [descriptor, digest] of parsed) {
    const [serverId, id] = descriptor.identity;
    check(serverId === 'p02-studio', `${id}: wrong synthetic server identity`);
    output[id] = digest;
    check(digest === expected[id], `${id}: descriptor SHA-256 ${digest} differs from Node ${expected[id]}`);
  }
  return new Map(parsed.map(([descriptor]) => [descriptor.identity[1], descriptor]));
}

function verifyPalette(descriptors) {
  for (const [id, building] of descriptors) {
    step = `palette ${id}`;
    const n = Number(id.slice(-2));
    const { source, swatch, dc, colors } = building.palette;
    evidence.palette[id] = { source, swatch, dc, wall: colors.wall, accent: colors.accent };
    if (n >= 17) {
      check(source === 'family' && swatch === 'house' && dc === null, 'Invalid or missing art hash did not use the family swatch');
    } else {
      check(source === 'tagged-dc' && Number.isInteger(dc) && dc >= 0 && dc <= 0xffffff,
        'Valid current art did not supply a DC swatch');
      const print = ['amber', 'lagoon', 'night', 'paper'][(n - 1) % 4];
      check(swatch === print, `Expected ${print} from the measured original warm/cool/dark/bright fixture pixels`);
    }
  }
}

async function ready(page) {
  await page.waitForFunction(() => !!window.p02?.ready);
  return page.evaluate(async () => {
    let timer;
    try {
      await Promise.race([window.p02.ready, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Workshop did not become ready')), 10000);
      })]);
      return window.p02.environment();
    } finally { clearTimeout(timer); }
  });
}

async function contexts(page) {
  const state = await page.evaluate(() => window.p02Contexts());
  check(state.total === 1 && state.previewWebGL2 === 1 && state.lost === 0,
    `Expected one live WebGL2 context for #preview: ${JSON.stringify(state)}`);
  return state;
}

function counters(stats) {
  // Keep counts, not toolchain-specific WebGL objects or program identifiers.
  const counts = {
    geometries: stats.geometries, textures: stats.textures, programs: stats.programs,
    calls: stats.calls, triangles: stats.triangles,
  };
  requireGate(Object.values(counts).every(n => Number.isSafeInteger(n) && n >= 0),
    `Renderer counters are missing or invalid: ${JSON.stringify(counts)}`);
  return counts;
}

const stats = async page => counters(await page.evaluate(() => window.p02.stats()));
const resources = ['geometries', 'textures', 'programs'];
const transientResources = ['textures', 'programs'];
function noGrowth(current, baseline, label, keys = resources) {
  for (const key of keys) check(current[key] <= baseline[key], `${label}: ${key} increased from ${baseline[key]} to ${current[key]}`);
}

async function clear(page) {
  const before = await stats(page);
  await page.evaluate(() => {
    window.p02.clear();
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  return { before, after: await stats(page) };
}

async function select(page, id, mode) {
  const live = await page.evaluate(async ({ id, mode }) => {
    let timer;
    try {
      await Promise.race([window.p02.select(id, mode), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Selection or draw timed out')), 10000);
      })]);
      return {
        stats: window.p02.stats(), geometry: window.p02.inspectGeometry(),
        poster: window.p02.posterFit(),
        activeMode: document.querySelector('button[data-mode][aria-pressed="true"]')?.dataset.mode,
        activeId: document.querySelector('#case')?.value,
        hasOverlay: document.querySelector('#failure')?.hidden === false,
      };
    } finally { clearTimeout(timer); }
  }, { id, mode });
  check(live.activeId === id && live.activeMode === mode && !live.hasOverlay,
    'Selected fixture, camera mode, or canvas failure visibility is incorrect');
  return live;
}

function inspectGeometry(geometry) {
  check(Number.isSafeInteger(geometry.shapes) && geometry.shapes > 0 &&
    Number.isSafeInteger(geometry.triangles) && geometry.triangles > 0,
  `No real primitive triangles inspected: ${JSON.stringify(geometry)}`);
  requireGate(Array.isArray(geometry.errors), 'Geometry inspector did not return errors[]');
  for (const error of geometry.errors) errors.push(`${step}: geometry: ${error}`);
}

// The CSS box can start on a fractional page pixel (element screenshots then gain a row).
// Capture the actual preserved WebGL drawing buffer. Do not crop/rescale a DOM screenshot.
const screenshot = async page => Buffer.from(await page.locator('#preview').evaluate(canvas => {
  const jpeg=canvas.toDataURL('image/jpeg',0.84);
  if (!jpeg.startsWith('data:image/jpeg;base64,')) throw Error('Could not read the live drawing buffer');
  return jpeg.split(',')[1];
}), 'base64');

async function checkTitle(page, title) {
  const heading = page.locator('#case-title');
  const exposed = await heading.evaluate(node => !node.closest('[aria-hidden="true"], [inert], [hidden]'));
  check(exposed && await heading.isVisible() && (await heading.textContent()).trim() === title,
    `Full selected title is not exposed: ${JSON.stringify(title)}`);
}

function verifyPoster(id, building, report) {
  const fit = Array.isArray(report) && report.length === 1 ? report[0] : report;
  requireGate(fit?.itemId === id, 'Poster fit report is missing or does not describe the selected building');
  const { width, height, frameWidth, frameHeight, sourceWidth, sourceHeight, placeholder } = fit;
  check([width, height, frameWidth, frameHeight, sourceWidth, sourceHeight].every(n => Number.isFinite(n) && n > 0),
    'Poster fit dimensions must all be positive');
  check(frameWidth === building.poster.width && frameHeight === building.poster.height &&
    width <= frameWidth && height <= frameHeight, 'Actual poster plane extends outside its descriptor frame');
  check(placeholder === (building.art === null), 'Unexpected poster placeholder state');
  const expected = building.art;
  if (expected) check(sourceWidth === expected.width && sourceHeight === expected.height,
    'Decoded poster dimensions do not match the descriptor');
  check(Math.abs(width / height - (expected ? expected.width / expected.height : sourceWidth / sourceHeight)) < 1e-6,
    'Actual poster plane changed the source aspect ratio');
  return { width, height, frameWidth, frameHeight, sourceWidth, sourceHeight, placeholder };
}

async function capture(page, montage, name, mode) {
  const bytes = await screenshot(page);
  const row = await inspectJPEG(montage, bytes);
  check(row.luminanceLevels >= 7, `Blank or low-detail screenshot (${row.luminanceLevels} luma levels)`);
  if (mode === 'silhouette') check(row.chromaticFraction <= 0.002, 'Silhouette is not monochrome');
  else check(row.chromaticFraction >= 0.01, 'Color capture does not have a meaningful chromatic region');
  await writeFile(join(out, name + '.jpg'), bytes);
  evidence.images[name] = { ...row, bytes: bytes.length };
  return row;
}

function shapeKey(building, mode) {
  const parts = building.parts.filter(part => mode !== 'silhouette' ||
    (part.use !== 'detail' && building.silhouette.includes(part.id)));
  return JSON.stringify(parts.map(part => JSON.stringify([part.shape, part.at, part.size])).sort());
}

function classifyImages(descriptors) {
  step = 'image review';
  const groups = new Map();
  const captions = new Map();
  for (const [name, image] of Object.entries(evidence.images)) {
    const [mode, id] = name.split('/');
    const building = descriptors.get(id);
    const list = groups.get(image.pixelSha256) ?? [];
    list.push({ name, mode, id, family: building?.family, composition: building?.composition, jpegSha256: image.sha256 });
    groups.set(image.pixelSha256, list);
  }
  const codes = { silhouette: 0, street: 0 };
  for (const [pixelSha256, list] of groups) {
    if (list.length === 1) continue;
    const mode = list[0].mode;
    const uniformMode = list.every(entry => entry.mode === mode);
    check(uniformMode, `Unchanged canvas across camera modes: ${list.map(entry => entry.name).join(', ')}`);
    const code = uniformMode && mode in codes ? `${mode === 'silhouette' ? 'S' : 'C'}${++codes[mode]}` : 'MIX';
    const compositionMismatch = new Set(list.map(entry => entry.composition)).size > 1;
    const identicalJPEG = new Set(list.map(entry => entry.jpegSha256)).size === 1;
    const sameGeometry = uniformMode && mode !== 'lineup' &&
      new Set(list.map(entry => shapeKey(descriptors.get(entry.id), mode))).size === 1;
    evidence.duplicateImages.push({ code, mode, pixelSha256, identicalJPEG, compositionMismatch, sameGeometry, cases: list });
    for (const a of list) captions.set(a.name, code);
    if (uniformMode && mode !== 'lineup' && compositionMismatch && !sameGeometry) {
      for (const [i, a] of list.entries()) {
        const other = list.slice(i + 1).find(b => a.composition !== b.composition && a.jpegSha256 === b.jpegSha256 &&
          shapeKey(descriptors.get(a.id), mode) !== shapeKey(descriptors.get(b.id), mode));
        check(!other, `Exact duplicate canvas for different compositions and geometry: ${a.name} and ${other?.name}`);
      }
    }
  }
  for (const family of families) {
    const distinct = new Set(Object.entries(evidence.images)
      .filter(([path]) => path.startsWith(`silhouette/${family}-`)).map(([, image]) => image.pixelSha256)).size;
    evidence.distinctSilhouetteImagesByFamily[family] = distinct;
    check(distinct >= 3, `${family}: only ${distinct} distinct silhouette images`);
  }
  return captions;
}

async function gallery(page, montage, descriptors, idle, earlier) {
  const index = earlier ? 2 : 1;
  const cycle = { index, peak: {}, views: {}, posters: {} };
  evidence.cycles.push(cycle);
  function record(label, row) {
    cycle.views[label] = row;
    for (const key in row) cycle.peak[key] = Math.max(cycle.peak[key] ?? 0, row[key]);
    check(row.geometries > 0 && row.calls > 0 && row.triangles > 0, 'Renderer did not draw geometry');
    check(row.geometries <= evidence.geometry.shapes + 1, 'Geometry count exceeds the fixed primitives plus one panel plane');
    if (earlier?.views[label]) {
      const first = earlier.views[label];
      noGrowth(row, first, 'Same live view on the second gallery', transientResources);
      check(row.calls === first.calls && row.triangles === first.triangles, 'Draw counts changed for the same view');
    }
  }
  for (const id of ids) {
    if (id.endsWith('-01')) console.log(`  Cycle ${index}: ${id.slice(0, -3)}`);
    for (const mode of modes) {
      step = `cycle ${index}, ${id}, ${mode}`;
      try {
        const live = await select(page, id, mode);
        const label = `${mode}/${id}`;
        if (!earlier) {
          const row = await capture(page, montage, label, mode);
          check(row.pixelSha256 !== evidence.initialIdlePixelSha256, 'Capture matches the cleared preview');
          if (mode === 'street') check(row.pixelSha256 !== evidence.images[`silhouette/${id}`]?.pixelSha256,
            'Silhouette and street images are identical');
        }
        record(label, counters(live.stats));
        inspectGeometry(live.geometry);
        if (mode === 'street') {
          const building = descriptors.get(id);
          await checkTitle(page, building.title);
          const expectedSwatch = building.palette.source === 'family' ? 'Family fallback' : `${building.palette.swatch} · tagged DC`;
          check((await page.locator('#colour').textContent()).trim() === expectedSwatch, 'Workshop displayed the wrong palette swatch');
          cycle.posters[id] = verifyPoster(id, building, live.poster);
          if (earlier?.posters[id]) check(JSON.stringify(cycle.posters[id]) === JSON.stringify(earlier.posters[id]),
            'Poster fit changed in the second cycle');
        } else {
          check(Array.isArray(live.poster) && live.poster.length === 0, 'Silhouette retained mounted poster planes');
          check(cycle.views[label].textures <= idle.textures, 'Silhouette retained dynamic poster or title textures');
        }
      } catch (error) { diagnostic(error); }
    }
  }
  step = `cycle ${index}, fixed lineup`;
  try {
    const live = await select(page, 'art-deco-01', 'lineup');
    record('lineup', counters(live.stats));
    inspectGeometry(live.geometry);
    check(cycle.views.lineup.triangles > Math.max(...modes.flatMap(mode => families.map(family =>
      cycle.views[`${mode}/${family}-01`]?.triangles ?? 0))), 'Lineup does not draw more triangles than the primary single buildings');
    if (!earlier) await capture(page, montage, 'lineup', 'lineup');
    const lineupIds = families.map(family => `${family}-01`);
    cycle.lineupIds = Array.isArray(live.poster) ? live.poster.map(fit => fit.itemId) : [];
    check(cycle.lineupIds.length === 5 && lineupIds.every(id => cycle.lineupIds.includes(id)),
      'Lineup does not contain the five primary fixtures');
  } catch (error) { diagnostic(error); }
  step = `cycle ${index}, return to idle`;
  cycle.clear = await clear(page);
  check(cycle.clear.after.calls === 0 && cycle.clear.after.triangles === 0, 'Clear left geometry drawing');
  // Geometry uploads are lazy and shared across views. The first full gallery is the warmed
  // baseline for the fixed geometry cache. Textures and programs must return to cold idle.
  noGrowth(cycle.clear.after, idle, 'Returned idle resources versus initial idle', transientResources);
  if (earlier) {
    noGrowth(cycle.peak, earlier.peak, 'Peak resources in the complete gallery');
    noGrowth(cycle.clear.before, earlier.clear.before, 'Lineup before clear');
    noGrowth(cycle.clear.after, earlier.clear.after, 'Idle after clear');
  }
  check(Object.keys(cycle.views).length === 201 && Object.keys(cycle.posters).length === 100,
    'Gallery cycle did not verify all 200 views, the lineup, and the 100 street posters');
  cycle.contexts = await contexts(page);
  return cycle;
}

async function sheets(page, captions) {
  for (const family of families) {
    const members = ids.filter(id => id.startsWith(family + '-'));
    for (const mode of modes) {
      step = `sheet ${family}, ${mode}`;
      if (members.some(id => !evidence.images[`${mode}/${id}`])) {
        check(false, 'Cannot make sheet with all 20 captured tiles');
        continue;
      }
      const tiles = await Promise.all(members.map(async id => ({
        id, flag: [captions.get(`${mode}/${id}`), flags[id.slice(-2)]].filter(Boolean).join(' | '),
        base64: (await readFile(join(out, mode, id + '.jpg'))).toString('base64'),
      })));
      const jpeg = await contactSheet(page, family, mode, tiles);
      const name = `${family}-${mode}.jpg`;
      await writeFile(join(out, 'sheets', name), jpeg);
      evidence.sheets[name] = { count: tiles.length, sha256: sha256(jpeg), bytes: jpeg.length };
    }
  }
}

async function run() {
  const nodeBytes = await readFile(join(out, 'node.json'));
  evidence.nodeEvidenceSha256 = sha256(nodeBytes);
  const node = JSON.parse(nodeBytes.toString('utf8'));
  requireGate(node.descriptors && typeof node.descriptors === 'object', 'node.json has no descriptor digest map');
  validateKeys(Object.keys(node.descriptors), 'Node descriptors');
  requireGate(Object.values(node.descriptors).every(digest => typeof digest === 'string' && /^[a-f\d]{64}$/.test(digest)),
    'node.json must contain lowercase SHA-256 digests');
  for (const dir of [...modes, 'sheets']) await mkdir(join(out, dir), { recursive: true });

  step = 'start static Workshop and Chromium';
  server = await staticWorkshop(join(root, 'dist/workshop'));
  browser = await launchCapture(server, errors, evidence);
  const { page, montage } = browser;
  await page.goto(server.origin + server.entry, { waitUntil: 'load', timeout: 15000 });
  evidence.webgl = await ready(page);
  requireGate(/WebGL 2/i.test(evidence.webgl.version) && /SwiftShader/i.test(evidence.webgl.renderer),
    `Expected SwiftShader WebGL2, got ${JSON.stringify(evidence.webgl)}`);
  const size = await page.locator('#preview').evaluate(canvas => ({
    backing: [canvas.width, canvas.height], dom: [canvas.clientWidth, canvas.clientHeight], dpr: devicePixelRatio,
  }));
  requireGate(size.dpr === 1 && [size.backing, size.dom].every(([w, h]) => w === width && h === height),
    `Expected ${width} x ${height} #preview at DPR 1. Got ${JSON.stringify(size)}`);
  evidence.initialContexts = await contexts(page);
  evidence.geometry = await page.evaluate(() => window.p02.inspectGeometry());
  inspectGeometry(evidence.geometry);
  const descriptors = await readDescriptors(page, node.descriptors, evidence.descriptors);
  verifyPalette(descriptors);
  step = 'default street view';
  const defaultTitle = descriptors.get('art-deco-01').title;
  await checkTitle(page, defaultTitle);
  evidence.defaultPixelSha256 = (await inspectJPEG(montage, await screenshot(page))).pixelSha256;
  evidence.storageAtReady = await storageSnapshot(page);
  step = 'initial clear';
  evidence.initialClear = await clear(page);
  const idle = evidence.initialClear.after;
  evidence.initialIdlePixelSha256 = (await inspectJPEG(montage, await screenshot(page))).pixelSha256;

  console.log('P02: capture the first gallery (100 buildings, 2 modes, 1 lineup)');
  const first = await gallery(page, montage, descriptors, idle);
  const captions = classifyImages(descriptors);
  await sheets(montage, captions);
  console.log('P02: repeat the complete gallery in the same renderer');
  await gallery(page, montage, descriptors, idle, first);
  step = 'before reload';
  check(evidence.defaultPixelSha256 === evidence.images['street/art-deco-01']?.pixelSha256,
    'Initial default image is not the art-deco-01 street view');
  // Reload from a non-default view, not from the cleared renderer.
  await select(page, 'industrial-20', 'silhouette');
  evidence.storageBeforeReload = await storageSnapshot(page);
  step = 'after reload';
  await page.reload({ waitUntil: 'load', timeout: 15000 });
  const env = await ready(page);
  check(JSON.stringify(env) === JSON.stringify(evidence.webgl), 'Pinned renderer changed after reload');
  evidence.reloadContexts = await contexts(page);
  await readDescriptors(page, node.descriptors, evidence.reloadDescriptors);
  await checkTitle(page, defaultTitle);
  evidence.reloadDefaultPixelSha256 = (await inspectJPEG(montage, await screenshot(page))).pixelSha256;
  check(evidence.reloadDefaultPixelSha256 === evidence.defaultPixelSha256,
    'Reload did not restore the default art-deco-01 street view');
  evidence.storageAfterReload = await storageSnapshot(page);

  step = 'HTTP delivery and storage';
  await browser.drain();
  const responses = evidence.network.responses;
  check(responses[server.entry.slice(1)]?.count === 2, 'Expected verified HTML on initial load and reload');
  check(Object.keys(responses).some(path => path.endsWith('.js') && responses[path].count === 2),
    'Expected a verified JavaScript bundle on initial load and reload');
  check(Object.keys(evidence.storageCalls).length === 0, 'App-managed storage API was called');
  check(Object.keys(evidence.images).length === 201 && Object.keys(evidence.sheets).length === 10,
    'Evidence set is incomplete');
}

try { await run(); }
catch (error) { diagnostic(error); }
finally {
  for (const resource of [browser, server]) {
    try { await resource?.close(); }
    catch (error) { diagnostic(error, 'cleanup'); }
  }
  evidence.failures = errors.map(portable);
  evidence.pass = evidence.failures.length === 0;
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'browser.json'), JSON.stringify(evidence, null, 2) + '\n');
}
if (evidence.pass) console.log('P02 browser PASS. Evidence: dist/p02-run/browser.json');
else {
  for (const message of evidence.failures.slice(0, 12)) console.error(`P02: ${message}`);
  console.error(`P02 browser FAIL (${errors.length} failures). See dist/p02-run/browser.json`);
  process.exitCode = 1;
}
