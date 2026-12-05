import type { WalkPoint, WalkPose, WalkScene, WalkState } from '../../src/interaction/types.ts';
import { eyePosition, lookWalk, startWalk, stepWalk, WALK } from '../../src/interaction/walk.ts';
import { LIMITS, type BenchIndex, type BenchRenderer, type CircuitReport, type Distribution, type RenderStats, type RouteDriver } from './contracts.ts';
import { check, expectedWindow, RouteCheckError, sameFeet, sameKeys, verifyFeet, verifyPlan,
  verifyStation, verifyStats, verifyWindow, windowCell } from './route-checks.ts';

const STEP_MS = 50;
const EAST_FRAMES = 72;
const WEST_FRAMES = 24;
const EXPECTED_STEP_CM = 12; // independent of WALK.speed and the movement implementation
const FORWARD = Object.freeze({ forward: 1, strafe: 0, turn: 0 });
const TURN_DX_CSS = 1000;
const SETTLE_LIMIT_MS = 15000;

type StopName = keyof BenchIndex['stops'];
type Phase = StopName | 'start' | 'east' | 'turn' | 'west' | 'return' | 'return-confirm';
type Checkpoint = { phase: Phase; operation: string; pose: WalkPose; cell: string; step?: number; windowKeys?: string[] };
type Sample = { phase: Phase; frame: number; ms: number; calls: number; triangles: number; cell: string;
  kind: 'walking' | 'transition'; reason?: 'cell' | 'transfer' | 'control'; step?: number };
type Station = CircuitReport['stations'][number] & { eye: WalkPoint; yaw: number; pitch: number;
  itemId: string; key: string; address: string; cells: string[] };
type Active = { cell: string; keys: string[]; cells: string[]; scene: WalkScene; pavement: WalkScene };
type Crossing = { step: number; from: string; to: string; fromX: number; toX: number };
type Motion = { eastFrames: number; westFrames: number; eastCm: number; westCm: number;
  turnDegrees: number | null; atTurn?: WalkPoint; end?: WalkPoint; crossings: Crossing[] };
type Submission = { at: number; stats: RenderStats };
type Session = { repeat: string; signal: AbortSignal; last?: Submission; initial?: RenderStats; checkpoint?: Checkpoint;
  raw: Sample[]; stations: Station[]; mounts: { phase: Phase; cell: string; step?: number; ms: number; stats: RenderStats }[];
  residentPeaks?: RenderStats['peak'] };

function distribution(samples: readonly Sample[]): Distribution {
  const sorted = samples.map(sample => sample.ms).sort((a, b) => a - b);
  const n = sorted.length;
  const rank = (p: number) => sorted[Math.ceil(p * n) - 1] ?? 0;
  return { n, medianMs: rank(0.5), p95Ms: rank(0.95), maxMs: rank(1),
    over50: sorted.filter(ms => ms > 50).length, over100: sorted.filter(ms => ms > 100).length };
}

function available() { return document.visibilityState === 'visible' && !document.fullscreenElement; }
function assertVisible() {
  check(available(), 'The route requires a visible, non-fullscreen tab', 'visible and non-fullscreen',
    { visibility: document.visibilityState, fullscreen: !!document.fullscreenElement });
}

function frame<T>(signal: AbortSignal, submit: () => T): Promise<T> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const id = window.requestAnimationFrame(() => {
      signal.removeEventListener('abort', abort);
      try { assertVisible(); resolve(submit()); } catch (error) { reject(error); }
    });
    function abort() { window.cancelAnimationFrame(id); reject(signal.reason); }
    signal.addEventListener('abort', abort, { once: true });
  });
}

function quiet({ resident: r, work }: RenderStats) {
  return r.pending === 0 && r.activeJobs === 0 && r.bitmaps === 0 && work.jobsStarted === work.jobsFinished;
}

function transfer(before: RenderStats, after: RenderStats) {
  return !quiet(before) || !quiet(after) || before.work.uploads !== after.work.uploads ||
    before.work.jobsStarted !== after.work.jobsStarted || before.work.bitmapsClosed !== after.work.bitmapsClosed;
}

const snapshot = (value: WalkPose): WalkPose => ({ feet: [...value.feet], yaw: value.yaw, pitch: value.pitch });
const gpuResources = ({ geometries, textures, programs }: RenderStats['gpu']) => ({ geometries, textures, programs });
const sameCounts = <T extends Record<string, number>>(a: T, b: T) => Object.keys(a).every(key => a[key] === b[key]);

