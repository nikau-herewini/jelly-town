import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HlsConfig, Loader, LoaderConfiguration, LoaderContext } from 'hls.js';
import { MediaError, TICKS_PER_SECOND, type Plan } from '../../src/media/contracts';
import { createPlayer } from '../../src/playback';
import { makeGuardedLoader } from '../../src/playback/hls';
import { readBounded } from '../../src/playback/net';
import { loadSubtitleCues, parseSubtitleText } from '../../src/playback/subtitles';

const TICKS = TICKS_PER_SECOND;

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

class FakeCue {
  constructor(
    public readonly startTime: number,
    public readonly endTime: number,
    public readonly text: string,
  ) {}
}

class FakeTextTrack {
  mode: 'disabled' | 'hidden' | 'showing' = 'disabled';
  cues: FakeCue[] = [];

  addCue(cue: FakeCue): void {
    this.cues.push(cue);
  }

  removeCue(cue: FakeCue): void {
    this.cues = this.cues.filter((existing) => existing !== cue);
  }
}

type PlayControl = {
  resolve: () => void;
  reject: (error: unknown) => void;
};

class FakeVideo {
  private _src = '';
  readonly srcWrites: string[] = [];
  get src(): string {
    return this._src;
  }
  set src(value: string) {
    this._src = value;
    this.srcWrites.push(value);
  }
  currentTime = 0;
  paused = true;
  error: { code: number; message: string } | null = null;
  preload = '';
  playsInline = false;
  textTrack = new FakeTextTrack();
  loadCalls = 0;
  removedAttributes: string[] = [];

  private handlers = new Map<string, Set<EventListener>>();
  private playControl: PlayControl | null = null;

  setAttribute(name: string, _value: string): void {
    if (name === 'playsinline') this.playsInline = true;
  }

  removeAttribute(name: string): void {
    this.removedAttributes.push(name);
    if (name === 'src') this._src = '';
  }

  addEventListener(name: string, fn: EventListener): void {
    const set = this.handlers.get(name) ?? new Set<EventListener>();
    set.add(fn);
    this.handlers.set(name, set);
  }

  removeEventListener(name: string, fn: EventListener): void {
    this.handlers.get(name)?.delete(fn);
  }

  dispatch(name: string): void {
    for (const fn of [...(this.handlers.get(name) ?? [])]) {
      fn.call(this, new Event(name));
    }
  }

  play(): Promise<void> {
    this.paused = false;
    return new Promise<void>((resolve, reject) => {
      this.playControl = { resolve, reject };
    });
  }

  resolvePlay(): void {
    this.playControl?.resolve();
    this.playControl = null;
  }

  rejectPlay(error: unknown): void {
    this.playControl?.reject(error);
    this.playControl = null;
  }

  load(): void {
    this.loadCalls += 1;
  }

  addTextTrack(_kind: string, _label: string, _language: string): FakeTextTrack {
    return this.textTrack;
  }
}

const hlsMock = vi.hoisted(() => {
  class FakeHls {
    static instances: FakeHls[] = [];
    static isSupported(): boolean {
      return true;
    }

    config: Record<string, unknown>;
    media: unknown = null;
    source: string | null = null;
    destroyed = false;
    private listeners = new Map<string, Array<(event: string, data: unknown) => void>>();

    constructor(config: Record<string, unknown>) {
      this.config = config;
      FakeHls.instances.push(this);
    }

    on(event: string, cb: (event: string, data: unknown) => void): void {
      const set = this.listeners.get(event) ?? [];
      set.push(cb);
      this.listeners.set(event, set);
    }

    attachMedia(media: unknown): void {
      this.media = media;
    }

    loadSource(url: string): void {
      this.source = url;
    }

    destroy(): void {
      this.destroyed = true;
    }

    emit(event: string, data: unknown): void {
      for (const cb of [...(this.listeners.get(event) ?? [])]) cb(event, data);
    }
  }
  return { FakeHls };
});

const hlsImport = vi.hoisted(() => {
  let resolveGate: (() => void) | null = null;
  let gate: Promise<void> = Promise.resolve();
  return {
    setPending() {
      gate = new Promise<void>((resolve) => {
        resolveGate = resolve;
      });
    },
    resolvePending() {
      resolveGate?.();
      resolveGate = null;
    },
    gate() {
      return gate;
    },
  };
});

vi.mock('hls.js', async () => {
  await hlsImport.gate();
  return { default: hlsMock.FakeHls };
});

function makePlan(overrides: Partial<Plan> = {}): Plan {
  return {
    itemId: 'item-1',
    sourceId: 'source-1',
    playSessionId: 'play-session-1',
    method: 'DirectPlay',
    url: 'https://host.example/web/videos/item-1/stream.mp4?api_key=redacted-token',
    tracks: [],
    timelineOriginTicks: 0,
    mediaRequest: (url, init) => new Request(url, init),
    ...overrides,
  };
}

function makeOps() {
  return {
    negotiate: vi.fn(),
    report: vi.fn(),
    release: vi.fn(),
  };
}

function fakeResponse(
  body: string | ArrayBuffer,
  status = 200,
  options: { redirected?: boolean; url?: string; headers?: Headers } = {},
) {
  const buffer = typeof body === 'string' ? new TextEncoder().encode(body).buffer : body;
  return {
    ok: status >= 200 && status < 300,
    status,
    redirected: options.redirected ?? false,
    url: options.url ?? 'https://host.example/web/segment.ts',
    headers: options.headers ?? new Headers(),
    body: null,
    arrayBuffer: async () => buffer,
  };
}

