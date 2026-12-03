import './workshop.css';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import { FAMILIES } from '../../src/generation/buildings/types.ts';
import type { Family } from '../../src/generation/buildings/types.ts';
import { createPreview } from '../../src/rendering/building-preview/index.ts';
import type { PreviewMode } from '../../src/rendering/building-preview/index.ts';
import { cases, familyNames } from './fixtures/cases.ts';
import { inspectBuilding } from './geometry.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('preview'),
  failure = $('failure'),
  family = $<HTMLSelectElement>('family'),
  picker = $<HTMLSelectElement>('case');
const images = import.meta.glob<string>('./fixtures/art/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const records = cases.map((c) => composeBuilding(c.input, c.plot)),
  ids = cases.map((c) => c.id);
const cameras: Record<PreviewMode, string> = {
  street: 'Eye level · 1.65 m',
  silhouette: 'Study model · fixed three-quarter view',
  lineup: 'Five plots · shared scale',
};
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('button[data-mode]')];
let view: ReturnType<typeof createPreview> | undefined;
let active = 0,
  ticket = 0,
  mode: PreviewMode = 'street';
function showError(message: string) {
  failure.hidden = false;
  failure.textContent = message;
}
function populate(f: Family) {
  picker.replaceChildren(
    ...cases
      .filter((c) => c.family === f)
      .map(
        (c) => new Option(`${String(c.number).padStart(2, '0')} · ${records[ids.indexOf(c.id)].title}`, c.id),
      ),
  );
}
for (const f of FAMILIES) family.add(new Option(familyNames[f], f));
populate(FAMILIES[0]);
function text(id: string, s: string) {
  $(id).textContent = s;
}
function describe() {
  const c = cases[active],
    b = records[active];
  if (family.value !== c.family || picker.options[0]?.value !== c.family + '-01') {
    family.value = c.family;
    populate(c.family);
  }
  picker.value = c.id;
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  text('case-title', b.title);
  text('number', `PLATE ${String(c.number).padStart(2, '0')} / 20`);
  text('frontage', `${b.plot.width / 100} m`);
  text('art-source', b.art ? `${b.art.width} x ${b.art.height} · original PNG` : 'Labelled placeholder');
  text('colour', b.palette.source === 'family' ? 'Family fallback' : b.palette.swatch + ' · tagged DC');
  $('swatches').replaceChildren(
    ...['wall', 'secondary', 'roof', 'accent', 'trim'].map((k) => {
      const el = document.createElement('i');
      el.title = k;
      el.style.background = b.palette.colors[k as keyof typeof b.palette.colors];
      return el;
    }),
  );
  text('case-ref', mode === 'lineup' ? 'FIVE FAMILIES' : c.id.toUpperCase());
  text('camera-note', cameras[mode]);
  const inspected = inspectBuilding(b);
  text(
    'inspector',
    inspected.errors.length
      ? inspected.errors.join('\n')
      : `${b.parts.length} parts · ${inspected.intendedContacts} supported contacts · no structural errors`,
  );
  const shape = (p: typeof b.door) => `${p.host} [${p.at.join(', ')}] ${p.width} x ${p.height}`;
  text(
    'digest-info',
    `Recipe: ${b.composition}\n${b.rules.building} / ${b.rules.palette}\n\nAnchors, cm (X / bottom Y / Z)\nDoor: ${shape(b.door)}\nPoster: ${shape(b.poster)}\nSign: ${shape(b.sign)}\n${b.clearance.width} cm wide clear entry\n\nFallbacks: ${b.diagnostics.join(', ') || 'none'}`,
  );
}
async function source(i: number) {
  const id = cases[i].posterId;
  if (!id) return null;
  const img = new Image();
  img.src = images[`./fixtures/art/${id}.png`];
  await img.decode();
  const art = records[i].art;
  if (!art || img.naturalWidth !== art.width || img.naturalHeight !== art.height)
    throw Error('Fixture art and descriptor disagree.');
  return img;
}
async function select(id: string, next: PreviewMode) {
  const index = ids.indexOf(id);
  if (index < 0 || !Object.hasOwn(cameras, next)) throw Error('Unknown Workshop study or camera');
  const stamp = ++ticket;
  active = index;
  mode = next;
  describe();
  if (!view) return;
  const indices =
    next === 'lineup'
      ? FAMILIES.map((f) => cases.findIndex((c) => c.family === f && c.number === cases[index].number))
      : [index];
  const entries = await Promise.all(
    indices.map(async (i) => ({
      building: records[i],
      poster: next === 'silhouette' ? null : await source(i),
    })),
  );
  if (stamp !== ticket) return;
  view.show(entries, next);
  failure.hidden = true;
}
const choose = (id: string, m: PreviewMode) => {
  void select(id, m).catch(() =>
    showError('This study could not be drawn. Try another plate or reload the Workshop.'),
  );
};
family.addEventListener('change', () => {
  populate(family.value as Family);
  choose(picker.value, mode);
});
picker.addEventListener('change', () => choose(picker.value, mode));
$('prev').addEventListener('click', () => choose(ids[(active + ids.length - 1) % ids.length], mode));
$('next').addEventListener('click', () => choose(ids[(active + 1) % ids.length], mode));
for (const button of modeButtons)
  button.addEventListener('click', () => choose(ids[active], button.dataset.mode as PreviewMode));
canvas.addEventListener('webglcontextlost', () =>
  showError('3D context lost. The fixture index and descriptor remain available. Reload to retry.'),
);
canvas.addEventListener('webglcontextrestored', () => choose(ids[active], mode));
function environment() {
  const gl = canvas.getContext('webgl2');
  if (!gl) return { vendor: 'unavailable', renderer: 'unavailable', version: 'unavailable' };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    vendor: String(gl.getParameter(ext?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR)),
    renderer: String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)),
    version: String(gl.getParameter(gl.VERSION)),
  };
}
async function init() {
  describe();
  try {
    view = createPreview(canvas);
    await select(ids[0], 'street');
  } catch {
    showError(
      'WebGL 2 is unavailable, or a fixture could not be drawn. You can still inspect the study index and dimensions.',
    );
  }
}
const ready = init();
// Internal, read-only evidence hooks. There is no route into these from the media client.
Object.assign(window, {
  p02: {
    ready,
    ids: [...ids],
    select,
    descriptors: () => structuredClone(records),
    environment,
    stats: () => view?.stats(),
    posterFit: () => view?.posterFit(),
    inspectGeometry: () => view?.inspectGeometry(),
    clear: () => {
      ticket++;
      view?.clear();
    },
  },
});
window.addEventListener(
  'pagehide',
  (e) => {
    if (!e.persisted) {
      ticket++;
      view?.dispose();
      view = undefined;
    }
  },
  { once: true },
);
