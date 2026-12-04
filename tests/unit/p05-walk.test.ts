import { describe, expect, test } from 'vitest';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import { planStreet } from '../../src/generation/streets/plan.ts';
import {
  createWalkScene, eyePosition, gazeDoor, lookDirection, lookWalk, startWalk, stepWalk, suspendWalk,
  type WalkInput, type WalkPoint, type WalkPose, type WalkState,
} from '../../src/interaction/index.ts';

const rows = ['The Copper Ticket', 'Night at the Rialto', 'Paper Moon Parade'].map((title, i) => ({ input: {
  serverId: 'p05-studio', itemId: `matinee-0${i + 1}`, title, genres: ['Crime'], year: 2026,
  ...(i === 1 ? {} : { art: { tag: `p05-portrait-0${i + 1}`, width: 400, height: 600 } }),
} }));
const plan = planStreet(rows);
const entries = plan.parcels.map((parcel, i) => ({ parcel, building: composeBuilding(rows[i].input, parcel.plot) }));
const scene = createWalkScene(plan, entries);
const arrival = plan.nodes.find(n => n.id === plan.arrival)!.at;
const west = entries[0].parcel, east = entries[2].parcel;
const stops = [west, east].map(p => plan.nodes.find(n => n.id === p.terminal)!.at);
const rates = [16.67, 100];
const deg = 180 / Math.PI;
const tol = 1e-5;
const radius = 30, height = 180;

// Independent oracle: transform the eye or sampled feet back into P02 local
// space. Do not read scene.solids, scene.doors, or any collision helper.
const bodies = entries.flatMap(({ parcel: p, building }) => building.parts.map(part => ({
  parcel: p, part: part.id, mass: building.colliders.includes(part.id),
  low: [part.at[0] - part.size[0] / 2, part.at[1], part.at[2] - part.size[2] / 2],
  high: [part.at[0] + part.size[0] / 2, part.at[1] + part.size[1], part.at[2] + part.size[2] / 2],
})));
const local = ([x, y, z]: WalkPoint, p: typeof west): WalkPoint => [
  (x - p.origin[0]) / p.facing, y - p.origin[1], (z - p.origin[2]) / p.facing,
];
function solidDistance(feet: WalkPoint, body: typeof bodies[number]): number {
  const [x, y, z] = local(feet, body.parcel);
  if (y + height <= body.low[1] || y >= body.high[1]) return Infinity;
  const nearestX = Math.min(body.high[0], Math.max(body.low[0], x));
  const nearestZ = Math.min(body.high[2], Math.max(body.low[2], z));
  return Math.hypot(nearestX - x, nearestZ - z);
}
function nearestSolid(feet: WalkPoint) {
  let distance = Infinity, id = '';
  for (const b of bodies) {
    const d = solidDistance(feet, b);
    if (d < distance) { distance = d; id = `${b.parcel.id}/${b.part}`; }
  }
  return { distance, id };
}

// Opt in when recording the historical observations, without changing any test input.
function reportHistorical(caseId: string, observed: Record<string, unknown>) {
  if (process.env.P05_WALK_REPORT === '1') console.info(JSON.stringify({ caseId, ...observed }));
}
function rayBlockers(feet: WalkPoint, target: WalkPoint) {
  const eye: WalkPoint = [feet[0], feet[1] + 165, feet[2]];
  return bodies.filter(b => {
    const a = local(eye, b.parcel), z = local(target, b.parcel);
    if (a.every((v, i) => v >= b.low[i] && v <= b.high[i])) return true;
    // Intersect each face plane, then test its rectangular interior. Do not
    // count a face at the endpoint: the door is flush with its own host.
    return [0, 1, 2].some(i => z[i] !== a[i] && [b.low[i], b.high[i]].some(face => {
      const t = (face - a[i]) / (z[i] - a[i]);
      return t > 0 && t < 1 - tol && a.every((v, j) => {
        const hit = v + t * (z[j] - v);
        return j === i || (hit >= b.low[j] - tol && hit <= b.high[j] + tol);
      });
    }));
  });
}
function anchor(slot: number): WalkPoint {
  const { parcel, building } = entries[slot];
  return [parcel.door[0], parcel.door[1] + building.door.height / 2, parcel.door[2]];
}
function aim(feet: WalkPoint, target: WalkPoint): WalkPose {
  const [x, y, z] = target.map((n, i) => n - feet[i]);
  return { feet, yaw: Math.atan2(x, -z) * deg, pitch: Math.atan2(y - 165, Math.hypot(x, z)) * deg };
}
const range = (feet: WalkPoint, target: WalkPoint) =>
  Math.hypot(target[0] - feet[0], target[1] - feet[1] - 165, target[2] - feet[2]);
