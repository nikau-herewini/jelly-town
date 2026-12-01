// Lazy, locally bundled hls.js with a fail-closed fetch loader.
// No worker blob script: the instance runs on the main thread. Every manifest,
// segment, key and playlist request goes through the adapter's guarded
// mediaRequest and is rejected on redirects or foreign origins.
import type {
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
}

interface HlsInstanceLike extends HlsLike {
  on(event: string, cb: (event: string, data: unknown) => void): void;
  attachMedia(media: HTMLMediaElement): void;
  loadSource(url: string): void;
}

interface HlsConstructorLike {
  isSupported(): boolean;
  new (config?: Partial<HlsConfig>): HlsInstanceLike;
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
            return;
          }
          this.lastResponse = response;
          return readBounded(response, maxBytesFor(context)).then((buffer) => {
            stats.loaded = buffer.byteLength;
            stats.total = buffer.byteLength;
            stats.loading.end = performance.now();
            const data: string | ArrayBuffer = context.responseType === 'arraybuffer'
              ? buffer
              : decodeText(buffer);
            callbacks.onSuccess({ url: context.url, data }, stats, context, response);
          });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) {
            stats.aborted = true;
            stats.loading.end = performance.now();
            callbacks.onAbort?.(stats, context, null);
            return;
          }
          stats.loading.end = performance.now();
          const text = err instanceof Error ? err.message : 'network error';
          callbacks.onError({ code: LOADER_ERROR_NETWORK, text }, context, this.lastResponse, stats);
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

function describeHlsError(data: unknown): string {
  const details = (data as { type?: string; details?: string } | null | undefined) ?? {};
  if (details.type === 'networkError') return 'Network error while loading stream.';
  if (details.type === 'mediaError') return 'This media could not be decoded.';
  if (details.type === 'muxError') return 'Stream processing failed.';
  if (
    details.details === 'manifestLoadError' ||
    details.details === 'levelLoadError' ||
    details.details === 'manifestParsingError'
  ) {
    return 'Could not load the stream manifest.';
  }
  return 'Stream playback failed.';
}

export async function attachHls(
  video: HTMLMediaElement,
  plan: Plan,
  onFatal: (message: string) => void,
  isCurrent: () => boolean,
): Promise<HlsLike | null> {
  const mod = await import('hls.js');
  // Ownership must be re-checked after the lazy import and before touching the
  // shared media element. A stale attach would attach a second MediaSource over
  // a replacement player's, and a later destroy would detach it.
  if (!isCurrent()) return null;

  const Hls = mod.default as HlsConstructorLike;
  if (!Hls || typeof Hls.isSupported !== 'function' || !Hls.isSupported()) {
    throw new MediaError('unsupported');
  }

  const allowedOrigin = new URL(plan.url).origin;
  const GuardedLoader = makeGuardedLoader(plan.mediaRequest, allowedOrigin);
  const hls = new Hls({
    enableWorker: false,
    enableSoftwareAES: true,
    loader: GuardedLoader,
  });

  hls.on('hlsError', (_event, data) => {
    if (data && (data as { fatal?: boolean }).fatal) {
      onFatal(describeHlsError(data));
    }
  });

  // No await between the isCurrent() check above and these synchronous calls,
  // so ownership cannot change in between.
  hls.attachMedia(video);
  hls.loadSource(plan.url);
  return hls;
}
