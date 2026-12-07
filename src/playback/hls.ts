// Lazy, locally bundled hls.js with a fail-closed fetch loader.
// No worker blob script: the instance runs on the main thread. Every manifest,
// segment, key and playlist request goes through the adapter's guarded
// mediaRequest and is rejected on redirects or foreign origins.
import type {
  ErrorData,
  HlsConfig,
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderStats,
} from 'hls.js';
import { MediaError, type Plan } from '../media/contracts';
import { decodeText, guardDestination, readBounded, sameInstallationOrigin } from './net';

const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 64 * 1024 * 1024;
const MAX_KEY_BYTES = 1024 * 1024;

// Codes are opaque to hls.js's retry policy; unsafe destinations are fatal and
// must not be retried as if they were transient network failures.
const LOADER_ERROR_FATAL = -1;
const LOADER_ERROR_NETWORK = -2;

export interface HlsLike {
  destroy(): void;
  on(event: 'hlsError', cb: (event: string, data: ErrorData) => void): void;
  attachMedia(media: HTMLMediaElement): void;
  loadSource(url: string): void;
}

interface HlsConstructorLike {
  isSupported(): boolean;
  new (config?: Partial<HlsConfig>): HlsLike;
}

function makeStats(): LoaderStats {
  return {
    aborted: false,
    loaded: 0,
    retry: 0,
    total: 0,
    chunkCount: 0,
    bwEstimate: 0,
    loading: { start: 0, end: 0, first: 0 },
    parsing: { start: 0, end: 0 },
    buffering: { start: 0, end: 0, first: 0 },
  };
}

function maxBytesFor(context: LoaderContext): number {
  switch (context.type) {
    case 'manifest':
    case 'level':
    case 'audioTrack':
    case 'subtitleTrack':
    case 'steering-manifest':
    case 'interstitial-asset-list':
      return MAX_MANIFEST_BYTES;
    case 'media-fragment':
      return MAX_SEGMENT_BYTES;
    default:
      return MAX_KEY_BYTES;
  }
}

export function makeGuardedLoader(
  mediaRequest: Plan['mediaRequest'],
  allowedOrigin: string,
  onAccessFailure?: (failure: HlsFailure) => void,
): new (config: HlsConfig) => Loader<LoaderContext> {
  return class GuardedLoader implements Loader<LoaderContext> {
    context: LoaderContext | null = null;
    stats: LoaderStats = makeStats();
    private controller: AbortController | null = null;
    private lastResponse: Response | null = null;

    constructor(_config: HlsConfig) {
      // The guard is enforced per load, not once per instance.
    }

    load(context: LoaderContext, _config: LoaderConfiguration, callbacks: LoaderCallbacks<LoaderContext>): void {
      this.context = context;
      this.lastResponse = null;
      const stats = this.stats;
      Object.assign(stats, makeStats());
      stats.loading.start = performance.now();

      let safeUrl: string;
      try {
        safeUrl = guardDestination(context.url, allowedOrigin);
      } catch {
        stats.loading.end = performance.now();
        callbacks.onError({ code: LOADER_ERROR_FATAL, text: 'unsafe media destination' }, context, null, stats);
        return;
      }

      const controller = new AbortController();
      this.controller = controller;

      const headers: Record<string, string> = { ...(context.headers ?? {}) };
      // Match hls.js FetchLoader: rangeEnd 0 is the "whole segment" sentinel and
      // must not produce a Range header; a positive rangeEnd is the exclusive end.
      if (context.rangeEnd !== undefined && context.rangeEnd > 0) {
        headers['Range'] = `bytes=${context.rangeStart ?? 0}-${context.rangeEnd - 1}`;
      }

      let request: Request;
      try {
        request = mediaRequest(safeUrl, {
          method: 'GET',
          headers,
          signal: controller.signal,
          redirect: 'error',
        });
      } catch {
        stats.loading.end = performance.now();
        callbacks.onError({ code: LOADER_ERROR_FATAL, text: 'media request rejected' }, context, null, stats);
        return;
      }

      fetch(request)
        .then((response) => {
          controller.signal.throwIfAborted();
          stats.loading.first = performance.now();
          if (response.redirected || (response.url && !sameInstallationOrigin(response.url, allowedOrigin))) {
            controller.abort();
            stats.loading.end = performance.now();
            callbacks.onError({ code: LOADER_ERROR_FATAL, text: 'redirect not allowed' }, context, response, stats);
            return;
          }
          if (!response.ok) {
            stats.loading.end = performance.now();
            callbacks.onError({ code: response.status, text: `HTTP ${response.status}` }, context, response, stats);
            // Some hls.js loaders retry or handle HTTP errors without emitting
            // hlsError. Use the guarded response as the source of truth.
            const failure = describeAccessFailure(response.status);
            if (failure) onAccessFailure?.(failure);
            return;
          }
          this.lastResponse = response;
          return readBounded(response, maxBytesFor(context)).then((buffer) => {
            controller.signal.throwIfAborted();
            stats.loaded = buffer.byteLength;
            stats.total = buffer.byteLength;
            stats.loading.end = performance.now();
            const data: string | ArrayBuffer = context.responseType === 'arraybuffer'
              ? buffer
              : decodeText(buffer);
            callbacks.onSuccess({ url: context.url, data }, stats, context, response);
          });
        })
        .catch(() => {
          if (controller.signal.aborted) {
            stats.aborted = true;
            stats.loading.end = performance.now();
            callbacks.onAbort?.(stats, context, null);
            return;
          }
          stats.loading.end = performance.now();
          // Fetch errors can contain the request URL; never forward their text.
          callbacks.onError({ code: LOADER_ERROR_NETWORK, text: 'media fetch failed' }, context, this.lastResponse, stats);
        });
    }

    abort(): void {
      this.controller?.abort();
    }

    destroy(): void {
      this.abort();
      this.context = null;
      this.lastResponse = null;
    }

    getCacheAge(): number | null {
      const age = this.lastResponse?.headers.get('age');
      if (age == null) return null;
      const value = Number(age);
      return Number.isFinite(value) ? value : null;
    }

    getResponseHeader(name: string): string | null {
      return this.lastResponse?.headers.get(name) ?? null;
    }
  };
}

