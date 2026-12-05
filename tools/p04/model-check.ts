// P04 Node-only oracle. No browser, HTTP, compositor or hardware qualification.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { arch, availableParallelism, platform, totalmem } from 'node:os';
import { buildIndex, directoryRows, makeCatalogue } from '../../apps/benchmark/model.ts';
import { LIMITS, SIZES, type BenchIndex, type Catalogue, type LocalWindow, type Size, type Stop } from '../../apps/benchmark/contracts.ts';
import { posters } from '../../apps/workshop/fixtures/art-manifest.ts';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import type { Parcel, Rect } from '../../src/generation/streets/types.ts';
import { blocksRay, groundHeight } from '../../src/interaction/geometry.ts';
import { createWalkScene, eyePosition, lookDirection, lookWalk, startWalk, stepWalk } from '../../src/interaction/walk.ts';
import type { WalkPoint, WalkScene } from '../../src/interaction/types.ts';

const DIR = 'dist/p04-model-trials';
const OUT = 'dist/p04-model.json';
const CELL_CM = 4096;
const SERVER = 'p04-studio';
const GENRES = ['Crime', 'Science Fiction', 'Horror', 'Romance', 'Action'];
const FAMILIES = ['art-deco', 'futuristic', 'gothic', 'storybook-cottage', 'industrial'];
const EPSILON_CM = 0.0001;
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const keyOf = (itemId: string) => JSON.stringify([SERVER, itemId]);
const idOf = (ordinal: number) => `movie-${String(ordinal).padStart(5, '0')}`;
const cellOf = ([x, , z]: WalkPoint) => [Math.floor(x / CELL_CM), Math.floor(z / CELL_CM)] as const;
const matches = ([x0, z0, x1, z1]: Rect, [l, n, r, s]: Rect) => x0 < r && x1 > l && z0 < s && z1 > n;
const observe = () => ({ memoryBytes: process.memoryUsage(), processMaxRssKiB: process.resourceUsage().maxRSS });
type Failure = { test: string; expected?: unknown; observed?: unknown };
type Check = (ok: unknown, test: string, expected?: unknown, observed?: unknown) => void;
type WindowReceipt = { cell: string; feet: WalkPoint; keys: string[]; counts: { parcels: number; surfaces: number; edges: number; nodes: number }; queryMs: number };
type RouteReceipt = {
  frames: number; stepMs: number; speedCmPerSecond: number; turnDegrees: number; startFeet: WalkPoint; turnFeet: WalkPoint; endFeet: WalkPoint;
  cells: string[]; details: { cell: string; keys: string[]; proxies: number }[]; minimumEntries: number; maximumEntries: number;
  stepWalkWallMs: number; scenesWallMs: number; elapsedWallMs: number; processCpuMs: number;
};
type Receipt = {
  size: Size; pass: boolean; stage: string; failures: Failure[]; result: Record<string, unknown>; route?: RouteReceipt;
  process: Record<string, ReturnType<typeof observe>>; clocksMs: Record<string, number>;
};

