import { describe, expect, it } from 'vitest';

import { connect } from '../../src/jellyfin';
import { createMemoryStore, type AuthRecord } from '../../src/jellyfin/storage';
import type { Movie, Plan } from '../../src/media/contracts';
import { createMockAxios, fakeBlob, networkFailure, unauthorized, type MockAxios } from './adapter-http';

const SERVER_ID = 'server-123';
const USER_ID = 'user-a';
const TOKEN = 'token-secret';
const TPS = 10_000_000;

const PUBLIC_INFO = { Id: SERVER_ID, ServerName: 'Lab', Version: '12.4.0', ProductName: 'Jellyfin Server' };
const USER = { Id: USER_ID, Name: 'Alice', ServerId: SERVER_ID };

function movieDto(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    Id: 'm1',
    Name: 'Synthetic MP4',
    ProductionYear: 2024,
    Genres: ['Action', 'Drama'],
    Overview: 'A short synthetic clip.',
    RunTimeTicks: 360_000_000_0,
    UserData: { PlaybackPositionTicks: 1_000_000_0, Played: false },
    ImageTags: { Primary: 'tag1' },
    ImageBlurHashes: { Primary: { tag1: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' } },
    ...overrides,
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function setup(options: { remember?: boolean; deviceIdFactory?: () => string; prefix?: string; policy?: unknown } = {}): Promise<{
  mock: MockAxios;
  store: ReturnType<typeof createMemoryStore>;
  session: Awaited<ReturnType<Awaited<ReturnType<typeof connect>>['login']>>;
  connection: Awaited<ReturnType<typeof connect>>;
}> {
  const mock = createMockAxios();
  const store = createMemoryStore();
  const prefix = options.prefix ?? '';
  const entry = `https://host${prefix}/web/p01.html`;
  mock.get(prefix + '/System/Info/Public', () => ({ data: PUBLIC_INFO }));
  mock.post(prefix + '/Users/AuthenticateByName', () => ({
    data: { AccessToken: TOKEN, ServerId: SERVER_ID, User: { ...USER, Policy: { IsAdministrator: true } } },
  }));
  mock.get(prefix + '/Users/Me', () => ({ data: { ...USER, Policy: options.policy } }));

  const connection = await connect(entry, {
    baseUrl: entry,
    axiosInstance: mock.instance,
    authStore: store,
    deviceIdFactory: options.deviceIdFactory,
  });
  const session = await connection.login('alice', 'pw', options.remember ?? false);
  return { mock, store, session, connection };
}

describe('login and remembered auth', () => {
  it('logs in by name and exposes only the account name', async () => {
    const { session, mock } = await setup();
    expect(session.name).toBe('Alice');
    const auth = mock.requests.find((r) => r.url.pathname === '/Users/AuthenticateByName');
    expect(auth?.method).toBe('post');
    expect(auth?.body).toEqual({ Username: 'alice', Pw: 'pw' });
    // Password must be sent only in this one request body and never retained in a record.
  });

  it.each([undefined, null, {}, { IsAdministrator: 'true' }, { IsAdministrator: 1 }, { IsAdministrator: false }])(
    'rejects unverified admin policy %j at login and restore', async (policy) => {
      const { session, connection } = await setup({ remember: true, policy });
      expect(session.isAdministrator).toBe(false);
      expect((await connection.restore())?.isAdministrator).toBe(false);
    },
  );

  it('recognizes only the verified current-user admin policy and rechecks it on restore', async () => {
    const { session, connection, mock } = await setup({ remember: true, policy: { IsAdministrator: true } });
    expect(session.isAdministrator).toBe(true);
    expect((await connection.restore())?.isAdministrator).toBe(true);
    mock.get('/Users/Me', () => ({ data: USER }));
    expect((await connection.restore())?.isAdministrator).toBe(false);
  });

  it('binds the issued token before validating the current user', async () => {
    const { mock } = await setup();
    const me = mock.requests.find((r) => r.url.pathname === '/Users/Me');
    expect(me?.headers['authorization']).toContain(`Token="${encodeURIComponent(TOKEN)}"`);
  });

  it('removes a previous opt-in record after a default login', async () => {
    const mock = createMockAxios();
    const store = createMemoryStore();
    store.set({ token: 'old-token', serverId: SERVER_ID, deviceId: 'old-device' });
    mock.get('/System/Info/Public', () => ({ data: PUBLIC_INFO }));
    mock.post('/Users/AuthenticateByName', () => ({
      data: { AccessToken: TOKEN, ServerId: SERVER_ID, User: { Id: USER_ID, Name: 'Alice' } },
    }));
    mock.get('/Users/Me', () => ({ data: USER }));
    const connection = await connect('https://host/web/p01.html', {
      baseUrl: 'https://host/web/p01.html',
      axiosInstance: mock.instance,
      authStore: store,
    });
    await connection.login('alice', 'pw', false);
    expect(store.get()).toBeNull();
  });

  it('drops its opt-in synchronously without removing a subsequent login during delayed teardown', async () => {
    const {session,store,mock}=await setup({remember:true});
    session.forgetLogin();
    expect(store.get()).toBeNull();
    const next={deviceId:'new-device',serverId:SERVER_ID,token:'other-issued-token'};
    store.set(next);
    mock.post('/Sessions/Logout',()=>({data:undefined}));
    await session.logout();
    expect(store.get()).toEqual(next);
  });

  it('does not persist by default', async () => {
    const { store } = await setup({ remember: false });
    expect(store.get()).toBeNull();
  });

  it('persists only the minimal record when remember is opted in', async () => {
    const { store } = await setup({ remember: true });
    const record = store.get() as AuthRecord;
    expect(record).not.toBeNull();
    expect(record.token).toBe(TOKEN);
    expect(record.serverId).toBe(SERVER_ID);
    expect(record.deviceId).toBeTruthy();
    // Only token, verified serverId and deviceId may be retained.
    expect(record).not.toHaveProperty('v');
    expect(record).not.toHaveProperty('apiBasePath');
    expect(record).not.toHaveProperty('deviceName');
    expect(record).not.toHaveProperty('password');
    expect(record).not.toHaveProperty('Pw');
    expect(record).not.toHaveProperty('username');
    expect(record).not.toHaveProperty('clientName');
    expect(record).not.toHaveProperty('clientVersion');
    expect(Object.keys(record).sort()).toEqual(['deviceId', 'serverId', 'token']);
  });
});

describe('restore()', () => {
  async function connectWithStore(record: AuthRecord | null) {
    const mock = createMockAxios();
    const store = createMemoryStore();
    if (record) store.set(record);
    mock.get('/System/Info/Public', () => ({ data: PUBLIC_INFO }));
    const connection = await connect('https://host/web/p01.html', {
      baseUrl: 'https://host/web/p01.html',
      axiosInstance: mock.instance,
      authStore: store,
    });
    return { mock, store, connection };
  }

  const validRecord: AuthRecord = {
    token: TOKEN,
    serverId: SERVER_ID,
    deviceId: 'device-1',
  };

  it('returns null when there is no record', async () => {
    const { connection } = await connectWithStore(null);
    await expect(connection.restore()).resolves.toBeNull();
  });

  it('restores after verifying Users/Me and server identity', async () => {
    const { connection, mock } = await connectWithStore(validRecord);
    mock.get('/Users/Me', () => ({ data: USER }));
    const session = await connection.restore();
    expect(session?.name).toBe('Alice');
    const me = mock.requests.find((r) => r.url.pathname === '/Users/Me');
    expect(me?.headers['authorization']).toContain(`Token="${encodeURIComponent(TOKEN)}"`);
  });

  it('clears the record and returns null on a confirmed 401', async () => {
    const { connection, mock, store } = await connectWithStore(validRecord);
    mock.get('/Users/Me', () => unauthorized());
    await expect(connection.restore()).resolves.toBeNull();
    expect(store.get()).toBeNull();
  });

  it('keeps the record and surfaces network failure for retry', async () => {
    const { connection, mock, store } = await connectWithStore(validRecord);
    mock.get('/Users/Me', () => {
      throw networkFailure();
    });
    await expect(connection.restore()).rejects.toEqual(expect.objectContaining({ code: 'network' as const }));
    expect(store.get()).toEqual(validRecord);
  });

  it('clears a record bound to a different installation or server', async () => {
    const { connection, mock, store } = await connectWithStore({
      ...validRecord,
      serverId: 'other-server',
    });
    mock.get('/Users/Me', () => ({ data: USER }));
    await expect(connection.restore()).resolves.toBeNull();
    expect(store.get()).toBeNull();
  });
});

describe('catalogue page()', () => {
  it('maps authorised rows into plain movies and exposes only the total', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', (req) => {
      expect(req.url.searchParams.get('userId')).toBe(USER_ID);
      expect(req.url.searchParams.get('recursive')).toBe('true');
      expect(req.url.searchParams.get('enableUserData')).toBe('true');
      return { data: { Items: [movieDto()], TotalRecordCount: 7 } };
    });

    const page = await session.page(0, 20, new AbortController().signal);
    expect(page.total).toBe(7);
    expect(page.items).toHaveLength(1);
    const movie: Movie = page.items[0];
    expect(movie).toMatchObject({
      id: 'm1',
      title: 'Synthetic MP4',
      year: 2024,
      genres: ['Action', 'Drama'],
      overview: 'A short synthetic clip.',
      runtimeTicks: 360_000_000_0,
      resumeTicks: 1_000_000_0,
      watched: false,
      primaryTag: 'tag1',
      primaryHash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj',
    });
  });

  it('pages by actually consumed rows even when duplicates appear', async () => {
    const { session, mock } = await setup();
    let calls = 0;
    mock.get('/Items', (req) => {
      calls += 1;
      const start = Number(req.url.searchParams.get('startIndex'));
      if (start === 0) {
        // Duplicate row within one consumed page.
        return { data: { Items: [movieDto(), movieDto()], TotalRecordCount: 3 } };
      }
      return { data: { Items: [movieDto({ Id: 'm2', Name: 'Second' })], TotalRecordCount: 3 } };
    });

    const first = await session.page(0, 2, new AbortController().signal);
    expect(first.items.map((m) => m.id)).toEqual(['m1', 'm1']);
    expect(first.total).toBe(3);

    const second = await session.page(2, 2, new AbortController().signal);
    expect(second.items.map((m) => m.id)).toEqual(['m2']);
    expect(calls).toBe(2);

    // Both consumed IDs are in the authorised projection.
    mock.get(/\/Items\/m2\/Images\/Primary$/, () => ({ data: fakeBlob(), headers: { 'content-type': 'image/jpeg' } }));
    const poster = await session.poster('m2', new AbortController().signal);
    expect(poster).toBeInstanceOf(Blob);
  });

  it('drops rows without a stable ID without crashing', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({
      data: { Items: [{ Name: 'No id' }, movieDto()], TotalRecordCount: 2 },
    }));
    const page = await session.page(0, 20, new AbortController().signal);
    expect(page.items.map((m) => m.id)).toEqual(['m1']);
  });

  it('returns an empty library as a valid browse state', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [], TotalRecordCount: 0 } }));
    const page = await session.page(0, 20, new AbortController().signal);
    expect(page).toEqual({ items: [], total: 0 });
  });
});

