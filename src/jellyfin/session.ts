// Account-scoped session. One SDK Api instance per authenticated session; the
// adapter owns the token and never exposes it. All async work is fenced by an epoch so
// late completions after logout/invalidation are discarded.

import type { Api } from '@jellyfin/sdk';
import { ImageType } from '@jellyfin/sdk/lib/generated-client/models/image-type';
import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models/base-item-kind';
import { ItemFields } from '@jellyfin/sdk/lib/generated-client/models/item-fields';
import { ItemSortBy } from '@jellyfin/sdk/lib/generated-client/models/item-sort-by';
import { SortOrder } from '@jellyfin/sdk/lib/generated-client/models/sort-order';
import { MediaStreamType } from '@jellyfin/sdk/lib/generated-client/models/media-stream-type';
import { MediaProtocol } from '@jellyfin/sdk/lib/generated-client/models/media-protocol';
import { MediaStreamProtocol } from '@jellyfin/sdk/lib/generated-client/models/media-stream-protocol';
import type { MediaSourceInfo } from '@jellyfin/sdk/lib/generated-client/models/media-source-info';
import type { PlayMethod } from '@jellyfin/sdk/lib/generated-client/models/play-method';

import { getImageApi } from '@jellyfin/sdk/lib/utils/api/image-api';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { getMediaInfoApi } from '@jellyfin/sdk/lib/utils/api/media-info-api';
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api';
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api';
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api';

import type { Choice, Movie, Plan, ReportKind, Session } from '../media/contracts';
import type { AdapterContext } from './context';
import { mediaError, toMediaError } from './errors';
import { assertSafeInstallationUrl } from './installation';
import { chooseMediaSource, resolvePlayMethod, toMovie, toTracks } from './mapping';
import { makeDeviceProfile } from './profile';

const POSTER_MAX_WIDTH = 512;
const POSTER_MAX_HEIGHT = 512;
const MAX_STREAMING_BITRATE = 20_000_000;
const ACTIVE_ENCODINGS_PATH = '/Videos/ActiveEncodings';

interface PlaybackContext {
  itemId: string;
  sourceId: string;
  playSessionId: string;
  playMethod: PlayMethod;
  startTimeTicks: number;
  liveStreamId: string | null;
  requiresClosing: boolean;
}

interface PermittedMeta {
  primaryTag?: string;
  primaryHash?: string;
}