function checkDirectory(c: Catalogue, n: Size, check: Check) {
  const tags = new Set<string>(), sources = new Set<string>(), overviews = new Set<string>(), collections = new Set<string>();
  const counts: Record<string, number> = {}, families: Record<string, number> = {};
  let longTitles = 0, nonAsciiTitles = 0, missingArt = 0, shortestOverview = Infinity;
  check(c.rows.length === n && c.byId.size === n, 'catalogue counts', n, { rows: c.rows.length, ids: c.byId.size });
  const prefixDigests: Record<string, string> = {};
  for (let i = 0; i < n; i++) {
    const expectedId = idOf(i + 1), family = i % GENRES.length;
    const row = c.rows[i], input = row?.input, query = directoryRows(c, expectedId), fullQuery = directoryRows(c, keyOf(expectedId));
    check(input && input.itemId === expectedId && input.serverId === SERVER && query.length === 1 && query[0] === row &&
      fullQuery.length === 1 && fullQuery[0] === row && c.byId.get(expectedId) === row,
    `directory identity ${expectedId}`, keyOf(expectedId), { rowId: input?.itemId, matches: query.map(r => r.input.itemId), fullKeyMatches: fullQuery.length });
    if (!input) continue;
    const genre = input.genres[0];
    check(genre === GENRES[family], `primary genre ${expectedId}`, GENRES[family], genre);
    counts[genre] = (counts[genre] ?? 0) + 1;
    families[FAMILIES[family]] = (families[FAMILIES[family]] ?? 0) + 1;
    if (row.collection) collections.add(row.collection);
    if ((input.title?.length ?? 0) >= 90) longTitles++;
    if (/[^\x00-\x7f]/.test(input.title ?? '')) nonAsciiTitles++;
    shortestOverview = Math.min(shortestOverview, row.overview.length);
    overviews.add(row.overview);
    check(Boolean(input.title?.trim()) && Number.isInteger(input.year) && Boolean(row.collection), `substantial metadata ${expectedId}`);
    if ((i + 1) % 19 === 0) {
      missingArt++;
      check(row.artId === null && input.art === undefined, `missing art ${expectedId}`, null, row.artId);
    } else {
      const print = row.artId && posters[row.artId];
      const art = input.art;
      check(Boolean(print && art && art.width === print.width * 4 && art.height === print.height * 4 &&
        art.hash === print.hash && art.hashTag === art.tag && row.artId!.startsWith(FAMILIES[family] + '-') && !tags.has(art.tag)),
      `P02 print metadata ${expectedId}`, '4x source dimensions and unique correctly tagged P02 hash', { artId: row.artId, art });
      if (row.artId) sources.add(row.artId);
      if (art) tags.add(art.tag);
    }
  }
  check(sources.size === 20 && tags.size === n - Math.floor(n / 19), 'print/tag distribution', { sources: 20, tags: n - Math.floor(n / 19) }, { sources: sources.size, tags: tags.size });
  check(longTitles > 0 && nonAsciiTitles > 0 && shortestOverview >= 200 && overviews.size >= n / 2 && collections.size >= 1,
    'nontrivial catalogue metadata', 'long and non-ASCII titles, distinct substantial synopses and collections', { longTitles, nonAsciiTitles, shortestOverview, distinctOverviews: overviews.size, collections: collections.size });
  const directoryCases = [];
  for (const [title, offset] of [['', 0], ['', 23], ['', n - 1], ['', n], ['  ÉTOILES  ', 0], ['KŌWHAI', 2], ['Reels Not Found', 0]] as const) {
    const canonical = title.trim().toLowerCase();
    const want = c.rows.filter(r => r.input.title?.toLowerCase().includes(canonical)).slice(offset, offset + 24).map(r => r.input.itemId);
    const got = directoryRows(c, title, offset).map(r => r.input.itemId);
    check(equal(want, got), `directory query ${title} at ${offset}`, want, got);
    directoryCases.push({ title, offset, results: got.length });
  }
  check(directoryRows(c, idOf(n), 1).length === 0 && directoryRows(c, idOf(n + 1)).length === 0 &&
    directoryRows(c, `["wrong-studio","${idOf(1)}"]`).length === 0, 'directory rejects IDs outside their scope');
  for (const size of SIZES) if (size <= n) prefixDigests[size] = hash(JSON.stringify(c.rows.slice(0, size)));
  return {
    rows: c.rows.length, exactIds: c.byId.size, fullKeysChecked: n, metadataUtf8Bytes: Buffer.byteLength(JSON.stringify(c.rows)),
    metadataEncoding: 'UTF-8 JSON row array (no maps, binary art or object overhead)', prefixDigests, directoryCases,
    genres: counts, families, collections: [...collections], longTitles, nonAsciiTitles, distinctOverviews: overviews.size, shortestOverview,
    art: { missing: missingArt, sources: sources.size, uniqueTags: tags.size },
  };
}

