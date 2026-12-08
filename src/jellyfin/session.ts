// Account-scoped session. One SDK Api instance per authenticated session; the
// adapter owns the token and never exposes it. Closing the account fences its work;
// a separate catalogue epoch fences late results after the listing is revoked.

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
import type { VerifiedAdapterContext } from './context';
import { abortError, checkAbort, mediaError, toMediaError } from './errors';
import { assertSafeInstallationUrl } from './installation';
import { chooseMediaSource, resolvePlayMethod, toMovie, toTracks } from './mapping';
import { makeDeviceProfile } from './profile';
import { isCurrentAuthRecord } from './storage';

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
  assertPermitted: () => void;
}

function normalizeTicks(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

export class JellyfinSession implements Session {
  readonly name: string;
  readonly serverId: string;

  private readonly userId: string;
  private readonly deviceId: string;
  private readonly api: Api;
  private readonly ctx: VerifiedAdapterContext;
  private readonly permitted = new Map<string, string | undefined>();
  private readonly denied = new Set<string>();
  private readonly playbacks = new Map<Plan, PlaybackContext>();
  // A track index is relative to a server media source, not to a movie in general.
  private readonly sourceForItem = new Map<string, string>();
  private catalogueEpoch = 0;
  private closed = false;

  constructor(
    ctx: VerifiedAdapterContext,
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
    this.serverId = ctx.serverId;
  }

  private assertOpen(): void {
    if (this.closed) throw mediaError('invalid', 'session is closed');
  }

  private async call<T>(check: () => void, fn: () => Promise<T>): Promise<T> {
    check();
    let result: T;
    try {
      result = await fn();
    } catch (error) {
      check();
      throw toMediaError(error);
    }
    check();
    return result;
  }

  private catalogueGuard(signal?: AbortSignal, id?: string): () => void {
    const epoch = this.catalogueEpoch;
    return () => {
      this.assertOpen();
      checkAbort(signal);
      if (epoch !== this.catalogueEpoch) throw abortError();
      if (id !== undefined && !this.permitted.has(id)) {
        throw mediaError('denied', 'item is not in the authorised projection');
      }
    };
  }

  resetCatalogue(): void {
    this.catalogueEpoch += 1;
    this.permitted.clear();
    this.denied.clear();
    this.sourceForItem.clear();
    // Keep issued plans for final stop and release; they cannot start new work.
  }

  denyItem(id: string): void {
    if (this.closed) return;
    this.denied.add(id);
    this.permitted.delete(id);
    this.sourceForItem.delete(id);
  }

  /** Fence new work only; the token is cleared by logout/invalidate, not here. */
  private fence(): void {
    this.closed = true;
    this.resetCatalogue();
    this.playbacks.clear();
  }

  async verifyAdministrator(signal: AbortSignal): Promise<boolean> {
    const check = () => { this.assertOpen(); checkAbort(signal); };
    const { data } = await this.call(check, () => getUserApi(this.api).getCurrentUser({ signal }));
    check();
    if (data?.Id !== this.userId || (data.ServerId && data.ServerId !== this.serverId)) {
      throw mediaError('invalid', 'current user identity changed');
    }
    return data.Policy?.IsAdministrator === true;
  }

  async page(start: number, limit: number, signal: AbortSignal): Promise<{ items: Movie[]; total: number; consumed: number }> {
    const check = this.catalogueGuard(signal);
    const response = await this.call(check, () =>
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

    check();
    const rows = response.data?.Items;
    const total = response.data?.TotalRecordCount;
    if (!Array.isArray(rows) || typeof total !== 'number' || !Number.isSafeInteger(total) || total < rows.length) {
      throw mediaError('malformed', 'unexpected catalogue response');
    }
    const items: Movie[] = [];
    for (const row of rows) {
      const movie = toMovie(row);
      if (!movie || this.denied.has(movie.id)) continue;
      items.push(movie);
      // Keep duplicate rows in the result, but always refresh the permission metadata.
      this.permitted.set(movie.id, movie.primaryTag);
    }
    return { items, total, consumed: rows.length };
  }

  async poster(id: string, signal: AbortSignal): Promise<Blob> {
    const checkItem = this.catalogueGuard(signal, id);
    checkItem();
    const tag = this.permitted.get(id);
    if (typeof tag !== 'string' || tag.length === 0) throw mediaError('unsupported', 'no primary image');
    const check = () => {
      checkItem();
      if (tag !== this.permitted.get(id)) throw abortError();
    };
    const response = await this.call(check, () =>
      getImageApi(this.api).getItemImage(
        {
          itemId: id,
          imageType: ImageType.Primary,
          maxWidth: POSTER_MAX_WIDTH,
          maxHeight: POSTER_MAX_HEIGHT,
          tag,
        },
        { responseType: 'blob', signal },
      ),
    );
    check();
    const blob = response.data;
    if (!blob || typeof blob !== 'object' || typeof (blob as Blob).size !== 'number') {
      throw mediaError('malformed', 'unexpected image response');
    }
    return blob as Blob;
  }

  async setWatched(id: string, watched: boolean, signal?: AbortSignal): Promise<void> {
    const check = this.catalogueGuard(signal, id);
    const userDataApi = getUserDataApi(this.api);
    if (watched) {
      await this.call(check, () => userDataApi.markPlayedItem({ itemId: id, userId: this.userId }, { signal }));
    } else {
      await this.call(check, () => userDataApi.markUnplayedItem({ itemId: id, userId: this.userId }, { signal }));
    }
    check();
  }

  async negotiate(id: string, choice: Choice, signal: AbortSignal): Promise<Plan> {
    const check = this.catalogueGuard(signal, id);
    const startTimeTicks = normalizeTicks(choice.startTicks);
    const prefixed = this.ctx.installation.apiPathPrefix !== '';

    // Request a full VOD timeline (start at 0). Resume is applied by the player
    // seeking inside that timeline, never by assuming the server shifted the stream.
    const response = await this.call(check, () =>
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

    check();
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

    const assertPermitted = this.catalogueGuard(undefined, id);
    const plan: Plan = {
      itemId: id,
      sourceId,
      playSessionId,
      method,
      url,
      tracks: toTracks(source.MediaStreams),
      // Explicit VOD timeline: media time 0 equals absolute tick 0 for every plan.
      timelineOriginTicks: 0,
      mediaRequest: (mediaUrl, init) => {
        assertPermitted();
        if (!this.playbacks.has(plan)) throw mediaError('denied', 'play session released');
        return this.mediaRequest(mediaUrl, init);
      },
      subtitleUrl,
    };

    this.sourceForItem.set(id, sourceId);
    this.playbacks.set(plan, {
      itemId: id,
      sourceId,
      playSessionId,
      playMethod,
      startTimeTicks,
      liveStreamId: typeof source.LiveStreamId === 'string' ? source.LiveStreamId : null,
      requiresClosing: source.RequiresClosing === true,
      assertPermitted,
    });
    return plan;
  }

  async report(plan: Plan, kind: ReportKind, ticks: number, paused: boolean): Promise<void> {
    this.assertOpen();
    const context = this.playbacks.get(plan);
    if (!context) throw mediaError('malformed', 'unknown play session');
    const check = kind === 'stop' ? () => this.assertOpen() : context.assertPermitted;
    const positionTicks = normalizeTicks(ticks);
    const sessionApi = getSessionApi(this.api);

    if (kind === 'start') {
      await this.call(check, () =>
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
      await this.call(check, () =>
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
      await this.call(check, () =>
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
    const context = this.playbacks.get(plan);
    if (!context) return;
    this.playbacks.delete(plan);

    if (context.playMethod !== 'DirectPlay') {
      // Standard active HLS encoder cleanup for VOD transcodes/remuxes.
      try {
        await this.stopActiveEncoding(context.playSessionId);
      } catch {
        // Best effort: final encoder cleanup is not guaranteed after network loss.
      }
    }
    if (!this.closed && context.requiresClosing && context.liveStreamId) {
      try {
        await getMediaInfoApi(this.api).closeLiveStream({ liveStreamId: context.liveStreamId });
      } catch {
        // Best effort.
      }
    }
  }

  forgetLogin(): void {
    const { authStore } = this.ctx;
    const token = this.api.accessToken;
    if (token && isCurrentAuthRecord(authStore, { token, serverId: this.serverId, deviceId: this.deviceId })) {
      authStore.remove();
    }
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
    const url = this.cleanUrl(rawUrl);
    const headers = new Headers(init?.headers);
    headers.set('Authorization', this.api.authorizationHeader);
    // Always fail closed on redirects, even if a caller omitted the option.
    return new Request(url.toString(), { ...init, redirect: 'error', headers });
  }
}
