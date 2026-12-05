import { titles } from '../p01/lab-guard.mjs';
import { planStreet } from '../../src/generation/streets/plan.ts';
import { composeMovieBuilding } from '../../src/media/movie-building.ts';
import { createWalkScene } from '../../src/interaction/index.ts';
import { setTimeout as sleep } from 'node:timers/promises';
import { check, round } from './live-guard.mjs';
import { counters, tid, wait } from './live-browser.mjs';

const shortest = a => ((a % 360) + 540) % 360 - 180;
const degrees = a => a * 180 / Math.PI;
const pose = p => tid(p, 'street').evaluate(c => JSON.parse(c.dataset.worldPose));

async function drag(p, x, y) {
  const box = await tid(p, 'street').boundingBox();
  check(box && box.width > 100 && box.height > 100, 'street did not have usable drag dimensions');
  const steps = Math.max(1, Math.ceil(Math.abs(x) / (box.width / 2 - 16)), Math.ceil(Math.abs(y) / (box.height / 2 - 16)));
  const originX = Math.floor(box.x + box.width / 2), originY = Math.floor(box.y + box.height / 2);
  for (let i = 0; i < steps; i++) {
    const dx = Math.round(x * (i + 1) / steps) - Math.round(x * i / steps);
    const dy = Math.round(y * (i + 1) / steps) - Math.round(y * i / steps);
    await p.mouse.move(originX, originY);
    await p.mouse.down();
    try { await p.mouse.move(originX + dx, originY + dy); }
    finally { await p.mouse.up(); }
  }
}
async function aim(p, yaw, pitch) {
  const was = await pose(p);
  const x = shortest(yaw - was.yaw) / 0.18, y = (was.pitch - pitch) / 0.18;
  if (Math.abs(x) <= 1 && Math.abs(y) <= 1) return;
  await drag(p, x, y);
  await wait(async () => { const s = await pose(p); return Math.abs(shortest(s.yaw - yaw)) < 1 && Math.abs(s.pitch - pitch) < 1; }, 'real drag did not turn toward the target');
}
async function walkAxis(p, axis, goal) {
  const was = await pose(p), delta = goal - was[axis];
  if (Math.abs(delta) < 12) return;
  const direction = Math.sign(delta);
  await aim(p, axis === 'x' ? direction > 0 ? 90 : 270 : direction > 0 ? 180 : 0, 0);
  await p.keyboard.down('w');
  try {
    await p.waitForFunction(([axis, goal, direction]) => {
      const c = document.querySelector('[data-testid="street"]');
      const s = JSON.parse(c.dataset.worldPose);
      return (s[axis] - goal) * direction >= -10;
    }, [axis, goal, direction], { timeout: 45_000 });
  } catch {
    const left = await pose(p).then(s => Math.round(Math.abs(goal - s[axis])), () => null);
    check(false, `spatial ${axis} leg did not complete (${left ?? 'unknown'} cm remaining)`);
  } finally { await p.keyboard.up('w'); }
}

export async function explore(h) {
  const { p } = h;
  // Stock has its own tab. Give the spatial task the foreground before sending keys.
  await p.bringToFront();
  await tid(p, 'explore').click();
  await tid(p, 'street').waitFor();
  await wait(() => p.evaluate(() => document.hasFocus() && document.activeElement?.getAttribute('data-testid') === 'street'), 'spatial surface never received input focus');
  await wait(async () => { const s = await counters(p); return s.created > 0 && s.contextHealthy && s.draws > 0 && s.callbacks > 0; }, 'real opted-in street did not draw');
}