function loaderContext(overrides: Record<string, unknown> = {}): LoaderContext {
  return {
    url: 'https://host.example/segment.ts',
    responseType: 'arraybuffer',
    type: 'media-fragment',
    ...overrides,
  } as unknown as LoaderContext;
}

const loaderConfig: LoaderConfiguration = {
  loadPolicy: { maxTimeToFirstByteMs: 1000, maxLoadTimeMs: 8000, timeoutRetry: null, errorRetry: null },
  maxRetry: 1,
  timeout: 8000,
  retryDelay: 1000,
  maxRetryDelay: 8000,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush(times = 20): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await Promise.resolve();
  }
}

let fakeVideo: FakeVideo;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fakeVideo = new FakeVideo();
  fetchMock = vi.fn();
  vi.stubGlobal('document', { createElement: () => fakeVideo });
  vi.stubGlobal('VTTCue', FakeCue);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// DirectPlay: start / progress / stop ordering and absolute ticks
// ---------------------------------------------------------------------------

describe('DirectPlay reporting', () => {
  it('sends ordered start, throttled progress, pause progress and stop with absolute ticks', async () => {
    const ops = makeOps();
    ops.negotiate.mockResolvedValue(makePlan());
    ops.report.mockResolvedValue(undefined);
    ops.release.mockResolvedValue(undefined);

    const log: string[] = [];
    ops.report.mockImplementation(async () => {
      log.push('report');
    });
    ops.release.mockImplementation(async () => {
      log.push('release');
    });

    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const player = createPlayer(ops);

    await player.play('item-1', { startTicks: 0 });
    expect(fakeVideo.src).toBe('https://host.example/web/videos/item-1/stream.mp4?api_key=redacted-token');

    // No start until the element actually plays.
    fakeVideo.dispatch('pause');
    await flush();
    expect(ops.report).not.toHaveBeenCalled();

    fakeVideo.currentTime = 2;
    fakeVideo.dispatch('playing');
    await flush();
    expect(ops.report.mock.calls.map((call) => call[1])).toEqual(['start']);
    expect(ops.report.mock.calls[0][2]).toBe(2 * TICKS);
    expect(ops.report.mock.calls[0][3]).toBe(false);

    // Same-wall-clock timeupdate is throttled.
    fakeVideo.currentTime = 2.4;
    fakeVideo.dispatch('timeupdate');
    await flush();
    expect(ops.report.mock.calls).toHaveLength(1);

    now.mockReturnValue(7000);
    fakeVideo.currentTime = 7;
    fakeVideo.dispatch('timeupdate');
    await flush();
    expect(ops.report.mock.calls).toHaveLength(2);
    expect(ops.report.mock.calls[1]).toEqual([expect.anything(), 'progress', 7 * TICKS, false]);

    fakeVideo.paused = true;
    fakeVideo.dispatch('pause');
    await flush();
    expect(ops.report.mock.calls[2]).toEqual([expect.anything(), 'progress', 7 * TICKS, true]);

    // Duplicate playing events must not produce a second start report.
    fakeVideo.dispatch('playing');
    await flush();
    expect(ops.report.mock.calls.filter((call) => call[1] === 'start')).toHaveLength(1);

    await player.stop();
    expect(ops.report.mock.calls.map((call) => call[1])).toEqual(['start', 'progress', 'progress', 'stop']);
    expect(ops.report.mock.calls[3][2]).toBe(7 * TICKS);
    expect(ops.report.mock.calls[3][3]).toBe(true);
    expect(ops.release).toHaveBeenCalledTimes(1);
    expect(log).toEqual(['report', 'report', 'report', 'report', 'release']);
  });

  it('seeks a direct play resume and reports absolute ticks without double-applying the offset', async () => {
    const ops = makeOps();
    ops.negotiate.mockResolvedValue(makePlan({ timelineOriginTicks: 0 }));
    ops.report.mockResolvedValue(undefined);
    ops.release.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 60 * TICKS });

    fakeVideo.dispatch('loadedmetadata');
    expect(fakeVideo.currentTime).toBe(60);

    fakeVideo.currentTime = 60;
    fakeVideo.dispatch('playing');
    await flush();

    expect(ops.report.mock.calls[0][2]).toBe(60 * TICKS);
    expect(ops.report.mock.calls[0][3]).toBe(false);
  });

  it('handles a rejected play() promise without reporting start and lets a later gesture start', async () => {
    const ops = makeOps();
    ops.negotiate.mockResolvedValue(makePlan());
    const player = createPlayer(ops);

    await player.play('item-1', { startTicks: 0 });
    fakeVideo.rejectPlay({ name: 'NotAllowedError' });
    await flush();

    expect(ops.report).not.toHaveBeenCalled();
    expect(player.snapshot().itemId).toBe('item-1');
    expect(player.snapshot().error).toBe('Playback was blocked by the browser. Press play to start.');

    fakeVideo.dispatch('playing');
    await flush();
    expect(ops.report.mock.calls[0][1]).toBe('start');
  });

  it('fails closed on a native decode error without leaking the credentialed URL', async () => {
    const ops = makeOps();
    const plan = makePlan();
    ops.negotiate.mockResolvedValue(plan);
    ops.report.mockResolvedValue(undefined);
    ops.release.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    fakeVideo.dispatch('playing');
    await flush();

    fakeVideo.error = { code: 3, message: `could not decode ${plan.url}` };
    fakeVideo.dispatch('error');
    await flush();

    expect(player.snapshot().error).toBe('This media could not be decoded.');
    expect(player.snapshot().error).not.toContain('api_key');
    expect(player.snapshot().error).not.toContain('redacted-token');
    expect(player.snapshot().itemId).toBeUndefined();
    expect(ops.report.mock.calls.map((call) => call[1])).toContain('stop');
    expect(ops.release).toHaveBeenCalled();
  });

  it('releases the native source via removeAttribute/load without assigning an empty src', async () => {
    const ops = makeOps();
    const plan = makePlan();
    ops.negotiate.mockResolvedValue(plan);
    ops.report.mockResolvedValue(undefined);
    ops.release.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    expect(fakeVideo.srcWrites).toEqual([plan.url]);

    fakeVideo.dispatch('playing');
    await flush();
    await player.stop();

    expect(fakeVideo.removedAttributes).toContain('src');
    expect(fakeVideo.loadCalls).toBeGreaterThan(0);
    // Never assign video.src = '', which resolves to the page URL and fetches it.
    expect(fakeVideo.srcWrites).toEqual([plan.url]);
    expect(fakeVideo.srcWrites).not.toContain('');
  });
});

