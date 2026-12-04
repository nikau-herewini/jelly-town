// Fixed browser paths for the predeclared studio. Endpoints are P02/P03 physical
// thresholds and the P03 pavement centerline, in cm. Browser measurements come
// from the native GL view matrix, not the app, walk kernel, or a fixture RPC.
import { expect } from '@playwright/test';
import { id, stats } from './fixture-browser.mjs';

export const pavement = -510;
export const thresholds = {
  'matinee-01': [-328, 119, -916],
  'matinee-02': [-100, 119, 916],
  'matinee-03': [1592, 119, -916],
};
export const startX = -780;
export const startZ = -370;

export async function pose(page) {
  const p = await page.evaluate(() => window.__p05Fixture.data.pose);
  if (!p) throw new Error('Native GL did not upload a view matrix');
  return { x: p.x * 100, y: p.y * 100, z: p.z * 100, yaw: Math.atan2(p.fx, -p.fz) * 180 / Math.PI,
    pitch: Math.asin(Math.max(-1, Math.min(1, p.fy))) * 180 / Math.PI };
}

function shortest(angle) { return ((angle % 360) + 540) % 360 - 180; }
function desired(at, [x, , z]) { return Math.atan2(x - at.x, at.z - z) * 180 / Math.PI; }
export function errorAt(at, point) { return Math.abs(shortest(desired(at, point) - at.yaw)); }
export const travel = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export async function readyStreet(page) {
  await expect(id(page, 'street')).toBeFocused();
  await expect.poll(async () => {
    const s = await stats(page);
    return s.graphicsContexts > 0 && s.drawCalls > 0 && s.pose !== null;
  }, { timeout: 12_000 }).toBe(true);
  return pose(page);
}

// The 100 ms physics cap can slow a traversal under shared software GL load.
// Stop at the measured endpoint, not an assumed wall-clock walk speed.
async function holdUntil(page, key, condition, leg, timeout = 65_000) {
  const began = performance.now();
  let failure;
  await page.keyboard.down(key);
  try { await page.waitForFunction(condition.test, condition.arg, { timeout }); }
  catch (error) { failure = error; }
  finally { await page.keyboard.up(key); }
  const last = await pose(page).catch(() => null);
  if (failure) {
    const end = last?.[leg.axis] ?? null;
    const gap = end === null ? null : leg.target - end;
    const remaining = gap === null ? null : leg.axis === 'yaw' ? Math.abs(shortest(gap)) : Math.abs(gap);
    failure.fixtureLeg = { ...leg, key, end, remaining, unit: leg.axis === 'yaw' ? 'degrees' : 'cm',
      elapsedMs: Math.round(performance.now() - began), limitMs: timeout };
    throw failure;
  }
  if (!last) throw new Error('Native GL lost the measured endpoint');
  return last;
}

export async function turn(page, angle) {
  const before = await pose(page);
  const delta = shortest(angle - before.yaw);
  if (Math.abs(delta) < 4) return before;
  const key = delta < 0 ? 'ArrowLeft' : 'ArrowRight';
  // Stop just before the goal to account for the real keyup delivery, then
  // measure the actual facing, not the amount of wall-clock time spent turning.
  return holdUntil(page, key, { arg: [before.yaw, delta], test: ([yaw, delta]) => {
    const { fx, fz } = window.__p05Fixture.data.pose;
    const current = Math.atan2(fx, -fz) * 180 / Math.PI;
    const turned = ((current - yaw) % 360 + 540) % 360 - 180;
    return Math.sign(delta) * turned >= Math.min(Math.abs(delta) - 1, 177);
  } }, { axis: 'yaw', from: before.yaw, target: angle });
}

export async function approach(page, movie) {
  const target = thresholds[movie];
  const p = await pose(page);
  const approximate = await turn(page, desired(p, target));
  // Turn first with the keys, then sight the 3D centre of the threshold with
  // actual pointer deltas. Horizontal facing alone does not establish eligibility.
  const pitch = Math.atan2(target[1] - approximate.y, Math.hypot(target[0] - approximate.x, target[2] - approximate.z)) * 180 / Math.PI;
  const dx = Math.round(shortest(desired(approximate, target) - approximate.yaw) / 0.18);
  const dy = Math.round((approximate.pitch - pitch) / 0.18);
  if ((dx || dy) && !(await stats(page)).locked) {
    await drag(page, dx, dy);
    await expect.poll(async () => Math.abs((await pose(page)).pitch - pitch)).toBeLessThan(1);
  }
  return pose(page);
}

export async function traverse(page, x, key = 'w') {
  const initial = await pose(page);
  if (Math.abs(initial.x - x) <= 14) return initial;
  return holdUntil(page, key, { arg: [x, Math.sign(x - initial.x)], test: ([x, direction]) =>
    direction * (window.__p05Fixture.data.pose.x * 100 - x) >= -12 }, { axis: 'x', from: initial.x, target: x });
}

export async function facePavement(page) {
  const turned = await turn(page, 90);
  const dx = Math.round(shortest(90 - turned.yaw) / 0.18);
  if (dx) {
    await drag(page, dx, 0);
    await expect.poll(async () => Math.abs(shortest(90 - (await pose(page)).yaw))).toBeLessThan(0.25);
  }
  return pose(page);
}