function checkIndex(index: BenchIndex, c: Catalogue, n: Size, check: Check) {
  const { plan } = index;
  const parcelKeys = new Map<string, Parcel>(), parcelIds = new Set<string>();
  const occupied = new Map<string, string[]>(), blocks = new Set<number>();
  const indexedNodes = new Map(plan.nodes.map(node => [node.id, node]));
  check(plan.rule === 'lantern-lane-1' && plan.regionSize === CELL_CM, 'pinned P03 rules');
  for (const p of plan.parcels) {
    check(!parcelIds.has(p.id) && !parcelKeys.has(p.key), 'parcel duplicate', undefined, { key: p.key, address: p.id });
    check(p.slot >= 0 && p.slot < 8 && Boolean(indexedNodes.get(p.terminal)), 'P03 parcel address and terminal', undefined, { id: p.id, terminal: p.terminal });
    check(equal(cellOf(p.origin), p.owner), 'parcel signed owner', cellOf(p.origin), p.owner);
    parcelIds.add(p.id);
    parcelKeys.set(p.key, p);
    blocks.add(p.block);
    const [left, north, east, south] = p.bounds;
    for (let x = Math.floor(left / CELL_CM); x * CELL_CM < east; x++) for (let z = Math.floor(north / CELL_CM); z * CELL_CM < south; z++) {
      const key = `${x},${z}`, ids = occupied.get(key) ?? [];
      ids.push(p.id);
      occupied.set(key, ids);
    }
  }
  check(parcelKeys.size === n && parcelIds.size === n && index.byKey.size === n && plan.parcels.length === n, 'parcel counts', n,
    { keys: parcelKeys.size, ids: parcelIds.size, parcels: plan.parcels.length, keyed: index.byKey.size });
  for (let ordinal = 1; ordinal <= n; ordinal++) {
    const id = idOf(ordinal), key = keyOf(id), row = directoryRows(c, id)[0], p = index.byKey.get(key);
    check(p?.key === key && row?.input.itemId === id && p.group === row.input.genres[0] && p.collection === row.collection && parcelKeys.get(key) === p,
      `catalogue / parcel reconciliation ${id}`, key, p && { key: p.key, address: p.id });
  }
  check(Object.keys(plan.regions).length === occupied.size, 'occupied cell count', occupied.size, Object.keys(plan.regions).length);
  for (const [cell, ids] of occupied) check(equal(ids, plan.regions[cell]), `signed extent bucket ${cell}`, ids, plan.regions[cell]);
  const arrival = plan.arrival && indexedNodes.get(plan.arrival), home = index.stops.home;
  check(arrival && equal(home.feet, arrival.at) && home.yaw === 90 && home.pitch === 0, 'P03 home arrival', { arrival, yaw: 90, pitch: 0 }, home);
  const midParcel = index.byKey.get(keyOf(index.stops.mid.itemId));
  const blockOrder = [...blocks].sort((a, b) => a - b);
  const centralBlocks = [blockOrder[Math.floor((blocks.size - 1) / 2)], blockOrder[Math.floor(blocks.size / 2)]];
  check(midParcel && centralBlocks.includes(midParcel.block), 'middle occupied block', centralBlocks, midParcel?.block);
  const [hx, hz] = cellOf(home.feet);
  const candidates = [...occupied.keys()].map(key => {
    const [x, z] = key.split(',').map(Number);
    return { key, x, z, distanceSquared: (x - hx) ** 2 + (z - hz) ** 2 };
  });
  candidates.sort((a, b) => b.distanceSquared - a.distanceSquared || a.x - b.x || a.z - b.z);
  const far = candidates[0];
  check(far.key === index.farCell && far.key === cellOf(index.stops.far.feet).join(','), 'farthest occupied cell', far, { farCell: index.farCell, feetCell: cellOf(index.stops.far.feet) });
  return { indexedNodes, planCounts: { parcels: plan.parcels.length, blocks: blocks.size, occupied: occupied.size, nodes: plan.nodes.length, edges: plan.edges.length, surfaces: plan.surfaces.length }, far };
}

