import { Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import type { Panel } from '../../src/generation/buildings/types.ts';
import type { Parcel, Point } from '../../src/generation/streets/types.ts';
import { createWalkScene } from '../../src/interaction/geometry.ts';
import type { WalkEntry, WalkPose } from '../../src/interaction/types.ts';
import { eyePosition, lookDirection } from '../../src/interaction/walk.ts';
import { artworkTexture, titleTexture } from '../../src/rendering/building-preview/decals.ts';
import { LIMITS, type BenchRenderer, type LocalWindow, type MovieRow, type RenderStats } from './contracts.ts';
import { buildingDetail, CM, groundDetail } from './render-detail.ts';
import { Meter, rgba, WindowOwners } from './render-owners.ts';

const width = 1280, height = 720;
const times = (): RenderStats['timings'] => ({ composeMs: 0, decodeMs: 0, mountMs: 0 });
const artCounts = (): RenderStats['art'] => ({ titles: 0, posters: 0, placeholders: 0, drawnTitles: 0, drawnPosters: 0 });
type Job = { row: MovieRow; parcel: Parcel; panel: Panel };
type Active = {
  owner: WindowOwners; origin: Point; ready: boolean; keys: string[]; jobs: Job[]; art: RenderStats['art'];
};

export function createBenchRenderer(canvas: HTMLCanvasElement): BenchRenderer {
  const gl = canvas.getContext('webgl2', {
    antialias: false, alpha: false, depth: true, stencil: false, preserveDrawingBuffer: false,
  });
  if (!gl || gl.isContextLost()) throw new Error('P04 requires an available WebGL 2 context');
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const device = {
    renderer: String(gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)),
    vendor: String(gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR)),
    version: String(gl.getParameter(gl.VERSION)),
  };
  const renderer = new WebGLRenderer({ canvas, context: gl });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = false;

  const scene = new Scene();
  scene.background = new Color('#d8e2df');
  scene.fog = new Fog(scene.background, 40, 108);
  const sun = new DirectionalLight('#fff3dc', 1.65);
  sun.position.set(-24, 41, 27);
  scene.add(new HemisphereLight('#f2f8ff', '#b9b4a7', 1.55), sun);
  const camera = new PerspectiveCamera(52, width / height, 0.16, 124);
  const direction = new Vector3();
  const meter = new Meter();
  const canvasBytes = rgba(gl.drawingBufferWidth, gl.drawingBufferHeight);
  meter.change({ textureBytes: canvasBytes }, 'drawing buffer');
  const work: RenderStats['work'] = { draws: 0, uploads: 0, mounts: 0, jobsStarted: 0, jobsFinished: 0, bitmapsClosed: 0 };
  let timings = times();
  let current: Active | null = null;
  let disposed = false;

  function checkContext() {
    if (disposed) throw new Error('P04 renderer is disposed');
    if (gl!.isContextLost()) throw new Error('P04 WebGL 2 context lost');
  }

  function cancel(state: Active, reason: unknown) {
    state.owner.abort.abort(reason);
    meter.change({ pending: -state.jobs.length });
    state.jobs.length = 0;
  }

  function release(state: Active, reason: unknown) {
    current = null;
    cancel(state, reason);
    renderer.renderLists.dispose();
    state.owner.release();
    renderer.info.reset();
  }

  async function mount(window: LocalWindow, eye: Point) {
    checkContext();
    // The route waits for a mount to drain before making a new request. Reject
    // overlapping requests instead of inadvertently admitting a second window.
    if (current && !current.ready) throw new Error(`P04 ${window.key}: another window is mounting`);
    if (current) release(current, new Error('P04 window evicted'));
    const started = performance.now();
    const localTimes = timings = times();
    const owner = new WindowOwners(meter, window.key);
    owner.group.scale.setScalar(CM);
    const state: Active = { owner, origin: [...eye], ready: false, keys: [], jobs: [], art: artCounts() };
    current = state;
    const { signal } = owner.abort;
    const { art } = state;
    const onUpload = () => { work.uploads++; };
    try {
      const { cells, plan, rows } = window;
      const entries: WalkEntry[] = [];
      let walkScene: ReturnType<typeof createWalkScene>;
      let decal: ReturnType<typeof buildingDetail>;
      try {
        if (cells.length !== new Set(cells).size || rows.length !== plan.parcels.length) {
          throw new Error(`P04 ${window.key}: duplicate cells or misaligned parcel rows`);
        }
        owner.plan(cells.length, rows.length);
        for (const [i, parcel] of plan.parcels.entries()) {
          const building = composeBuilding(rows[i].input, parcel.plot);
          entries.push({ parcel, building });
          state.keys.push(parcel.key);
        }
        walkScene = createWalkScene(plan, entries);
        owner.collision(walkScene.solids.length);
        groundDetail(owner, plan, state.origin);
        decal = buildingDetail(owner, entries, state.origin);
        for (const [i, { parcel, building }] of entries.entries()) {
          const { sign, poster } = building;
          const row = rows[i];
          const item = row.input.itemId;
          decal(parcel, sign, owner.map(titleTexture(building.title, sign.width / sign.height), item, onUpload),
            () => { art.drawnTitles++; });
          art.titles++;
          if (row.artId === null) {
            const missing = artworkTexture(null);
            decal(parcel, poster, owner.map(missing.map, item, onUpload), undefined, missing.sourceWidth / missing.sourceHeight);
            art.placeholders++;
          } else {
            state.jobs.push({ row, parcel, panel: poster });
            meter.change({ pending: 1 }, `${window.key}/${item}`);
          }
        }
      } finally {
        localTimes.composeMs = performance.now() - started;
      }

      async function worker() {
        while (!signal.aborted) {
          const job = state.jobs.shift();
          if (!job) return;
          const { row, parcel, panel } = job;
          const item = row.input.itemId;
          const label = `${window.key}/${item}`;
          work.jobsStarted++;
          let bitmap: ImageBitmap | null = null;
          let bytes = 0;
          try {
            meter.change({ pending: -1, activeJobs: 1 }, label);
            const url = new URL('./art/' + row.artId + '.png', document.baseURI);
            url.search = new URLSearchParams({ item, tag: row.input.art?.tag ?? '' }).toString();
            const response = await fetch(url, { signal });
            if (!response.ok) throw new Error(`HTTP ${response.status} for ${url.pathname}`);
            const blob = await response.blob();
            signal.throwIfAborted();
            bitmap = await createImageBitmap(blob);
            bytes = rgba(bitmap.width, bitmap.height);
            // A decode can complete after abort. Account for and close its
            // real bitmap, but never install its decal in the retired scene.
            meter.change({ bitmaps: 1, textureBytes: bytes }, label);
            signal.throwIfAborted();
            checkContext();
            const poster = artworkTexture(bitmap);
            const map = owner.map(poster.map, item, onUpload);
            if (poster.placeholder) throw new Error('real poster did not yield a decal');
            decal(parcel, panel, map, () => { art.drawnPosters++; }, poster.sourceWidth / poster.sourceHeight);
            art.posters++;
          } catch (cause) {
            if (!signal.aborted) {
              const detail = cause instanceof Error ? cause.message : String(cause);
              cancel(state, new Error(`P04 ${label}: poster job failed: ${detail}`, { cause }));
            }
          } finally {
            if (bitmap) {
              bitmap.close();
              work.bitmapsClosed++;
              meter.change({ bitmaps: -1, textureBytes: -bytes });
            }
            meter.change({ activeJobs: -1 });
            work.jobsFinished++;
          }
        }
      }

      if (state.jobs.length) {
        const decodeStart = performance.now();
        const count = Math.min(LIMITS.activeJobs, state.jobs.length);
        const workers = await Promise.allSettled(Array.from({ length: count }, () => worker()));
        if (current === state) localTimes.decodeMs = performance.now() - decodeStart;
        signal.throwIfAborted();
        for (const result of workers) if (result.status === 'rejected') throw result.reason;
      }
      checkContext();
      scene.add(owner.group);
      state.ready = true;
      work.mounts++;
      return walkScene;
    } catch (error) {
      if (current === state) release(state, error);
      throw error;
    } finally {
      if (!disposed) localTimes.mountMs = performance.now() - started;
    }
  }

  function draw(pose: WalkPose) {
    if (disposed || !current?.ready) return;
    checkContext();
    const [x, y, z] = eyePosition(pose);
    const [ox, oy, oz] = current.origin;
    camera.position.set((x - ox) * CM, (y - oy) * CM, (z - oz) * CM);
    camera.lookAt(direction.fromArray(lookDirection(pose)).add(camera.position));
    current.art.drawnTitles = current.art.drawnPosters = 0;
    renderer.render(scene, camera);
    work.draws++;
  }

  function stats(): RenderStats {
    const { memory, render, programs } = renderer.info;
    return {
      resident: { ...meter.resident }, peak: { ...meter.peak },
      gpu: { geometries: memory.geometries, textures: memory.textures, programs: programs?.length ?? 0,
        calls: render.calls, triangles: render.triangles },
      work: { ...work }, timings: { ...timings },
      art: current?.ready ? { ...current.art } : artCounts(), keys: current?.ready ? [...current.keys] : [],
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (current) release(current, new Error('P04 renderer disposed during mount'));
    renderer.dispose();
    renderer.forceContextLoss();
    meter.change({ textureBytes: -canvasBytes });
  }

  return { device, mount, draw, stats, dispose };
}