describe('poster()', () => {
  it('rejects IDs outside the authorised projection', async () => {
    const { session } = await setup();
    await expect(session.poster('forbidden', new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'denied' as const }),
    );
  });

  it('reports missing primary art as unsupported', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto({ ImageTags: {}, ImageBlurHashes: {} })], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    await expect(session.poster('m1', new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'unsupported' as const }),
    );
  });

  it('fetches a bounded, tagged primary image and returns a Blob', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.get(/\/Items\/m1\/Images\/Primary$/, (req) => {
      expect(req.url.searchParams.get('tag')).toBe('tag1');
      expect(req.url.searchParams.get('maxWidth')).toBe('512');
      return { data: fakeBlob(), headers: { 'content-type': 'image/jpeg' } };
    });
    const blob = await session.poster('m1', new AbortController().signal);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(0);
  });
});

describe('negotiate()', () => {
  it.each(['/videos/m1/master.m3u8', '/family/videos/m1/master.m3u8'])(
    'requests encoded HLS under /family for server endpoint %s', async (endpoint) => {
      const { session, mock } = await setup({ prefix: '/family' });
      const signal = new AbortController().signal;
      mock.get('/family/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
      await session.page(0, 1, signal);
      mock.post('/family/Items/m1/PlaybackInfo', (req) => {
        expect(req.url.searchParams.get('enableDirectPlay')).toBe('false');
        expect(req.body).toMatchObject({
          EnableDirectPlay: false, EnableDirectStream: false, EnableTranscoding: true, AllowVideoStreamCopy: false,
        });
        return { data: {
          PlaySessionId: 'ps-family',
          MediaSources: [{ Id: 'src-family', SupportsTranscoding: true, TranscodingSubProtocol: 'hls',
            TranscodingUrl: endpoint + '?api_key=server-token&VideoCodec=h264' }],
        } };
      });
      const plan = await session.negotiate('m1', { startTicks: 0 }, signal);
      expect(plan.method).toBe('Transcode');
      expect(plan.url).toBe('https://host/family/videos/m1/master.m3u8?VideoCodec=h264');
      const media = plan.mediaRequest(plan.url, {});
      expect(media.headers.get('Authorization')).toContain(`Token="${TOKEN}"`);
      expect(media.redirect).toBe('error');
      expect(() => plan.mediaRequest('https://host/videos/m1/segment.ts', {})).toThrow();
    },
  );

  it('never builds native direct media under /family even if the server offers it', async () => {
    const { session, mock } = await setup({ prefix: '/family' });
    const signal = new AbortController().signal;
    mock.get('/family/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 1, signal);
    mock.post('/family/Items/m1/PlaybackInfo', () => ({ data: {
      PlaySessionId: 'ps-family', MediaSources: [{ Id: 'src-family', Protocol: 'File', SupportsDirectPlay: true }],
    } }));
    await expect(session.negotiate('m1', { startTicks: 0 }, signal)).rejects.toMatchObject({ code: 'unsupported' });
  });
  it('builds a credentialed direct-play plan with tracks and timeline origin 0', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);

    mock.post(/\/Items\/m1\/PlaybackInfo$/, (req) => {
      expect(req.url.searchParams.get('userId')).toBe(USER_ID);
      expect(req.url.searchParams.get('startTimeTicks')).toBe('0');
      expect(req.url.searchParams.get('audioStreamIndex')).toBe('1');
      expect(req.url.searchParams.get('subtitleStreamIndex')).toBe('2');
      expect(req.body).toMatchObject({
        DeviceProfile: {
          Name: 'Jelly Town 0.0.0-p01',
          DirectPlayProfiles: [{ Container: 'mp4,m4v', VideoCodec: 'h264', AudioCodec: 'aac' }],
          TranscodingProfiles: [{ Protocol: 'hls', Container: 'ts', VideoCodec: 'h264', AudioCodec: 'aac' }],
        },
        EnableDirectPlay: true,
        EnableDirectStream: false,
        EnableTranscoding: true,
        AllowVideoStreamCopy: false,
        AllowAudioStreamCopy: true,
      });
      return {
        data: {
          PlaySessionId: 'ps-1',
          MediaSources: [
            {
              Id: 'src-1',
              Container: 'mp4',
              Protocol: 'File',
              SupportsDirectPlay: true,
              TranscodingUrl: null,
              MediaStreams: [
                { Index: 0, Type: 'Video', Codec: 'h264' },
                { Index: 1, Type: 'Audio', Codec: 'aac', DisplayTitle: 'Stereo', Language: 'eng' },
                {
                  Index: 2,
                  Type: 'Subtitle',
                  Codec: 'srt',
                  IsExternal: true,
                  DeliveryUrl: '/Videos/m1/src-1/Subtitles/2/Stream.vtt',
                  DisplayTitle: 'English',
                },
              ],
            },
          ],
        },
      };
    });

    const plan = await session.negotiate('m1', { startTicks: 0, audioIndex: 1, subtitleIndex: 2 }, new AbortController().signal);
    expect(plan.method).toBe('DirectPlay');
    expect(plan.sourceId).toBe('src-1');
    expect(plan.playSessionId).toBe('ps-1');
    expect(plan.timelineOriginTicks).toBe(0);
    expect(new URL(plan.url).pathname).toBe('/Videos/m1/stream');
    expect(plan.url).toContain('ApiKey=token-secret');
    expect(plan.url).toContain('static=true');
    expect(plan.url).toContain('mediaSourceId=src-1');
    expect(plan.tracks).toEqual([
      { index: 1, kind: 'audio', label: 'Stereo' },
      { index: 2, kind: 'subtitle', label: 'English' },
    ]);
    expect(plan.subtitleUrl).toContain('/Videos/m1/src-1/Subtitles/2/Stream.vtt');
    expect(plan.subtitleUrl).not.toContain(TOKEN);
  });

  it('requests a full VOD timeline and reports a video transcode', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);

    mock.post(/\/Items\/m1\/PlaybackInfo$/, (req) => {
      // Resume must not shift the stream: the server is asked for the full timeline.
      expect(req.url.searchParams.get('startTimeTicks')).toBe('0');
      return {
        data: {
          PlaySessionId: 'ps-2',
          MediaSources: [
            {
              Id: 'src-2',
              Container: 'mkv',
              Protocol: 'File',
              SupportsDirectPlay: false,
              SupportsTranscoding: true,
              TranscodingUrl: '/videos/m1/master.m3u8?MediaSourceId=src-2&VideoCodec=h264&AudioCodec=aac',
              TranscodingSubProtocol: 'hls',
              TranscodingContainer: 'ts',
              MediaStreams: [
                { Index: 0, Type: 'Video', Codec: 'mpeg2video' },
                { Index: 1, Type: 'Audio', Codec: 'mp2', DisplayTitle: 'Original', Language: 'eng' },
              ],
            },
          ],
        },
      };
    });

    const plan = await session.negotiate('m1', { startTicks: 600_000_000, audioIndex: 1 }, new AbortController().signal);
    expect(plan.method).toBe('Transcode');
    // Explicit full-VOD timeline origin; resume is a player seek, not a stream shift.
    expect(plan.timelineOriginTicks).toBe(0);
    const url = new URL(plan.url);
    expect(url.pathname).toBe('/videos/m1/master.m3u8');
    expect(url.searchParams.get('ApiKey')).toBeNull();
    await session.negotiate('m1', { startTicks: 600_000_000, audioIndex: 1 }, new AbortController().signal);
    expect(mock.requests.at(-1)?.body).toMatchObject({MediaSourceId: 'src-2', AudioStreamIndex: 1});
  });

  it('reports a streaming endpoint as Transcode without codec guessing', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({
      data: {
        PlaySessionId: 'ps-enc',
        MediaSources: [
          {
            Id: 'src-enc',
            Container: 'mkv',
            Protocol: 'File',
            SupportsTranscoding: true,
            TranscodingUrl: '/videos/m1/master.m3u8?MediaSourceId=src-enc',
            TranscodingSubProtocol: 'hls',
            TranscodingContainer: 'ts',
            MediaStreams: [{ Index: 0, Type: 'Video', Codec: 'h264' }],
          },
        ],
      },
    }));

    const plan = await session.negotiate('m1', { startTicks: 0 }, new AbortController().signal);
    expect(plan.method).toBe('Transcode');
    mock.post('/Sessions/Playing', (req) => {
      expect(req.body).toMatchObject({ PlaySessionId: 'ps-enc', PlayMethod: 'Transcode' });
      return { data: undefined };
    });
    await session.report(plan, 'start', 0, false);
  });

  it('rejects a remux-only source instead of guessing a transcode', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({
      data: {
        PlaySessionId: 'ps-remux',
        MediaSources: [
          {
            Id: 'src-remux',
            Container: 'mkv',
            Protocol: 'File',
            SupportsTranscoding: false,
            SupportsDirectStream: true,
            TranscodingUrl: '/videos/m1/master.m3u8?MediaSourceId=src-remux',
            TranscodingContainer: 'ts',
            MediaStreams: [{ Index: 0, Type: 'Video', Codec: 'h264' }],
          },
        ],
      },
    }));
    await expect(session.negotiate('m1', { startTicks: 0 }, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'unsupported' as const }),
    );
  });

  it('rejects a non-HLS stream endpoint', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({
      data: {
        PlaySessionId: 'ps-http',
        MediaSources: [
          {
            Id: 'src-http',
            Protocol: 'File',
            SupportsTranscoding: true,
            TranscodingUrl: '/videos/m1/stream?MediaSourceId=src-http',
            TranscodingSubProtocol: 'http',
            MediaStreams: [{ Index: 0, Type: 'Video', Codec: 'mpeg2video' }],
          },
        ],
      },
    }));
    await expect(session.negotiate('m1', { startTicks: 0 }, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'unsupported' as const }),
    );
  });

  it('rejects a remote URL source that offers no stream endpoint', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({
      data: {
        PlaySessionId: 'ps-remote',
        MediaSources: [
          { Id: 'src-remote', Protocol: 'Http', SupportsDirectPlay: true, TranscodingUrl: null, MediaStreams: [] },
        ],
      },
    }));
    await expect(session.negotiate('m1', { startTicks: 0 }, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'unsupported' as const }),
    );
  });

  it('rejects a playback response without a play session id', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({
      data: { MediaSources: [{ Id: 'src-1', Protocol: 'File', SupportsDirectPlay: true, MediaStreams: [] }] },
    }));
    await expect(session.negotiate('m1', { startTicks: 0 }, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'malformed' as const }),
    );
  });

  it('rejects a not-allowed playback decision without escalating', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({ data: { ErrorCode: 'NotAllowed', MediaSources: [] } }));
    await expect(session.negotiate('m1', { startTicks: 0 }, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'denied' as const }),
    );
  });

  it('rejects a source with no compatible stream as unsupported', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({ data: { PlaySessionId: 'ps', MediaSources: [] } }));
    await expect(session.negotiate('m1', { startTicks: 0 }, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'unsupported' as const }),
    );
  });

  it('rejects IDs outside the authorised projection', async () => {
    const { session } = await setup();
    await expect(session.negotiate('forbidden', { startTicks: 0 }, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'denied' as const }),
    );
  });
});

