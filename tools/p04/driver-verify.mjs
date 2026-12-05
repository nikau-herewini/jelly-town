// Independent checks of the built-entry observations. App boolean flags alone are not evidence.
export const sizes = [100, 1000, 5000, 20000];
const labels = ['warmup', 'repeat-1', 'repeat-2', 'repeat-3', 'repeat-4', 'repeat-5'];
const limits = { regions: 9, entries: 20, activeJobs: 2, pending: 20, bitmaps: 2, maps: 40,
  geometries: 32, materials: 96, proxies: 2000, textureBytes: 96 * 1024 * 1024 };
const exact = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 0.0001;
const positive = n => Number.isFinite(n) && n > 0;
const ordinal = id => /^movie-\d{5}$/.test(id ?? '') ? Number(id.slice(6)) : 0;
const film = ({ size }, id) => ordinal(id) > 0 && ordinal(id) <= size;
const stringKey = id => JSON.stringify(['p04-studio', id]);
const feetCell = feet => feet?.length === 3 ? [Math.floor(feet[0] / 4096), Math.floor(feet[2] / 4096)].join(',') : null;
const inventoryKeys = (c, keys) => Array.isArray(keys) && new Set(keys).size === keys.length && keys.every(key => {
  const match = /^\["p04-studio","(movie-\d{5})"\]$/.exec(key);
  return !!match && film(c, match[1]);
});
const setEqual = (a, b) => Array.isArray(a) && Array.isArray(b) && exact([...a].sort(), [...b].sort());

export function verifyReceipt(check, app, size, sourceSha, stage) {
  check('built application receipt identity and stage', app?.schema === 'p04-long-street-1' && app?.size === size &&
    app?.sourceSha256 === sourceSha && app?.stage === stage);
  check('no application errors', Array.isArray(app?.errors) && app.errors.length === 0, app?.errors);
  check('reported viewport and motion profile', exact(app?.viewport, [1280, 720]) && app?.dpr === 1);
}

export function verifyStats(check, c, name, stats) {
  const resident = stats?.resident, peak = stats?.peak;
  check(`${name}: residency, peaks and cap`, Object.entries(limits).every(([key, max]) => Number.isSafeInteger(resident?.[key]) &&
    Number.isSafeInteger(peak?.[key]) && resident[key] >= 0 && resident[key] <= peak[key] && peak[key] <= max), { resident, peak });
  check(`${name}: bounded keyed scene`, resident?.regions === 9 && positive(resident?.entries) && positive(resident?.proxies) &&
    inventoryKeys(c, stats?.keys) && stats.keys.length === resident.entries);
  check(`${name}: real art, uploads and renderer draw`, positive(stats?.art?.titles) && positive(stats?.art?.posters) &&
    stats.art.titles === resident?.entries && stats.art.posters + stats.art.placeholders === resident?.entries &&
    positive(stats?.gpu?.calls) && positive(stats.gpu.triangles) && positive(stats.gpu.textures) && positive(stats.gpu.geometries) &&
    positive(stats.gpu.programs) && positive(stats?.work?.uploads));
  check(`${name}: settled decode accounting`, resident?.activeJobs === 0 && resident?.pending === 0 && resident?.bitmaps === 0 &&
    positive(stats?.work?.jobsFinished) && stats.work.jobsStarted === stats.work.jobsFinished && stats.work.bitmapsClosed === stats.work.jobsFinished);
  check(`${name}: composition and transfer clocks`, ['composeMs', 'decodeMs', 'mountMs'].every(key => positive(stats?.timings?.[key])));
}

