// Build an offline review notebook from a clean P03 capture, not a new rendering.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Parcel, Point, Rect, StreetPlan } from '../../src/generation/streets/types.ts';
import { districtInk, trace } from '../../apps/workshop/street-map.ts';

const templateUrl = new URL('./survey.html', import.meta.url);
const root = fileURLToPath(new URL('../../', import.meta.url));
const fixtures = ['short', 'blocks', 'restricted'] as const;
type Fixture = typeof fixtures[number];
const labels: Record<Fixture, string> = { short: 'Short street', blocks: 'Multi-block street', restricted: 'Restricted catalogue' };
const views = [
  ['short-arrival', 'short', 'arrival', 'Arrival', 'Looking down the first populated block from the arrival pavement.', 'initial-short'],
  ['short-frontage', 'short', 'frontage', 'Selected frontage', 'Looking across the road at a cinema entrance.', 'short-click-frontage'],
  ['blocks-crossing', 'blocks', 'crossing', 'Marked crossing', 'Looking across both pavements and the marked road crossing.', 'blocks-crossing-1'],
  ['blocks-connector', 'blocks', 'connector', 'Terrace bend', 'Looking along the graded connector between neighbouring blocks.', 'blocks-connector-1'],
  ['blocks-far', 'blocks', 'far', 'Far end', 'Looking towards a cinema at the distant end of the plan.', 'blocks-far-1'],
] as const;
const edits = [
  ['capacity-add', 'Spare capacity: add a Crime film'], ['capacity-remove', 'Spare capacity: remove it again'],
  ['full-block', 'Full block: add a ninth Crime film'], ['new-group', 'Add a previously absent genre'],
  ['changed-genre', "Change one film's primary genre"], ['display-status', 'Change display and status only'],
] as const;
const surfaces = ['road', 'pavement', 'crossing', 'apron'] as const;
const hashes = /^[a-f0-9]{64}$/;
const revisions = /^[a-f0-9]{40}$/;
const sha = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');
const html = (x: unknown) => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const quoteJson = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');
const fmt = (n: number) => n.toLocaleString('en-US');
const metres = (cm: number) => `${(cm / 100).toFixed(2)} m`;
const horizontal = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const xz = ([x, , z]: Point): [number, number] => [x, z];
const coords = (p: Point) => p.map(v => Number(v.toFixed(2))).join(', ');
const itemId = (key: string) => (JSON.parse(key) as [string, string])[1];
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const natural = (n: unknown): n is number => finite(n) && Number.isSafeInteger(n) && n >= 0;
const point = (v: unknown): v is Point => Array.isArray(v) && v.length === 3 && v.every(finite);
const string = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

// Schema 1 records used by the atlas. Optional fields allow pose on either the JPEG or its saved state.
type Pose = { eye: Point; target: Point };
type Subject = { key?: string; id?: string; title: string };
type Asset = { sha256: string; bytes: number };
type SurveyFields = { pose?: Pose; selected?: string; selectedTitle?: string; title?: string; subject?: Subject };
type View = SurveyFields & { fixture: string; station: string; epoch: number; map: string; markerErrorCm: number };
type Image = Asset & SurveyFields & { luminanceLevels: number; chromaticFraction: number; state?: string; planSha256?: string; view?: View };
type State = SurveyFields & { fixture: string; station: string; phase: string; planSha256: string; epoch: number };
type Browser = {
  schema: number; run: number; pass: boolean; status: string; source: { head: string; dirty: boolean };
  nodeEvidenceSha256: string; failures: unknown[]; priorFailures?: { failures: { id?: string }[] }[]; checks: Record<string, string>;
  capture: { drawingBuffer: [number, number] }; chromium: string; webgl?: { renderer: string };
  states: Record<string, State>; images: Record<string, Image>; maps: Record<string, Asset>;
};
type Displacement = {
  shared: number; moved: number; movedInside: number; movedOutside: number;
  maxHorizontalCm: number; meanAmongMovedCm: number; meanAmongSharedCm: number;
};
type Edit = Displacement & { name: string };
type Node = {
  schema: number; revision: string; source?: { head: string; dirty: boolean }; dirty?: boolean; pass: boolean; errors: unknown[]; node: string;
  profile: { eye: number; stopOffset: number; regionSize: number };
  cases: Record<Fixture, { expected: number; plots: number; blocks: number; planHash: string; audit: { reached: number } }>;
  planDigests: Record<Fixture, string>; edits: Edit[]; controls: { restrictedRelocation: Displacement };
};

