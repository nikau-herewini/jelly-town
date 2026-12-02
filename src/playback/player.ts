// Session-owned native video player. This module never imports React, the SDK
// or the renderer. It owns one HTMLVideoElement for the lifetime of the player,
// negotiates a Plan per play(), wires reporting on the real media element, and
// fences/cleans up on stop() or replacement.
import {
  MediaError as ContractMediaError,
  TICKS_PER_SECOND,
  type Choice,
  type MediaOps,
  type Plan,
  type Player,
  type ReportKind,
  type Track,
} from '../media/contracts';
import { attachHls, type HlsLike } from './hls';
import { loadSubtitleCues, type SubtitleCue } from './subtitles';

const PROGRESS_THROTTLE_MS = 5000;

type Session = {
  plan: Plan;
  itemId: string;
  method: Plan['method'];
  tracks: Track[];
  started: boolean;
  lastTicks: number;
  lastProgressMs: number;
  hls: HlsLike | null;
  controller: AbortController;
  listeners: Array<[string, EventListener]>;
  disposed: boolean;
};

type PlayerSnapshot = Readonly<{
  itemId?: string;
  method?: Plan['method'];
  tracks: Track[];
  error?: string;
  errorCode?: ContractMediaError['code'];
  // Sanitized, non-fatal reporting failure. Playback can continue.
  reportError?: string;
  // Absolute position on the full VOD timebase; the UI uses this to re-negotiate
  // a track switch without losing position.
  ticks?: number;
}>;

export type { PlayerSnapshot };

type ReportOutcome = { failed: boolean; invalid: boolean };
type ReleaseOutcome = { failed: boolean; invalid: boolean };

function describeMediaError(error: MediaError | null): string {
  if (!error) return 'Playback failed.';
  switch (error.code) {
    case 1: return 'Playback was interrupted.';
    case 2: return 'Network error while loading media.';
    case 3: return 'This media could not be decoded.';
    case 4: return 'This media format is not supported.';
    default: return 'Playback failed.';
  }
}

function describeAutoplayError(error: unknown): string {
  const name = (error as { name?: string } | null | undefined)?.name;
  if (name === 'NotAllowedError') return 'Playback was blocked by the browser. Press play to start.';
  if (name === 'NotSupportedError') return 'This media format is not supported.';
  if (name === 'AbortError') return '';
  return 'Playback could not start.';
}

function describeSetupError(error: unknown): string {
  if (error instanceof ContractMediaError) {
    if (error.code === 'invalid') return 'Playback session ended. Sign in again.';
    if (error.code === 'unsupported') return 'This media format is not supported.';
    if (error.code === 'unsafe') return 'Playback was blocked for safety.';
    if (error.code === 'network') return 'Network error while starting playback.';
    if (error.code === 'denied') return 'Playback is not permitted.';
    if (error.code === 'malformed') return 'The media response was malformed.';
  }
  return 'Playback could not start.';
}

function isInvalidSession(error: unknown): boolean {
  return error instanceof ContractMediaError && error.code === 'invalid';
}

function isAbortError(error: unknown): boolean {
  return (error as { name?: string } | null | undefined)?.name === 'AbortError';
}

function errorCodeOf(error: unknown): ContractMediaError['code'] | undefined {
  return error instanceof ContractMediaError ? error.code : undefined;
}

