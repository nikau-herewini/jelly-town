import type { Parcel, Point, Rect, StreetPlan } from '../../src/generation/streets/types.ts';
import type { SurveyPose } from './street-stations.ts';
const NS = 'http://www.w3.org/2000/svg';
export const districtInk: Record<string, string> = {
  Crime: '#bba276',
  Romance: '#b98e80',
  Action: '#8b9d95',
  Horror: '#a698b1',
  'Science Fiction': '#76a9a9',
  Mixed: '#a5a58b',
};
function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}
function label(x: number, y: number, s: string, size: number, ink = '#314b42') {
  const node = el('text', { x, y, fill: ink, 'font-size': size, 'font-family': 'monospace' });
  node.textContent = s;
  return node;
}
const points = (coords: Point[]) => coords.map(([x, , z]) => `${x},${z}`).join(' ');
// A reproducible BFS example route, not a shortest-distance or navigation claim.
export function trace(plan: StreetPlan, lot: Parcel | undefined) {
  if (!lot || !plan.arrival) return { coords: [] as Point[], metres: 0 };
  const nodes = new Map(plan.nodes.map((n) => [n.id, n.at]));
  const next = new Map<string, string[]>();
  for (const { a, b } of plan.edges) {
    if (!next.has(a)) next.set(a, []);
    if (!next.has(b)) next.set(b, []);
    next.get(a)!.push(b);
    next.get(b)!.push(a);
  }
  const queue = [plan.arrival],
    seen = new Map<string, string | null>([[plan.arrival, null]]);
  for (let i = 0; i < queue.length && !seen.has(lot.terminal); i++)
    for (const k of next.get(queue[i]) || [])
      if (!seen.has(k)) {
        seen.set(k, queue[i]);
        queue.push(k);
      }
  if (!seen.has(lot.terminal)) return { coords: [] as Point[], metres: 0 };
  const coords: Point[] = [];
  let n: string | null = lot.terminal,
    cm = 0;
  while (n !== null) {
    const p = nodes.get(n)!;
    if (coords.length) {
      const q = coords.at(-1)!;
      cm += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    }
    coords.push(p);
    n = seen.get(n) ?? null;
  }
  return { coords: coords.reverse(), metres: cm / 100 };
}
function windowBounds(plan: StreetPlan, pose: SurveyPose | null, whole: boolean): Rect {
  if (!plan.parcels.length || !pose) return [-5000, -2500, 5000, 2500];
  const bounds = plan.parcels.map((p) => p.bounds),
    v = plan.surfaces.flatMap((s) => s.corners);
  const lo = Math.min(...bounds.map((b) => b[0]), ...v.map((p) => p[0])) - 400,
    hi = Math.max(...bounds.map((b) => b[2]), ...v.map((p) => p[0])) + 400;
  const y = Math.min(...bounds.map((b) => b[1])) - 540,
    bottom = Math.max(...bounds.map((b) => b[3])) + 640;
  if (whole) return [lo, y, hi, bottom];
  const w = Math.min(12800, hi - lo),
    x = Math.max(lo, Math.min(hi - w, pose.eye[0] - w / 2));
  return [x, y, x + w, bottom];
}
export function paintMap(
  svg: SVGSVGElement,
  plan: StreetPlan,
  lot: Parcel | undefined,
  pose: SurveyPose | null,
  whole: boolean,
  grid: boolean,
  choose: (key: string) => void,
) {
  svg.replaceChildren();
  const title = el('title', {});
  title.textContent =
    'Street plan in signed centimetres. North up. Dots mark cinema thresholds. Arrow shows camera heading.';
  svg.append(title);
  const [min, z, x1, z1] = windowBounds(plan, pose, whole),
    w = x1 - min,
    h = z1 - z;
  svg.setAttribute('viewBox', `${min} ${z} ${w} ${h}`);
  svg.setAttribute('xmlns', NS);
  svg.dataset.mode = whole ? 'whole' : 'detail';
  svg.setAttribute('width', String(Math.round(whole ? Math.max(900, w * 0.055) : 900)));
  svg.setAttribute('height', String(Math.round(whole ? Math.max(900 / w, 0.055) * h : (900 * h) / w)));
  svg.append(el('rect', { x: min, y: z, width: w, height: h, fill: '#e4e8d6' }));
  const surfaces = document.createDocumentFragment(),
    plots = document.createDocumentFragment(),
    doors = document.createDocumentFragment();
  const fills = { road: '#a4aba1', pavement: '#faf5e5', crossing: '#efd69a', apron: '#d3d2bf' };
  const blocks = new Map<number, Parcel>();
  for (const s of plan.surfaces)
    surfaces.append(
      el('polygon', {
        points: points(s.corners),
        fill: fills[s.kind],
        stroke: fills[s.kind],
        'stroke-width': 1,
      }),
    );
  svg.append(surfaces);
  for (const p of plan.parcels) {
    const [x0, z0, x1, z1] = p.bounds;
    const selected = p.key === lot?.key;
    const item = JSON.parse(p.key)[1];
    if (!blocks.has(p.block)) blocks.set(p.block, p);
    const rect = el('rect', {
      x: x0,
      y: z0,
      width: x1 - x0,
      height: z1 - z0,
      rx: 20,
      fill: districtInk[p.group] ?? districtInk.Mixed,
      stroke: selected ? '#622c25' : '#4a625a',
      'stroke-width': selected ? 32 : 8,
      'data-plot': p.id,
    });
    const tooltip = el('title', {});
    tooltip.textContent = `${item} · ${p.group} · ${p.id}`;
    rect.append(tooltip);
    rect.addEventListener('click', () => choose(p.key));
    plots.append(rect);
    if (selected) {
      const tag = label(
        x0 + 75,
        p.facing === 1 ? z0 + 200 : z1 - 100,
        String(item).replace('film-', '#'),
        150,
        '#412c1f',
      );
      tag.setAttribute('pointer-events', 'none');
      plots.append(tag);
    }
    doors.append(
      el('circle', {
        cx: p.door[0],
        cy: p.door[2],
        r: selected ? 53 : 32,
        fill: selected ? '#943e2f' : '#314b42',
        'data-door': p.key,
      }),
    );
  }
  svg.append(plots);
  if (grid) {
    const size = plan.regionSize;
    for (let x = Math.ceil(min / size) * size; x < x1; x += size) {
      svg.append(
        el('path', {
          d: `M${x} ${z}V${z1}`,
          stroke: '#5a6864',
          'stroke-width': 10,
          'stroke-dasharray': '60 55',
        }),
      );
      svg.append(label(x + 20, z1 - 110, `x ${x}`, 120));
    }
    for (let y = Math.ceil(z / size) * size; y < z1; y += size)
      svg.append(
        el('path', {
          d: `M${min} ${y}H${x1}`,
          stroke: '#5a6864',
          'stroke-width': 10,
          'stroke-dasharray': '60 55',
        }),
      );
  }
  const route = trace(plan, lot);
  if (route.coords.length)
    svg.append(
      el('polyline', {
        points: points(route.coords),
        fill: 'none',
        stroke: '#9e503c',
        'stroke-width': 31,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      }),
    );
  svg.append(doors);
  const arrival = plan.nodes.find((n) => n.id === plan.arrival);
  if (arrival) {
    const [x, , y] = arrival.at;
    svg.append(
      el('circle', { cx: x, cy: y, r: 62, fill: '#ebc174', stroke: '#243b32', 'stroke-width': 14 }),
    );
  }
  if (pose) {
    const [x, , y] = pose.eye,
      dx = pose.target[0] - x,
      dy = pose.target[2] - y,
      length = Math.hypot(dx, dy) || 1,
      ux = dx / length,
      uy = dy / length;
    svg.append(
      el('polygon', {
        points: `${x + ux * 240},${y + uy * 240} ${x - uy * 68 + ux * 60},${y + ux * 68 + uy * 60} ${x + uy * 68 + ux * 60},${y - ux * 68 + uy * 60}`,
        fill: '#2b4c67',
      }),
      el('circle', { cx: x, cy: y, r: 84, fill: 'none', stroke: '#2b4c67', 'stroke-width': 21 }),
    );
  }
  for (const [i, p] of blocks)
    svg.append(label(p.bounds[0], z + 280, `BLOCK ${String(i + 1).padStart(2, '0')}`, 150));
  svg.append(
    el('path', {
      d: `M${min + 150} ${z1 - 120}v-70h1000v70`,
      stroke: '#314b42',
      'stroke-width': 17,
      fill: 'none',
    }),
    label(min + 1190, z1 - 105, '10 m', 132),
  );
  return route.metres;
}
export function mapAnchors(svg: SVGSVGElement) {
  return [...svg.querySelectorAll<SVGCircleElement>('circle[data-door]')].map((p) => ({
    key: p.dataset.door!,
    at: [Number(p.getAttribute('cx')), Number(p.getAttribute('cy'))],
  }));
}
