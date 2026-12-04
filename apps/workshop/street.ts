import './workshop.css';
import './street.css';
import { buildStreet } from '../../src/generation/streets/plan.ts';
import { parcelQuery } from '../../src/generation/streets/regions.ts';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import type { StreetPlan, StreetRow } from '../../src/generation/streets/types.ts';
import { createStreetPreview } from '../../src/rendering/street-preview/index.ts';
import { fixtures, mediaKey, names, posterId, type FixtureName } from './fixtures/streets.ts';
import { districtInk, paintMap, mapAnchors } from './street-map.ts';
import { poseFor, stationNames, type StationName, type SurveyPose } from './street-stations.ts';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('preview'),
  map = document.querySelector<SVGSVGElement>('#street-map')!;
const selector = $<HTMLSelectElement>('fixture'),
  catalogue = $<HTMLSelectElement>('catalogue'),
  cover = $('cover');
const buttons = [...document.querySelectorAll<HTMLButtonElement>('button[data-station]')];
const labels: Record<FixtureName, string> = {
  empty: 'Empty library',
  single: 'One film',
  short: 'Short street · 12 films',
  blocks: 'Multi-block street · 250 films',
  restricted: 'Restricted view · 215 films',
};
const cameras: Record<StationName, string> = {
  arrival: 'Arrival square',
  crossing: 'Marked crossing',
  connector: 'Terrace connector',
  far: 'Far end',
  frontage: 'Selected frontage',
};
const art = import.meta.glob<string>('./fixtures/art/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const titleOf = (r: StreetRow) => r.input.title?.normalize('NFC').trim() || 'Untitled film';
const text = (id: string, value: string) => {
  $(id).textContent = value;
};
const nextTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function latch() {
  let release!: () => void;
  const promise = new Promise<void>((r) => {
    release = r;
  });
  return { promise, release };
}
let preview: ReturnType<typeof createStreetPreview> | null = null;
try {
  preview = createStreetPreview(canvas);
} catch {
  /* The catalogue, planner and map do not require WebGL. */
}
let fixture: FixtureName = 'short',
  epoch = 0,
  paint = 0,
  discarded = 0,
  discardedPaints = 0,
  slices = 0;
let phase: 'directory' | 'ready' = 'directory',
  selected: string | null = null,
  desired: StationName = 'arrival',
  station: StationName = 'arrival';
let whole = false,
  grid = false,
  lost = false,
  closed = false;
let pose: SurveyPose | null = null;
let rows = new Map<string, StreetRow>(),
  published: StreetPlan | null = null,
  candidate: StreetPlan | null = null;
let requests = new Set<string>(),
  images = new Map<string, Promise<HTMLImageElement>>();
let lastDraw: Promise<void> = Promise.resolve();
const jobs = new Map<number, Promise<void>>(),
  gates = new Map<number, ReturnType<typeof latch>>();
function overlay(message: string) {
  cover.textContent = message;
  cover.hidden = !message;
}
function failure() {
  overlay('The street view could not be drawn. The film directory remains available.');
}
function ownsView(ticket: number, stamp: number) {
  return !closed && epoch === ticket && paint === stamp;
}
function present(action: Promise<void>) {
  const ticket = epoch,
    stamp = paint;
  void action.catch(() => {
    if (ownsView(ticket, stamp)) failure();
  });
}
function pickInfo() {
  const row = selected ? rows.get(selected) : undefined,
    p = published?.parcels.find((l) => l.key === selected);
  text('case-title', row ? titleOf(row) : 'No films');
  catalogue.value = selected ?? '';
  text('number', row ? `STUDY / ${row.input.itemId.toUpperCase()}` : 'EMPTY CATALOGUE');
  text('group', p?.group ?? '—');
  text('collection', p?.collection?.replaceAll('-', ' ') ?? '—');
  text('lot', p ? `Block ${p.block + 1}, slot ${p.slot + 1}` : '—');
  if (!published) {
    text('route', '—');
    text('measurements', 'No plan published.');
  }
}
function updateMap() {
  $('grid').setAttribute('aria-pressed', String(grid));
  $('extent').setAttribute('aria-pressed', String(whole));
  text('extent', whole ? 'Zoom to station' : 'Show whole street');
  if (!published) {
    map.replaceChildren();
    text('map-note', 'AWAITING PLAN');
    return;
  }
  const p = published.parcels.find((l) => l.key === selected);
  const route = paintMap(map, published, p, pose, whole, grid, (k) => {
    present(select(k));
  });
  text('route', p ? `${route.toFixed(1)} m from arrival` : '—');
  text('map-note', whole ? 'FULL EXTENT · SCROLL TO EXPLORE' : 'STATION DETAIL');
  text(
    'measurements',
    `${published.rule} · signed cm\n${published.parcels.length} reservations · ${published.edges.length} walk segments\n${Object.keys(published.regions).length} occupied region cells${p ? `\n\nDoor XYZ: ${p.door.join(', ')}\nStanding point: ${p.stop.join(', ')}\nOwner cell: ${p.owner.join(', ')}\nFrontage: ${p.plot.width / 100} m` : ''}`,
  );
}
function reportMode() {
  for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.station === station));
  text('camera-note', `${cameras[station]} · 1.65 m eye level`);
  text('case-ref', `SURVEY / ${fixture.toUpperCase()}`);
}
async function imageFor(row: StreetRow) {
  const id = posterId(row);
  if (!id) return null;
  requests.add(mediaKey(row));
  let result = images.get(id);
  if (!result) {
    const img = new Image();
    img.src = art[`./fixtures/art/${id}.png`];
    result = img.decode().then(() => img);
    images.set(id, result);
  }
  return result;
}
async function draw(plan: StreetPlan, stamp: number, ticket: number, mode: StationName) {
  const p = plan.parcels.find((l) => l.key === selected),
    nextPose = poseFor(plan, mode, p);
  if (nextPose && preview && !lost) {
    const [x, , z] = nextPose.eye;
    const near = parcelQuery(plan, [x - 9800, z - 9800, x + 9800, z + 9800])
      .sort(
        (a, b) =>
          Math.hypot(a.origin[0] - x, a.origin[2] - z) - Math.hypot(b.origin[0] - x, b.origin[2] - z),
      )
      .slice(0, 12);
    const entries = await Promise.all(
      near.map(async (parcel) => {
        const row = rows.get(parcel.key);
        if (!row) throw Error('Parcel outside active catalogue');
        return { parcel, building: composeBuilding(row.input, parcel.plot), poster: await imageFor(row) };
      }),
    );
    if (!ownsView(ticket, stamp)) {
      discardedPaints++;
      return;
    }
    preview.show(plan, entries, nextPose);
  } else if (stamp === paint && ticket === epoch) preview?.clear();
  if (closed || ticket !== epoch || stamp !== paint) return;
  pose = nextPose;
  published = plan;
  phase = 'ready';
  station = mode;
  pickInfo();
  reportMode();
  updateMap();
  overlay(
    !pose
      ? 'No authorised films. No street or plots were generated.'
      : !preview || lost
        ? 'WebGL 2 is unavailable. Use the film directory and the plan below.'
        : '',
  );
  text(
    'directory-status',
    plan.parcels.length
      ? `${rows.size} films available · survey ready.`
      : 'Empty library. No invented listings.',
  );
}
function requestDraw() {
  if (!candidate) return Promise.resolve();
  const stamp = ++paint,
    ticket = epoch;
  lastDraw = draw(candidate, stamp, ticket, desired).catch((error) => {
    // Late failures have no more authority to replace the current view than late successes.
    if (ownsView(ticket, stamp)) throw error;
    discardedPaints++;
  });
  return lastDraw;
}
async function select(key: string) {
  if (!rows.has(key)) throw Error('Film outside current directory');
  selected = key;
  pickInfo();
  desired = 'frontage';
  await requestDraw();
}
async function changeStation(mode: StationName) {
  if (!stationNames.includes(mode)) throw Error('Unknown camera station');
  desired = mode;
  await requestDraw();
}
async function load(name: FixtureName, options: { hold?: boolean } = {}) {
  if (!names.includes(name)) throw Error('Unknown catalogue');
  const ticket = ++epoch;
  // Keep at most one delayed prior job for the explicit late-result control. Normal jobs cancel at their next slice.
  for (const [id, g] of gates) if (id < ticket - 1) g.release();
  paint++;
  fixture = name;
  selector.value = name;
  published = candidate = null;
  pose = null;
  phase = 'directory';
  slices = 0;
  grid = whole = false;
  station = desired = 'arrival';
  requests = new Set();
  images = new Map();
  preview?.clear();
  const input = fixtures[name];
  rows = new Map(input.map((r) => [mediaKey(r), r]));
  selected = input.length ? mediaKey(input[0]) : null;
  catalogue.replaceChildren(...input.map((r) => new Option(titleOf(r), mediaKey(r))));
  catalogue.disabled = !input.length;
  pickInfo();
  reportMode();
  updateMap();
  text('count', String(input.length));
  text('directory-status', `${rows.size} films available · planning in slices.`);
  overlay('Survey in progress. The directory is available now.');
  const firstSlice = latch(),
    gate = options.hold ? latch() : null;
  if (gate) gates.set(ticket, gate);
  const job = (async () => {
    try {
      await nextTurn();
      const work = buildStreet(input);
      let step = work.next();
      if (!step.done && ticket === epoch) slices++;
      firstSlice.release();
      if (gate) await gate.promise;
      while (!step.done) {
        await nextTurn();
        if (ticket !== epoch || closed) {
          discarded++;
          return;
        }
        step = work.next();
        if (!step.done) slices++;
      }
      if (ticket !== epoch || closed) {
        discarded++;
        return;
      }
      candidate = step.value;
      await requestDraw();
      if (ticket !== epoch || closed) return;
      let frame: Promise<void>;
      do {
        frame = lastDraw;
        await frame;
      } while (ticket === epoch && frame !== lastDraw);
    } finally {
      firstSlice.release();
      gates.delete(ticket);
      jobs.delete(ticket);
    }
  })();
  jobs.set(ticket, job);
  void job.catch(() => {
    if (ticket === epoch && !closed) failure();
  });
  return gate ? firstSlice.promise : job;
}
async function release() {
  const waiting = [...jobs.values()];
  for (const g of gates.values()) g.release();
  await Promise.all(waiting);
}
function environment() {
  if (!preview) return { version: 'unavailable', renderer: 'unavailable' };
  const gl = canvas.getContext('webgl2');
  if (!gl) return { version: 'unavailable', renderer: 'unavailable' };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    version: String(gl.getParameter(gl.VERSION)),
    renderer: String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)),
  };
}
for (const name of names) selector.add(new Option(labels[name], name));
selector.addEventListener('change', () => {
  present(load(selector.value as FixtureName));
});
catalogue.addEventListener('change', () => {
  present(select(catalogue.value));
});
for (const b of buttons)
  b.addEventListener('click', () => {
    present(changeStation(b.dataset.station as StationName));
  });