function normalizeTicks(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

export class JellyfinSession implements Session {
  readonly name: string;

  private readonly userId: string;
  private readonly deviceId: string;
  private readonly api: Api;
  private readonly ctx: AdapterContext;
  private readonly permitted = new Map<string, PermittedMeta>();
  private readonly playbacks = new Map<string, PlaybackContext>();
  // A track index is relative to a server media source, not to a movie in general.
  private readonly sourceForItem = new Map<string, string>();
  private epoch = 0;
  private closed = false;

  constructor(
    ctx: AdapterContext,
    api: Api,
    userId: string,
    name: string,
    deviceId: string,
    readonly isAdministrator: boolean,
  ) {
    this.ctx = ctx;
    this.api = api;
    this.userId = userId;
    this.name = name;
    this.deviceId = deviceId;
  }

  private activeEpoch(): number {
    if (this.closed) {
      throw mediaError('invalid', 'session is closed');
    }
    return this.epoch;
  }

  private assertSameEpoch(started: number): void {
    if (this.closed || started !== this.epoch) {
      throw mediaError('invalid', 'session changed');
    }
  }

  private async call<T>(started: number, fn: () => Promise<T>): Promise<T> {
    try {
      const result = await fn();
      this.assertSameEpoch(started);
      return result;
    } catch (error) {
      throw toMediaError(error);
    }
  }

  private assertPermitted(id: string): void {
    if (!this.permitted.has(id)) {
      throw mediaError('denied', 'item is not in the authorised projection');
    }
  }

  /** Fence new work only; the token is cleared by logout/invalidate, not here. */
  private fence(): void {
    if (this.closed) return;
    this.closed = true;
    this.epoch += 1;
    this.permitted.clear();
    this.playbacks.clear();
    this.sourceForItem.clear();
  }

  async verifyAdministrator(signal: AbortSignal): Promise<boolean> {
    const epoch = this.activeEpoch();
    const { data } = await this.call(epoch, () => getUserApi(this.api).getCurrentUser({ signal }));
    if (data?.Id !== this.userId || (data.ServerId && data.ServerId !== this.ctx.installation.serverId)) {
      throw mediaError('invalid', 'current user identity changed');
    }
    return data.Policy?.IsAdministrator === true;
  }

  async page(start: number, limit: number, signal: AbortSignal): Promise<{ items: Movie[]; total: number }> {
    const epoch = this.activeEpoch();
    const response = await this.call(epoch, () =>
      getLibraryApi(this.api).getItems(
        {
          userId: this.userId,
          startIndex: start,
          limit,
          recursive: true,
          includeItemTypes: [BaseItemKind.Movie],
          sortBy: [ItemSortBy.SortName],
          sortOrder: [SortOrder.Ascending],
          fields: [ItemFields.Genres, ItemFields.Overview, ItemFields.Tags],
          enableUserData: true,
          enableTotalRecordCount: true,
          enableImages: true,
          enableImageTypes: [ImageType.Primary],
          imageTypeLimit: 1,
        },
        { signal },
      ),
    );

    const result = response.data;
    const rows = Array.isArray(result?.Items) ? result.Items : [];
    const items: Movie[] = [];
    for (const row of rows) {
      const movie = toMovie(row);
      if (!movie) continue;
      items.push(movie);
      // Deduplicate only the permission set. Duplicate rows are still returned so the
      // caller pages by actually-consumed rows, not by the unique count.
      if (!this.permitted.has(movie.id)) {
        this.permitted.set(movie.id, {
          primaryTag: movie.primaryTag,
          primaryHash: movie.primaryHash,
        });
      }
    }
    const total = typeof result?.TotalRecordCount === 'number' ? result.TotalRecordCount : items.length;
    return { items, total };
  }

  async poster(id: string, signal: AbortSignal): Promise<Blob> {
    const epoch = this.activeEpoch();
    this.assertPermitted(id);
    const meta = this.permitted.get(id);
    if (!meta || typeof meta.primaryTag !== 'string' || meta.primaryTag.length === 0) {
      throw mediaError('unsupported', 'no primary image');
    }
    const response = await this.call(epoch, () =>
      getImageApi(this.api).getItemImage(
        {
          itemId: id,
          imageType: ImageType.Primary,
          maxWidth: POSTER_MAX_WIDTH,
          maxHeight: POSTER_MAX_HEIGHT,
          tag: meta.primaryTag,
        },
        { responseType: 'blob', signal },
      ),
    );
    const blob = response.data;
    if (!blob || typeof blob !== 'object' || typeof (blob as Blob).size !== 'number') {
      throw mediaError('malformed', 'unexpected image response');
    }
    return blob as Blob;
  }

  async setWatched(id: string, watched: boolean): Promise<void> {
    const epoch = this.activeEpoch();
    this.assertPermitted(id);
    const userDataApi = getUserDataApi(this.api);
    if (watched) {
      await this.call(epoch, () => userDataApi.markPlayedItem({ itemId: id, userId: this.userId }));
    } else {
      await this.call(epoch, () => userDataApi.markUnplayedItem({ itemId: id, userId: this.userId }));
    }
  }

  async negotiate(id: string, choice: Choice, signal: AbortSignal): Promise<Plan> {
    const epoch = this.activeEpoch();
    this.assertPermitted(id);
    const startTimeTicks = normalizeTicks(choice.startTicks);
    const prefixed = this.ctx.installation.apiPathPrefix !== '';

    // Request a full VOD timeline (start at 0). Resume is applied by the player
    // seeking inside that timeline, never by assuming the server shifted the stream.
    const response = await this.call(epoch, () =>
      getMediaInfoApi(this.api).getPostedPlaybackInfo(
        {
          itemId: id,
          userId: this.userId,
          startTimeTicks: 0,
          audioStreamIndex: choice.audioIndex,
          subtitleStreamIndex: choice.subtitleIndex ?? -1,
          maxStreamingBitrate: MAX_STREAMING_BITRATE,
          enableDirectPlay: prefixed ? false : undefined,
          playbackInfoDto: {
            MediaSourceId: this.sourceForItem.get(id),
            AudioStreamIndex: choice.audioIndex,
            SubtitleStreamIndex: choice.subtitleIndex ?? -1,
            DeviceProfile: makeDeviceProfile(),
            EnableDirectPlay: !prefixed,
            EnableDirectStream: false,
            EnableTranscoding: true,
            AllowVideoStreamCopy: false,
            AllowAudioStreamCopy: true,
          },
        },
        { signal },
      ),
    );

    const info = response.data;
    if (info?.ErrorCode) {
      const code = info.ErrorCode;
      if (code === 'NotAllowed') throw mediaError('denied');
      if (code === 'NoCompatibleStream') throw mediaError('unsupported', 'no compatible stream');
      throw mediaError('malformed');
    }
    if (typeof info?.PlaySessionId !== 'string' || info.PlaySessionId.length === 0) {
      throw mediaError('malformed', 'missing play session id');
    }
    const source = chooseMediaSource(info.MediaSources);
    if (!source) {
      throw mediaError('unsupported', 'no media source');
    }

    const sourceId = source.Id as string;
    const playMethod = resolvePlayMethod(source);
    if (playMethod === 'DirectPlay' && (source.Protocol !== MediaProtocol.File || source.SupportsDirectPlay !== true)) {
      throw mediaError('unsupported', 'direct play requires a supported local file');
    }
    if (playMethod === 'Transcode' && source.SupportsTranscoding !== true) {
      // With DirectStream and video stream copy disabled, this source cannot be
      // video-encoded and is therefore a remux-only source we must not guess about.
      throw mediaError('unsupported', 'remux-only source is not supported');
    }
    if (playMethod === 'Transcode' && source.TranscodingSubProtocol !== MediaStreamProtocol.Hls) {
      // Only the confirmed HLS transport is supported; never expose a guessed
      // progressive-http or other stream endpoint.
      throw mediaError('unsupported', 'non-HLS stream endpoint is not supported');
    }
    const method: Plan['method'] = playMethod === 'DirectPlay' ? 'DirectPlay' : 'Transcode';
    const playSessionId = info.PlaySessionId;

    const url = this.buildStreamUrl(id, sourceId, source, playMethod);
    const subtitleUrl = this.buildSubtitleUrl(source, choice.subtitleIndex);

    const plan: Plan = {
      itemId: id,
      sourceId,
      playSessionId,
      method,
      url,
      tracks: toTracks(source.MediaStreams),
      // Explicit VOD timeline: media time 0 equals absolute tick 0 for every plan.
      timelineOriginTicks: 0,
      mediaRequest: (mediaUrl, init) => this.mediaRequest(mediaUrl, init),
      subtitleUrl,
    };

    this.sourceForItem.set(id, sourceId);
    this.playbacks.set(playSessionId, {
      itemId: id,
      sourceId,
      playSessionId,
      playMethod,
      startTimeTicks,
      liveStreamId: typeof source.LiveStreamId === 'string' ? source.LiveStreamId : null,
      requiresClosing: source.RequiresClosing === true,
    });
    return plan;
  }

  async report(plan: Plan, kind: ReportKind, ticks: number, paused: boolean): Promise<void> {
    const epoch = this.activeEpoch();
    const context = this.playbacks.get(plan.playSessionId);
    if (!context) {
      throw mediaError('malformed', 'unknown play session');
    }
    if (context.itemId !== plan.itemId || context.sourceId !== plan.sourceId) {
      throw mediaError('malformed', 'plan does not match play session');
    }
    const positionTicks = normalizeTicks(ticks);
    const sessionApi = getSessionApi(this.api);

    if (kind === 'start') {
      await this.call(epoch, () =>
        sessionApi.reportPlaybackStart({
          playbackStartInfo: {
            ItemId: context.itemId,
            MediaSourceId: context.sourceId,
            PlaySessionId: context.playSessionId,
            PlayMethod: context.playMethod,
            PositionTicks: positionTicks,
            PlaybackStartTimeTicks: context.startTimeTicks,
            IsPaused: paused,
            CanSeek: true,
          },
        }),
      );
    } else if (kind === 'progress') {
      await this.call(epoch, () =>
        sessionApi.reportPlaybackProgress({
          playbackProgressInfo: {
            ItemId: context.itemId,
            MediaSourceId: context.sourceId,
            PlaySessionId: context.playSessionId,
            PlayMethod: context.playMethod,
            PositionTicks: positionTicks,
            PlaybackStartTimeTicks: context.startTimeTicks,
            IsPaused: paused,
            CanSeek: true,
          },
        }),
      );
    } else {
      await this.call(epoch, () =>
        sessionApi.reportPlaybackStopped({
          playbackStopInfo: {
            ItemId: context.itemId,
            MediaSourceId: context.sourceId,
            PlaySessionId: context.playSessionId,
            PositionTicks: positionTicks,
            Failed: false,
          },
        }),
      );
    }
  }

  async release(plan: Plan): Promise<void> {
    const context = this.playbacks.get(plan.playSessionId);
    if (!context) return;
    this.playbacks.delete(plan.playSessionId);

    if (context.playMethod !== 'DirectPlay') {
      // Standard active HLS encoder cleanup for VOD transcodes/remuxes.
      try {
        await this.stopActiveEncoding(context.playSessionId);
      } catch {
        // Best effort: final encoder cleanup is not guaranteed after network loss.
      }
    }
    if (context.requiresClosing && context.liveStreamId) {
      try {
        await getMediaInfoApi(this.api).closeLiveStream({ liveStreamId: context.liveStreamId });
      } catch {
        // Best effort.
      }
    }
  }

  forgetLogin(): void {
    if (this.ctx.authStore.get()?.token === this.api.accessToken) this.ctx.authStore.remove();
  }

  async logout(): Promise<boolean> {
    if (this.closed) return true;
    const api = this.api;
    this.fence();
    // Clear local credentials immediately; remote revocation is attempted below.
    this.forgetLogin();
    let remoteConfirmed = false;
    try {
      await getSessionApi(api).reportSessionEnded();
      remoteConfirmed = true;
    } catch {
      remoteConfirmed = false;
    }
    api.update({ accessToken: '' });
    return remoteConfirmed;
  }

  invalidate(): void {
    this.fence();
    this.forgetLogin();
    this.api.update({ accessToken: '' });
  }

  private buildStreamUrl(itemId: string, sourceId: string, source: MediaSourceInfo, playMethod: PlayMethod): string {
    if (playMethod === 'DirectPlay') {
      // The native element follows redirects. CSP constrains origin, not a subpath.
      // Do not issue a native credentialed URL for a prefixed installation.
      if (this.ctx.installation.apiPathPrefix) throw mediaError('unsupported');
      const raw = this.api.getUri(`/Videos/${itemId}/stream`, {
        static: 'true',
        mediaSourceId: sourceId,
      });
      const url = this.credentialUrl(raw);
      assertSafeInstallationUrl(url, this.ctx.installation);
      return url;
    }
    const transcodingUrl = source.TranscodingUrl;
    if (typeof transcodingUrl !== 'string' || transcodingUrl.length === 0) {
      throw mediaError('unsupported', 'missing stream endpoint');
    }
    return this.serverMediaUrl(transcodingUrl);
  }

  private buildSubtitleUrl(source: MediaSourceInfo, subtitleIndex?: number): string | undefined {
    if (typeof subtitleIndex !== 'number') return undefined;
    const streams = Array.isArray(source.MediaStreams) ? source.MediaStreams : [];
    const stream = streams.find(
      (candidate) =>
        candidate.Type === MediaStreamType.Subtitle &&
        candidate.Index === subtitleIndex &&
        candidate.IsExternal === true,
    );
    const deliveryUrl = stream?.DeliveryUrl;
    if (typeof deliveryUrl !== 'string' || deliveryUrl.length === 0) return undefined;
    return this.serverMediaUrl(deliveryUrl);
  }

  private serverMediaUrl(path: string): string {
    const { origin, apiPathPrefix } = this.ctx.installation;
    // Axios appends local SDK paths to its base, even with a leading slash.
    // A server path that already contains the proxy prefix must not be prefixed twice.
    const raw = apiPathPrefix && path.startsWith(`${apiPathPrefix}/`)
      ? origin + path
      : this.api.getUri(path);
    return this.cleanUrl(raw).toString();
  }

  /** Stop the active HLS encoder for this device and play session (VOD teardown). */
  private async stopActiveEncoding(playSessionId: string): Promise<void> {
    const url = this.api.getUri(ACTIVE_ENCODINGS_PATH, {
      deviceId: this.deviceId,
      playSessionId,
    });
    assertSafeInstallationUrl(url, this.ctx.installation);
    await this.api.axiosInstance.delete(url, {
      headers: { Authorization: this.api.authorizationHeader },
    });
  }

  private cleanUrl(raw: string): URL {
    const url = assertSafeInstallationUrl(raw, this.ctx.installation);
    for (const k of [...url.searchParams.keys()]) if (/^(api_?key|access_?token)$/i.test(k)) url.searchParams.delete(k);
    return url;
  }

  /** Put the token in the query only for the native media element. */
  private credentialUrl(absoluteUrl: string): string {
    const url = this.cleanUrl(absoluteUrl);
    url.searchParams.set('ApiKey', this.api.accessToken);
    return url.toString();
  }

  /** Auth-safe same-installation request construction (header, never query). */
  private mediaRequest(rawUrl: string, init: RequestInit): Request {
    this.activeEpoch();
    const url = this.cleanUrl(rawUrl);
    const headers = new Headers(init?.headers);
    headers.set('Authorization', this.api.authorizationHeader);
    // Always fail closed on redirects, even if a caller omitted the option.
    return new Request(url.toString(), { ...init, redirect: 'error', headers });
  }
}