export function createPlayer(ops: MediaOps): Player {
  const video = document.createElement('video');
  video.setAttribute('playsinline', '');
  video.preload = 'auto';

  let current: Session | null = null;
  let epoch = 0;
  let error: string | undefined;
  let errorCode: ContractMediaError['code'] | undefined;
  let reportError: string | undefined;
  let playController: AbortController | null = null;
  let subtitleTrack: TextTrack | null = null;

  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  function setError(message: string, code?: ContractMediaError['code']): void {
    error = message;
    errorCode = code;
  }

  // Serialised best-effort report queue: start/progress/stop stay ordered and a
  // failed report never breaks the chain. Outcomes are returned so the caller
  // can surface sanitized failures instead of swallowing them.
  let chain: Promise<unknown> = Promise.resolve();

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = chain.then(task, task);
    chain = run.then(() => undefined, () => undefined);
    return run;
  }

  async function sendReport(session: Session, kind: ReportKind, ticks: number, paused: boolean): Promise<ReportOutcome> {
    return enqueue(async () => {
      try {
        await ops.report(session.plan, kind, ticks, paused);
        return { failed: false, invalid: false };
      } catch (reportFailure) {
        return { failed: true, invalid: isInvalidSession(reportFailure) };
      }
    });
  }

  async function sendRelease(session: Session): Promise<ReleaseOutcome> {
    return releasePlan(session.plan);
  }

  async function releasePlan(plan: Plan): Promise<ReleaseOutcome> {
    return enqueue(async () => {
      try {
        await ops.release(plan);
        return { failed: false, invalid: false };
      } catch (releaseFailure) {
        return { failed: true, invalid: isInvalidSession(releaseFailure) };
      }
    });
  }

  function handleReportOutcome(session: Session, outcome: ReportOutcome): void {
    if (outcome.invalid) {
      reportError = undefined;
      setError('Playback session ended. Sign in again.', 'invalid');
      notify();
      if (current === session) {
        void endSession(session);
      }
      return;
    }
    if (outcome.failed) {
      reportError = 'Playback progress could not be reported.';
    } else {
      reportError = undefined;
    }
    notify();
  }

  function handleReleaseOutcome(outcome: ReleaseOutcome): void {
    if (outcome.invalid) {
      reportError = undefined;
      setError('Playback session ended. Sign in again.', 'invalid');
    } else if (outcome.failed) {
      reportError = 'Playback resources could not be released.';
    }
    notify();
  }

  function absoluteTicks(session: Session): number {
    const currentTime = Number(video.currentTime);
    if (Number.isFinite(currentTime) && currentTime >= 0) {
      return Math.max(0, session.plan.timelineOriginTicks + Math.round(currentTime * TICKS_PER_SECOND));
    }
    return session.lastTicks;
  }

  function report(session: Session, kind: ReportKind, paused: boolean): Promise<ReportOutcome> {
    const ticks = absoluteTicks(session);
    session.lastTicks = ticks;
    return sendReport(session, kind, ticks, paused);
  }

  function clearSubtitles(): void {
    if (!subtitleTrack) return;
    try {
      const cues = subtitleTrack.cues;
      if (cues) {
        for (let i = cues.length - 1; i >= 0; i -= 1) {
          subtitleTrack.removeCue(cues[i]);
        }
      }
    } catch {
      // The track object may not expose cues in a mocked environment.
    }
    try {
      subtitleTrack.mode = 'disabled';
    } catch {
      // Ignore: a stale track is inert, not a live job.
    }
  }

  function ensureSubtitleTrack(label: string): TextTrack | null {
    if (!subtitleTrack) {
      if (typeof video.addTextTrack !== 'function') return null;
      subtitleTrack = video.addTextTrack('subtitles', label, 'und');
    }
    return subtitleTrack;
  }

  function makeCue(cue: SubtitleCue): TextTrackCue | null {
    const Cue = (globalThis as { VTTCue?: typeof VTTCue }).VTTCue;
    if (typeof Cue !== 'function') return null;
    try {
      return new Cue(cue.start, cue.end, cue.text);
    } catch {
      return null;
    }
  }

  async function showSubtitles(session: Session, cues: SubtitleCue[], choice: Choice): Promise<void> {
    const chosen = session.plan.tracks.find(
      (track) => track.kind === 'subtitle' && (choice.subtitleIndex === undefined || track.index === choice.subtitleIndex),
    );
    const label = chosen?.label ?? 'Subtitles';
    const track = ensureSubtitleTrack(label);
    if (!track) return;
    clearSubtitles();
    for (const cue of cues) {
      const vttCue = makeCue(cue);
      if (vttCue) track.addCue(vttCue);
    }
    try {
      track.mode = 'showing';
    } catch {
      // Ignore: cue exposure is best-effort.
    }
  }

  async function loadSubtitles(session: Session, choice: Choice): Promise<void> {
    if (!session.plan.subtitleUrl) return;
    try {
      const allowedOrigin = new URL(session.plan.url).origin;
      const cues = await loadSubtitleCues(session.plan, allowedOrigin, session.controller.signal);
      if (current !== session || session.disposed) return;
      await showSubtitles(session, cues, choice);
    } catch {
      // Subtitles are optional. Failures (unsafe, oversize, network) are closed.
    }
  }

  async function disposeSession(session: Session): Promise<void> {
    if (session.disposed) return;
    session.disposed = true;

    const finalTicks = absoluteTicks(session);
    const finalPaused = Boolean(video.paused);

    for (const [name, fn] of session.listeners) {
      video.removeEventListener(name, fn);
    }
    session.listeners = [];

    session.controller.abort();

    if (session.hls) {
      try {
        session.hls.destroy();
      } catch {
        // Ignore: best-effort teardown.
      }
      session.hls = null;
    }

    clearSubtitles();

    try {
      // Remove the attribute rather than assigning video.src = ''; an empty src
      // string resolves to the document URL and can trigger a page fetch.
      video.removeAttribute('src');
      if (typeof video.load === 'function') video.load();
    } catch {
      // Ignore: the element is being released.
    }

    if (session.started) {
      const outcome = await sendReport(session, 'stop', finalTicks, finalPaused);
      handleReportOutcome(session, outcome);
    }
    const releaseOutcome = await sendRelease(session);
    handleReleaseOutcome(releaseOutcome);
  }

  async function endSession(session: Session): Promise<void> {
    if (current !== session) return;
    current = null;
    await disposeSession(session);
    notify();
  }

  function wire(session: Session, choice: Choice): void {
    const on = (name: string, fn: EventListener) => {
      session.listeners.push([name, fn]);
      video.addEventListener(name, fn);
    };

    const initialSeekSeconds = Math.max(
      0,
      (choice.startTicks - session.plan.timelineOriginTicks) / TICKS_PER_SECOND,
    );
    let seekApplied = false;

    on('loadedmetadata', () => {
      if (current !== session || session.disposed) return;
      if (!seekApplied && initialSeekSeconds > 0) {
        seekApplied = true;
        try {
          video.currentTime = initialSeekSeconds;
        } catch {
          // Ignore: seek is a hint; reporting still uses absolute ticks.
        }
      }
    });

    on('playing', () => {
      if (current !== session || session.disposed) return;
      if (!session.started) {
        session.started = true;
        session.lastProgressMs = Date.now();
        void report(session, 'start', false).then((outcome) => handleReportOutcome(session, outcome));
      }
    });

    on('pause', () => {
      if (current !== session || session.disposed) return;
      if (session.started) {
        void report(session, 'progress', true).then((outcome) => handleReportOutcome(session, outcome));
      }
    });

    on('seeked', () => {
      if (current !== session || session.disposed) return;
      if (session.started) {
        void report(session, 'progress', Boolean(video.paused)).then((outcome) => handleReportOutcome(session, outcome));
      }
    });

    on('timeupdate', () => {
      if (current !== session || session.disposed) return;
      if (!session.started || video.paused) return;
      const now = Date.now();
      if (now - session.lastProgressMs >= PROGRESS_THROTTLE_MS) {
        session.lastProgressMs = now;
        void report(session, 'progress', false).then((outcome) => handleReportOutcome(session, outcome));
      }
    });

    on('ended', () => {
      if (current !== session || session.disposed) return;
      void endSession(session);
    });

    on('error', () => {
      if (current !== session || session.disposed) return;
      setError(describeMediaError(video.error));
      void endSession(session);
    });
  }

  async function beginPlayback(session: Session, choice: Choice): Promise<void> {
    try {
      if (session.plan.method === 'Transcode') {
        const hls = await attachHls(
          video,
          session.plan,
          (message) => {
            if (current !== session || session.disposed) return;
            setError(message);
            void endSession(session);
          },
          () => current === session && !session.disposed,
        );
        // Ownership was lost while the hls.js chunk loaded; nothing was attached.
        if (hls === null) return;
        session.hls = hls;
      } else if (session.plan.method === 'DirectPlay') {
        video.src = session.plan.url;
      } else {
        throw new ContractMediaError('unsupported');
      }

      void loadSubtitles(session, choice);

      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((playError: unknown) => {
          if (current !== session || session.disposed) return;
          if (isAbortError(playError)) return;
          const message = describeAutoplayError(playError);
          if (message) {
            setError(message);
            notify();
          }
        });
      }
    } catch (setupError) {
      if (current !== session || session.disposed) return;
      setError(describeSetupError(setupError), errorCodeOf(setupError));
      void endSession(session);
      throw setupError;
    }
  }

  async function play(id: string, choice: Choice): Promise<void> {
    const myEpoch = ++epoch;
    playController?.abort();
    const controller = new AbortController();
    playController = controller;
    error = undefined;
    errorCode = undefined;
    reportError = undefined;

    const old = current;
    if (old) {
      current = null;
      await disposeSession(old);
    }
    // Fresh snapshot for the new session; old-session outcomes already flushed.
    error = undefined;
    errorCode = undefined;
    reportError = undefined;

    let plan: Plan;
    try {
      plan = await ops.negotiate(id, choice, controller.signal);
    } catch (negotiateError) {
      if (myEpoch !== epoch) return;
      playController = null;
      setError(describeSetupError(negotiateError), errorCodeOf(negotiateError));
      notify();
      throw negotiateError;
    }

    if (myEpoch !== epoch || controller.signal.aborted) {
      // The plan was never played; release it best-effort without touching the
      // new session's snapshot.
      await releasePlan(plan);
      return;
    }

    const session: Session = {
      plan,
      itemId: id,
      method: plan.method,
      tracks: plan.tracks ?? [],
      started: false,
      lastTicks: plan.timelineOriginTicks,
      lastProgressMs: 0,
      hls: null,
      controller,
      listeners: [],
      disposed: false,
    };
    current = session;
    playController = null;
    notify();
    wire(session, choice);
    await beginPlayback(session, choice);
  }

  async function stop(): Promise<void> {
    epoch += 1;
    playController?.abort();
    playController = null;
    const session = current;
    current = null;
    error = undefined;
    errorCode = undefined;
    reportError = undefined;
    if (session) {
      await disposeSession(session);
    }
    notify();
  }

  const player: Player = {
    video,
    play,
    stop,
    snapshot(): PlayerSnapshot {
      const session = current;
      return {
        itemId: session?.itemId,
        method: session?.method,
        tracks: session?.tracks ?? [],
        error,
        errorCode,
        reportError,
        ticks: session ? absoluteTicks(session) : undefined,
      };
    },
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };

  return player;
}