// ---------------------------------------------------------------------------
// Transcode: lazy hls.js, no worker, guarded loader, teardown
// ---------------------------------------------------------------------------

describe('Transcode HLS playback', () => {
  beforeEach(() => {
    hlsMock.FakeHls.instances.length = 0;
  });

  it('does not attach hls when stopped during the lazy import', async () => {
    hlsImport.setPending();
    const ops = makeOps();
    ops.negotiate.mockResolvedValue(
      makePlan({ method: 'Transcode', url: 'https://host.example/web/videos/item-1/master.m3u8' }),
    );
    ops.release.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    const playPromise = player.play('item-1', { startTicks: 0 });
    // Let negotiate resolve and beginPlayback reach the pending hls.js import.
    await flush();
    await player.stop();
    hlsImport.resolvePending();
    await playPromise;

    // Ownership was re-checked after the import and before attachMedia/loadSource,
    // so no hls instance ever touched the shared element.
    expect(hlsMock.FakeHls.instances).toHaveLength(0);
    expect(player.snapshot().itemId).toBeUndefined();
    expect(ops.release).toHaveBeenCalledTimes(1);
  });

  it('uses lazy hls.js on the main thread and never sets the credentialed HLS url as native src', async () => {
    const ops = makeOps();
    const plan = makePlan({
      method: 'Transcode',
      url: 'https://host.example/web/videos/item-1/master.m3u8?api_key=redacted-token',
    });
    ops.negotiate.mockResolvedValue(plan);

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });

    expect(hlsMock.FakeHls.instances).toHaveLength(1);
    const hls = hlsMock.FakeHls.instances[0];
    expect(hls.config.debug).toBe(false);
    expect(hls.config.enableWorker).toBe(false);
    expect(hls.config.enableSoftwareAES).toBe(true);
    expect(typeof hls.config.loader).toBe('function');
    expect(hls.source).toBe(plan.url);
    expect(hls.media).toBe(fakeVideo);
    expect(fakeVideo.src).not.toBe(plan.url);
  });

  it('ends the session on a fatal hls error and destroys hls on stop', async () => {
    const ops = makeOps();
    ops.negotiate.mockResolvedValue(
      makePlan({ method: 'Transcode', url: 'https://host.example/web/videos/item-1/master.m3u8' }),
    );
    ops.report.mockResolvedValue(undefined);
    ops.release.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    const hls = hlsMock.FakeHls.instances[0];

    fakeVideo.currentTime = 3;
    fakeVideo.dispatch('playing');
    await flush();

    hls.emit('hlsError', { type: 'networkError', details: 'fragLoadError', fatal: true });
    await flush();

    expect(player.snapshot()).toMatchObject({ error: 'Network error while loading stream.', errorCode: 'network' });
    expect(player.snapshot().itemId).toBeUndefined();
    expect(ops.report.mock.calls.map((call) => call[1])).toContain('stop');
    expect(ops.release).toHaveBeenCalled();
    expect(hls.destroyed).toBe(true);
  });

  it.each([
    { type: 'manifest', details: 'manifestLoadError', started: false, status: 401, code: 'invalid', message: 'Playback session ended. Sign in again.' },
    { type: 'manifest', details: 'manifestLoadError', started: false, status: 403, code: 'denied', message: 'Playback is not permitted.' },
    { type: 'media-fragment', details: 'fragLoadError', started: true, status: 401, code: 'invalid', message: 'Playback session ended. Sign in again.' },
    { type: 'key', details: undefined, started: true, status: 403, code: 'denied', message: 'Playback is not permitted.' },
  ])('keeps HTTP $status typed for $type requests', async ({ type, details, started, status, code, message }) => {
    const ops = makeOps();
    const plan = makePlan({ method: 'Transcode' });
    ops.negotiate.mockResolvedValue(plan);
    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    if (started) fakeVideo.dispatch('playing');

    const hls = hlsMock.FakeHls.instances[0];
    const Loader = hls.config.loader as new (config: HlsConfig) => Loader<LoaderContext>;
    const loader = new Loader({} as HlsConfig);
    const onSuccess = vi.fn();
    fetchMock.mockResolvedValue(fakeResponse('not delivered', status));
    loader.load(loaderContext({ type, url: plan.url }), loaderConfig, {
      onError: (response) => {
        // The guarded response must still surface a denial if hls.js does
        // not emit a corresponding event.
        if (details) hls.emit('hlsError', {
          type: 'networkError', details, fatal: !started, response: { ...response, url: plan.url },
        });
      },
      onSuccess,
      onTimeout: vi.fn(),
    });
    await flush();

    expect(onSuccess).not.toHaveBeenCalled();
    expect(player.snapshot()).toMatchObject({ errorCode: code, error: message, itemId: undefined });
    expect(JSON.stringify(player.snapshot())).not.toContain(plan.url);
    expect(hls.destroyed).toBe(true);
    expect(ops.report.mock.calls.map((call) => call[1])).toEqual(started ? ['start', 'stop'] : []);
    expect(ops.release).toHaveBeenCalledExactlyOnceWith(plan);
  });

  it('does not start the native element after an HLS error during source setup', async () => {
    vi.spyOn(hlsMock.FakeHls.prototype, 'loadSource').mockImplementation(function (this: InstanceType<typeof hlsMock.FakeHls>) {
      this.emit('hlsError', { type: 'networkError', fatal: true, response: { code: 401 } });
    });
    const nativePlay = vi.spyOn(fakeVideo, 'play');
    const ops = makeOps();
    const plan = makePlan({ method: 'Transcode' });
    ops.negotiate.mockResolvedValue(plan);
    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    await flush();

    expect(player.snapshot().errorCode).toBe('invalid');
    expect(hlsMock.FakeHls.instances[0].destroyed).toBe(true);
    expect(nativePlay).not.toHaveBeenCalled();
    expect(ops.release).toHaveBeenCalledExactlyOnceWith(plan);
  });

  it('ignores auth errors from an HLS instance after replacement', async () => {
    const ops = makeOps();
    const oldPlan = makePlan({ method: 'Transcode', playSessionId: 'old' });
    const newPlan = makePlan({ itemId: 'item-2', playSessionId: 'new', url: 'https://host.example/new.mp4' });
    ops.negotiate.mockResolvedValueOnce(oldPlan).mockResolvedValueOnce(newPlan);
    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    const oldHls = hlsMock.FakeHls.instances[0];
    await player.play('item-2', { startTicks: 0 });
    oldHls.emit('hlsError', { type: 'networkError', fatal: true, response: { code: 401 } });

    expect(oldHls.destroyed).toBe(true);
    expect(player.snapshot()).toMatchObject({ itemId: 'item-2', errorCode: undefined });
    expect(fakeVideo.src).toBe(newPlan.url);
    expect(ops.release).toHaveBeenCalledExactlyOnceWith(oldPlan);
  });

  it('uses the transcoded resume offset as the timeline origin', async () => {
    const ops = makeOps();
    ops.negotiate.mockResolvedValue(
      makePlan({
        method: 'Transcode',
        timelineOriginTicks: 60 * TICKS,
        url: 'https://host.example/web/videos/item-1/master.m3u8',
      }),
    );
    ops.report.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 60 * TICKS });

    // Transcode starts at zero on its own timeline; no extra seek is applied.
    fakeVideo.dispatch('loadedmetadata');
    expect(fakeVideo.currentTime).toBe(0);

    fakeVideo.dispatch('playing');
    await flush();
    expect(ops.report.mock.calls[0][2]).toBe(60 * TICKS);
  });
});