export function verifyEye(check, name, station) {
  const camera = station?.camera, position = camera?.position, facing = camera?.facing;
  const radians = station?.yaw * Math.PI / 180;
  const pitch = station?.pitch * Math.PI / 180;
  check(`${name}: eye height and GL camera`, station?.eye?.length === 3 && station?.feet?.length === 3 &&
    near(station.eye[1] - station.feet[1], 165) && near(station.eye[0], station.feet[0]) && near(station.eye[2], station.feet[2]) &&
    // Three uses coordinates local to the mount eye; do not infer world coordinates from the view matrix.
    position?.length === 3 && position.every(value => near(value, 0)) && facing?.length === 3 &&
    near(facing[0], Math.sin(radians) * Math.cos(pitch)) && near(facing[1], Math.sin(pitch)) &&
    near(facing[2], -Math.cos(radians) * Math.cos(pitch)), station);
}

export function distribution(raw) {
  const times = raw.map(sample => sample.ms).sort((a, b) => a - b);
  const n = times.length;
  return { n, medianMs: times[Math.ceil(n / 2) - 1] ?? 0, p95Ms: times[Math.ceil(0.95 * n) - 1] ?? 0,
    maxMs: times[n - 1] ?? 0, over50: times.filter(ms => ms > 50).length, over100: times.filter(ms => ms > 100).length };
}
const distMatches = (reported, recalculated) => Object.keys(recalculated).every(key => near(reported?.[key], recalculated[key]));
const sameResident = (a, b) => a && b && setEqual(a.keys, b.keys) && Object.keys(limits).every(key => a.resident?.[key] === b.resident?.[key]) &&
  ['geometries', 'programs', 'textures'].every(key => a.gpu?.[key] === b.gpu?.[key]);

