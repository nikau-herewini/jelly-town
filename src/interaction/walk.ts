import { PROFILE } from '../generation/streets/types.ts';
import { moveFeet, standingClear } from './collision.ts';
import { blocksRay, EPS, groundHeight } from './geometry.ts';
import type { WalkDoor, WalkInput, WalkPoint, WalkPose, WalkScene, WalkState } from './types.ts';

export { createWalkScene } from './geometry.ts';
export const WALK = Object.freeze({
  eye: PROFILE.eye, radius: PROFILE.radius, height: PROFILE.height,
  speed: 240, turnSpeed: 90, degreesPerCssPixel: 0.18, frameCapMs: 100,
  range: 550, coneHalfAngle: 12, dwellMs: 450,
});
const DEG = Math.PI / 180;
const CONE = Math.cos(WALK.coneHalfAngle * DEG);
const SUBSTEP_MS = 10;
const finite = (v: number | undefined) => v !== undefined && Number.isFinite(v) ? v : 0;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const yawAngle = (v: number) => ((v % 360) + 360) % 360;
const pitchAngle = (v: number) => clamp(v, -89, 89);

export function startWalk(scene: WalkScene, pose?: WalkPose): WalkState {
  const at = pose?.feet ?? scene.arrival;
  if (!at) throw new Error('Walk scene has no P03 arrival');
  const [x, y, z] = at;
  const ground = groundHeight(scene, x, z);
  if (ground === undefined || Math.abs(y - ground) > EPS || !standingClear(scene.solids, at)) {
    throw new Error('Walk start requires clear, supported feet');
  }
  const start: WalkPose = {
    feet: [x, ground, z], yaw: yawAngle(finite(pose?.yaw ?? 90)), pitch: pitchAngle(finite(pose?.pitch)),
  };
  return { ...start, candidate: gazeDoor(scene, start), dwellMs: 0, preview: null, suspended: false };
}

export function eyePosition({ feet: [x, y, z] }: WalkPose): WalkPoint {
  return [x, y + WALK.eye, z];
}

// Zero yaw faces north (-Z). Positive yaw turns east, positive pitch looks up.
export function lookDirection({ yaw, pitch }: Pick<WalkPose, 'yaw' | 'pitch'>): WalkPoint {
  const horizontal = Math.cos(pitch * DEG);
  return [Math.sin(yaw * DEG) * horizontal, Math.sin(pitch * DEG), -Math.cos(yaw * DEG) * horizontal];
}

/** Instantaneous eligibility in the cone, not a preview or an action. */
export function gazeDoor(scene: WalkScene, pose: WalkPose): WalkDoor | null {
  const eye = eyePosition(pose), view = lookDirection(pose);
  let best: WalkDoor | null = null, bestDot = -1, bestDistance = Infinity;
  for (const door of scene.doors) {
    const delta: WalkPoint = [door.center[0] - eye[0], door.center[1] - eye[1], door.center[2] - eye[2]];
    if (delta[2] * door.facing >= -EPS) continue;
    const distance = Math.hypot(...delta);
    if (distance > WALK.range + EPS) continue;
    const dot = (delta[0] * view[0] + delta[1] * view[1] + delta[2] * view[2]) / distance;
    if (dot < CONE - EPS || dot < bestDot || (dot === bestDot && distance >= bestDistance)) continue;
    if (scene.solids.some(box => blocksRay(eye, delta, box))) continue;
    best = door;
    bestDot = dot;
    bestDistance = distance;
  }
  return best;
}

function select(scene: WalkScene, state: WalkState, pose: WalkPose, elapsedMs: number): WalkState {
  const candidate = gazeDoor(scene, pose);
  const dwellMs = candidate && candidate.key === state.candidate?.key
    ? Math.min(WALK.dwellMs, state.dwellMs + elapsedMs) : 0;
  return { ...pose, candidate, dwellMs, preview: dwellMs + EPS >= WALK.dwellMs ? candidate : null, suspended: false };
}

/** Apply CSS pixel deltas immediately without adding dwell time. */
export function lookWalk(scene: WalkScene, state: WalkState, dxCss: number, dyCss: number): WalkState {
  if (state.suspended) return state;
  const deltaYaw = finite(dxCss) * WALK.degreesPerCssPixel;
  const pitch = pitchAngle(state.pitch - finite(dyCss) * WALK.degreesPerCssPixel);
  const yaw = yawAngle(state.yaw + deltaYaw);
  if (deltaYaw === 0 && pitch === state.pitch) return state;
  // Do not keep dwell across a large turn that lands back on the same door.
  const span = Math.max(Math.abs(deltaYaw), Math.abs(pitch - state.pitch));
  const steps = Math.ceil(span / 3);
  let next = span > 180 ? { ...state, candidate: null, dwellMs: 0 } : state;
  for (let i = 1; next.dwellMs > 0 && i < steps; i++) {
    next = select(scene, next, { feet: state.feet, yaw: yawAngle(state.yaw + deltaYaw * i / steps),
      pitch: state.pitch + (pitch - state.pitch) * i / steps }, 0);
  }
  return select(scene, next, { feet: state.feet, yaw, pitch }, 0);
}

/** Caller releases all held inputs on blur, capture loss, or world exit. */
export function suspendWalk(state: WalkState): WalkState {
  return { ...state, suspended: true, candidate: null, dwellMs: 0, preview: null };
}

/** Advance one active frame. The first frame after suspension discards all elapsed time. */
export function stepWalk(scene: WalkScene, state: WalkState, { forward, strafe, turn }: WalkInput, elapsedMs: number): WalkState {
  // Recheck the starting sample, including if the scene geometry changed.
  let next = select(scene, state, state, 0);
  if (state.suspended) return next;
  const elapsed = clamp(finite(elapsedMs), 0, WALK.frameCapMs);
  if (!elapsed) return next;
  if (!forward && !strafe && !turn) return select(scene, next, next, elapsed);
  const f = clamp(finite(forward), -1, 1), s = clamp(finite(strafe), -1, 1);
  const norm = Math.max(1, Math.hypot(f, s));
  const t = clamp(finite(turn), -1, 1);
  const steps = Math.ceil(elapsed / SUBSTEP_MS);
  const dt = elapsed / steps;
  const length = WALK.speed * dt / (norm * 1000);
  const turnBy = WALK.turnSpeed * t * dt / 1000;
  for (let i = 0; i < steps; i++) {
    const angle = (next.yaw + turnBy / 2) * DEG;
    const dx = (f * Math.sin(angle) + s * Math.cos(angle)) * length;
    const dz = (-f * Math.cos(angle) + s * Math.sin(angle)) * length;
    const feet = moveFeet(scene, next.feet, dx, dz);
    next = select(scene, next, { feet, yaw: yawAngle(next.yaw + turnBy), pitch: next.pitch }, dt);
  }
  return next;
}