function windowOracle(index: BenchIndex, nodes: ReturnType<typeof checkIndex>['indexedNodes'], check: Check) {
  const { plan } = index;
  return (feet: WalkPoint, name: string) => {
    const at = performance.now(), actual = index.windowAt(feet), queryMs = performance.now() - at;
    const [x, z] = cellOf(feet), expectedCell = `${x},${z}`;
    const rect: Rect = [(x - 1) * CELL_CM, (z - 1) * CELL_CM, (x + 2) * CELL_CM, (z + 2) * CELL_CM];
    const cells = Array.from({ length: 9 }, (_, i) => `${x - 1 + Math.floor(i / 3)},${z - 1 + i % 3}`);
    check(expectedCell === actual.key && equal(cells, actual.cells), `signed window ${name}`, { expectedCell, cells }, { cell: actual.key, cells: actual.cells });
    const parcels = plan.parcels.filter(p => matches(p.bounds, rect));
    const expectedKeys = parcels.map(p => p.key);
    check(parcels.length <= LIMITS.entries, `window cap ${name}`, LIMITS.entries, expectedKeys);
    const sameRecords = <T>(expected: readonly T[], found: readonly T[]) => expected.length === found.length && expected.every((p, i) => p === found[i]);
    check(sameRecords(parcels, actual.plan.parcels), `window parcel records ${name}`, expectedKeys, actual.plan.parcels.map(p => p.key));
    check(equal(actual.rows.map(r => keyOf(r.input.itemId)), expectedKeys), `window row alignment ${name}`);
    const surfaces = plan.surfaces.filter(s => {
      const left = s.corners.every(([px]) => px <= rect[0]), right = s.corners.every(([px]) => px >= rect[2]);
      const above = s.corners.every(([, , pz]) => pz <= rect[1]), below = s.corners.every(([, , pz]) => pz >= rect[3]);
      return !(left || right || above || below);
    });
    const edges = plan.edges.filter(({ a, b }) => {
      const [ax, , az] = nodes.get(a)!.at, [bx, , bz] = nodes.get(b)!.at;
      return !((ax < rect[0] && bx < rect[0]) || (ax >= rect[2] && bx >= rect[2]) ||
        (az < rect[1] && bz < rect[1]) || (az >= rect[3] && bz >= rect[3]));
    });
    const endpoints = new Set(edges.flatMap(e => [e.a, e.b]));
    const localNodes = plan.nodes.filter(({ id, at: [px, , pz] }) => endpoints.has(id) ||
      (px >= rect[0] && px < rect[2] && pz >= rect[1] && pz < rect[3]));
    check(sameRecords(surfaces, actual.plan.surfaces), `window surface records ${name}`, surfaces.map(s => s.id), actual.plan.surfaces.map(s => s.id));
    check(sameRecords(edges, actual.plan.edges), `window edge records ${name}`, edges.length, actual.plan.edges.length);
    check(sameRecords(localNodes, actual.plan.nodes), `window node records ${name}`, localNodes.map(p => p.id), actual.plan.nodes.map(p => p.id));
    const expectedRegions = Object.fromEntries(cells.flatMap(cell => {
      const [cx, cz] = cell.split(',').map(Number);
      const ids = parcels.filter(p => matches(p.bounds, [cx * CELL_CM, cz * CELL_CM, (cx + 1) * CELL_CM, (cz + 1) * CELL_CM])).map(p => p.id);
      return ids.length ? [[cell, ids]] : [];
    }));
    check(equal(expectedRegions, actual.plan.regions), `window extent buckets ${name}`, expectedRegions, actual.plan.regions);
    const counts = { parcels: parcels.length, surfaces: surfaces.length, edges: edges.length, nodes: localNodes.length };
    const receipt: WindowReceipt = { cell: actual.key, feet, keys: expectedKeys, counts, queryMs };
    return { actual, receipt };
  };
}

function sceneFor(window: LocalWindow) {
  const entries = window.plan.parcels.map((parcel, i) => ({ parcel, building: composeBuilding(window.rows[i].input, parcel.plot) }));
  return { entries, scene: createWalkScene(window.plan, entries) };
}

function pavementAt(scene: WalkScene, [x, , z]: WalkPoint) {
  return groundHeight({ ...scene, surfaces: scene.surfaces.filter(s => s.kind === 'pavement'), lots: [] }, x, z);
}