export function verifyRoute(check, trial, street, sample) {
  const { app, independent } = sample;
  const circuits = app?.circuits ?? [];
  check('one warm-up plus five separately reported circuits', exact(circuits.map(x => x.label), labels));
  const domEvents = independent.stationEvents ?? [];
  const warm = circuits[0]?.confirmedReturn;
  let previous = street.app?.home;
  const summed = { calls: 0, triangles: 0, frames: 0 };
  trial.distributions = [];
  for (const circuit of circuits) {
    const { label, stations, raw, motion, confirmedReturn } = circuit;
    const complete = circuit.complete === true;
    const timed = /^repeat-[1-3]$/.test(label);
    const tag = suffix => `${label}: ${suffix}`;
    const all = distribution(raw), walking = distribution(raw.filter(frame => frame.kind === 'walking'));
    const transition = distribution(raw.filter(frame => frame.kind === 'transition'));
    trial.distributions.push({ label, complete, protocolTimingRepeat: timed, all, walking, transition,
      meetsEcoNumbersOnly: complete && all.medianMs <= 34 && all.p95Ms <= 50,
      drawCalls: distribution(raw.map(row => ({ ms: row.calls }))), triangles: distribution(raw.map(row => ({ ms: row.triangles }))) });
    check(tag('complete timing flags and draw submission intervals'), complete && circuit.timingEligible === timed && raw.length >= 104 &&
      raw.every((row, i) => row.frame === i + 1 && positive(row.ms) && Number.isSafeInteger(row.calls) && row.calls > 0 &&
        Number.isSafeInteger(row.triangles) && row.triangles > 0 && ['walking', 'transition'].includes(row.kind)));
    check(tag('independently recomputed nearest-rank distributions'), distMatches(circuit.all, all) &&
      distMatches(circuit.walking, walking) && distMatches(circuit.transition, transition) &&
      walking.n > 0 && transition.n >= 2 && walking.n + transition.n === all.n);
    const east = raw.filter(x => x.phase === 'east'), west = raw.filter(x => x.phase === 'west');
    check(tag('fixed 72 east and 24 west steps, 50 ms simulated and 180-degree turn'), east.length === 72 &&
      west.length === 24 && east.every((row, i) => row.step === i + 1) && west.every((row, i) => row.step === i + 1) &&
      raw.filter(x => x.phase === 'turn').length === 1 && motion?.eastFrames === 72 && motion.westFrames === 24 &&
      circuit.input?.simulationMs === 50 && near(motion.eastCm, 864) && near(motion.westCm, 288) && motion.turnDegrees === 180 &&
      near(motion.atTurn?.[0], 84) && near(motion.end?.[0], -204));
    const [out, back] = motion?.crossings ?? [];
    check(tag('signed cell edge crossing and return'), motion?.crossings?.length === 2 && out.from === '-1,-1' &&
      out.to === '0,-1' && [65, 66].includes(out.step) && out.fromX < 0 && out.toX >= 0 && back.from === '0,-1' &&
      back.to === '-1,-1' && [79, 80].includes(back.step) && back.fromX >= 0 && back.toX < 0 &&
      east[out.step - 1]?.reason === 'cell' && west[back.step - 73]?.reason === 'cell');
    check(tag('mid, far and settled return stations'), exact(stations.map(x => x.name), ['mid', 'far', 'return']));
    for (const station of stations) {
      const { name, feet, cell, cells, itemId, key, address, stats } = station;
      const extent = app?.extent;
      const id = extent?.[`${name === 'return' ? 'home' : name}Id`];
      const [x, z] = String(cell).split(',').map(Number);
      const expectedCells = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => `${x + dx},${z + dz}`));
      check(tag(`${name}: index, rendered identity and signed extent`), film(trial, itemId) && itemId === id && key === stringKey(itemId) &&
        !!address && address !== '[redacted]' && stats?.keys?.includes(key) && feetCell(feet) === cell && setEqual(cells, expectedCells) &&
        (name !== 'far' || cell === extent?.farCell));
      check(tag(`${name}: actual drawable titles and posters`), name === 'return' ||
        (positive(stats?.art?.drawnTitles) && positive(stats?.art?.drawnPosters) && stats.art.drawnTitles <= stats.art.titles && stats.art.drawnPosters <= stats.art.posters));
      const event = domEvents.find(x => x.name === name && x.repeat === label);
      check(tag(`${name}: station event followed a real draw`), !!event && event.size === trial.size && event.key === key &&
        exact(event.feet, feet) && positive(event.calls));
      verifyEye(check, tag(name), event);
      verifyStats(check, trial, tag(name), stats);
    }
    const returned = stations.find(x => x.name === 'return');
    const initial = domEvents.find(x => x.name === 'home' && x.repeat === 'initial');
    check(tag('warmed return matches real owner identities/counts and GPU counters'), circuit.returnMatched === true &&
      returned?.cell === initial?.cell && exact(returned?.feet, initial?.feet) && sameResident(warm, confirmedReturn) &&
      sameResident(returned?.stats, confirmedReturn));
    check(tag('five replacements, honest peaks and no resource growth on return'), confirmedReturn?.work?.mounts - previous?.work?.mounts === 5 &&
      Object.keys(limits).every(key => confirmedReturn?.peak?.[key] >= previous?.peak?.[key] &&
        stations.every(station => confirmedReturn?.peak?.[key] >= station.stats?.peak?.[key])));
    previous = confirmedReturn;
    for (const row of raw) {
      summed.calls += row.calls;
      summed.triangles += row.triangles;
      summed.frames++;
    }
  }
  const start = street.independent;
  check('independent GL work covers reported draws and triangles', summed.frames > 0 && independent.calls - start.calls >= summed.calls &&
    independent.triangles - start.triangles >= summed.triangles && independent.frames - start.frames >= summed.frames, summed);
}