async function read(dir: string, file: string): Promise<Buffer> {
  try { return await readFile(join(dir, file)); }
  catch { throw new Error(`Missing or unreadable evidence: ${file}`); }
}
function json<T>(bytes: Buffer, name: string): T {
  try { return JSON.parse(bytes.toString('utf8')) as T; }
  catch { throw new Error(`Invalid JSON: ${name}`); }
}
async function verifiedAsset(dir: string, file: string, record: Asset | undefined) {
  check(record && hashes.test(record.sha256) && natural(record.bytes) && record.bytes > 0, `Missing asset digest: ${file}`);
  const data = await read(dir, file);
  check(data.length === record.bytes && sha(data) === record.sha256, `SHA-256 or byte count mismatch: ${file}`);
  if (file.endsWith('.jpg')) {
    check(data[0] === 0xff && data[1] === 0xd8 && data.at(-2) === 0xff && data.at(-1) === 0xd9, `Not a sealed JPEG: ${file}`);
  } else {
    check(/^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(data.toString('utf8')), `Invalid map SVG: ${file}`);
  }
  return data;
}

function movedPercent(e: Displacement) { return `${(100 * e.moved / e.shared).toFixed(1)}%`; }
function checkDisplacement(e: Displacement | undefined, id: string): asserts e is Displacement {
  check(e && [e.shared, e.moved, e.movedInside, e.movedOutside, e.maxHorizontalCm,
    e.meanAmongMovedCm, e.meanAmongSharedCm].every(natural) && e.shared > 0 && e.moved <= e.shared &&
    e.movedInside + e.movedOutside === e.moved && e.meanAmongSharedCm <= e.meanAmongMovedCm &&
    e.meanAmongMovedCm <= e.maxHorizontalCm && (e.moved > 0 || e.maxHorizontalCm === 0), `Invalid edit measurement: ${id}`);
}

function movementRows(rows: Edit[]) {
  check(Array.isArray(rows) && rows.length === edits.length, 'Expected the six predeclared edit measurements');
  return edits.map(([id, label]) => {
    const found = rows.filter(r => r.name === id);
    const e = found[0];
    check(found.length === 1, `Expected exactly one edit measurement: ${id}`);
    checkDisplacement(e, id);
    return `<tr><th scope="row">${html(label)}</th><td data-label="Moved / shared"><strong>${e.moved} / ${e.shared}</strong><small>${movedPercent(e)}</small></td>` +
      `<td data-label="Inside / outside affected groups">${e.movedInside} / ${e.movedOutside}</td>` +
      `<td data-label="Maximum displacement">${metres(e.maxHorizontalCm)}</td>` +
      `<td data-label="Mean, moved / shared">${metres(e.meanAmongMovedCm)} / ${metres(e.meanAmongSharedCm)}</td></tr>`;
  }).join('\n');
}

function readViewBox(svg: Buffer, file: string) {
  const opening = svg.toString('utf8', 0, 1024).split('>')[0];
  const box = opening.match(/\bviewBox="([^"]+)"/)?.[1].trim().split(/[\s,]+/).map(Number);
  const width = Number(opening.match(/\bwidth="(\d+)"/)?.[1]);
  const height = Number(opening.match(/\bheight="(\d+)"/)?.[1]);
  check(box?.length === 4 && box.every(finite) && box[2] > 0 && box[3] > 0 && width > 0 && height > 0, `Missing map dimensions: ${file}`);
  return { viewBox: box.join(' '), width, height };
}