function inspectStation(stop: Stop, name: string, local: LocalWindow, p: Parcel | undefined, check: Check) {
  const { entries, scene } = sceneFor(local);
  check(scene.solids.length <= LIMITS.proxies, `${name}: station actual collision proxy cap`, LIMITS.proxies, scene.solids.length);
  const started = startWalk(scene, stop);
  const support = pavementAt(scene, started.feet);
  check(support !== undefined && Math.abs(support - started.feet[1]) <= EPSILON_CM, `${name}: station pavement`, started.feet, support);
  const { feet, yaw, pitch, itemId } = stop;
  const index = local.plan.parcels.findIndex(q => q === p);
  check(index >= 0 && scene.doors.some(d => d.key === p?.key), `${name}: station detail`, p?.key, scene.doors.map(d => d.key));
  const artId = local.rows[index]?.artId;
  const eye = eyePosition(started), direction = lookDirection(started);
  const b = entries[index]?.building;
  const panels: Record<string, unknown> = {};
  if (name !== 'home' && p && b) {
    check(Boolean(artId && b.art), `${name}: poster source`, 'real P02 print', artId);
    check(b.rules.building === 'picture-houses-1' && b.rules.palette === 'print-ink-2', `${name}: pinned P02 rules`, undefined, b.rules);
    const right = [Math.cos(yaw * Math.PI / 180), 0, Math.sin(yaw * Math.PI / 180)];
    const up = [-Math.sin(pitch * Math.PI / 180) * direction[0] / Math.hypot(direction[0], direction[2]), Math.cos(pitch * Math.PI / 180),
      -Math.sin(pitch * Math.PI / 180) * direction[2] / Math.hypot(direction[0], direction[2])];
    const dot = (a: readonly number[], d: readonly number[]) => a.reduce((sum, v, i) => sum + v * d[i], 0);
    for (const [kind, panel] of [['title', b.sign], ['poster', b.poster]] as const) {
      const centre: WalkPoint = [p.origin[0] + p.facing * panel.at[0], p.origin[1] + panel.at[1] + panel.height / 2, p.origin[2] + p.facing * (panel.at[2] + 3)];
      const delta: WalkPoint = [centre[0] - eye[0], centre[1] - eye[1], centre[2] - eye[2]];
      const distanceCm = Math.hypot(...delta);
      const front = delta[2] * p.facing < 0;
      const blocked = scene.solids.some(box => blocksRay(eye, delta, box));
      const corners = [-1, 1].flatMap(x => [-1, 1].map(y => {
        const v = [delta[0] + x * panel.width / 2, delta[1] + y * panel.height / 2, delta[2]];
        const depth = dot(v, direction);
        return { depth, horizontalSlope: dot(v, right) / depth, verticalSlope: dot(v, up) / depth };
      }));
      // This is a geometric sightline check, not WebGL visibility or imagery evidence.
      const halfVertical = Math.atan(Math.max(...corners.map(c => Math.abs(c.verticalSlope)))) * 180 / Math.PI;
      const halfHorizontal = Math.atan(Math.max(...corners.map(c => Math.abs(c.horizontalSlope)))) * 180 / Math.PI;
      const visible = front && !blocked && distanceCm <= 2000 && corners.every(c => c.depth > 0) && halfVertical <= 26 && halfHorizontal <= 40;
      panels[kind] = { front, blocked, distanceCm, halfVerticalDegrees: halfVertical, halfHorizontalDegrees: halfHorizontal };
      check(visible, `${name}: ${kind} geometric framing`, 'clear, front-facing center and full panel within 52-degree vertical view', panels[kind]);
    }
  }
  return { itemId, key: p?.key, address: p?.id, block: p?.block, cell: local.key, intersectsTargetCell: p && matches(p.bounds, [
    cellOf(feet)[0] * CELL_CM, cellOf(feet)[1] * CELL_CM, (cellOf(feet)[0] + 1) * CELL_CM, (cellOf(feet)[1] + 1) * CELL_CM,
  ]), feet, yaw, pitch, support, artId, panels, collisionProxies: scene.solids.length };
}