// ---------------------------------------------------------------------------
// Stop, replacement and stale work fencing
// ---------------------------------------------------------------------------

describe('cleanup and fencing', () => {
  it('reports stop and releases the old plan before starting a replacement', async () => {
    const ops = makeOps();
    const planA = makePlan({ itemId: 'item-A', url: 'https://host.example/web/a.mp4' });
    const planB = makePlan({ itemId: 'item-B', url: 'https://host.example/web/b.mp4' });
    ops.negotiate.mockResolvedValueOnce(planA).mockResolvedValueOnce(planB);
    ops.report.mockResolvedValue(undefined);
    ops.release.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    await player.play('item-A', { startTicks: 0 });
    fakeVideo.currentTime = 1;
    fakeVideo.dispatch('playing');
    await flush();

    await player.play('item-B', { startTicks: 0 });
    expect(fakeVideo.src).toBe('https://host.example/web/b.mp4');

    const reportKinds = ops.report.mock.calls.map((call) => call[1]);
    expect(reportKinds).toEqual(['start', 'stop']);
    expect(ops.report.mock.calls[1][2]).toBe(1 * TICKS);
    expect(ops.release).toHaveBeenCalledTimes(1);
  });

  it.each([
    { trigger: 'ended', failure: undefined },
    { trigger: 'stop', failure: undefined },
    { trigger: 'ended', failure: 'invalid' as const },
    { trigger: 'ended', failure: 'denied' as const },
    { trigger: 'stop', failure: 'denied' as const },
  ])('joins $trigger teardown and retains the final $failure result', async ({ trigger, failure }) => {
    const report = deferred<void>();
    const release = deferred<void>();
    const ops = makeOps();
    const plan = makePlan();
    ops.negotiate.mockResolvedValue(plan);
    ops.report.mockImplementation((_plan, kind) => kind === 'stop' ? report.promise : Promise.resolve());
    ops.release.mockReturnValue(release.promise);
    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    fakeVideo.currentTime = 5;
    fakeVideo.dispatch('playing');
    const first = trigger === 'stop' ? player.stop() : undefined;
    if (trigger === 'ended') fakeVideo.dispatch('ended');
    expect(player.snapshot().itemId).toBeUndefined();
    expect(fakeVideo.src).toBe('');

    await flush();
    expect(ops.report.mock.calls).toEqual([[plan, 'start', 5 * TICKS, false], [plan, 'stop', 5 * TICKS, false]]);
    expect(ops.release).not.toHaveBeenCalled();
    const logout = vi.fn();
    const second = player.stop().then(logout);
    await flush();
    expect(logout).not.toHaveBeenCalled();
    if (failure) report.reject(new MediaError(failure));
    else report.resolve();
    await flush();
    expect(ops.release).toHaveBeenCalledExactlyOnceWith(plan);
    expect(logout).not.toHaveBeenCalled();
    release.resolve();
    await Promise.all([first, second]);
    expect(logout).toHaveBeenCalledTimes(1);
    expect(player.snapshot()).toMatchObject({ errorCode: failure, reportError: undefined });
    await player.stop();
    expect(player.snapshot().errorCode).toBe(failure);
    expect(ops.release).toHaveBeenCalledExactlyOnceWith(plan);
  });

  it.each(['invalid', 'denied'] as const)('ignores stale %s failures during rapid replacement', async (failure) => {
    const report = deferred<void>();
    const release = deferred<void>();
    const ops = makeOps();
    const planA = makePlan({ itemId: 'A', sourceId: 'source-A', playSessionId: 'session-A' });
    const planC = makePlan({ itemId: 'C', sourceId: 'source-C', playSessionId: 'session-C' });
    ops.negotiate.mockResolvedValueOnce(planA).mockResolvedValueOnce(planC);
    ops.report.mockReturnValueOnce(report.promise);
    ops.release.mockReturnValueOnce(release.promise);
    const player = createPlayer(ops);
    const snapshots = vi.fn(() => player.snapshot());
    player.subscribe(snapshots);
    await player.play('A', { startTicks: 0 });
    fakeVideo.dispatch('playing');
    const replaceB = player.play('B', { startTicks: 0 });
    const replaceC = player.play('C', { startTicks: 0 });
    report.reject(new MediaError(failure));
    await flush();
    expect(ops.negotiate.mock.calls.map(([id]) => id)).toEqual(['A']);
    release.reject(new MediaError('invalid'));
    await Promise.all([replaceB, replaceC]);
    expect(ops.negotiate.mock.calls.map(([id]) => id)).toEqual(['A', 'C']);
    expect(ops.release).toHaveBeenCalledExactlyOnceWith(planA);
    expect(player.snapshot().itemId).toBe('C');
    expect(snapshots.mock.results.every(({ value }) => value.errorCode === undefined)).toBe(true);
  });

  it('does not publish an old final stop denial after replacement starts', async () => {
    const finalReport = deferred<void>();
    const ops = makeOps();
    const old = makePlan({ itemId: 'old' });
    const next = makePlan({ itemId: 'new', url: 'https://host.example/web/new.mp4' });
    ops.negotiate.mockResolvedValueOnce(old).mockResolvedValueOnce(next);
    ops.report.mockImplementation((_plan, kind) => kind === 'stop' ? finalReport.promise : Promise.resolve());
    const player = createPlayer(ops);
    const snapshots = vi.fn(() => player.snapshot());
    player.subscribe(snapshots);
    await player.play('old', { startTicks: 0 });
    fakeVideo.dispatch('playing');
    fakeVideo.dispatch('ended');
    const stop = player.stop();
    const replace = player.play('new', { startTicks: 0 });
    await flush();
    expect(ops.negotiate).toHaveBeenCalledTimes(1);
    finalReport.reject(new MediaError('denied'));
    await Promise.all([stop, replace]);

    expect(ops.release).toHaveBeenCalledExactlyOnceWith(old);
    expect(snapshots.mock.results.every(({ value }) => value.errorCode === undefined)).toBe(true);
    expect(player.snapshot()).toMatchObject({ itemId: 'new', errorCode: undefined });
    expect(fakeVideo.src).toBe(next.url);
  });

  it('releases a late plan on the stopped account before logout, not on its replacement', async () => {
    const pending = deferred<Plan>();
    const release = deferred<void>();
    const oldOps = makeOps();
    oldOps.negotiate.mockReturnValue(pending.promise);
    oldOps.release.mockReturnValue(release.promise);
    const oldVideo = fakeVideo;
    const oldPlayer = createPlayer(oldOps);
    const oldPlay = oldPlayer.play('same-id', { startTicks: 0 });
    await flush();
    const signal = oldOps.negotiate.mock.calls[0][2];
    const logout = vi.fn();
    const stop = oldPlayer.stop().then(logout);
    expect(signal.aborted).toBe(true);

    fakeVideo = new FakeVideo();
    const newOps = makeOps();
    const newPlan = makePlan({ itemId: 'same-id', playSessionId: 'new', url: 'https://host.example/new.mp4' });
    newOps.negotiate.mockResolvedValue(newPlan);
    const newPlayer = createPlayer(newOps);
    await newPlayer.play('same-id', { startTicks: 0 });
    expect(logout).not.toHaveBeenCalled();

    const oldPlan = makePlan({ itemId: 'same-id', playSessionId: 'old', url: 'https://host.example/old.mp4' });
    pending.resolve(oldPlan);
    await flush();
    expect(oldOps.release).toHaveBeenCalledExactlyOnceWith(oldPlan);
    expect(logout).not.toHaveBeenCalled();
    release.reject(new MediaError('invalid'));
    await Promise.all([oldPlay, stop]);

    expect(logout).toHaveBeenCalledTimes(1);
    expect(oldVideo.srcWrites).toEqual([]);
    expect(oldOps.report).not.toHaveBeenCalled();
    expect(newOps.release).not.toHaveBeenCalled();
    expect(fakeVideo.src).toBe(newPlan.url);
    expect(newPlayer.snapshot()).toMatchObject({ itemId: 'same-id', error: undefined });
  });

  it('ignores a canceled negotiation denial after a same-player replacement starts', async () => {
    const pending = deferred<Plan>();
    const ops = makeOps();
    const plan = makePlan({ itemId: 'B' });
    ops.negotiate.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(plan);
    const player = createPlayer(ops);
    const canceled = player.play('A', { startTicks: 0 });
    await flush();
    await player.play('B', { startTicks: 0 });
    expect(ops.negotiate.mock.calls[0][2].aborted).toBe(true);
    pending.reject(new MediaError('denied'));
    await canceled;
    expect(player.snapshot()).toMatchObject({ itemId: 'B', error: undefined });
    expect(ops.release).not.toHaveBeenCalled();
  });

  it('surfaces negotiate failures as a friendly error without reporting', async () => {
    const ops = makeOps();
    ops.negotiate.mockRejectedValue(new MediaError('network'));

    const player = createPlayer(ops);
    await expect(player.play('item-1', { startTicks: 0 })).rejects.toThrow();
    expect(player.snapshot().error).toBe('Network error while starting playback.');
    expect(ops.report).not.toHaveBeenCalled();
  });

  it('surfaces a sanitized reportError when a report fails, keeps playing, and still releases on stop', async () => {
    const ops = makeOps();
    ops.negotiate.mockResolvedValue(makePlan());
    ops.report.mockRejectedValue(new MediaError('network'));
    ops.release.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    fakeVideo.dispatch('playing');
    await flush();

    expect(player.snapshot().error).toBeUndefined();
    expect(player.snapshot().reportError).toBe('Playback progress could not be reported.');
    expect(player.snapshot().itemId).toBe('item-1');

    await player.stop();
    expect(player.snapshot()).toMatchObject({ errorCode: undefined, reportError: 'Playback progress could not be reported.' });
    expect(ops.release).toHaveBeenCalledTimes(1);
  });

  it('ends playback and surfaces a sanitized error when a report says the session is invalid', async () => {
    const ops = makeOps();
    ops.negotiate.mockResolvedValue(makePlan());
    ops.report.mockRejectedValue(new MediaError('invalid'));
    ops.release.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    fakeVideo.dispatch('playing');
    await flush();

    expect(player.snapshot().error).toBe('Playback session ended. Sign in again.');
    expect(player.snapshot().errorCode).toBe('invalid');
    expect(player.snapshot().reportError).toBeUndefined();
    expect(player.snapshot().itemId).toBeUndefined();
    expect(ops.release).toHaveBeenCalled();
  });

  it.each(['start', 'progress'])('ends the current item and releases its plan once on %s denial', async (deniedKind) => {
    const ops = makeOps();
    const plan = makePlan();
    ops.negotiate.mockResolvedValue(plan);
    const failure = new MediaError('denied');
    failure.message = `Rejected ${plan.url}`;
    ops.report.mockImplementation(async (_plan, kind) => { if (kind === deniedKind) throw failure; });

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    fakeVideo.dispatch('playing');
    if (deniedKind === 'progress') {
      await flush();
      fakeVideo.currentTime = 2;
      fakeVideo.dispatch('seeked');
    }
    await flush();

    expect(player.snapshot()).toMatchObject({ itemId: undefined, errorCode: 'denied',
      error: 'Playback is not permitted.', reportError: undefined });
    expect(fakeVideo.src).toBe('');
    await player.stop();
    const kinds = deniedKind === 'start' ? ['start', 'stop'] : ['start', 'progress', 'stop'];
    expect(ops.report.mock.calls.map(([ownedPlan, kind]) => [ownedPlan, kind]))
      .toEqual(kinds.map(kind => [plan, kind]));
    expect(ops.release).toHaveBeenCalledExactlyOnceWith(plan);
  });

  it('preserves absolute ticks across a track-switch re-negotiation', async () => {
    const ops = makeOps();
    const planA = makePlan({ itemId: 'item-1', url: 'https://host.example/web/a.mp4' });
    const planB = makePlan({ itemId: 'item-1', url: 'https://host.example/web/b.mp4' });
    ops.negotiate.mockResolvedValueOnce(planA).mockResolvedValueOnce(planB);
    ops.report.mockResolvedValue(undefined);
    ops.release.mockResolvedValue(undefined);

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    fakeVideo.currentTime = 30;
    fakeVideo.dispatch('playing');
    await flush();

    expect(player.snapshot().ticks).toBe(30 * TICKS);

    const resumeTicks = player.snapshot().ticks ?? 0;
    await player.play('item-1', { startTicks: resumeTicks, audioIndex: 1 });
    fakeVideo.dispatch('loadedmetadata');
    expect(fakeVideo.currentTime).toBe(30);

    fakeVideo.currentTime = 30;
    fakeVideo.dispatch('playing');
    await flush();

    expect(ops.negotiate.mock.calls[1][1]).toEqual({ startTicks: 30 * TICKS, audioIndex: 1 });
    // start(A), stop(A), start(B)
    expect(ops.report.mock.calls[2][1]).toBe('start');
    expect(ops.report.mock.calls[2][2]).toBe(30 * TICKS);
  });
});