type HlsFailure = { message: string; code?: MediaError['code'] };

function describeAccessFailure(status: number | undefined): HlsFailure | undefined {
  if (status === 401) return { message: 'Playback session ended. Sign in again.', code: 'invalid' };
  if (status === 403) return { message: 'Playback is not permitted.', code: 'denied' };
}

function terminalHlsFailure(data: ErrorData): HlsFailure | undefined {
  if (data.type === 'networkError') {
    // hls.js can emit the failure synchronously from the loader callback.
    const failure = describeAccessFailure(data.response?.code);
    if (failure) return failure;
    if (data.fatal) return { message: 'Network error while loading stream.', code: 'network' };
  }
  if (!data.fatal) return;
  if (data.type === 'mediaError') return { message: 'This media could not be decoded.' };
  if (data.type === 'muxError') return { message: 'Stream processing failed.' };
  if (
    data.details === 'manifestLoadError' ||
    data.details === 'levelLoadError' ||
    data.details === 'manifestParsingError'
  ) {
    return { message: 'Could not load the stream manifest.' };
  }
  return { message: 'Stream playback failed.' };
}

export async function createHls(
  plan: Plan,
  onFatal: (failure: HlsFailure) => void,
  isCurrent: () => boolean,
): Promise<HlsLike | null> {
  const mod = await import('hls.js');
  if (!isCurrent()) return null;

  const Hls = mod.default as HlsConstructorLike;
  if (!Hls || typeof Hls.isSupported !== 'function' || !Hls.isSupported()) {
    throw new MediaError('unsupported');
  }

  const allowedOrigin = new URL(plan.url).origin;
  const GuardedLoader = makeGuardedLoader(plan.mediaRequest, allowedOrigin, (failure) => {
    if (isCurrent()) onFatal(failure);
  });
  const hls = new Hls({
    debug: false,
    enableWorker: false,
    enableSoftwareAES: true,
    loader: GuardedLoader,
  });

  hls.on('hlsError', (_event, data) => {
    if (!data || !isCurrent()) return;
    const failure = terminalHlsFailure(data);
    if (failure) onFatal(failure);
  });
  return hls;
}