describe('report() and release()', () => {
  async function negotiated(session: Awaited<ReturnType<typeof setup>>['session'], mock: MockAxios, overrides: Record<string, unknown> = {}): Promise<Plan> {
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({
      data: {
        PlaySessionId: 'ps-1',
        MediaSources: [
          {
            Id: 'src-1',
            Container: 'mp4',
            Protocol: 'File',
            SupportsDirectPlay: true,
            LiveStreamId: overrides.liveStreamId ?? null,
            RequiresClosing: overrides.requiresClosing ?? false,
            MediaStreams: [{ Index: 1, Type: 'Audio', DisplayTitle: 'Stereo' }],
          },
        ],
      },
    }));
    return session.negotiate('m1', { startTicks: 1_000_000_0 }, new AbortController().signal);
  }

  it('sends start/progress/stop with the correct absolute position and method', async () => {
    const { session, mock } = await setup();
    const plan = await negotiated(session, mock);

    mock.post('/Sessions/Playing', (req) => {
      expect(req.body).toMatchObject({
        ItemId: 'm1',
        MediaSourceId: 'src-1',
        PlaySessionId: 'ps-1',
        PlayMethod: 'DirectPlay',
        PositionTicks: 1_000_000_0,
        PlaybackStartTimeTicks: 1_000_000_0,
        IsPaused: false,
        CanSeek: true,
      });
      return { data: undefined };
    });
    await session.report(plan, 'start', 1_000_000_0, false);

    mock.post('/Sessions/Playing/Progress', (req) => {
      expect(req.body).toMatchObject({ PositionTicks: 3_500_000_0, IsPaused: true, PlayMethod: 'DirectPlay' });
      return { data: undefined };
    });
    await session.report(plan, 'progress', 3_500_000_0, true);

    mock.post('/Sessions/Playing/Stopped', (req) => {
      expect(req.body).toMatchObject({ PositionTicks: 8_000_000_0, Failed: false });
      return { data: undefined };
    });
    await session.report(plan, 'stop', 8_000_000_0, false);
  });

  it('rejects reports for an unknown play session', async () => {
    const { session } = await setup();
    await expect(
      session.report(
        { itemId: 'm1', sourceId: 's', playSessionId: 'nope', method: 'DirectPlay', url: 'https://host/v', tracks: [], timelineOriginTicks: 0, mediaRequest: (u, i) => new Request(u, i) },
        'start',
        0,
        false,
      ),
    ).rejects.toEqual(expect.objectContaining({ code: 'malformed' as const }));
  });

  it('closes a live stream during release when the source requires closing', async () => {
    const { session, mock } = await setup();
    const plan = await negotiated(session, mock, { liveStreamId: 'live-1', requiresClosing: true });
    mock.post('/LiveStreams/Close', (req) => {
      expect(req.url.searchParams.get('liveStreamId')).toBe('live-1');
      return { data: undefined };
    });
    await session.release(plan);
  });

  it('stops the active HLS encoder on release', async () => {
    const { session, mock } = await setup({ deviceIdFactory: () => 'device-42' });
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({
      data: {
        PlaySessionId: 'ps-enc',
        MediaSources: [
          {
            Id: 'src-enc',
            Protocol: 'File',
            SupportsTranscoding: true,
            TranscodingUrl: '/videos/m1/master.m3u8?MediaSourceId=src-enc',
            TranscodingSubProtocol: 'hls',
            TranscodingContainer: 'ts',
            MediaStreams: [{ Index: 0, Type: 'Video', Codec: 'mpeg2video' }],
          },
        ],
      },
    }));
    const plan = await session.negotiate('m1', { startTicks: 0 }, new AbortController().signal);
    mock.del('/Videos/ActiveEncodings', (req) => {
      expect(req.url.searchParams.get('deviceId')).toBe('device-42');
      expect(req.url.searchParams.get('playSessionId')).toBe('ps-enc');
      return { data: undefined };
    });
    await session.release(plan);
  });
});