// ---------------------------------------------------------------------------
// Subtitles
// ---------------------------------------------------------------------------

describe('subtitle exposure', () => {
  it('parses WebVTT and SRT cue text', () => {
    const vtt = ['WEBVTT', '', '00:00:01.000 --> 00:00:04.000', 'Hello world', '', '00:00:05.000 --> 00:00:06.500', 'Second cue'].join('\n');
    expect(parseSubtitleText(vtt)).toEqual([
      { start: 1, end: 4, text: 'Hello world' },
      { start: 5, end: 6.5, text: 'Second cue' },
    ]);

    const srt = ['1', '00:00:01,000 --> 00:00:04,000', 'Hello world', '', '2', '00:00:05,000 --> 00:00:06,500', 'Second cue'].join('\n');
    expect(parseSubtitleText(srt)).toEqual([
      { start: 1, end: 4, text: 'Hello world' },
      { start: 5, end: 6.5, text: 'Second cue' },
    ]);
  });

  it('fetches the plan subtitleUrl through the guarded authorised request and exposes cues', async () => {
    const ops = makeOps();
    const plan = makePlan({
      subtitleUrl: 'https://host.example/web/videos/item-1/subtitles.vtt',
      tracks: [{ index: 0, kind: 'subtitle', label: 'English' }],
    });
    ops.negotiate.mockResolvedValue(plan);
    fetchMock.mockResolvedValue(fakeResponse('WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nHello world\n'));

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0, subtitleIndex: 0 });
    await flush();

    expect(fakeVideo.textTrack.cues).toHaveLength(1);
    expect(fakeVideo.textTrack.mode).toBe('showing');
    expect(fakeVideo.textTrack.cues[0].text).toBe('Hello world');
  });

  it('rejects an external subtitle origin before fetching', async () => {
    const mediaRequest = vi.fn();
    const plan = makePlan({ subtitleUrl: 'https://evil.example/subtitles.vtt', mediaRequest });
    await expect(loadSubtitleCues(plan, 'https://host.example', new AbortController().signal)).rejects.toThrow();
    expect(mediaRequest).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { case: 'missing', response: fakeResponse('', 404) },
    { case: 'server failure', response: fakeResponse('', 500) },
    { case: 'foreign denial', response: fakeResponse('', 403, { url: 'https://evil.example/subtitles.vtt' }) },
    { case: 'redirected 401', response: fakeResponse('', 401, { redirected: true }) },
    { case: 'offline despite status text', response: null },
  ])('keeps playing on optional subtitle failure: $case', async ({ response }) => {
    const ops = makeOps();
    const plan = makePlan({ subtitleUrl: 'https://host.example/web/subtitles.vtt' });
    ops.negotiate.mockResolvedValue(plan);
    if (response) fetchMock.mockResolvedValue(response);
    else fetchMock.mockRejectedValue(new TypeError(`401 fetching ${plan.subtitleUrl}`));

    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    await flush();

    expect(player.snapshot()).toMatchObject({ itemId: 'item-1', error: undefined, errorCode: undefined });
    expect(fakeVideo.src).toBe(plan.url);
    expect(fakeVideo.textTrack.cues).toHaveLength(0);
    expect(ops.release).not.toHaveBeenCalled();
  });

  it.each([
    { status: 401, code: 'invalid', message: 'Playback session ended. Sign in again.', started: false },
    { status: 403, code: 'denied', message: 'Playback is not permitted.', started: true },
  ])('ends current playback on a confirmed subtitle $status', async ({ status, code, message, started }) => {
    const pending = deferred<ReturnType<typeof fakeResponse>>();
    fetchMock.mockReturnValue(pending.promise);
    const ops = makeOps();
    const plan = makePlan({ subtitleUrl: 'https://host.example/web/subtitles.vtt' });
    ops.negotiate.mockResolvedValue(plan);
    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0 });
    if (started) fakeVideo.dispatch('playing');
    pending.resolve(fakeResponse('', status));
    await flush();

    expect(player.snapshot()).toMatchObject({ itemId: undefined, error: message, errorCode: code });
    expect(fakeVideo.src).toBe('');
    expect(ops.report.mock.calls.map(([, kind]) => kind)).toEqual(started ? ['start', 'stop'] : []);
    expect(ops.release).toHaveBeenCalledExactlyOnceWith(plan);
  });

  it('ignores a late subtitle denial after replacing the same item', async () => {
    const pending = deferred<ReturnType<typeof fakeResponse>>();
    fetchMock.mockReturnValue(pending.promise);
    const ops = makeOps();
    const old = makePlan({ subtitleUrl: 'https://host.example/web/subtitles.vtt' });
    const next = makePlan({ url: 'https://host.example/web/new.mp4' });
    ops.negotiate.mockResolvedValueOnce(old).mockResolvedValueOnce(next);
    const player = createPlayer(ops);
    await player.play('item-1', { startTicks: 0, subtitleIndex: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await player.play('item-1', { startTicks: 0 });
    pending.resolve(fakeResponse('', 403));
    await flush();

    expect(player.snapshot()).toMatchObject({ itemId: 'item-1', error: undefined, errorCode: undefined });
    expect(fakeVideo.src).toBe(next.url);
    expect(ops.release).toHaveBeenCalledExactlyOnceWith(old);
  });
});

