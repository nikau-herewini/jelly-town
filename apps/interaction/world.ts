import { planStreet } from '../../src/generation/streets/plan.ts';
import {
  createWalkScene, eyePosition, gazeDoor, lookDirection, lookWalk, startWalk, stepWalk, suspendWalk,
  type WalkPose,
} from '../../src/interaction/index.ts';
import { composeMovieBuilding } from '../../src/media/movie-building.ts';
import { createStreetPreview, type Station, type StreetEntry } from '../../src/rendering/street-preview/index.ts';
import type { StreetMode, WorldHandle, WorldInput } from './world-contract.ts';

const motionKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight']);
const counterLimit = Number.MAX_SAFE_INTEGER;
const count = (n: number) => Math.min(n + 1, counterLimit);

function station(pose: WalkPose): Station {
  const eye = eyePosition(pose);
  const direction = lookDirection(pose);
  return {
    eye: [...eye],
    target: [eye[0] + direction[0] * 1400, eye[1] + direction[1] * 1400, eye[2] + direction[2] * 1400],
  };
}

export async function mountWorld(input: WorldInput): Promise<WorldHandle> {
  const { canvas, signal } = input;
  signal.throwIfAborted();
  const doc = canvas.ownerDocument;
  const win = doc.defaultView!;
  const movies = new Map(input.movies.map(movie => [JSON.stringify([input.serverId, movie.id]), movie]));
  const plan = planStreet([...movies.values()].map(movie => ({ input: {
    serverId: input.serverId, itemId: movie.id, genres: movie.genres, title: movie.title, year: movie.year,
  } })));
  const entries: StreetEntry[] = plan.parcels.map(parcel => ({
    parcel, building: composeMovieBuilding(input.serverId, movies.get(parcel.key)!, parcel.plot), poster: null,
  }));
  const scene = createWalkScene(plan, entries);
  if (!scene.arrival) throw new Error('The street has no authorised films.');
  // North pavement, just past the marked crossing, looking along the first facades.
  const spawn: WalkPose = {
    feet: [scene.arrival[0], scene.arrival[1], scene.arrival[2] + 140], yaw: 64, pitch: 4,
  };
  let walk = startWalk(scene, spawn);

  const data = canvas.dataset;
  let callbacks = 0;
  let draws = 0;
  let uploads = 0;
  let renderer: ReturnType<typeof createStreetPreview> | null = null;
  const artwork = plan.parcels.filter(parcel => movies.get(parcel.key)!.primaryTag);
  type ArtworkJob = { parcel: (typeof artwork)[number]; bitmap: ImageBitmap | null; ready: boolean };
  let pendingArt: ArtworkJob | null = null;
  let nextPoster = 0;
  let prepared = false;
  let painted: WalkPose | null = null;
  let wanted = false;
  let disposed = false;
  let windowFocused = true;
  let raf: number | null = null;
  let lastFrame: number | null = null;
  let shown: string | null = null;
  let mode: StreetMode = 'keyboard';
  let drag: { id: number; x: number; y: number } | null = null;
  let captureRequest: { valid: boolean; usesEvents: boolean } | null = null;
  const keys = new Set<string>();
  const listeners = new AbortController();
  const listen = { signal: listeners.signal };
  const previousTouchAction = canvas.style.touchAction;
  canvas.style.touchAction = 'none';

  function publishPose() {
    const [x, y, z] = eyePosition(walk);
    const round = (n: number) => Math.round(n * 100) / 100;
    const value = JSON.stringify({ x: round(x), y: round(y), z: round(z), yaw: round(walk.yaw), pitch: round(walk.pitch) });
    if (data.worldPose !== value) data.worldPose = value;
  }

  function publishPreview(id: string | null, notify = true) {
    if (shown === id) return;
    shown = id;
    data.worldPreview = id ?? '';
    if (notify && !disposed && !signal.aborted) input.onPreview(id);
  }

  function changeMode(next: StreetMode, notice?: string) {
    if (disposed || signal.aborted || (mode === next && !notice)) return;
    mode = next;
    data.worldMode = next;
    input.onMode(next, notice);
  }

  function endDrag() {
    const id = drag?.id;
    drag = null;
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function releaseLock() {
    if (doc.pointerLockElement === canvas) doc.exitPointerLock();
  }

  function resetInput() {
    keys.clear();
    endDrag();
    lastFrame = null;
    walk = suspendWalk(walk);
  }

  function canRender() {
    return wanted && !disposed && !signal.aborted && canvas.isConnected && windowFocused && !doc.hidden && !doc.fullscreenElement;
  }

  function canInput() {
    return canRender() && !!renderer && !renderer.isContextLost() && doc.activeElement === canvas && doc.hasFocus();
  }

  function pause() {
    if (raf !== null) win.cancelAnimationFrame(raf);
    raf = null;
    data.worldActive = 'false';
    resetInput();
    if (captureRequest) captureRequest.valid = false;
    releaseLock();
    publishPreview(null);
    changeMode('keyboard');
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    wanted = false;
    listeners.abort();
    signal.removeEventListener('abort', dispose);
    pause();
    pendingArt?.bitmap?.close();
    pendingArt = null;
    canvas.style.touchAction = previousTouchAction;
    data.worldMode = 'keyboard';
    renderer?.dispose();
    renderer = null;
  }

  function lose() {
    if (disposed) return;
    publishPreview(null);
    dispose();
    if (!signal.aborted) input.onLoss();
  }

  function beginArtwork() {
    if (pendingArt || nextPoster >= artwork.length) return;
    const parcel = artwork[nextPoster++];
    const job: ArtworkJob = { parcel, bitmap: null, ready: false };
    pendingArt = job;
    try {
      void input.poster(movies.get(parcel.key)!.id).then(accept, () => accept(null));
    } catch {
      accept(null);
    }
    function accept(bitmap: ImageBitmap | null) {
      if (disposed || signal.aborted || renderer?.isContextLost() || pendingArt !== job) {
        bitmap?.close();
        return;
      }
      // At most one decoded bitmap can wait during suspension. Upload is only in frame().
      job.bitmap = bitmap;
      job.ready = true;
    }
  }

  function paint(renderer: ReturnType<typeof createStreetPreview>) {
    let redraw = false;
    if (!prepared) {
      renderer.show(plan, entries, station(walk));
      prepared = true;
      painted = walk;
      redraw = true;
    } else if (painted?.feet[0] !== walk.feet[0] || painted.feet[1] !== walk.feet[1] ||
        painted.feet[2] !== walk.feet[2] || painted.yaw !== walk.yaw || painted.pitch !== walk.pitch) {
      renderer.aim(station(walk));
      painted = walk;
      redraw = true;
    }
    if (pendingArt?.ready) {
      const { parcel, bitmap } = pendingArt;
      pendingArt = null;
      if (bitmap) {
        try {
          const movie = movies.get(parcel.key)!;
          // Art can change the P02 ink palette, never the door or the physical form.
          const palette = movie.primaryTag && movie.primaryHash ? composeMovieBuilding(input.serverId, movie, parcel.plot, {
            tag: movie.primaryTag, width: bitmap.width, height: bitmap.height,
          }).palette : undefined;
          redraw = renderer.setPoster(parcel.key, bitmap, palette) || redraw;
        } finally {
          bitmap.close();
        }
      }
    }
    if (renderer.render(redraw)) draws = count(draws);
  }

  function frame(time: number) {
    raf = null;
    callbacks = count(callbacks);
    data.worldCallbacks = String(callbacks);
    if (!canRender()) { pause(); return; }
    if (renderer?.isContextLost()) { lose(); return; }
    try {
      // Three creates built-in GL textures during construction. Even that must wait for an active frame.
      renderer ??= createStreetPreview(canvas, { manual: true, onTextureUpload: () => { uploads = count(uploads); } });
      const elapsed = lastFrame === null ? 0 : time - lastFrame;
      lastFrame = time;
      if (canInput()) {
        walk = stepWalk(scene, walk, {
          forward: Number(keys.has('KeyW')) - Number(keys.has('KeyS')),
          strafe: Number(keys.has('KeyD')) - Number(keys.has('KeyA')),
          turn: Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft')),
        }, elapsed);
      }
      paint(renderer);
    } catch {
      lose();
      return;
    }
    publishPose();
    if (data.worldDraws !== String(draws)) data.worldDraws = String(draws);
    if (data.worldUploads !== String(uploads)) data.worldUploads = String(uploads);
    publishPreview(walk.preview?.itemId ?? null);
    if (canRender() && renderer && !renderer.isContextLost()) beginArtwork();
    reconcile();
  }

  function reconcile() {
    if (disposed) return;
    if (renderer?.isContextLost()) { lose(); return; }
    if (!canRender()) { pause(); return; }
    data.worldActive = 'true';
    raf ??= win.requestAnimationFrame(frame);
  }

  function setActive(active: boolean) {
    if (disposed || wanted === active) return;
    wanted = active;
    reconcile();
  }

  function loseFocus() {
    resetInput();
    if (captureRequest) captureRequest.valid = false;
    releaseLock();
    publishPreview(null);
    changeMode('keyboard');
  }

  function down(event: KeyboardEvent) {
    if (!canInput() || event.altKey || event.ctrlKey || event.metaKey) return;
    if (motionKeys.has(event.code)) {
      event.preventDefault();
      // A key held when focus or capture changes must be released before it can move again.
      if (!event.repeat) keys.add(event.code);
    } else if (event.code === 'KeyE' && !event.repeat) {
      event.preventDefault();
      const door = walk.preview;
      if (!door || gazeDoor(scene, walk)?.key !== door.key) return;
      setActive(false);
      if (!disposed && !signal.aborted) input.onOpen(door.itemId);
    }
  }

  function look(dx: number, dy: number) {
    if (walk.suspended) walk = stepWalk(scene, walk, {}, 0);
    const before = walk;
    walk = lookWalk(scene, walk, dx, dy);
    // Time before this event does not count toward a newly acquired candidate.
    if (walk.candidate !== before.candidate || walk.dwellMs < before.dwellMs) lastFrame = null;
    publishPreview(walk.preview?.itemId ?? null);
  }

  function beginDrag(event: PointerEvent) {
    if (!canRender() || renderer?.isContextLost() || drag || doc.pointerLockElement === canvas ||
        !event.isPrimary || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    if (!canInput()) return;
    event.preventDefault();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    changeMode('drag');
  }

  function moveDrag(event: PointerEvent) {
    if (!canInput() || drag?.id !== event.pointerId || doc.pointerLockElement === canvas) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    look(dx, dy);
  }

  function stopDrag(event: PointerEvent) {
    if (drag?.id === event.pointerId) endDrag();
  }

  const denial = 'Pointer lock unavailable. Drag to look, or use the arrow keys.';
  function refuseCapture(request: NonNullable<typeof captureRequest>) {
    if (captureRequest !== request) return;
    captureRequest = null;
    if (!request.valid || !canInput()) return;
    changeMode('drag', denial);
  }

  function lockChanged() {
    if (doc.pointerLockElement === canvas) {
      const valid = captureRequest?.valid;
      captureRequest = null;
      if (!valid || !canInput()) { releaseLock(); return; }
      resetInput();
      publishPreview(null);
      changeMode('locked');
    } else if (mode === 'locked') {
      resetInput();
      publishPreview(null);
      changeMode('keyboard');
    }
  }

  function capture() {
    if (!canRender() || renderer?.isContextLost() || captureRequest || doc.pointerLockElement === canvas) return;
    canvas.focus({ preventScroll: true });
    if (!canInput()) return;
    const request = { valid: true, usesEvents: false };
    captureRequest = request;
    try {
      // Call directly inside the initiating gesture. Never call this during mount or resume.
      const outcome: Promise<void> | void = canvas.requestPointerLock();
      request.usesEvents = !outcome;
      if (outcome) void outcome.then(() => {
        if (disposed) releaseLock();
      }, () => refuseCapture(request));
    } catch {
      refuseCapture(request);
    }
  }

  canvas.addEventListener('keydown', down, listen);
  canvas.addEventListener('keyup', event => { keys.delete(event.code); }, listen);
  canvas.addEventListener('blur', loseFocus, listen);
  canvas.addEventListener('focus', () => { lastFrame = null; }, listen);
  canvas.addEventListener('pointerdown', beginDrag, listen);
  canvas.addEventListener('pointermove', moveDrag, listen);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, stopDrag, listen);
  }
  canvas.addEventListener('webglcontextlost', lose, listen);
  doc.addEventListener('pointerlockchange', lockChanged, listen);
  doc.addEventListener('pointerlockerror', () => {
    if (captureRequest?.usesEvents) refuseCapture(captureRequest);
  }, listen);
  doc.addEventListener('mousemove', event => {
    if (doc.pointerLockElement === canvas && mode === 'locked' && canInput()) look(event.movementX, event.movementY);
  }, listen);
  doc.addEventListener('visibilitychange', reconcile, listen);
  doc.addEventListener('fullscreenchange', reconcile, listen);
  win.addEventListener('blur', () => { windowFocused = false; reconcile(); }, listen);
  win.addEventListener('focus', () => { windowFocused = true; reconcile(); }, listen);
  signal.addEventListener('abort', dispose, { once: true });

  data.worldCallbacks = data.worldDraws = data.worldUploads = '0';
  data.worldPreview = '';
  data.worldMode = mode;
  data.worldActive = 'false';
  publishPose();
  return { setActive, capture, dispose };
}
