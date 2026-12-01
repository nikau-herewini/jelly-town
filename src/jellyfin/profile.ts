// Client/device identity and the conservative browser device profile used for
// PlaybackInfo. The device ID is a per-session value (persisted only with explicit
// remembered login); it is not a permanent installation or tracking identifier.

import type { DeviceInfo } from '@jellyfin/sdk';
import type { DeviceProfile } from '@jellyfin/sdk/lib/generated-client/models/device-profile';

export const CLIENT_NAME = 'Jelly Town';
export const CLIENT_VERSION = '0.0.0-p01';
export const DEVICE_NAME = 'Jelly Town Web';

/** Generate a fresh per-session device ID. */
export function createDeviceId(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

export function makeDeviceInfo(deviceId: string): DeviceInfo {
  return { id: deviceId, name: DEVICE_NAME };
}

/**
 * Conservative, tested-baseline browser profile. Direct play is constrained to the
 * MP4 H.264/AAC source actually exercised in P01; no webm/AV1 or AC3/E-AC3/FLAC claims.
 * Transcode is HLS VOD only. Direct stream and video stream copy are disabled so a
 * returned streaming endpoint is always a real video encode, never a remux.
 */
export function makeDeviceProfile(): DeviceProfile {
  return {
    Name: `${CLIENT_NAME} ${CLIENT_VERSION}`,
    MaxStreamingBitrate: 20_000_000,
    MaxStaticBitrate: 100_000_000,
    MusicStreamingTranscodingBitrate: 1_280_000,
    MaxStaticMusicBitrate: 100_000_000,
    DirectPlayProfiles: [
      {
        Type: 'Video',
        Container: 'mp4,m4v',
        VideoCodec: 'h264',
        AudioCodec: 'aac',
      },
    ],
    TranscodingProfiles: [
      {
        Container: 'ts',
        Type: 'Video',
        VideoCodec: 'h264',
        AudioCodec: 'aac',
        Protocol: 'hls',
        EstimateContentLength: false,
        EnableMpegtsM2TsMode: false,
        TranscodeSeekInfo: 'Auto',
        CopyTimestamps: false,
        Context: 'Streaming',
        EnableSubtitlesInManifest: false,
        MinSegments: 1,
        SegmentLength: 3,
      },
    ],
    ContainerProfiles: [],
    CodecProfiles: [
      {
        Type: 'Video',
        Codec: 'h264',
        Conditions: [
          {
            Condition: 'EqualsAny',
            Property: 'VideoProfile',
            Value: 'high|main|baseline|constrained baseline',
            IsRequired: false,
          },
          {
            Condition: 'LessThanEqual',
            Property: 'VideoLevel',
            Value: '51',
            IsRequired: false,
          },
        ],
      },
    ],
    SubtitleProfiles: [
      { Format: 'vtt', Method: 'External' },
      { Format: 'srt', Method: 'External' },
    ],
  };
}