/** Drive the fixed development experiment. No display-time simulation or hardware verdict. */
export function createRouteDriver(index: BenchIndex, renderer: BenchRenderer): RouteDriver {
  let parcels: ReturnType<typeof verifyPlan> | undefined;
  const windows = new Map<string, ReturnType<typeof expectedWindow>>();
  let active: Active | undefined;
  let painted: WalkPose | undefined;
  let homeSettled = false;
  let busy = false;
  let mounts: number | undefined;
  let idleWanted = false;
  let idleRaf: number | undefined;
  let idleCount = 0;
  let idleError: unknown;
  let warmFarVisited = false;

  function reconcileIdle() {
    if (!idleWanted || busy || !homeSettled || !painted || !available()) {
      if (idleRaf !== undefined) window.cancelAnimationFrame(idleRaf);
      idleRaf = undefined;
    } else if (idleRaf === undefined) {
      idleRaf = window.requestAnimationFrame(() => {
        idleRaf = undefined;
        if (!idleWanted || busy || !homeSettled || !painted || !available()) return;
        idleCount++;
        try { renderer.draw(painted); }
        catch (error) { idleError = error; stopIdle(); return; }
        reconcileIdle();
      });
    }
  }

  function startIdle() {
    if (idleError) throw idleError;
    if (idleWanted) return;
    idleWanted = true;
    document.addEventListener('visibilitychange', reconcileIdle);
    document.addEventListener('fullscreenchange', reconcileIdle);
    reconcileIdle();
  }

  function stopIdle() {
    idleWanted = false;
    document.removeEventListener('visibilitychange', reconcileIdle);
    document.removeEventListener('fullscreenchange', reconcileIdle);
    reconcileIdle();
  }

  async function exclusive(task: (signal: AbortSignal) => Promise<void>) {
    check(!busy, 'The P04 route is already running');
    if (idleError) throw idleError;
    busy = true;
    reconcileIdle();
    const monitor = new AbortController();
    const changed = () => {
      try { assertVisible(); } catch (error) { monitor.abort(error); }
    };
    document.addEventListener('visibilitychange', changed);
    document.addEventListener('fullscreenchange', changed);
    changed();
    try { await task(monitor.signal); }
    finally {
      document.removeEventListener('visibilitychange', changed);
      document.removeEventListener('fullscreenchange', changed);
      busy = false;
      reconcileIdle();
    }
  }

  function mark(session: Session, phase: Phase, operation: string, pose: WalkPose, step?: number) {
    const checkpoint: Checkpoint = { phase, operation, pose: snapshot(pose), cell: windowCell(pose.feet), step };
    session.checkpoint = checkpoint;
    return checkpoint;
  }

  function observe(session: Session, stats: RenderStats) {
    verifyStats(stats, active);
    check(stats.work.mounts === mounts, 'Renderer mounted without a cell change', mounts, stats.work.mounts);
    if (session.residentPeaks) {
      for (const key of Object.keys(stats.peak) as (keyof RenderStats['peak'])[]) {
        check(stats.peak[key] >= session.residentPeaks[key], `Renderer lost a peak: ${key}`, session.residentPeaks[key], stats.peak[key]);
      }
    }
    session.residentPeaks = { ...stats.peak };
  }

  async function enter(session: Session, phase: Phase, pose: WalkPose, step?: number): Promise<boolean> {
    const cell = windowCell(pose.feet);
    if (active?.cell === cell) return false;
    const checkpoint = mark(session, phase, 'mount', pose, step);
    session.signal.throwIfAborted();
    assertVisible();
    const started = performance.now();
    const expected = windows.get(cell) ?? expectedWindow(index, cell);
    windows.set(cell, expected);
    checkpoint.windowKeys = expected.keys;
    check(expected.keys.length <= LIMITS.entries, 'Eligible parcel count exceeds the detail cap', LIMITS.entries,
      { count: expected.keys.length, keys: expected.keys });
    const local = index.windowAt(pose.feet);
    verifyWindow(local, cell, expected);
    const before = renderer.stats().work.mounts;
    active = undefined;
    const scene = await renderer.mount(local, [...eyePosition(pose)]);
    session.signal.throwIfAborted();
    assertVisible();
    mounts = before + 1;
    const actualDoors = scene.doors.map(door => door.key);
    check(sameKeys(actualDoors, expected.keys), 'P05 collision scene doors do not match active parcels', expected.keys, actualDoors);
    active = { cell, keys: expected.keys, cells: expected.cells, scene,
      pavement: { ...scene, surfaces: scene.surfaces.filter(surface => surface.kind === 'pavement'), lots: [] } };
    const stats = renderer.stats();
    session.mounts.push({ phase, cell, step, ms: performance.now() - started, stats });
    observe(session, stats);
    return true;
  }

  function draw(session: Session, phase: Phase, pose: WalkPose, changed = false, step?: number) {
    mark(session, phase, 'draw', pose, step);
    return frame(session.signal, () => {
      const previous = session.last;
      const beforeDraws = previous?.stats.work.draws ?? renderer.stats().work.draws;
      renderer.draw(pose);
      // Sample after submission, not from the RAF timestamp or the capped P05 clock.
      const at = performance.now();
      const stats = renderer.stats();
      session.last = { at, stats };
      session.initial ??= stats;
      painted = snapshot(pose);
      if (previous) {
        const reason = changed ? 'cell' : transfer(previous.stats, stats) ? 'transfer' :
          phase === 'east' || phase === 'west' ? undefined : 'control';
        session.raw.push({ phase, frame: session.raw.length + 1, ms: at - previous.at,
          calls: stats.gpu.calls, triangles: stats.gpu.triangles, cell: windowCell(pose.feet),
          kind: reason ? 'transition' : 'walking', reason, step });
        check(at >= previous.at, 'The submission clock moved backwards', previous.at, at);
      }
      check(stats.work.draws === beforeDraws + 1 && stats.gpu.calls > 0 && stats.gpu.triangles > 0,
        'RAF did not submit a real draw', { draws: beforeDraws + 1, calls: '>0', triangles: '>0' },
        { draws: stats.work.draws, calls: stats.gpu.calls, triangles: stats.gpu.triangles });
      observe(session, stats);
      return stats;
    });
  }

  async function station(session: Session, phase: StopName | 'return') {
    const name = phase === 'return' ? 'home' : phase;
    const authored = index.stops[name];
    mark(session, phase, 'station', authored);
    const changed = await enter(session, phase, authored);
    const { scene, pavement, cells } = active!;
    verifyFeet(scene, pavement, authored.feet);
    const pose = startWalk(scene, authored);
    // Keep submitting while decode/upload work drains. Observe the settled
    // resources in two consecutive submissions with no intervening work.
    const deadline = performance.now() + SETTLE_LIMIT_MS;
    let stats = await draw(session, phase, pose, changed);
    while (true) {
      const before = stats;
      stats = await draw(session, phase, pose);
      if (!transfer(before, stats)) break;
      check(performance.now() < deadline, `${phase}: failed to settle decode and upload work`, 'no queued or live decode', stats);
    }
    mark(session, phase, 'station-checks', pose);
    const parcel = parcels![name];
    verifyStation(name, pose, scene, parcel, stats);
    const record: Station = { name: phase, cell: windowCell(pose.feet), feet: [...pose.feet], eye: eyePosition(pose),
      yaw: pose.yaw, pitch: pose.pitch, itemId: authored.itemId, key: parcel.key, address: parcel.id, cells: [...cells], stats };
    session.stations.push(record);
    const size = Number(new URL(window.location.href).searchParams.get('size'));
    window.dispatchEvent(new CustomEvent('p04-station', { detail: { ...record, repeat: session.repeat, size } }));
    if (name === 'far' && session.repeat === 'warmup' && !warmFarVisited) {
      warmFarVisited = true;
      mark(session, phase, 'capture', pose);
      const capture = (window as Window & { p04StationCapture?: (input: { name: 'far'; repeat: 'warmup'; size: number }) => Promise<void> }).p04StationCapture;
      if (capture) await capture({ name: 'far', repeat: 'warmup', size });
    }
    session.signal.throwIfAborted();
    return record;
  }

  function newSession(repeat: string, signal: AbortSignal): Session {
    return { repeat, signal, raw: [], stations: [], mounts: [] };
  }

  function failure(error: unknown, session: Session) {
    let stats: RenderStats | undefined;
    try { stats = renderer.stats(); } catch { /* Preserve the original failure. */ }
    return { message: error instanceof Error ? error.message : String(error), checkpoint: session.checkpoint,
      expected: error instanceof RouteCheckError ? error.expected : undefined,
      observed: error instanceof RouteCheckError ? error.observed : undefined,
      stats: stats ?? session.last?.stats,
      // This tail has no second submitted frame. Preserve it, but never call it a frame interval.
      unsubmittedMs: session.last ? performance.now() - session.last.at : undefined };
  }

  async function home() {
    return exclusive(async signal => {
      const session = newSession('initial', signal);
      mark(session, 'home', 'verify-plan', index.stops.home);
      try {
        signal.throwIfAborted();
        parcels ??= verifyPlan(index);
        await station(session, 'home');
        homeSettled = true;
      } catch (error) {
        homeSettled = false;
        const detail = failure(error, session);
        throw Object.assign(new Error(detail.message, { cause: error }), { failure: detail });
      }
    });
  }

  async function circuit(session: Session, motion: Motion, warmed?: Station) {
    mark(session, 'start', 'fixed-inputs', index.stops.home);
    session.signal.throwIfAborted();
    const config = { speed: WALK.speed, eye: WALK.eye, frameCapMs: WALK.frameCapMs, degreesPerCssPixel: WALK.degreesPerCssPixel };
    check(config.speed === 240 && config.eye === 165 && config.frameCapMs >= STEP_MS && config.degreesPerCssPixel === 0.18,
      'Unexpected P05 fixed inputs', { speed: 240, eye: 165, frameCapMs: `>=${STEP_MS}`, degreesPerCssPixel: 0.18 }, config);
    check(homeSettled && active?.cell === windowCell(index.stops.home.feet), 'Circuit did not start at settled home',
      windowCell(index.stops.home.feet), active?.cell);
    const before = startWalk(active.scene, index.stops.home);
    let walk: WalkState = before;
    const start = await draw(session, 'start', walk);
    const pathStart = before.feet;
    check(pathStart[0] === -780 && windowCell(pathStart) === '-1,-1', 'Unexpected P03 signed route anchor',
      { x: -780, cell: '-1,-1' }, pathStart);
    async function walkLeg(phase: 'east' | 'west', frames: number) {
      for (let step = 1; step <= frames; step++) {
        const origin = walk.feet;
        const oldCell = windowCell(origin);
        mark(session, phase, 'stepWalk', walk, step);
        walk = stepWalk(active!.scene, walk, FORWARD, STEP_MS);
        mark(session, phase, 'step-checks', walk, step);
        const nextCell = windowCell(walk.feet);
        const travelled = Math.hypot(walk.feet[0] - origin[0], walk.feet[2] - origin[2]);
        motion[`${phase}Frames`]++;
        motion[`${phase}Cm`] += travelled;
        motion.end = [...walk.feet];
        if (oldCell !== nextCell) motion.crossings.push({ step: phase === 'east' ? step : EAST_FRAMES + step,
          from: oldCell, to: nextCell, fromX: origin[0], toX: walk.feet[0] });
        const expected: WalkPoint = [pathStart[0] + EXPECTED_STEP_CM * (phase === 'east' ? step : EAST_FRAMES - step), pathStart[1], pathStart[2]];
        const expectedYaw = phase === 'east' ? 90 : 270;
        check(sameFeet(walk.feet, expected) && walk.yaw === expectedYaw && walk.pitch === before.pitch && !walk.suspended,
          `${phase} ${step}: unexpected fixed P05 pose`, { feet: expected, yaw: expectedYaw, pitch: before.pitch }, snapshot(walk));
        verifyFeet(active!.scene, active!.pavement, walk.feet);
        const changed = oldCell !== nextCell && await enter(session, phase, walk, step);
        if (changed) verifyFeet(active!.scene, active!.pavement, walk.feet);
        await draw(session, phase, walk, changed, step);
      }
      const expected = frames * EXPECTED_STEP_CM;
      check(Math.abs(motion[`${phase}Cm`] - expected) <= 0.0001,
        `${phase}: wrong walked distance`, expected, motion[`${phase}Cm`]);
    }
    await walkLeg('east', EAST_FRAMES);
    const turnStart = walk;
    motion.atTurn = [...turnStart.feet];
    mark(session, 'turn', 'lookWalk', walk);
    walk = lookWalk(active.scene, walk, TURN_DX_CSS, 0);
    motion.turnDegrees = (walk.yaw - turnStart.yaw + 360) % 360;
    check(motion.turnDegrees === 180 && walk.pitch === turnStart.pitch && sameFeet(walk.feet, turnStart.feet),
      'P05 look did not turn in place by 180 degrees', { degrees: 180, pose: snapshot(turnStart) }, { degrees: motion.turnDegrees, pose: snapshot(walk) });
    await draw(session, 'turn', walk);
    await walkLeg('west', WEST_FRAMES);
    const [out, back] = motion.crossings;
    // Unrounded P05 substeps may land just either side of x=0 on the seam
    // frame. Keep the actual signed cell, not a rounded or snapped position.
    check(motion.crossings.length === 2 && out.from === '-1,-1' && out.to === '0,-1' && [65, 66].includes(out.step) &&
      back.from === '0,-1' && back.to === '-1,-1' && [79, 80].includes(back.step) &&
      out.fromX < 0 && out.toX >= 0 && back.fromX >= 0 && back.toX < 0,
      'Did not cross and recross x=0 at the fixed frames', ['-1,-1 to 0,-1 at 65 or 66', '0,-1 to -1,-1 at 79 or 80'], motion.crossings);
    await station(session, 'mid');
    await station(session, 'far');
    const arrival = await station(session, 'return');
    // Do not end timing at the control or mount promise. Capture the final
    // settled submission and the following RAF, including any final stall.
    const stats = await draw(session, 'return-confirm', arrival);
    mark(session, 'return-confirm', 'return-checks', arrival);
    check(!transfer(arrival.stats, stats) && sameCounts(arrival.stats.resident, stats.resident) &&
      sameCounts(gpuResources(arrival.stats.gpu), gpuResources(stats.gpu)),
      'Return resources did not stay settled', arrival.stats, stats);
    const returned = { ...arrival, stats };
    if (warmed) {
      check(warmed.cell === returned.cell && sameFeet(warmed.feet, returned.feet) && warmed.yaw === returned.yaw && warmed.pitch === returned.pitch &&
        sameKeys(warmed.cells, returned.cells) && sameKeys(warmed.stats.keys, stats.keys) &&
        sameCounts(warmed.stats.resident, stats.resident) && sameCounts(gpuResources(warmed.stats.gpu), gpuResources(stats.gpu)),
        'Return did not match warmed home pose, keys or actual resources', warmed, returned);
    }
    check(stats.work.mounts - start.work.mounts === 5, 'Circuit did not remount exactly on the five cell changes', 5, stats.work.mounts - start.work.mounts);
    session.signal.throwIfAborted();
    assertVisible();
    return returned;
  }

  async function run(onCircuit: (result: CircuitReport) => void) {
    return exclusive(async signal => {
      let warmed: Station | undefined;
      for (let repeat = 0; repeat <= 5; repeat++) {
        const label = repeat ? `repeat-${repeat}` : 'warmup';
        const session = newSession(label, signal);
        const motion: Motion = { eastFrames: 0, westFrames: 0, eastCm: 0, westCm: 0, turnDegrees: null, crossings: [] };
        const report = (complete: boolean): CircuitReport => ({ label, complete, timingEligible: complete && repeat >= 1 && repeat <= 3,
          all: distribution(session.raw), walking: distribution(session.raw.filter(sample => sample.kind === 'walking')),
          transition: distribution(session.raw.filter(sample => sample.kind === 'transition')), raw: session.raw, stations: session.stations,
          returnMatched: complete, start: session.initial, mounts: session.mounts, confirmedReturn: complete ? session.last?.stats : undefined,
          motion, input: { eastFrames: EAST_FRAMES, westFrames: WEST_FRAMES,
            simulationMs: STEP_MS, input: FORWARD, turnDxCss: TURN_DX_CSS }, peak: session.residentPeaks });
        try {
          const returned = await circuit(session, motion, warmed);
          warmed ??= returned;
        } catch (error) {
          homeSettled = false;
          const detail = failure(error, session);
          onCircuit({ ...report(false), failure: detail });
          throw Object.assign(new Error(detail.message, { cause: error }), { failure: detail });
        }
        onCircuit(report(true));
      }
    });
  }

  return { home, run, startIdle, stopIdle, idleCallbacks: () => idleCount };
}