describe('setWatched()', () => {
  async function paged(session: Awaited<ReturnType<typeof setup>>['session'], mock: MockAxios): Promise<void> {
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
  }

  it('marks played and unplayed through the standard user-data endpoints', async () => {
    const { session, mock } = await setup();
    await paged(session, mock);
    mock.post('/UserPlayedItems/m1', (req) => {
      expect(req.url.searchParams.get('userId')).toBe(USER_ID);
      return { data: undefined };
    });
    await session.setWatched('m1', true);

    mock.del('/UserPlayedItems/m1', (req) => {
      expect(req.url.searchParams.get('userId')).toBe(USER_ID);
      return { data: undefined };
    });
    await session.setWatched('m1', false);
  });

  it('rejects IDs outside the authorised projection', async () => {
    const { session } = await setup();
    await expect(session.setWatched('forbidden', true)).rejects.toEqual(expect.objectContaining({ code: 'denied' as const }));
  });
});

describe('session fencing, logout and invalidation', () => {
  it('clears local auth and confirms logout', async () => {
    const { session, mock, store } = await setup({ remember: true });
    mock.post('/Sessions/Logout', (req) => {
      expect(req.headers['authorization']).toContain(`Token="${encodeURIComponent(TOKEN)}"`);
      return { data: undefined };
    });
    expect(await session.logout()).toBe(true);
    expect(store.get()).toBeNull();
    await expect(session.page(0, 20, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'invalid' as const }),
    );
  });

  it('clears local auth even when remote logout fails and reports false', async () => {
    const { session, mock, store } = await setup({ remember: true });
    mock.post('/Sessions/Logout', () => {
      throw networkFailure();
    });
    expect(await session.logout()).toBe(false);
    expect(store.get()).toBeNull();
  });

  it('invalidate() fences the session without a network call', async () => {
    const { session, store, mock } = await setup({ remember: true });
    session.invalidate();
    expect(store.get()).toBeNull();
    expect(mock.requests.some((r) => r.url.pathname === '/Sessions/Logout')).toBe(false);
    await expect(session.page(0, 20, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'invalid' as const }),
    );
  });

  it('discards a late page completion after logout', async () => {
    const { session, mock } = await setup();
    const gate = deferred<{ data: unknown }>();
    mock.get('/Items', () => gate.promise);
    mock.post('/Sessions/Logout', () => ({ data: undefined }));

    const pending = session.page(0, 20, new AbortController().signal);
    await session.logout();
    gate.resolve({ data: { Items: [movieDto()], TotalRecordCount: 1 } });
    await expect(pending).rejects.toEqual(expect.objectContaining({ code: 'invalid' as const }));
  });

  it('distinguishes a network outage from an invalid credential', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => {
      throw networkFailure();
    });
    await expect(session.page(0, 20, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'network' as const }),
    );

    mock.get('/Items', () => unauthorized());
    await expect(session.page(0, 20, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: 'invalid' as const }),
    );
  });
});