export async function walkToZ(page, z, key) {
  const initial = await pose(page);
  const direction = Math.sign(z - initial.z);
  if (!direction) return initial;
  return holdUntil(page, key, { arg: [z, direction], test: ([z, direction]) =>
    direction * (window.__p05Fixture.data.pose.z * 100 - z) >= 0 }, { axis: 'z', from: initial.z, target: z });
}

export async function reachPavement(page) {
  await facePavement(page);
  return walkToZ(page, pavement + 6, 'a');
}

// Normal and reduced visual evidence use the same physical route and target.
export async function copperPath(page) {
  await reachPavement(page);
  await traverse(page, thresholds['matinee-01'][0]);
  const p = await approach(page, 'matinee-01');
  expect(errorAt(p, thresholds['matinee-01']), 'look toward Copper Ticket threshold').toBeLessThan(12);
  return p;
}

export async function drag(page, dx, dy) {
  const canvas = id(page, 'street');
  const box = await canvas.boundingBox();
  if (!box || Math.abs(dx) > box.width / 2 - 10 || Math.abs(dy) > box.height / 2 - 10) throw new Error('Drag outside street bounds');
  const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  try { await page.mouse.move(x + dx, y + dy); }
  finally { await page.mouse.up(); }
}

export async function trackPreview(page) {
  await page.evaluate(() => {
    const samples = [];
    const transitions = [];
    let playEvents = 0, playingEvents = 0;
    const play = event => { if (event.target instanceof HTMLVideoElement) playEvents++; };
    const playing = event => { if (event.target instanceof HTMLVideoElement) playingEvents++; };
    document.addEventListener('play', play, true);
    document.addEventListener('playing', playing, true);
    const start = performance.now();
    const safeFocus = () => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName;
    const visible = name => {
      const el = document.querySelector(`[data-testid="${name}"]`);
      return el?.getClientRects().length && getComputedStyle(el).visibility === 'visible' ? el : null;
    };
    const snapshot = () => ({ atMs: Math.round(performance.now() - start), focus: safeFocus(),
      preview: visible('preview')?.textContent ?? '', details: !!visible('details'), watch: !!visible('stop') });
    let last = '';
    function sample() {
      const state = snapshot();
      const stateKey = JSON.stringify([state.focus, state.preview, state.details, state.watch]);
      if (stateKey !== last) transitions.push(state);
      last = stateKey;
    }
    let frame;
    function observeFrame() {
      const { pose } = window.__p05Fixture.data;
      if (pose) samples.push({ atMs: Math.round(performance.now() - start), ...pose });
      frame = requestAnimationFrame(observeFrame);
    }
    observeFrame();
    const changes = new MutationObserver(sample);
    changes.observe(document.body, { subtree: true, attributeFilter: ['class', 'hidden', 'inert', 'style'],
      childList: true, characterData: true });
    document.addEventListener('focusin', sample);
    sample();
    window.__p05Fixture.stopPreviewTracker = () => {
      cancelAnimationFrame(frame);
      changes.disconnect();
      document.removeEventListener('focusin', sample);
      document.removeEventListener('play', play, true);
      document.removeEventListener('playing', playing, true);
      sample();
      return { samples, transitions, playEvents, playingEvents };
    };
  });
}

export async function previewTiming(page, movie) {
  const trace = await page.evaluate(() => window.__p05Fixture.stopPreviewTracker());
  const target = thresholds[movie.id];
  function eligible(sample) {
    const dx = target[0] - 100 * sample.x, dy = target[1] - 100 * sample.y, dz = target[2] - 100 * sample.z;
    const distance = Math.hypot(dx, dy, dz);
    return distance <= 550 && (sample.fx * dx + sample.fy * dy + sample.fz * dz) / distance >= Math.cos(Math.PI / 15);
  }
  const firstPreview = trace.transitions.find(state => state.preview.includes(movie.title));
  let firstEligible = null;
  let previous;
  for (const sample of trace.samples) {
    if (firstPreview && sample.atMs > firstPreview.atMs) break;
    if (!eligible(sample)) firstEligible = null;
    else if (!firstEligible) firstEligible = { sample, previous: previous ?? sample };
    previous = sample;
  }
  return { samples: trace.samples.length, previewAppearances: trace.transitions.filter(state => state.preview).length,
    detailsTransitions: trace.transitions.filter(state => state.details).length,
    focusStayedOnStreet: trace.transitions.every(state => state.focus === 'street'),
    wrongTitles: trace.transitions.filter(state => state.preview && !state.preview.includes(movie.title)).length,
    // The last pre-eligibility and first eligible browser samples bound the time. Do not
    // claim a hard 450 ms boundary from sampled frames; the kernel exercises it exactly.
    earliestDwellMs: firstEligible && firstPreview ? firstPreview.atMs - firstEligible.sample.atMs : null,
    latestDwellMs: firstEligible && firstPreview ? firstPreview.atMs - firstEligible.previous.atMs : null };
}