export async function spatialDetails(h, ids, id, beforeOpen) {
  const { p, log, lab } = h;
  const movies = new Map(log.pages.flatMap(batch => batch.items).filter(i => [...ids.values()].includes(i.id)).map(i => [i.id, i]));
  const serverId = lab.state.serverId;
  const plan = planStreet([...movies.values()].map(movie => ({ input: { serverId, itemId: movie.id, genres: movie.genres, title: movie.title, year: movie.year } })));
  const entries = plan.parcels.map(parcel => ({ parcel, building: composeMovieBuilding(serverId, movies.get(JSON.parse(parcel.key)[1]), parcel.plot) }));
  const scene = createWalkScene(plan, entries);
  const target = scene.doors.find(d => d.itemId === id);
  check(target && scene.arrival && plan.parcels.every(p => p.block === 0), 'no route to the real permitted street door');
  const title = movies.get(id).title;
  check(titles.includes(title), 'unexpected movie selected for spatial playback');
  // Cross at the designated crossing if this door is on the other side. Then
  // follow the pavement to the door's actual transformed centreline.
  await walkAxis(p, 'z', target.facing > 0 ? scene.arrival[2] : -scene.arrival[2]);
  await walkAxis(p, 'x', target.center[0]);
  const current = await pose(p), [x, y, z] = target.center;
  await aim(p, degrees(Math.atan2(x - current.x, current.z - z)), degrees(Math.atan2(y - current.y, Math.hypot(x - current.x, z - current.z))));
  const previewReady = async () => (await tid(p, 'street').getAttribute('data-world-preview')) === id && await tid(p, 'preview').isVisible();
  await wait(previewReady, 'real dwell did not select the expected spatial door');
  check(!await tid(p, 'details').isVisible() && !h.infoRequests.length, 'the preview activated without a deliberate input');
  if (beforeOpen) await beforeOpen(previewReady);
  await p.keyboard.press('e');
  await wait(() => tid(p, 'details').isVisible(), 'spatial details did not open after E');
  check((await tid(p, 'details').innerText()).includes(title), 'explicit street action did not open the matching details');
  await wait(() => p.evaluate(() => !document.pointerLockElement), 'spatial entry did not release pointer lock');
  return { via: 'spatial-preview', action: 'E', matched: true };
}

export async function watchAndReturnToStreet(h, ids, id, play, output) {
  const { p } = h;
  const surface = await tid(p, 'street').elementHandle();
  check(surface, 'missing native street canvas');
  let forwardHeld = false;
  const surfaceState = () => p.evaluate(original => {
    const canvas = document.querySelector('[data-testid="street"]');
    return { sameCanvas: original === canvas, focused: !!canvas && document.activeElement === canvas,
      active: canvas?.dataset.worldActive === 'true', locked: !!document.pointerLockElement };
  }, surface);
  const poseDelta = (a, b) => ({ positionCm: round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)),
    angleDegrees: round(Math.max(Math.abs(shortest(b.yaw - a.yaw)), Math.abs(b.pitch - a.pitch))) });
  try {
    output.stage = 'spatial-entry-with-lock';
    output.entry = await spatialDetails(h, ids, id, async previewReady => {
      await tid(p, 'capture').click();
      await wait(async () => (await surfaceState()).locked && (await counters(p)).lockEntries === 1,
        'genuine pointer lock was not acquired', 4000);
      await wait(previewReady, 'real dwell did not recover after pointer lock');
      // Keep one real movement key down across E, playback, Stop and Back.
      forwardHeld = true;
      await p.keyboard.down('w');
    });
    const pausedPose = await pose(p), pausedCounters = await counters(p);
    check(pausedCounters.contextHealthy && pausedCounters.lockEntries === 1, 'street context or pointer lock evidence missing');
    await play();
    output.stage = 'healthy-street-return';
    await tid(p, 'details').waitFor();
    await p.keyboard.press('Escape');
    await wait(async () => { const s = await surfaceState(); return s.sameCanvas && s.focused && s.active && !s.locked; },
      'Back did not restore focus to the original unlocked street');
    const firstDelta = poseDelta(pausedPose, await pose(p));
    const still = await counters(p);
    await sleep(450);
    const resumed = await counters(p), afterHold = poseDelta(pausedPose, await pose(p));
    check(firstDelta.positionCm === 0 && firstDelta.angleDegrees === 0 && afterHold.positionCm === 0 && afterHold.angleDegrees === 0 &&
      resumed.callbacks > still.callbacks && resumed.contextHealthy && resumed.created === pausedCounters.created && resumed.loss === pausedCounters.loss &&
      resumed.lockEntries === 1 && !(await surfaceState()).locked, 'street moved, replaced its context or recaptured the pointer on return');
    await p.keyboard.up('w');
    forwardHeld = false;
    const beforeTurn = await pose(p);
    await p.keyboard.down('ArrowRight');
    try {
      await wait(async () => poseDelta(beforeTurn, await pose(p)).angleDegrees >= 5 && (await counters(p)).draws > resumed.draws,
        'restored street did not render a new keyboard turn', 3500);
    } finally { await p.keyboard.up('ArrowRight'); }
    const turn = poseDelta(beforeTurn, await pose(p));
    const end = await surfaceState();
    check(end.sameCanvas && end.focused && !end.locked && (await counters(p)).lockEntries === 1 && turn.positionCm === 0,
      'restored street lost focus, reacquired capture or retained movement');
    output.streetReturn = { sameCanvas: true, focusRestored: true, sameContext: true, heldMovementCanceled: true,
      displacementCm: afterHold.positionCm, automaticLockEntries: 0, turnDegrees: turn.angleDegrees };
  } finally {
    if (forwardHeld) await p.keyboard.up('w').catch(() => {});
    await surface.dispose().catch(() => {});
  }
}
