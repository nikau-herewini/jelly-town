import { titles } from '../p01/lab-guard.mjs';
import { planStreet } from '../../src/generation/streets/plan.ts';
import { composeMovieBuilding } from '../../src/media/movie-building.ts';
import { createWalkScene } from '../../src/interaction/index.ts';
import { check } from './live-guard.mjs';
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
    }, [axis, goal, direction], { timeout: 22_000 });
  } finally { await p.keyboard.up('w'); }
}

export async function explore(h) {
  const { p } = h;
  await tid(p, 'explore').click();
  await tid(p, 'street').waitFor();
  await wait(async () => { const s = await counters(p); return s.created > 0 && s.contextHealthy && s.draws > 0 && s.callbacks > 0; }, 'real opted-in street did not draw');
}

export async function spatialDetails(h, ids, id) {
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
  await wait(async () => (await tid(p, 'street').getAttribute('data-world-preview')) === id && await tid(p, 'preview').isVisible(), 'real dwell did not select the expected spatial door');
  check(!await tid(p, 'details').isVisible() && !h.infoRequests.length, 'the preview activated without a deliberate input');
  await p.keyboard.press('e');
  await tid(p, 'details').waitFor();
  check((await tid(p, 'details').innerText()).includes(title) && await p.evaluate(() => !document.pointerLockElement), 'explicit street action did not open the matching details');
  return { via: 'spatial-preview', action: 'E', matched: true };
}