const distance = (a: WalkPoint, b: WalkPoint) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function advance(state: WalkState, rate: number, duration: number, input: WalkInput = {}, sample?: (s: WalkState, dt: number, previous: WalkState) => void) {
  for (let t = 0; t < duration - 1e-8;) {
    const dt = Math.min(rate, duration - t);
    const next = stepWalk(scene, state, input, dt);
    sample?.(next, dt, state);
    state = next;
    t += dt;
  }
  return state;
}
function path(caseId: string) {
  let samples = 0;
  const violations: string[] = [];
  return {
    sample(next: WalkState, dt: number, prev: WalkState) {
      samples++;
      const { distance: d, id } = nearestSolid(next.feet);
      if (d < radius - tol && violations.length < 5) violations.push(`sample ${samples}: ${id} at ${d} cm`);
      const moved = distance(next.feet, prev.feet);
      if (moved > 240 * dt / 1000 + tol && violations.length < 5) violations.push(`sample ${samples}: jump ${moved} cm`);
    },
    check() {
      expect(samples, caseId).toBeGreaterThan(0);
      expect(violations, caseId).toEqual([]);
    },
  };
}

// Fixed case IDs and routes for the P05 I1/I2 unit evidence. Browser focus,
// details, playback and actual input lifecycle belong to the built UI ledger.
describe.each(rates)('P05 walk at %s ms', rate => {
  // Runner deadline, not a speed or frame gate. Keep all 20 CPU paths and every clearance sample.
  test('I1-pass: 20 alternate traversals each pass both adjacent entrances', { timeout: 60_000 }, () => {
    const initial = startWalk(scene);
    expect(initial.feet).toEqual(arrival);
    expect(eyePosition(initial)).toEqual([arrival[0], 165, arrival[2]]);
    expect(initial.yaw).toBe(90);
    expect([west.slot, east.slot]).toEqual([0, 2]);
    const end = east.door[0] + 450;
    let pos = initial;
    for (let i = 0; i < 20; i++) {
      const id = `I1-pass-${String(i + 1).padStart(2, '0')}@${rate}`;
      const verify = path(id), previews = new Set<string>(), crossings = new Set<number>();
      const destination = i % 2 ? arrival[0] : end;
      pos = advance(pos, rate, (end - arrival[0]) / 240 * 1000, { forward: 1 }, (next, dt, prev) => {
        verify.sample(next, dt, prev);
        if (next.preview) previews.add(next.preview.itemId);
        for (const p of [west, east]) if ((prev.feet[0] - p.door[0]) * (next.feet[0] - p.door[0]) <= 0) crossings.add(p.slot);
      });
      verify.check();
      expect(pos.feet[0], id).toBeCloseTo(destination, 5);
      expect(pos.feet[2], id).toBeCloseTo(arrival[2], 5);
      expect([...crossings].sort(), id).toEqual([0, 2]);
      // The kernel produces only a pose and possible preview. No activation
      // intent is passed; counts for actual UI transitions are measured there.
      expect([...previews], id).toEqual([]);
      pos = lookWalk(scene, pos, 1000, 0);
    }
  });

  test.each([0, 2])('I1-dwell-%s: correct ID at 450 ms, then look-away and a fresh dwell', slot => {
    const target = anchor(slot), feet = stops[slot === 0 ? 0 : 1];
    const item = rows[slot].input.itemId;
    expect(rayBlockers(feet, target)).toEqual([]);
    expect(range(feet, target)).toBeLessThan(550);
    let pos = advance(startWalk(scene, aim(feet, target)), rate, 449);
    expect(pos.candidate?.itemId).toBe(item);
    expect(pos.preview).toBeNull();
    pos = stepWalk(scene, pos, {}, 1);
    expect(pos.preview).toMatchObject({ itemId: item, key: entries[slot].parcel.key, at: entries[slot].parcel.door, center: target });
    pos = lookWalk(scene, pos, 1000, 0);
    expect(pos.preview).toBeNull();
    expect(pos.candidate).toBeNull();
    pos = lookWalk(scene, pos, -1000, 0);
    expect(pos.dwellMs).toBe(0);
    pos = advance(pos, rate, 449);
    expect(pos.preview).toBeNull();
    expect(stepWalk(scene, pos, {}, 1).preview?.itemId).toBe(item);
  });

  test('I1-corner-ray-original: the +270/+45 station is refused before gaze', () => {
    const feet: WalkPoint = [west.door[0] + 270, 0, west.door[2] + 45];
    expect(feet).toEqual([-58, 0, -871]);
    const nearest = nearestSolid(feet);
    expect(nearest.id).toBe(`${west.id}/fluted-jamb-1`);
    expect(nearest.distance).toBeLessThan(radius);
    expect(() => startWalk(scene, aim(feet, anchor(0)))).toThrow('Walk start requires clear, supported feet');
    reportHistorical(`I1-corner-ray-original@${rate}`, { feet, minCm: nearest.distance, start: 'refused' });
  });

  test('I1-corner-ray: the real solid portal corner blocks an otherwise eligible ray', () => {
    const target = anchor(0);
    // Revision 1: the original (+270 X, +45 Z) station was only 25.318 cm
    // from trim and failed the body clearance precondition at both rates.
    const blocked: WalkPoint = [west.door[0] + 300, 0, west.door[2] + 55];
    const clear: WalkPoint = [west.door[0], 0, west.door[2] + Math.hypot(300, 55)];
    const blockers = rayBlockers(blocked, target);
    expect(blockers.map(b => b.part)).toContain('portal-right');
    expect(rayBlockers(clear, target)).toEqual([]);
    expect(nearestSolid(blocked).distance).toBeGreaterThan(radius);
    expect(range(blocked, target)).toBeCloseTo(range(clear, target), 8);
    expect(range(blocked, target)).toBeLessThan(550);
    const blockedPose = aim(blocked, target), clearPose = aim(clear, target);
    expect(blocked[2]).toBeGreaterThan(target[2]); // front of the +Z face
    for (const pose of [blockedPose, clearPose]) {
      const sight = lookDirection(pose), d = range(pose.feet, target);
      const [x, y, z] = eyePosition(pose);
      expect(distance(sight, [(target[0] - x) / d, (target[1] - y) / d, (target[2] - z) / d])).toBeLessThan(tol);
    }
    const denied = advance(startWalk(scene, blockedPose), rate, 900);
    expect(denied.candidate).toBeNull();
    expect(denied.preview).toBeNull();
    expect(advance(startWalk(scene, clearPose), rate, 450).preview?.itemId).toBe('matinee-01');
  });

  test('I1-range-cone: inclusive range, 12-degree boundary, and immediate clear on moving out', () => {
    const target = anchor(0);
    const pathZ = (r: number) => target[2] + Math.sqrt(r ** 2 - (target[1] - 165) ** 2);
    const poseAt = (r: number) => aim([target[0], 0, pathZ(r)], target);
    const pose = poseAt(550);
    expect(range(pose.feet, target)).toBeCloseTo(550, 9);
    expect(gazeDoor(scene, pose)?.itemId).toBe('matinee-01');
    expect(gazeDoor(scene, poseAt(550.01))).toBeNull();
    expect(gazeDoor(scene, { ...pose, pitch: pose.pitch + 11.99 })?.itemId).toBe('matinee-01');
    expect(gazeDoor(scene, { ...pose, pitch: pose.pitch + 12.01 })).toBeNull();
    const ready = advance(startWalk(scene, poseAt(549)), rate, 450);
    expect(ready.preview?.itemId).toBe('matinee-01');
    const out = stepWalk(scene, ready, { forward: -1 }, rate);
    expect(range(out.feet, target)).toBeGreaterThan(550);
    expect(rayBlockers(out.feet, target)).toEqual([]);
    expect(out.preview).toBeNull();
  });

  test('I2-reach: reaches both north stops from P03 arrival on sampled clear pavement', () => {
    for (const [i, stop] of stops.entries()) {
      const verify = path(`I2-reach-${i === 0 ? 0 : 2}@${rate}`);
      let pos = startWalk(scene);
      pos = advance(pos, rate, (stop[0] - arrival[0]) / 240 * 1000, { forward: 1 }, verify.sample);
      expect(pos.feet[2]).toBeCloseTo(arrival[2], 5);
      pos = advance(pos, rate, (arrival[2] - stop[2]) / 240 * 1000, { strafe: -1 }, verify.sample);
      verify.check();
      expect(distance(pos.feet, stop)).toBeLessThanOrEqual(radius);
      expect(pos.feet[0]).toBeCloseTo(stop[0], 5);
      expect(pos.feet[2]).toBeCloseTo(stop[2], 5);
    }
  });

  test.each(['straight', 'diagonal'])('I2-corner-%s: body stops on the circular contact, not inside the theatre', mode => {
    const wall = bodies.find(b => b.parcel === west && b.part === 'theatre')!;
    expect(wall.mass).toBe(true);
    // Revision 1: the front corner has a protruding jamb. Both input modes
    // slid along the wall at both rates rather than reaching the bare arc.
    // Use the bare rear corner of the same P02 mass for exact arc contact.
    const corner: WalkPoint = [west.origin[0] + wall.low[0], 0, west.origin[2] + wall.low[2]];
    const feet: WalkPoint = [corner[0] - 80, 0, corner[2] - 80];
    const verify = path(`I2-corner-${mode}@${rate}`);
    const input = mode === 'straight' ? { forward: 1 } : { forward: 1, strafe: 1 };
    const start = startWalk(scene, { feet, yaw: mode === 'straight' ? 135 : 90, pitch: 0 });
    const short = advance(start, rate, 100, input, verify.sample);
    expect(distance(short.feet, start.feet)).toBeCloseTo(24, 5);
    const end = advance(short, rate, 1600, input, verify.sample);
    verify.check();
    expect(distance(end.feet, corner)).toBeCloseTo(radius, 5);
    expect(end.feet[0]).toBeCloseTo(corner[0] - radius / Math.SQRT2, 5);
    expect(end.feet[2]).toBeCloseTo(corner[2] - radius / Math.SQRT2, 5);
  });

  test.each(['straight', 'diagonal'])('I2-corner-%s-original: the front jamb redirects the clear path', mode => {
    const caseId = `I2-corner-${mode}-original@${rate}`;
    const wall = bodies.find(b => b.parcel === west && b.part === 'theatre')!;
    const jamb = bodies.find(b => b.parcel === west && b.part === 'fluted-jamb--1')!;
    const jambId = `${west.id}/${jamb.part}`;
    const corner: WalkPoint = [west.origin[0] + wall.low[0], 0, west.origin[2] + wall.high[2]];
    const feet: WalkPoint = [corner[0] - 80, 0, corner[2] + 80];
    expect(feet).toEqual([-740, 0, -836]);
    const input = mode === 'straight' ? { forward: 1 } : { forward: 1, strafe: 1 };
    const start = startWalk(scene, { feet, yaw: mode === 'straight' ? 45 : 0, pitch: 0 });
    const verify = path(caseId);
    let minCm = nearestSolid(feet).distance;
    const sample = (next: WalkState, dt: number, previous: WalkState) => {
      verify.sample(next, dt, previous);
      minCm = Math.min(minCm, nearestSolid(next.feet).distance);
    };
    const short = advance(start, rate, 100, input, sample);
    expect(distance(short.feet, feet)).toBeCloseTo(24, 5);
    const end = advance(short, rate, 1600, input, sample);
    const bareArc: WalkPoint = [corner[0] - radius / Math.SQRT2, 0, corner[2] + radius / Math.SQRT2];
    expect(solidDistance(bareArc, jamb)).toBeLessThan(radius);
    expect(end.feet[0]).toBeCloseTo(corner[0] - radius, 5);
    expect(end.feet[2]).toBeLessThan(corner[2]);
    expect(nearestSolid(end.feet).id).toBe(`${west.id}/theatre`);
    expect(nearestSolid(end.feet).distance).toBeCloseTo(radius, 5);

    // The 100 ms samples can straddle jamb contact. Replay the same prefix,
    // clipping the last frame at the independently calculated first contact.
    const onRay = (cm: number): WalkPoint => [feet[0] + cm / Math.SQRT2, 0, feet[2] - cm / Math.SQRT2];
    let lo = 24, hi = distance(feet, bareArc);
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (solidDistance(onRay(mid), jamb) > radius) lo = mid;
      else hi = mid;
    }
    const contact = advance(short, rate, hi / 240 * 1000 - 100, input, verify.sample);
    const nearest = nearestSolid(contact.feet);
    expect(nearest.id).toBe(jambId);
    expect(nearest.distance).toBeCloseTo(radius, 5);
    expect(distance(contact.feet, corner)).toBeGreaterThan(radius);
    const slide = stepWalk(scene, contact, input, 6);
    verify.sample(slide, 6, contact);
    expect(nearestSolid(slide.feet).id).toBe(jambId);
    expect(slide.feet[0]).toBeLessThan(contact.feet[0]); // Deflected west; input is east.
    expect(slide.feet[2]).toBeLessThan(contact.feet[2]); // Still travels north.
    verify.check();
    reportHistorical(caseId, { minCm, contact: contact.feet, contactCm: nearest.distance, end: end.feet });
  });

  test('I2-slide: wall removes inward movement but preserves tangent travel', () => {
    const feet: WalkPoint = [west.door[0] - 57, 0, west.stop[2] - 9];
    const verify = path(`I2-slide@${rate}`);
    const start = startWalk(scene, { feet, yaw: 0, pitch: 0 });
    const end = advance(start, rate, 500, { forward: 1, strafe: 1 }, verify.sample);
    verify.check();
    expect(end.feet[2]).toBeCloseTo(west.door[2] + radius, 5);
    expect(end.feet[0] - feet[0]).toBeCloseTo(120 / Math.SQRT2, 5);
    expect(nearestSolid(end.feet)).toEqual({ distance: radius, id: `${west.id}/theatre` });
  });

  test('I2-suspend: a held input over a 2 s gap causes no jump, turn, stale dwell or latched movement', () => {
    const feet = stops[0];
    const aiming = advance(startWalk(scene, aim(feet, anchor(0))), rate, 449);
    const paused = suspendWalk(aiming);
    const resumed = stepWalk(scene, paused, { forward: 1, turn: 1 }, 2000);
    expect(resumed.feet).toEqual(aiming.feet);
    expect(resumed.yaw).toBe(aiming.yaw);
    expect(resumed.dwellMs).toBe(0);
    expect(resumed.preview).toBeNull();
    const released = advance(resumed, rate, 449);
    expect(released.feet).toEqual(aiming.feet);
    expect(released.preview).toBeNull();
    expect(stepWalk(scene, released, {}, 1).preview?.itemId).toBe('matinee-01');
  });
});

