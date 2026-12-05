#!/usr/bin/env node
// Offline projection of terminal P04 receipts. Never start a browser or read build bytes.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const usage = `Usage: node tools/p04/evidence.mjs BROWSER_JSON MODEL_JSON OUTPUT_DIR [--browser-revision FULL_GIT_SHA]
Provide a terminal full-scope capture (PASS or FAIL) and the model receipt. OUTPUT_DIR must be new or empty.
Use --browser-revision only if you independently know the browser runner's commit.
Output: overview.json and frames-{100,1000,5000,20000}.json. A packaged FAIL still exits 0.`;
const sizes = [100, 1000, 5000, 20000];
const labels = ['warmup', ...Array.from({ length: 5 }, (_, i) => `repeat-${i + 1}`)];
const checkpointNames = ['browse', 'directory', 'search', 'details', 'titleSearch', 'beforeStreet', 'interior', 'street', 'streetPainted', 'ran', 'complete', 'adverse'];
const stages = ['boot', 'browse', 'loading-street', 'street', 'running', 'ran', 'presenting', 'complete', 'error'];
const routePhases = ['home', 'start', 'east', 'turn', 'west', 'mid', 'far', 'return', 'return-confirm'];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const redact = '[redacted]';
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const list = x => Array.isArray(x) ? x : [];
const own = (x, k) => Object.hasOwn(x ?? {}, k);
const scalar = x => Number.isFinite(x) || typeof x === 'boolean' ? x : null;
const rule = re => x => x == null ? null : typeof x === 'string' && re.test(x) ? x : redact;
const oneOf = (...values) => x => x == null ? null : values.includes(x) ? x : redact;
const digest = rule(/^[0-9a-f]{64}$/);
const revision = rule(/^[0-9a-f]{40}$/);
const isoDate = rule(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
const movie = rule(/^movie-\d{5}$/);
const movieKey = rule(/^\["p04-studio","movie-\d{5}"\]$/);
const address = rule(/^parcel\/\d{6}\/\d$/);
const cell = rule(/^-?\d{1,6},-?\d{1,6}$/);
const design = rule(/^(?:art-deco|futuristic|gothic|storybook-cottage|industrial)-[1-4]$/);
const scopeFiles = ['docs/validation/P04-world/EXPERIMENT.md', 'apps/benchmark/contracts.ts', 'apps/benchmark/model.ts',
  'apps/benchmark/model-catalogue.ts', 'tools/p04/model-check.ts', 'package-lock.json'];
const builtFile = rule(/^(?:index\.html|assets\/notices\.md|art\/(?:art-deco|futuristic|gothic|storybook-cottage|industrial)-[1-4]\.png|assets\/(?:compose|graphics|index|leader|model|renderer|route|types|walk)-[a-zA-Z0-9_-]{8}\.(?:js|css|mp4))$/);
const archiveId = rule(/^run-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
const phase = oneOf(...routePhases);
const label = oneOf(...labels, 'initial');
const stage = oneOf(...stages);
const quality = oneOf('BLOCKED', 'NOT TESTED');

// Approved descriptive fields only. Paths, identifiers resembling credentials, and
// unstructured error text are not portable evidence. Headed operator text still needs review.
function description(x) {
  if (x == null) return null;
  if (typeof x !== 'string' || !/^[\p{L}\p{N}_ ., :/()<>+'#&=;%!?-]{1,320}$/u.test(x) ||
      /[~/@]|\b(?:password|passphrase|secret|credential(?:s)?|bearer|api[ _-]?key|access[ _-]?token|authorization)\b|\b(?:token|cookie|key|session|user(?:name)?)\s*[:=]|\b(?:sk[-_]|gh[pousr]_|github_pat_|AKIA)[A-Za-z0-9_-]+|[A-Za-z0-9_-]{32,}|\d{1,3}(?:\.\d{1,3}){3}\b/i.test(x)) return redact;
  return x;
}
function fields(x, numbers = '', extra = {}) {
  if (!plain(x)) return null;
  return Object.fromEntries([
    ...numbers.split(' ').filter(k => k && own(x, k)).map(k => [k, scalar(x[k])]),
    ...Object.entries(extra).filter(([k]) => own(x, k)).map(([k, f]) => [k, f(x[k])]),
  ]);
}
const arrayOf = f => x => x == null ? null : list(x).map(f);
const vec = x => x == null ? null : Array.isArray(x) && x.length <= 4 ? x.map(scalar) : null;
const numFields = keys => x => fields(x, keys);
const keys = arrayOf(movieKey);
const cells = arrayOf(cell);
const countFields = 'regions entries activeJobs pending bitmaps maps geometries materials proxies textureBytes';
const counts = numFields(countFields);
const gpu = numFields('geometries textures programs calls triangles');
const work = numFields('draws uploads mounts jobsStarted jobsFinished bitmapsClosed');
const timings = numFields('composeMs decodeMs mountMs');
const art = numFields('titles posters placeholders drawnTitles drawnPosters');
const stats = x => fields(x, '', { resident: counts, peak: counts, gpu, work, timings, art, keys });
const pose = x => fields(x, 'yaw pitch', { feet: vec });
const camera = x => fields(x, '', { via: oneOf('instanced modelViewMatrix', 'viewMatrix'), position: vec, facing: vec });
const station = x => fields(x, 'yaw pitch', { name: phase, cell, cells, feet: vec, eye: vec, itemId: movie, key: movieKey, address, stats });
const stationEvent = x => fields(x, 'size calls yaw pitch', { name: phase, repeat: label, camera, eye: vec, feet: vec, cell, key: movieKey, address });
const clockSet = numFields('browseMs streetFromOptInMs streetMs idSearchMs titleSearchMs panelMs interiorPanelMs');
const clocks = x => fields(x, '', { application: clockSet, independent: clockSet });
const dist = numFields('n medianMs p95Ms maxMs over50 over100');
const distributions = { all: dist, walking: dist, transition: dist };
const independentDist = x => fields(x, 'complete protocolTimingRepeat meetsEcoNumbersOnly', { label, ...distributions, drawCalls: dist, triangles: dist });
const mediaApp = x => fields(x, 'startupMs fullscreenEntries fullscreenExits readyState initialIdleCallbacks initialDraws settledMs callbacks draws uploads advancedSeconds presentedFrames sameVideo sameSource worldReturned postReturnDraws', {
  clip: oneOf('original P05 10 s H.264/AAC leader, local HTTP only'),
});
const quietInterval = numFields('wallMs mediaSeconds callbacks decodedFrames worldFrames worldCalls worldUploads');
const stores = numFields('local session db cache cookie workers controllingWorker browserCookies');
const transportFields = 'outside sockets unexpectedPages requestFailed unauthorizedResponses mediaCancellation cacheHits embeddedImageCacheHits';

// Restrict structured failure payloads to measurements and known synthetic identities.
// In particular, do not recurse into a raw response list, exception, or arbitrary object key.
const failureField = new Set(`count size schema keys windowKeys expectedKeys actualKeys feet eye cell cells key address itemId farCell midId farId homeId
  name repeat phase step operation pose camera position facing via yaw pitch calls frames draws triangles uploads drawnTitles drawnPosters
  startFeet turnFeet endFeet turnDx endDx speed frameCapMs degreesPerCssPixel degrees x z expectedCell distanceSquared visibility fullscreen
  cap resident peak gpu work timings art stats expected observed from to fromX toX turnDegrees support file kind
  wallMs mediaSeconds callbacks decodedFrames worldFrames worldCalls worldUploads independent application targetMs
  png decoded browserClosed privateHomeRemoved listenerClosed panelId titleChars overviewChars entries mounts
  parcels surfaces edges nodes block lot id at bounds origin facing family collection rules building palette
  front blocked distanceCm halfVerticalDegrees halfHorizontalDegrees ${countFields}
  geometries textures programs draws uploads jobsStarted jobsFinished bitmapsClosed composeMs decodeMs mountMs titles posters placeholders ${transportFields}`.trim().split(/\s+/));
const failureText = oneOf(...routePhases, ...labels, ...stages, 'initial', 'visible', 'hidden', 'mount', 'draw', 'capture', 'stepWalk',
  'lookWalk', 'step-checks', 'return-checks', 'station-checks', 'fixed-inputs', 'verify-plan', 'instanced modelViewMatrix', 'viewMatrix',
  '66', '>0', '>=50', 'visible and non-fullscreen', 'real P02 print', 'picture-houses-1', 'print-ink-2', 'imports', 'lazy',
  'no queued or live decode', '-1,-1 to 0,-1 at 65 or 66', '0,-1 to -1,-1 at 79 or 80',
  'clear, front-facing center and full panel within 52-degree vertical view');
function witness(x, depth = 0) {
  if (depth > 18) return redact;
  if (typeof x === 'string') return [movieKey, movie, address, cell, design, builtFile, digest, failureText].map(f => f(x)).find(s => s !== redact) ?? redact;
  if (Array.isArray(x)) return x.map(v => witness(v, depth + 1));
  if (plain(x)) return Object.fromEntries(Object.entries(x).filter(([k]) => failureField.has(k) || cell(k) !== redact)
    .map(([k, v]) => [k, witness(v, depth + 1)]));
  return scalar(x);
}
const failureMessage = oneOf('Eligible parcel count exceeds the detail cap', 'Return resources did not stay settled',
  'Return did not match warmed home pose, keys or actual resources', 'RAF did not submit a real draw',
  'Circuit did not remount exactly on the five cell changes', 'The route requires a visible, non-fullscreen tab');
function adverse(x) {
  return fields(x, 'unsubmittedMs', {
    message: v => typeof v === 'string' && /^(?:Residency limit or peak accounting|Renderer lost a peak): (?:regions|entries|activeJobs|pending|bitmaps|maps|geometries|materials|proxies|textureBytes)$/.test(v) ? v : failureMessage(v),
    checkpoint: v => fields(v, 'step', { phase, operation: failureText, pose, cell, windowKeys: keys }), expected: witness, observed: witness, stats,
  });
}
function checkName(x) {
  if (typeof x === 'string' && /^(?:browser HTTP response sizes, range bounds and no cache\/service worker|(?:warmup|repeat-[1-5]): warmed return matches real owner identities\/counts and GPU counters|catalogue \/ parcel reconciliation movie-\d{5})$/.test(x)) return x;
  return description(x);
}
function checks(raw) {
  const passed = [], failed = [];
  for (const c of list(raw)) {
    const name = checkName(c?.name);
    if (c?.pass === true) passed.push(name);
    else failed.push({ name, ...(own(c, 'actual') ? { actual: witness(c.actual) } : {}) });
  }
  return { passCount: passed.length, failCount: failed.length, passed, failed };
}
const serverStatus = x => Number.isInteger(x) && x >= 100 && x <= 599 ? String(x) : 'unknown';
function transport(trial) {
  const raw = trial.transport;
  if (!plain(raw)) return null;
  const requests = list(trial.requests), responses = list(raw.responses);
  const statuses = {};
  for (const req of requests) {
    const code = serverStatus(req?.status);
    statuses[code] = (statuses[code] ?? 0) + 1;
  }
  return { ...fields(raw, transportFields), requests: requests.length, responses: responses.length, statuses,
    credentialedRequests: requests.filter(r => r?.credentialed === true).length,
    unfinishedRequests: requests.filter(r => r?.finished === false).length,
    noStoreResponses: responses.filter(r => r?.noStore === true).length,
    workerResponses: responses.filter(r => r?.serviceWorker === true).length };
}
const glFields = { version: description, vendor: description, renderer: description };
const rowCounts = numFields('search titleSearch panel interiorPanel back street route presentation');
function independent(x, includeEvents) {
  return fields(x, `glRequests glContexts glLosses offscreenAttempts calls triangles uploads frames maxRows rows dpr focused visible fullscreen reduced
    bitmapsStarted bitmapsDone bitmapsFailed bitmapsClosed bitmapsOpen bitmapsPeak jobsPeak inFlightBitmaps errors rejections cspViolations`.replace(/\s+/g, ' '), {
    gl: v => fields(v, 'webgl2 attached', { ...glFields, drawingBuffer: vec, canvas: vec, cssSize: vec }), viewport: vec,
    actions: rowCounts, marks: numFields('browse search titleSearch panel interiorPanel streetClickAt street'),
    visibility: arrayOf(numFields('visible focused')), ...(includeEvents ? { stationEvents: arrayOf(stationEvent) } : {}),
  });
}
const nativeColumns = 'at fullscreen sameVideo time decodedFrames rvfc file paused readyState dimensions calls frames uploads focused visible'.split(' ');
function media(trial, app, sample) {
  if (!sample?.presentation && !app?.presentation && !own(trial, 'independentMedia')) return null;
  return { application: mediaApp(app?.presentation), independentQuietInterval: quietInterval(trial.independentMedia),
    sampleColumns: nativeColumns, samples: list(sample?.presentation?.samples).map(v => nativeColumns.map(k =>
      k === 'file' ? builtFile(v?.[k]) : k === 'dimensions' ? vec(v?.[k]) : scalar(v?.[k]))) };
}
const frameColumns = 'frame phase step ms cell kind reason calls triangles'.split(' ');
const frameFields = { phase, cell, kind: oneOf('walking', 'transition'), reason: oneOf('cell', 'transfer', 'control') };
function circuit(x) {
  return { ...fields(x, 'complete timingEligible returnMatched', { label, ...distributions, peak: counts, start: stats,
    stations: arrayOf(station), confirmedReturn: stats, failure: adverse,
    mounts: arrayOf(v => fields(v, 'step ms', { phase, cell, stats })),
    motion: v => fields(v, 'eastFrames westFrames eastCm westCm turnDegrees', { atTurn: vec, end: vec,
      crossings: arrayOf(c => fields(c, 'step fromX toX', { from: cell, to: cell })) }),
    input: v => fields(v, 'eastFrames westFrames simulationMs turnDxCss', { input: numFields('forward strafe turn') }),
  }), frameCount: list(x?.raw).length };
}
const heap = arrayOf(x => fields(x, 'usedBytes totalBytes', { phase: oneOf('first register', 'first street', 'after reel', ...labels) }));
const cdpHeap = numFields('JSHeapUsedSize JSHeapTotalSize');
const extent = x => fields(x, 'parcels occupiedCells', { farCell: cell, homeId: movie, midId: movie, farId: movie });
function cold(trial, id) {
  const cp = trial.checkpoints ?? {};
  const last = [...checkpointNames].reverse().find(name => plain(cp[name]));
  const app = cp[last]?.app, native = cp[last]?.independent;
  // Route receipts are cumulative. Select the most populated checkpoint, and the
  // latest one on ties. Only keep each raw frame and route receipt once.
  const withRoute = [...checkpointNames].reverse().reduce((best, name) =>
    list(cp[name]?.app?.circuits).length > list(cp[best]?.app?.circuits).length ? name : best, last);
  const rawCircuits = list(cp[withRoute]?.app?.circuits);
  const frames = rawCircuits.map(x => ({ coldIndex: trial.coldIndex, ...fields(x, 'complete timingEligible', { label }),
    rows: list(x?.raw).map(row => frameColumns.map(k => (frameFields[k] ?? scalar)(row?.[k]))) }));
  const checksOut = checks(trial.checks);
  const checkActual = name => list(trial.checks).find(c => c?.name === name)?.actual;
  const panel = checkActual('clicked real result and painted its populated detail');
  const rowStages = ['directory', 'search', 'details', 'titleSearch', 'beforeStreet', 'interior'];
  const images = Object.fromEntries(['home', 'far'].filter(name => own(trial.images, name)).map(name => [name,
    fields(trial.images[name], 'bytes', { size: vec, sha256: digest, file: f => f === `${id}/${trial.size}-${name}.jpg` ? `${trial.size}-${name}.jpg` : redact })]));
  const snapshotNames = [...new Set([cp.interior ? 'interior' : 'beforeStreet', 'street', 'ran', last])].filter(name => plain(cp[name]));
  return { frames, evidence: {
    coldIndex: trial.coldIndex, result: trial.result, contextClosed: scalar(trial.contextClosed), stores: stores(trial.stores), checks: checksOut,
    failure: fields(trial.failure, '', { step: oneOf(...checkpointNames, 'context', 'navigation', 'back', 'title search', 'clear search', 'interior film', 'opt-in', 'home capture', 'run route', 'presentation click'),
      kind: oneOf('timeout', 'ENOENT', 'EACCES', 'EEXIST', 'failed') }),
    clocks: clocks(trial.clocks), application: fields(app, 'size maxRows dpr foregroundInterruptions planMs rendererImportMs firstMountMs', {
      schema: oneOf('p04-long-street-1'), stage, sourceSha256: digest, profile: oneOf('Eco candidate / 3 x 3 cells'), viewport: vec, lastPanelId: movie,
      extent, home: stats, device: v => fields(v, '', glFields), heap, failureCheckpoint: adverse,
      queryMeasurements: arrayOf(v => fields(v, 'chars rows ms', { query: oneOf('all', 'title-or-id'), keyClass: oneOf('none', 'title', 'id') })),
    }), applicationErrorCount: Array.isArray(app?.errors) ? app.errors.length : null,
    directory: { panel: fields(panel, 'titleChars overviewChars', { panelId: movie }),
      interiorPanelId: movie(cp.interior?.app?.lastPanelId),
      rowsByCheckpoint: Object.fromEntries(rowStages.filter(k => cp[k]?.independent).map(k => [k, scalar(cp[k].independent.rows)])) },
    cdpHeapByCheckpoint: Object.fromEntries(checkpointNames.filter(k => cp[k]?.cdp).map(k => [k, cdpHeap(cp[k].cdp)])),
    independentByCheckpoint: Object.fromEntries(snapshotNames.map(k => [k, independent(cp[k].independent, k === last)])),
    graphics: fields(trial.graphics, 'dimensions webgl2 usingSoftware foreground candidate metadataMatches', { mode: oneOf('headed', 'headless'), verdict: quality }),
    transport: transport(trial), images,
    decodedPrintCrosscheck: fields(checkActual('verified per-item fetched PNGs and real bitmap accounting'), 'png decoded'),
    routeDrawCrosscheck: fields(checkActual('independent GL work covers reported draws and triangles'), 'calls triangles frames'),
    route: trial.coldIndex === 3 || frames.length ? { checkpoint: withRoute ?? null,
      independentDistributions: list(trial.distributions).map(independentDist), circuits: rawCircuits.map(circuit) } : null,
    media: media(trial, app, native),
  } };
}

const modelCounts = numFields('parcels surfaces edges nodes');
const modelWindow = x => fields(x, 'queryMs', { cell, feet: vec, keys, counts: modelCounts });
const panelFraming = numFields('front blocked distanceCm halfVerticalDegrees halfHorizontalDegrees');
const modelStation = x => fields(x, 'block intersectsTargetCell yaw pitch support collisionProxies', {
  itemId: movie, key: movieKey, address, cell, feet: vec, artId: design,
  panels: v => fields(v, '', { title: panelFraming, poster: panelFraming }),
});
const sampleProcess = x => fields(x, 'processMaxRssKiB', { memoryBytes: numFields('rss heapTotal heapUsed external arrayBuffers') });
const genres = numFields('Crime Horror Romance Action');
const catalogue = x => fields(x, 'rows exactIds fullKeysChecked metadataUtf8Bytes longTitles nonAsciiTitles distinctOverviews shortestOverview', {
  metadataEncoding: oneOf('UTF-8 JSON row array (no maps, binary art or object overhead)'),
  prefixDigests: v => fields(v, '', Object.fromEntries(sizes.map(n => [n, digest]))),
  directoryCases: arrayOf(v => fields(v, 'offset results', { title: oneOf('', '  ÉTOILES  ', 'KŌWHAI', 'Reels Not Found') })),
  genres: v => plain(v) ? { ...genres(v), ...(own(v, 'Science Fiction') ? { 'Science Fiction': scalar(v['Science Fiction']) } : {}) } : null,
  families: numFields('art-deco futuristic gothic storybook-cottage industrial'),
  collections: arrayOf(oneOf('Arcade Reels', 'Breakwater Films', 'Clocktower Pictures', 'Dawn Matinees', 'Evening Screenings')),
  art: numFields('missing sources uniqueTags'),
});
function modelCase(x) {
  return fields(x, 'size pass', {
    stage: oneOf('catalogue', 'buildIndex', 'indexOracle', 'route', 'complete'),
    clocksMs: numFields('makeCatalogue directoryOracle buildIndex indexOracle totalWall processUserCpu processSystemCpu'),
    process: v => fields(v, '', { before: sampleProcess, catalogue: sampleProcess, index: sampleProcess, after: sampleProcess }),
    result: v => fields(v, '', {
      catalogue, plan: numFields('parcels blocks occupied nodes edges surfaces'),
      farthestOccupied: z => fields(z, 'x z distanceSquared', { key: cell }),
      windows: z => plain(z) ? Object.fromEntries(Object.entries(z).filter(([k]) => /^(?:home|mid|far|[xz]=-?\d{1,5}(?:[+-]1)?)$/.test(k))
        .map(([k, v]) => [k, modelWindow(v)])) : null,
      stations: z => fields(z, '', { home: modelStation, mid: modelStation, far: modelStation }),
    }),
    route: v => fields(v, 'frames stepMs speedCmPerSecond turnDegrees minimumEntries maximumEntries stepWalkWallMs scenesWallMs elapsedWallMs processCpuMs', {
      startFeet: vec, turnFeet: vec, endFeet: vec, cells, details: arrayOf(z => fields(z, 'proxies', { cell, keys })),
    }),
    failures: arrayOf(v => fields(v, '', { test: name => typeof name === 'string' && /^(?:catalogue|buildIndex|indexOracle|route):/.test(name) ? redact : checkName(name),
      expected: witness, observed: witness })),
  });
}
const buildRecord = x => fields(x, 'bytes three declaredThree', { file: builtFile, sha256: digest, imports: arrayOf(builtFile), lazy: arrayOf(builtFile),
  design, originalSha256: digest, dimensions: vec, originalDimensions: vec });
const version = rule(/^v?\d+(?:\.\d+){1,3}$/);
const platform = oneOf('linux', 'darwin', 'win32');
const arch = oneOf('x64', 'arm64', 'ia32', 'arm');
function prepare(browser, model, provenance) {
  const gotSizes = list(browser?.sizes);
  if (browser?.schema !== 'p04-browser-1' || !['PASS', 'FAIL'].includes(browser.state) || browser.fullScope !== true ||
      gotSizes.length !== sizes.length || !sizes.every(n => gotSizes.includes(n))) throw new Error('expected a terminal full-scope p04-browser-1 receipt');
  const cases = list(browser.cases);
  if (cases.length !== sizes.length * 3 || !sizes.every(size => [1, 2, 3].every(index => cases.filter(c => c?.size === size &&
    c.coldIndex === index && ['PASS', 'FAIL'].includes(c.result)).length === 1))) throw new Error('expected all 12 finalized cold cases');
  if (model?.schema !== 1 || typeof model.pass !== 'boolean' || !sizes.every(size => model.sizes?.[size]?.size === size &&
      typeof model.sizes[size].pass === 'boolean')) throw new Error('expected a complete P04 model receipt for all four sizes');

  const id = typeof browser.archive === 'string' && browser.archive.endsWith('/browser.json') ? archiveId(browser.archive.slice(0, -13)) : null;
  const frames = {};
  const overview = {
    schema: 'p04-evidence-overview-1', provenance: { ...provenance, archiveId: id }, sizes,
    browser: { state: browser.state, fullScope: browser.fullScope, schema: browser.schema,
      checks: checks(browser.checks),
      conditions: fields(browser.conditions, '', { node: version,
        cold: oneOf('three nonpersistent contexts per size; context routing, CDP disabled cache and HTTP no-store'),
        measurement: oneOf('application clocks and independent browser observations; no forced GC; GL counters are calls, not VRAM'),
        screenshots: oneOf('home and far per size; far pauses warmup only, never timing-eligible repeats'),
        browser: oneOf('explicit headed candidate', 'private headless SwiftShader'),
      }),
      environment: fields(browser.environment, 'hostRamMiB headed privateHome', { version, platform, arch, release: description }),
      hardware: fields(browser.hardware, 'candidateForReview ecoClockTargetsMet', {
        eco: quality, balanced: quality, reviewer: oneOf('separate dedicated review required'),
        metadata: v => fields(v, 'ramGiB foregroundConfirmed', { gpuKind: oneOf('integrated'), device: description, cpu: description,
          os: description, gpu: description, driver: description, rendererEvidence: description, powerMode: description, thermals: description }),
      }),
      closeout: fields(browser.closeout, '', { browser: numFields('browserClosed privateHomeRemoved'), server: numFields('listenerClosed') }),
      build: fields(browser.build, '', { source: x => fields(x, '', { sha256: digest, receiptSha256: digest, currentSha256: digest }),
        inventorySha256: digest, files: arrayOf(buildRecord) }),
    },
    model: { schema: model.schema, pass: model.pass, measuredAt: isoDate(model.measuredAt), limits: counts(model.limits),
      scope: 'Node-only. Process memory samples and cumulative maximum RSS are not browser, rendering, or GPU memory evidence. No forced GC.',
      source: fields(model.source, '', { revision, files: v => fields(v, '', Object.fromEntries(scopeFiles.map(f => [f, digest]))) }),
      environment: fields(model.environment, 'availableParallelism hostMemoryBytes', { node: version, platform, arch }),
    },
    cases: {},
  };
  for (const size of sizes) {
    const collected = [1, 2, 3].map(i => cold(cases.find(c => c.size === size && c.coldIndex === i), id));
    const file = `frames-${size}.json`;
    const circuits = collected.flatMap(c => c.frames);
    const ledger = { schema: 'p04-evidence-frames-1', size, browserSha256: provenance.browserSha256,
      intervalUnit: 'ms between actual draw submissions', columns: frameColumns, circuits };
    const bytes = `${JSON.stringify(ledger)}\n`;
    frames[file] = bytes;
    overview.cases[size] = { ledger: { file, sha256: sha256(bytes), rows: circuits.reduce((n, c) => n + c.rows.length, 0) },
      cold: collected.map(c => c.evidence), model: modelCase(model.sizes[size]) };
  }
  return { frames, overview };
}

// Keep small tuples and measurement objects on one line. Keep the hierarchy
// indented so the overview is useful in a plain text review as well as a parser.
function reviewJson(value, depth = 0) {
  const tight = JSON.stringify(value);
  if (tight.length <= 260 || value === null || typeof value !== 'object') return tight;
  const indent = '  '.repeat(depth + 1), end = `\n${'  '.repeat(depth)}`;
  return Array.isArray(value)
    ? `[\n${indent}${value.map(v => reviewJson(v, depth + 1)).join(`,\n${indent}`)}${end}]`
    : `{\n${indent}${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${reviewJson(v, depth + 1)}`).join(`,\n${indent}`)}${end}}`;
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') { console.log(usage); return; }
  const [browserPath, modelPath, out, opt, rev] = args;
  if (![3, 5].includes(args.length) || [browserPath, modelPath, out].some(x => !x || x.startsWith('--')) ||
      (args.length === 5 && (opt !== '--browser-revision' || revision(rev) !== rev))) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  const [browserBytes, modelBytes, reducerBytes] = await Promise.all([readFile(browserPath), readFile(modelPath), readFile(new URL(import.meta.url))]);
  let browser, model;
  try { browser = JSON.parse(browserBytes); model = JSON.parse(modelBytes); }
  catch { throw new Error('an input receipt is not valid JSON'); }
  const provenance = { browserSha256: sha256(browserBytes), modelSha256: sha256(modelBytes), reducerSha256: sha256(reducerBytes),
    browserRevision: rev ?? null, browserRevisionBasis: rev ? 'operator supplied, not inferred from the model receipt' : 'not present in browser receipt',
    reducerNode: process.version };
  const { frames, overview } = prepare(browser, model, provenance);
  await mkdir(out, { recursive: true, mode: 0o700 });
  if ((await readdir(out)).length > 0) throw new Error('output directory must be empty');
  for (const [file, data] of Object.entries(frames)) await writeFile(join(out, file), data, { flag: 'wx', mode: 0o600 });
  // The overview is the completion marker. It contains the digest of every ledger.
  await writeFile(join(out, 'overview.json'), `${reviewJson(overview)}\n`, { flag: 'wx', mode: 0o600 });
  console.log(`P04 bundle written: browser ${overview.browser.state}, model ${overview.model.pass ? 'PASS' : 'FAIL'}, 12 cold cases, 4 frame ledgers.`);
}

await main(process.argv.slice(2)).catch(error => {
  // Filesystem errors can contain private paths, and JSON parse errors can contain input text.
  const safe = new Set(['expected a terminal full-scope p04-browser-1 receipt', 'expected all 12 finalized cold cases',
    'expected a complete P04 model receipt for all four sizes', 'output directory must be empty', 'an input receipt is not valid JSON']);
  console.error(`P04 package: ${safe.has(error.message) ? error.message : 'could not read the inputs or write the bundle'}.`);
  process.exitCode = 1;
});