function checkRoute(index: BenchIndex, inspect: ReturnType<typeof windowOracle>, check: Check): RouteReceipt {
  const routeStart = performance.now(), home = index.stops.home;
  const details: RouteReceipt['details'] = [];
  let key = '', scene!: WalkScene, scenesWallMs = 0, stepWalkWallMs = 0;
  const cpuStart = process.cpuUsage();
  function enter(feet: WalkPoint) {
    const next = cellOf(feet).join(',');
    if (next === key) return;
    const { actual, receipt } = inspect(feet, `route visit ${details.length}`);
    const at = performance.now();
    scene = sceneFor(actual).scene;
    scenesWallMs += performance.now() - at;
    key = next;
    details.push({ cell: key, keys: receipt.keys, proxies: scene.solids.length });
    check(scene.solids.length <= LIMITS.proxies, 'route actual collision proxy cap', LIMITS.proxies, scene.solids.length);
  }
  enter(home.feet);
  let state = startWalk(scene, home);
  const startFeet = state.feet;
  function walk(frames: number, phase: string) {
    for (let i = 0; i < frames; i++) {
      const at = performance.now();
      state = stepWalk(scene, state, { forward: 1 }, 50);
      stepWalkWallMs += performance.now() - at;
      const support = pavementAt(scene, state.feet);
      check(support !== undefined && Math.abs(state.feet[1] - support) <= EPSILON_CM, `${phase} frame ${i + 1}: actual pavement support`, state.feet, support);
      enter(state.feet);
    }
  }
  walk(72, 'outbound');
  const turnFeet = state.feet;
  state = lookWalk(scene, state, 180 / 0.18, 0);
  walk(24, 'return');
  const cells = details.map(d => d.cell), density = details.map(d => d.keys.length);
  check(equal(cells, ['-1,-1', '0,-1', '-1,-1']), 'route crosses and recrosses signed seam', ['-1,-1', '0,-1', '-1,-1'], cells);
  check(Math.abs(turnFeet[0] - startFeet[0] - 864) < EPSILON_CM && Math.abs(state.feet[0] - startFeet[0] - 576) < EPSILON_CM &&
    Math.abs(state.feet[2] - startFeet[2]) < EPSILON_CM && state.yaw === 270, 'fixed route movement', { turnDx: 864, endDx: 576, yaw: 270 }, { startFeet, turnFeet, endFeet: state.feet, yaw: state.yaw });
  check(details.length === 3 && details.every(d => d.keys.length > 0) && equal(details[0]?.keys, details[2]?.keys), 'occupied route density and repeat identities', details[0]?.keys, details[2]?.keys);
  const cpu = process.cpuUsage(cpuStart);
  return {
    frames: 96, stepMs: 50, speedCmPerSecond: 240, turnDegrees: 180, startFeet, turnFeet, endFeet: state.feet, cells, details,
    minimumEntries: Math.min(...density), maximumEntries: Math.max(...density),
    stepWalkWallMs, scenesWallMs, elapsedWallMs: performance.now() - routeStart, processCpuMs: (cpu.user + cpu.system) / 1000,
  };
}

function retainFailed(text: string) {
  mkdirSync(DIR, { recursive: true });
  const path = `${DIR}/${hash(text).slice(0, 16)}.json`;
  writeFileSync(path, text);
  return path;
}