test('I1-front-face: reversed P03 facade is visible only from its exterior half-space', () => {
  const { parcel } = entries[1], target = anchor(1);
  const pose = aim(parcel.stop, target);
  expect(parcel.facing).toBe(-1);
  expect(rayBlockers(pose.feet, target)).toEqual([]);
  const door = gazeDoor(scene, pose)!;
  expect(door).toMatchObject({ itemId: 'matinee-02', at: parcel.door, facing: -1 });
  // Reverse only the panel normal as a negative control. The ray, range and
  // P02 solids remain identical so the face check cannot be masked by LOS.
  const flipped = { ...scene, doors: [{ ...door, facing: 1 as const }] };
  expect(gazeDoor(flipped, pose)).toBeNull();
  const behind = aim([target[0], 0, target[2] + 65], target);
  expect(gazeDoor(scene, behind)).toBeNull();
  expect(rayBlockers(behind.feet, target).some(b => b.part === 'theatre')).toBe(true);
});

test('I2-controls: cap an active frame and apply keyboard and CSS look without moving the feet', () => {
  const start = startWalk(scene);
  const capped = stepWalk(scene, start, { forward: 1 }, 2000);
  expect(distance(start.feet, capped.feet)).toBeCloseTo(24, 6);
  const turned = stepWalk(scene, start, { turn: 1 }, 2000);
  expect(turned.yaw).toBeCloseTo(start.yaw + 9, 6);
  expect(turned.feet).toEqual(start.feet);
  const looked = lookWalk(scene, turned, 10, 5);
  expect(looked.yaw).toBeCloseTo(turned.yaw + 1.8, 6);
  expect(looked.pitch).toBeCloseTo(-0.9, 6);
  expect(looked.feet).toEqual(start.feet);
});
