import { describe, expect, it } from 'vitest';

import { makeDeviceProfile } from '../../src/jellyfin/profile';

describe('device profile constraints', () => {
  it('direct play is only the tested MP4 H.264/AAC baseline', () => {
    const profile = makeDeviceProfile();
    expect(profile.DirectPlayProfiles).toEqual([
      { Type: 'Video', Container: 'mp4,m4v', VideoCodec: 'h264', AudioCodec: 'aac' },
    ]);
  });

  it('makes no untested codec guesses', () => {
    const serialized = JSON.stringify(makeDeviceProfile()).toLowerCase();
    for (const codec of ['webm', 'vp8', 'vp9', 'av1', 'ac3', 'eac3', 'flac', 'vorbis', 'opus']) {
      expect(serialized).not.toContain(codec);
    }
  });

  it('transcodes only to HLS VOD H.264/AAC', () => {
    const profile = makeDeviceProfile();
    expect(profile.TranscodingProfiles).toHaveLength(1);
    expect(profile.TranscodingProfiles?.[0]).toMatchObject({
      Container: 'ts',
      Type: 'Video',
      VideoCodec: 'h264',
      AudioCodec: 'aac',
      Protocol: 'hls',
    });
  });
});