export function verifyMedia(check, trial, ran, finished, mediaFile) {
  const { app, independent } = finished;
  const media = app?.presentation;
  const samples = independent.presentation.samples;
  const active = samples.filter(x => x.fullscreen);
  // A real interval may include a video frame callback while optional world RAF stays at zero.
  const usable = x => x.fullscreen && x.sameVideo && x.file === mediaFile && x.paused === false && x.readyState >= 2 &&
    x.dimensions?.every(positive) && x.focused && x.visible;
  let quiet = null;
  outer: for (let i = 0; i < active.length; i++) {
    const a = active[i];
    if (!usable(a)) continue;
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];
      if (!usable(b) || ['calls', 'frames', 'uploads'].some(key => a[key] !== b[key])) break;
      if (b.at - a.at >= 1000 && b.time - a.time >= 2 && b.rvfc > a.rvfc && b.decodedFrames > a.decodedFrames) {
        quiet = { wallMs: b.at - a.at, mediaSeconds: b.time - a.time, callbacks: b.rvfc - a.rvfc, decodedFrames: b.decodedFrames - a.decodedFrames,
          worldFrames: b.frames - a.frames, worldCalls: b.calls - a.calls, worldUploads: b.uploads - a.uploads };
        break outer;
      }
    }
  }
  trial.independentMedia = quiet;
  check('native fullscreen, decoded frames and quiet world on the same local reel', !!quiet, quiet);
  check('presentation app clocks and counts agree with native observation', positive(media?.startupMs) &&
    media.fullscreenEntries === 1 && media.fullscreenExits === 1 && media.initialIdleCallbacks >= 2 && media.initialDraws >= 2 &&
    media.settledMs >= 1000 && media.callbacks === 0 && media.draws === 0 && media.uploads === 0 && media.advancedSeconds >= 2 &&
    positive(media.presentedFrames) && media.sameSource === true && media.sameVideo === true, media);
  check('native exit and optional WebGL recovery', !independent.fullscreen && media?.worldReturned === true && media.postReturnDraws >= 2 &&
    samples.some(x => !x.fullscreen && x.at > (active.at(-1)?.at ?? Infinity)) && independent.calls > (active.at(-1)?.calls ?? Infinity) &&
    independent.calls > ran.independent.calls && independent.actions.presentation === 1);
}

export function verifyTransport(check, trial, transport, requests, assets, last) {
  const index = name => assets.get(name)?.record;
  check('origin-only static transport and empty browser cache', ['outside', 'sockets', 'unexpectedPages', 'requestFailed', 'unauthorizedResponses', 'cacheHits']
    .every(key => transport[key] === 0) && requests.length > 0 && requests.every(r => !r.credentialed && r.finished &&
      r.method === 'GET' && ([200, 206].includes(r.status) && index(r.file) || r.file === 'favicon.ico' && r.status === 204)), transport);
  check('browser HTTP response sizes, range bounds and no cache/service worker', transport.responses.length > 0 &&
    transport.responses.every(r => r.noStore && !r.serviceWorker && requests.some(s => r.file === s.file && r.status === s.status && r.bytes === s.bytes)) &&
    requests.every(r => r.status === 200 ? r.bytes === index(r.file)?.bytes : r.status !== 206 ||
      r.range?.[0] >= 0 && r.range[1] < index(r.file)?.bytes && r.bytes === r.range[1] - r.range[0] + 1));
  check('resource timing entries belong to built bytes and no worker', last?.resources?.length > 0 && last.resources.every(resource =>
    !resource.worker && (resource.file === 'favicon.ico' && resource.decodedBytes === 0 ||
      resource.file && !!index(resource.file) && resource.decodedBytes <= index(resource.file).bytes)));
  const png = requests.filter(r => index(r.file)?.design);
  const bitmaps = last?.independent;
  check('verified per-item fetched PNGs and real bitmap accounting', png.length > 0 && png.length === bitmaps?.bitmapsDone &&
    png.every(r => film(trial, r.itemId) && r.status === 200 && r.bytes === index(r.file).bytes) &&
    bitmaps.bitmapsDone === bitmaps.bitmapsClosed && bitmaps.bitmapsOpen === 0 && bitmaps.inFlightBitmaps === 0 &&
    bitmaps.bitmapsFailed === 0 && bitmaps.jobsPeak <= 2 && bitmaps.bitmapsPeak <= 2, { png: png.length, decoded: bitmaps?.bitmapsDone });
}
