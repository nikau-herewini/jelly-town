// DTO -> domain mapping. The adapter converts generated DTOs to plain media
// summaries and player plans; no DTO or token crosses this boundary.

import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto';
import type { MediaSourceInfo } from '@jellyfin/sdk/lib/generated-client/models/media-source-info';
import type { MediaStream } from '@jellyfin/sdk/lib/generated-client/models/media-stream';
import type { PlayMethod } from '@jellyfin/sdk/lib/generated-client/models/play-method';
import { MediaStreamType } from '@jellyfin/sdk/lib/generated-client/models/media-stream-type';
import type { Movie, Track } from '../media/contracts';

export function toMovie(dto: BaseItemDto | null | undefined): Movie | null {
  if (!dto) return null;
  const id = dto.Id;
  if (typeof id !== 'string' || id.length === 0) {
    // A row without a stable ID cannot be referenced; it is not part of the projection.
    return null;
  }
  const primaryTag = dto.ImageTags?.['Primary'] ?? undefined;
  const primaryHash = primaryTag ? (dto.ImageBlurHashes?.['Primary']?.[primaryTag] ?? undefined) : undefined;
  return {
    id,
    title: dto.Name ?? '',
    year: typeof dto.ProductionYear === 'number' ? dto.ProductionYear : undefined,
    genres: Array.isArray(dto.Genres) ? dto.Genres : [],
    overview: typeof dto.Overview === 'string' ? dto.Overview : undefined,
    runtimeTicks: typeof dto.RunTimeTicks === 'number' ? dto.RunTimeTicks : 0,
    resumeTicks: typeof dto.UserData?.PlaybackPositionTicks === 'number' ? dto.UserData.PlaybackPositionTicks : 0,
    watched: dto.UserData?.Played === true,
    primaryTag,
    primaryHash,
  };
}

function trackLabel(stream: MediaStream, kind: Track['kind']): string {
  if (typeof stream.DisplayTitle === 'string' && stream.DisplayTitle.trim().length > 0) {
    return stream.DisplayTitle;
  }
  if (typeof stream.Title === 'string' && stream.Title.trim().length > 0) {
    return stream.Title;
  }
  if (typeof stream.Language === 'string' && stream.Language.trim().length > 0) {
    return stream.Language;
  }
  const number = typeof stream.Index === 'number' ? stream.Index + 1 : 0;
  return `${kind === 'audio' ? 'Audio' : 'Subtitle'} ${number}`;
}

export function toTracks(streams: MediaStream[] | null | undefined): Track[] {
  if (!Array.isArray(streams)) return [];
  const tracks: Track[] = [];
  for (const stream of streams) {
    if (stream.Type !== MediaStreamType.Audio && stream.Type !== MediaStreamType.Subtitle) {
      continue;
    }
    if (typeof stream.Index !== 'number') continue;
    tracks.push({
      index: stream.Index,
      kind: stream.Type === MediaStreamType.Audio ? 'audio' : 'subtitle',
      label: trackLabel(stream, stream.Type === MediaStreamType.Audio ? 'audio' : 'subtitle'),
    });
  }
  return tracks;
}

/** Choose the first usable media source returned by PlaybackInfo. */
export function chooseMediaSource(sources: MediaSourceInfo[] | null | undefined): MediaSourceInfo | null {
  if (!Array.isArray(sources)) return null;
  for (const source of sources) {
    if (typeof source.Id === 'string' && source.Id.length > 0) {
      return source;
    }
  }
  return null;
}

/**
 * Confirmed transport for reporting. With DirectStream and video stream copy disabled,
 * a returned streaming endpoint is a real video transcode; otherwise it is direct play.
 * The adapter never guesses DirectStream/remux from codec or container names.
 */
export function resolvePlayMethod(source: MediaSourceInfo): PlayMethod {
  const hasStreamEndpoint = typeof source.TranscodingUrl === 'string' && source.TranscodingUrl.length > 0;
  return hasStreamEndpoint ? 'Transcode' : 'DirectPlay';
}