// ---------------------------------------------------------------------------
// Bounded fetch
// ---------------------------------------------------------------------------

describe('bounded fetch', () => {
  it('rejects a body larger than the cap without accepting the whole payload', async () => {
    const big = new Uint8Array(11);
    const response = {
      body: null,
      arrayBuffer: async () => big.buffer,
    } as unknown as Response;
    await expect(readBounded(response, 10)).rejects.toThrow('response exceeds size limit');
  });
});

// ---------------------------------------------------------------------------
// Guarded HLS loader (fail-closed fetch)
// ---------------------------------------------------------------------------

describe('guarded HLS loader', () => {
  it('redacts fetch failures and does not infer HTTP status from their text', async () => {
    const Loader = makeGuardedLoader((url, init) => new Request(url, init), 'https://host.example');
    const loader = new Loader({} as HlsConfig);
    const url = 'https://host.example/segment.ts?api_key=redacted-token';
    fetchMock.mockRejectedValue(new TypeError(`401 while fetching ${url}`));
    const onError = vi.fn();

    loader.load(loaderContext({ url }), loaderConfig, { onError, onSuccess: vi.fn(), onTimeout: vi.fn() });
    await flush();
    expect(onError).toHaveBeenCalledWith({ code: -2, text: 'media fetch failed' }, expect.anything(), null, expect.anything());
  });

  it('rejects a foreign origin before calling mediaRequest or fetch', async () => {
    const mediaRequest = vi.fn();
    const Loader = makeGuardedLoader(mediaRequest, 'https://host.example');
    const loader = new Loader({} as never);

    const onSuccess = vi.fn();
    const onError = vi.fn();
    await new Promise<void>((resolve) => {
      loader.load(
        loaderContext({ url: 'https://evil.example/segment.ts' }),
        loaderConfig,
        { onSuccess, onError, onTimeout: vi.fn(), onAbort: vi.fn() },
      );
      resolve();
    });

    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: -1 }), expect.anything(), null, expect.anything());
    expect(onSuccess).not.toHaveBeenCalled();
    expect(mediaRequest).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails closed when mediaRequest rejects the destination', async () => {
    const mediaRequest = vi.fn().mockImplementation(() => {
      throw new MediaError('unsafe');
    });
    const Loader = makeGuardedLoader(mediaRequest, 'https://host.example');
    const loader = new Loader({} as never);

    const onError = vi.fn();
    await new Promise<void>((resolve) => {
      loader.load(
        loaderContext(),
        loaderConfig,
        { onSuccess: vi.fn(), onError, onTimeout: vi.fn(), onAbort: vi.fn() },
      );
      resolve();
    });

    expect(onError).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads arraybuffer segments through mediaRequest with redirect:error and an exclusive Range header', async () => {
    const mediaRequest = vi.fn().mockImplementation((url: string, init: RequestInit) => new Request(url, init));
    const Loader = makeGuardedLoader(mediaRequest, 'https://host.example');
    const loader = new Loader({} as never);

    const bytes = new Uint8Array([1, 2, 3, 4]).buffer;
    fetchMock.mockResolvedValue(fakeResponse(bytes));

    const onSuccess = vi.fn();
    const onError = vi.fn();
    await new Promise<void>((resolve, reject) => {
      loader.load(
        loaderContext({ rangeStart: 0, rangeEnd: 3 }),
        loaderConfig,
        {
          onSuccess: (...args: unknown[]) => {
            onSuccess(...args);
            resolve();
          },
          onError: (...args: unknown[]) => {
            onError(...args);
            reject(new Error('unexpected loader error'));
          },
          onTimeout: vi.fn(),
        },
      );
    });

    expect(onSuccess).toHaveBeenCalled();
    const response = onSuccess.mock.calls[0][0];
    expect(response.data).toBeInstanceOf(ArrayBuffer);
    expect(mediaRequest).toHaveBeenCalledTimes(1);
    const init = mediaRequest.mock.calls[0][1];
    expect(init.redirect).toBe('error');
    expect((init.headers as Record<string, string>).Range).toBe('bytes=0-2');
  });

  it('omits Range for a full-segment zero sentinel and uses an exclusive positive end', async () => {
    const mediaRequest = vi.fn().mockImplementation((url: string, init: RequestInit) => new Request(url, init));
    const Loader = makeGuardedLoader(mediaRequest, 'https://host.example');
    const loader = new Loader({} as never);
    fetchMock.mockResolvedValue(fakeResponse(new Uint8Array([1]).buffer));

    const runLoad = (overrides: Record<string, unknown>) => new Promise<void>((resolve, reject) => {
      loader.load(loaderContext(overrides), loaderConfig, {
        onSuccess: () => resolve(),
        onError: () => reject(new Error('unexpected loader error')),
        onTimeout: vi.fn(),
      });
    });

    await runLoad({ rangeStart: 0, rangeEnd: 0 });
    expect(mediaRequest.mock.calls[0][1].headers).not.toHaveProperty('Range');

    await runLoad({ rangeStart: 0, rangeEnd: 3 });
    expect((mediaRequest.mock.calls[1][1].headers as Record<string, string>).Range).toBe('bytes=0-2');
  });

  it('treats a redirected response as fatal, not as account expiry', async () => {
    const mediaRequest = vi.fn().mockImplementation((url: string, init: RequestInit) => new Request(url, init));
    const onAccessFailure = vi.fn();
    const Loader = makeGuardedLoader(mediaRequest, 'https://host.example', onAccessFailure);
    const loader = new Loader({} as never);

    fetchMock.mockResolvedValue(fakeResponse('redirected', 401, { redirected: true, url: 'https://evil.example/segment.ts' }));

    const onError = vi.fn();
    await new Promise<void>((resolve) => {
      loader.load(
        loaderContext(),
        loaderConfig,
        { onSuccess: vi.fn(), onError, onTimeout: vi.fn() },
      );
      resolve();
    });

    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: -1 }), expect.anything(), expect.anything(), expect.anything());
    expect(onAccessFailure).not.toHaveBeenCalled();
  });
});