const receipts: Receipt[] = [];
const reference = { prefixes: new Map<number, string>(), route: null as RouteReceipt['details'] | null };
for (const size of SIZES) {
  const r: Receipt = { size, stage: 'catalogue', pass: false, failures: [], result: {}, clocksMs: {}, process: { before: observe() } };
  receipts.push(r);
  const check: Check = (ok, test, expected, observed) => { if (!ok) r.failures.push({ test, expected, observed }); };
  const start = performance.now(), cpuStart = process.cpuUsage();
  try {
    const c = makeCatalogue(size);
    r.clocksMs.makeCatalogue = performance.now() - start;
    r.process.catalogue = observe();
    let at = performance.now();
    const meta = checkDirectory(c, size, check);
    r.result.catalogue = meta;
    r.clocksMs.directoryOracle = performance.now() - at;
    for (const [s, sha] of Object.entries(meta.prefixDigests)) {
      if (!reference.prefixes.has(+s)) reference.prefixes.set(+s, sha);
      check(reference.prefixes.get(+s) === sha, `stable catalogue prefix ${s}`, reference.prefixes.get(+s), sha);
    }
    r.stage = 'buildIndex';
    at = performance.now();
    const index = await buildIndex(c);
    r.clocksMs.buildIndex = performance.now() - at;
    r.process.index = observe();
    r.stage = 'indexOracle';
    at = performance.now();
    const { indexedNodes, planCounts, far } = checkIndex(index, c, size, check);
    r.result.plan = planCounts;
    r.result.farthestOccupied = far;
    const inspect = windowOracle(index, indexedNodes, check);
    const windows: Record<string, WindowReceipt> = {}, stations: Record<string, ReturnType<typeof inspectStation>> = {};
    r.result.windows = windows;
    r.result.stations = stations;
    for (const [name, stop] of Object.entries(index.stops)) {
      const { actual, receipt } = inspect(stop.feet, name);
      windows[name] = receipt;
      stations[name] = inspectStation(stop, name, actual, index.byKey.get(keyOf(stop.itemId)), check);
    }
    for (const edge of [-CELL_CM, 0, CELL_CM]) for (const delta of [-1, 0, 1]) {
      const x = `x=${edge}${delta < 0 ? '-1' : delta > 0 ? '+1' : ''}`;
      const z = `z=${edge}${delta < 0 ? '-1' : delta > 0 ? '+1' : ''}`;
      windows[x] = inspect([edge + delta, 0, index.stops.home.feet[2]], x).receipt;
      windows[z] = inspect([index.stops.home.feet[0], 0, edge + delta], z).receipt;
    }
    r.clocksMs.indexOracle = performance.now() - at;
    r.stage = 'route';
    r.route = checkRoute(index, inspect, check);
    reference.route ??= r.route.details;
    check(equal(reference.route, r.route.details), 'fixed route density and detail identities across sizes', reference.route, r.route.details);
    r.pass = r.failures.length === 0;
    r.stage = 'complete';
  } catch (error) {
    check(false, `${r.stage}: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    const cpu = process.cpuUsage(cpuStart);
    r.process.after = observe();
    r.clocksMs.totalWall = performance.now() - start;
    r.clocksMs.processUserCpu = cpu.user / 1000;
    r.clocksMs.processSystemCpu = cpu.system / 1000;
    console.log(`${size}: ${r.pass ? 'PASS' : 'FAIL'} (${r.stage}); ${r.failures.length} failures; ${r.clocksMs.totalWall.toFixed(1)} ms wall`);
    for (const failure of r.failures.slice(0, 5)) console.error(JSON.stringify(failure));
  }
}

const report = {
  schema: 1, pass: receipts.every(r => r.pass), source: {
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    files: Object.fromEntries(['docs/validation/P04-world/EXPERIMENT.md', 'apps/benchmark/contracts.ts', 'apps/benchmark/model.ts',
      'apps/benchmark/model-catalogue.ts', 'tools/p04/model-check.ts', 'package-lock.json'].map(p => [p, hash(readFileSync(p))])),
  },
  environment: { node: process.versions.node, platform: platform(), arch: arch(), availableParallelism: availableParallelism(), hostMemoryBytes: totalmem() },
  limits: LIMITS,
  scope: 'Node-only. Memory is process-wide in one run; maxRSS is cumulative; no forced GC. No browser, rendering, decode, media, GPU memory or hardware qualification.',
  measuredAt: new Date().toISOString(), sizes: Object.fromEntries(receipts.map(r => [r.size, r])),
};
mkdirSync('dist', { recursive: true });
if (existsSync(OUT)) {
  const previous = readFileSync(OUT, 'utf8');
  if (JSON.parse(previous).pass === false) retainFailed(previous);
}
const contents = JSON.stringify(report, null, 2) + '\n';
writeFileSync(OUT, contents);
if (!report.pass) {
  console.error(`Failed trial retained in ${retainFailed(contents)}`);
  process.exitCode = 1;
}