$('extent').addEventListener('click', () => {
  whole = !whole;
  updateMap();
});
$('grid').addEventListener('click', () => {
  grid = !grid;
  updateMap();
});
for (const [name, ink] of Object.entries(districtInk)) {
  const item = document.createElement('span'),
    swatch = document.createElement('i');
  swatch.style.backgroundColor = ink;
  item.append(swatch, name);
  $('districts').append(item);
}
canvas.addEventListener('webglcontextlost', () => {
  lost = true;
  overlay('Street graphics unavailable. The directory and survey map still work.');
});
canvas.addEventListener('webglcontextrestored', () => {
  lost = false;
  present(requestDraw());
});
const ready = load('short');
Object.assign(window, {
  p03: {
    ready,
    load,
    release,
    select,
    station: changeStation,
    // Audit-only, one description at a time on explicit request. No off-screen movie is rendered or fetched.
    describe: (key: string) => {
      const row = rows.get(key),
        lot = published?.parcels.find((p) => p.key === key);
      return row && lot ? composeBuilding(row.input, lot.plot) : null;
    },
    snapshot: () => ({
      fixture,
      phase,
      pose: pose ? structuredClone(pose) : null,
      ids: [...rows.keys()],
      selected,
      epoch,
      discarded,
      discardedPaints,
      station,
      slices,
      requestedArt: [...requests],
    }),
    plan: () => (published ? structuredClone(published) : null),
    mapAnchors: () => mapAnchors(map),
    anchors: () => preview?.anchors() ?? [],
    stats: () => preview?.stats() ?? null,
    environment,
  },
});
window.addEventListener(
  'pagehide',
  (e) => {
    if (!e.persisted) {
      closed = true;
      epoch++;
      paint++;
      for (const g of gates.values()) g.release();
      preview?.dispose();
      preview = null;
    }
  },
  { once: true },
);