describe('mediaRequest() auth-safe construction', () => {
  it('adds the header, strips any query token, and rejects unsafe destinations', async () => {
    const { session, mock } = await setup();
    mock.get('/Items', () => ({ data: { Items: [movieDto()], TotalRecordCount: 1 } }));
    await session.page(0, 20, new AbortController().signal);
    mock.post(/\/Items\/m1\/PlaybackInfo$/, () => ({
      data: { PlaySessionId: 'ps', MediaSources: [{ Id: 'src', Protocol: 'File', SupportsDirectPlay: true, MediaStreams: [] }] },
    }));
    const plan = await session.negotiate('m1', { startTicks: 0 }, new AbortController().signal);

    const request = plan.mediaRequest(plan.url, {});
    expect(request.headers.get('Authorization')).toContain('MediaBrowser Client=');
    expect(request.headers.get('Authorization')).toContain(`Token="${encodeURIComponent(TOKEN)}"`);
    expect(new URL(request.url).searchParams.has('ApiKey')).toBe(false);
    // Authenticated requests always fail closed on redirects, even if the caller
    // requested following them.
    expect(request.redirect).toBe('error');
    expect(plan.mediaRequest(plan.url, { redirect: 'follow' }).redirect).toBe('error');

    expect(() => plan.mediaRequest('https://evil.example/x', {})).toThrowError(
      expect.objectContaining({ code: 'unsafe' as const }),
    );
  });
});