function pathOf(points: readonly [number, number][], close = false) {
  return `M${points.map(p => p.join(' ')).join('L')}${close ? 'Z' : ''}`;
}

function atlasPlan(plan: StreetPlan, stats: Node['cases'][Fixture]) {
  const vertices = plan.surfaces.flatMap(s => s.corners);
  const bounds: Rect = [Math.min(...vertices.map(p => p[0]), ...plan.parcels.map(p => p.bounds[0])) - 650,
    Math.min(...vertices.map(p => p[2]), ...plan.parcels.map(p => p.bounds[1])) - 450,
    Math.max(...vertices.map(p => p[0]), ...plan.parcels.map(p => p.bounds[2])) + 650,
    Math.max(...vertices.map(p => p[2]), ...plan.parcels.map(p => p.bounds[3])) + 450];
  const bySurface = Object.fromEntries(surfaces.map(kind => [kind, '']));
  const byGroup: Record<string, string> = {};
  const blocks = new Map<number, Parcel[]>();
  const districts = new Map<string, Rect>();
  let doors = '', stops = '';
  for (const { kind, corners } of plan.surfaces) bySurface[kind] += pathOf(corners.map(xz), true);
  for (const p of plan.parcels) {
    const [x0, z0, x1, z1] = p.bounds;
    byGroup[p.group] = (byGroup[p.group] ?? '') + `M${x0} ${z0}H${x1}V${z1}H${x0}Z`;
    const prior = districts.get(p.group) ?? p.bounds;
    districts.set(p.group, [Math.min(x0, prior[0]), Math.min(z0, prior[1]), Math.max(x1, prior[2]), Math.max(z1, prior[3])]);
    doors += `M${xz(p.door).join(' ')}h.01`;
    const [x, z] = xz(p.stop);
    stops += `M${x - 39} ${z - 39}h78v78h-78Z`;
    const lots = blocks.get(p.block) ?? [];
    lots.push(p);
    blocks.set(p.block, lots);
  }
  const centres = [...blocks].map(([block, lots]) => [block + 1,
    (Math.min(...lots.map(p => p.origin[0])) + Math.max(...lots.map(p => p.origin[0]))) / 2,
    (Math.min(...lots.map(p => p.bounds[1])) + Math.max(...lots.map(p => p.bounds[3]))) / 2] as const);
  const arrival = plan.nodes.find(n => n.id === plan.arrival);
  check(arrival, 'Plan has no arrival point');
  const districtCentres = Object.fromEntries([...districts].map(([group, [x0, z0, x1, z1]]) =>
    [group, [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0]]));
  return { bounds, bySurface, byGroup, doors, stops, centres, districts: districtCentres, plots: stats.plots, arrival: xz(arrival.at) };
}

function heading(pose: Pose) {
  const [x, z] = xz(pose.eye);
  const dx = pose.target[0] - x, dz = pose.target[2] - z, length = Math.hypot(dx, dz);
  check(length > 0, 'Station must have a horizontal viewing direction');
  const deg = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
  const rose = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return { label: `${rose[Math.round(deg / 45) % 8]} · ${Math.round(deg) % 360}°`, eye: [x, z], unit: [dx / length, dz / length] };
}

function renderTemplate(template: string, slots: Record<string, string>) {
  return template.replace(/<!-- SURVEY:([a-z-]+) -->/g, (_, key: string) => {
    check(Object.hasOwn(slots, key), `Unknown survey template slot: ${key}`);
    const value = slots[key]; delete slots[key]; return value;
  });
}

export async function exportSurvey(dir: string, destination = join(dir, 'survey')) {
  const nodeRaw = await read(dir, 'node.json');
  const browserRaw = await read(dir, 'browser.json');
  const node = json<Node>(nodeRaw, 'node.json'), browser = json<Browser>(browserRaw, 'browser.json');
  check(node?.schema === 1 && browser?.schema === 1, 'Unsupported evidence schema');
  check(browser.source?.dirty === false && (node.dirty === false || node.source?.dirty === false) &&
    node.dirty !== true && (!node.source || node.source.dirty === false), 'Refusing dirty or unlabelled Node/browser evidence');
  check(node.pass === true && Array.isArray(node.errors) && !node.errors.length && browser.pass === true && browser.status === 'PASS' &&
    Array.isArray(browser.failures) && !browser.failures.length && Object.values(browser.checks ?? {}).length > 0 &&
    Object.values(browser.checks).every(status => status === 'PASS'), 'Refusing failed or incomplete evidence');
  check(revisions.test(node.revision) && browser.source.head === node.revision && (!node.source || node.source.head === node.revision) &&
    browser.nodeEvidenceSha256 === sha(nodeRaw), 'Node and browser source revision or evidence digest mismatch');
  check(natural(browser.run) && browser.run > 0 && Array.isArray(browser.capture?.drawingBuffer) && browser.capture.drawingBuffer.length === 2 &&
    browser.capture.drawingBuffer.every(n => natural(n) && n > 0), 'Missing browser capture provenance');
  check([node.profile?.eye, node.profile?.stopOffset, node.profile?.regionSize].every(n => natural(n) && n > 0), 'Missing survey profile');
  const rows = movementRows(node.edits);
  const restricted = node.controls?.restrictedRelocation;
  checkDisplacement(restricted, 'restricted-relocation');
  const plans = {} as Record<Fixture, StreetPlan>, atlas = {} as Record<Fixture, ReturnType<typeof atlasPlan>>;
  for (const fixture of fixtures) {
    const file = `plans/${fixture}.json`;
    const plan = json<StreetPlan>(await read(dir, file), file);
    const digest = node.planDigests?.[fixture], stats = node.cases?.[fixture];
    check(hashes.test(digest) && stats?.planHash === digest && sha(JSON.stringify(plan)) === digest, `Semantic SHA-256 mismatch: ${file}`);
    const states = Object.values(browser.states ?? {}).filter(s => s.fixture === fixture && s.phase === 'ready');
    check(states.length > 0 && states.every(s => s.planSha256 === digest), `Browser plan mismatch: ${fixture}`);
    check(plan.regionSize === node.profile.regionSize && plan.parcels.length > 0 && plan.parcels.length === stats.plots &&
      stats.expected === stats.plots && stats.audit?.reached === stats.plots && stats.blocks === new Set(plan.parcels.map(p => p.block)).size,
    `Inventory mismatch: ${file}`);
    plans[fixture] = plan;
    atlas[fixture] = atlasPlan(plan, stats);
  }

  check(restricted.shared === atlas.restricted.plots && atlas.restricted.plots < atlas.blocks.plots, 'Restricted relocation inventory mismatch');
  // Keep all verified bytes in memory to avoid a file changing between verification and copying.
  const assets = new Map<string, Buffer>();
  for (const [id] of views) assets.set(`${id}.jpg`, await verifiedAsset(dir, `${id}.jpg`, browser.images?.[id]));
  for (const id of [...views.map(([id]) => id), 'short-whole', 'blocks-whole']) {
    assets.set(`${id}.svg`, await verifiedAsset(dir, `${id}.svg`, browser.maps?.[id]));
  }
  const [photoW, photoH] = browser.capture.drawingBuffer;
  const stations = [];
  const plates: string[] = [];
  for (const [i, [id, fixture, mode, label, description, expectedState]] of views.entries()) {
    const image = browser.images[id], state = browser.states[image.state ?? expectedState] ?? browser.states[id];
    check(state?.fixture === fixture && state.station === mode && state.phase === 'ready' &&
      state.planSha256 === node.planDigests[fixture] && (!image.planSha256 || image.planSha256 === state.planSha256), `Missing or mismatched capture state: ${id}`);
    check(image.luminanceLevels >= 7 && image.chromaticFraction >= 0.01, `Blank capture: ${id}`);
    if (image.view) check(image.view.fixture === fixture && image.view.station === mode && image.view.epoch === state.epoch &&
      image.view.map === `${id}.svg` && image.view.selected === state.selected && finite(image.view.markerErrorCm) &&
      image.view.markerErrorCm >= 0 && image.view.markerErrorCm <= 1, `Camera/map evidence mismatch: ${id}`);
    const pose = image.view?.pose ?? image.pose ?? state.pose;
    check(point(pose?.eye) && point(pose?.target), `Missing archived camera pose: ${id}`);
    if (state.pose) check(pose.eye.every((n, k) => n === state.pose?.eye[k]) && pose.target.every((n, k) => n === state.pose?.target[k]),
      `Camera pose mismatch: ${id}`);
    const selected = image.view?.selected ?? image.selected ?? state.selected;
    const selectedTitle = image.view?.selectedTitle ?? image.selectedTitle ?? state.selectedTitle ?? state.title ?? image.title;
    const plan = plans[fixture];
    const lot = plan.parcels.find(p => p.key === selected || itemId(p.key) === selected);
    check(lot && string(selectedTitle), `Missing selected parcel or title: ${id}`);
    const subject = image.view?.subject ?? image.subject ?? state.subject;
    const aimed = plan.parcels.find(p => horizontal(p.door, pose.target) <= 1);
    const subjectKey = subject?.key ?? subject?.id;
    if (subject) check(aimed && (aimed.key === subjectKey || itemId(aimed.key) === subjectKey) && string(subject.title),
      `Camera subject mismatch: ${id}`);
    if (mode === 'frontage' || mode === 'far') check(aimed, `Required frontage target missing: ${id}`);
    const focus = aimed ?? lot;
    const title = aimed && aimed !== lot ? subject?.title : selectedTitle;
    check(string(title), `Missing title for camera subject: ${id}`);
    const compass = heading(pose);
    const arrival = plan.nodes.find(n => n.id === plan.arrival)?.at;
    check(arrival, `Missing arrival position: ${fixture}`);
    const route = trace(plan, focus);
    check(route.coords.length && route.coords.at(-1)!.every((n, k) => n === focus.stop[k]), `Route does not reach the exterior stop: ${id}`);
    const distance = horizontal(arrival, pose.eye);
    const map = readViewBox(assets.get(`${id}.svg`)!, `${id}.svg`);
    const planMismatch = focus !== lot;
    stations.push({ id, fixture, label, title, eye: compass.eye, unit: compass.unit, compass: compass.label,
      block: focus.block + 1, door: xz(focus.door), stop: xz(focus.stop), route: route.coords.map(xz) });
    const subjectCaption = aimed ? `Camera subject: <strong>${html(title)}</strong> · ${html(itemId(focus.key))}` :
      `Directory selection: <strong>${html(title)}</strong> · ${html(itemId(focus.key))}`;
    plates.push(`<article class="plate" id="${id}" aria-labelledby="title-${id}">
      <div class="plate-head"><div><p class="kicker">${String(i + 1).padStart(2, '0')} / ${html(labels[fixture])}</p><h3 id="title-${id}">${html(label)}</h3></div>
      <button class="locate" type="button" data-locate="${id}" aria-label="Locate ${html(label)} on full plan" hidden>Locate on full plan <span aria-hidden="true">↗</span></button></div>
      <p class="film">${subjectCaption}</p>
      <div class="plate-grid">
        <figure><img class="photo" src="assets/${id}.jpg" width="${photoW}" height="${photoH}" alt="${html(description)}"${i ? ' loading="lazy"' : ''}>
        <figcaption>Archived camera frame · ${html(compass.label)} · ${metres(distance)} from arrival in plan view</figcaption></figure>
        <figure><img src="assets/${id}.svg" width="${map.width}" height="${map.height}" alt="North-up plan recorded at ${html(label)}. Shows plots, doors, camera heading and the selected route." loading="lazy">
        <figcaption>Captured plan · arrow shows viewing direction${planMismatch ? `. Its route follows the directory selection: ${html(selectedTitle)}.` : ''}</figcaption>
        <dl class="facts"><div><dt>Camera, X / Y / Z</dt><dd>${html(coords(pose.eye))} cm</dd></div><div><dt>${aimed ? 'Subject' : 'Selected film'} plot</dt><dd>Block ${focus.block + 1} · slot ${focus.slot + 1}</dd></div>
        <div><dt>Physical threshold</dt><dd>${html(coords(focus.door))} cm</dd></div><div><dt>Exterior stop</dt><dd>${html(coords(focus.stop))} cm</dd></div>
        <div><dt>Example graph route</dt><dd>${metres(route.metres * 100)} to exterior stop</dd></div></dl></figure>
      </div></article>`);
  }

  const previous = (browser.priorFailures ?? []).flatMap(run => run.failures ?? []).map(f => f.id).filter(string);
  const details = `<li>Experiment source <code>${node.revision}</code></li><li>Browser evidence SHA-256 <code>${sha(browserRaw)}</code></li>` +
    `<li>Node evidence SHA-256 <code>${sha(nodeRaw)}</code></li><li>Browser run ${browser.run} · ${html(browser.chromium ?? 'Version not recorded')} · Node ${html(node.node)}</li>` +
    fixtures.map(f => `<li>${html(labels[f])} plan SHA-256 <code>${node.planDigests[f]}</code></li>`).join('') +
    (previous.length ? `<li>Earlier unsuccessful capture IDs (not this run): ${html(previous.join(', '))}</li>` : '');
  const whole = (['short', 'blocks'] as const).map(fixture => {
    const file = `${fixture}-whole.svg`, map = readViewBox(assets.get(file)!, file);
    return `<figure><div class="whole-clip" tabindex="0" role="region" aria-label="Scrollable ${html(labels[fixture])} archive map">` +
      `<img src="assets/${file}" width="${map.width}" height="${map.height}" loading="lazy" alt="Whole street plan recorded for the ${html(labels[fixture].toLowerCase())} catalogue"></div>` +
      `<figcaption>${html(labels[fixture])}</figcaption></figure>`;
  }).join('');
  const slots = {
    counts: fixtures.map(f => `<div><strong>${fmt(atlas[f].plots)}</strong><span>${html(labels[f])}</span></div>`).join(''),
    nav: views.map(([id, , , label], i) => `<a href="#${id}"><b>${String(i + 1).padStart(2, '0')}</b> ${html(label)}</a>`).join(''),
    plates: plates.join('\n'), rows, details, whole,
    restricted: `Replacing the ${fmt(atlas.blocks.plots)}-film catalogue with the ${fmt(atlas.restricted.plots)}-film restricted catalogue moved ` +
      `<strong>${fmt(restricted.moved)} of ${fmt(restricted.shared)} surviving films (${movedPercent(restricted)})</strong>. The largest horizontal move was ` +
      `<strong>${metres(restricted.maxHorizontalCm)}</strong>. This compares two distinct authorised snapshots. It is not an access violation or a spare-capacity gate.`,
    districts: Object.entries(districtInk).map(([name, color]) => `<li><i class="mark plot" style="background:${color}" aria-hidden="true"></i>${html(name)}</li>`).join(''),
    profile: `${metres(node.profile.eye)} eye height · ${metres(node.profile.stopOffset)} exterior stop offset · ${metres(node.profile.regionSize)} region spacing`,
    'region-size': metres(node.profile.regionSize),
    data: quoteJson({ fixtures: labels, atlas, stations, groups: districtInk, region: node.profile.regionSize }),
  };
  const index = renderTemplate(await readFile(templateUrl, 'utf8'), slots);
  check(Object.keys(slots).length === 0, `Missing survey template slots: ${Object.keys(slots).join(', ')}`);
  await mkdir(join(destination, 'assets'), { recursive: true });
  for (const [file, bytes] of assets) await writeFile(join(destination, 'assets', file), bytes);
  await writeFile(join(destination, 'index.html'), index);
  return { destination, assets: assets.size };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { destination, assets } = await exportSurvey(join(root, 'dist/p03-run'));
    console.log(`Survey: ${destination}/index.html (${assets} verified assets)`);
  } catch (error) {
    console.error(`P03 atlas not exported: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
