import { describe, expect, it } from 'vitest';

import { connect } from '../../src/jellyfin';
import { assertSafeInstallationUrl, resolveInstallation } from '../../src/jellyfin/installation';
import { MediaError } from '../../src/media/contracts';
import { createMockAxios, networkFailure } from './adapter-http';

const PUBLIC_INFO = {
  Id: 'server-123',
  ServerName: 'Lab Server',
  Version: '12.4.0',
  ProductName: 'Jellyfin Server',
};

describe('installation prefix resolution', () => {
  it('derives the API root for /web/p01.html', () => {
    const installation = resolveInstallation('https://host/web/p01.html', 'https://host/web/p01.html');
    expect(installation.origin).toBe('https://host');
    expect(installation.apiPathPrefix).toBe('');
    expect(installation.apiBasePath).toBe('https://host');
  });

  it('derives the API root for /web/ and /web/index.html', () => {
    expect(resolveInstallation('https://host/web/', 'https://host/web/').apiBasePath).toBe('https://host');
    expect(resolveInstallation('https://host/web/index.html', 'https://host/web/index.html').apiBasePath).toBe('https://host');
  });

  it('derives a parent prefix for /family/web/index.html', () => {
    const installation = resolveInstallation('https://host/family/web/index.html', 'https://host/family/web/index.html');
    expect(installation.apiPathPrefix).toBe('/family');
    expect(installation.apiBasePath).toBe('https://host/family');
  });

  it('strips query and fragment and normalises trailing slash', () => {
    const installation = resolveInstallation('https://host/web/p01.html?x=1#frag', 'https://host/web/');
    expect(installation.apiBasePath).toBe('https://host');
  });

  it('rejects a non-same-origin entry', () => {
    expect(() => resolveInstallation('https://other/web/p01.html', 'https://host/web/p01.html')).toThrowError(MediaError);
  });

  it('rejects an entry without a web mount', () => {
    expect(() => resolveInstallation('https://host/index.html', 'https://host/index.html')).toThrowError(
      expect.objectContaining({ code: 'unsafe' as const }),
    );
  });

  it('rejects an entry nested below the web mount', () => {
    expect(() => resolveInstallation('https://host/family/web/a/b.html', 'https://host/family/web/a/b.html')).toThrowError(
      expect.objectContaining({ code: 'unsafe' as const }),
    );
  });

  it('rejects an entry carrying credentials', () => {
    expect(() => resolveInstallation('https://user:pass@host/web/', 'https://host/web/')).toThrowError(
      expect.objectContaining({ code: 'unsafe' as const }),
    );
  });
});

describe('installation URL safety', () => {
  const root = resolveInstallation('https://host/web/p01.html', 'https://host/web/p01.html');
  const prefixed = resolveInstallation('https://host/family/web/index.html', 'https://host/family/web/index.html');

  it('accepts same-origin destinations under the prefix', () => {
    expect(assertSafeInstallationUrl('https://host/Videos/1/stream', root).pathname).toBe('/Videos/1/stream');
    expect(assertSafeInstallationUrl('https://host/family/Videos/1/stream', prefixed).pathname).toBe('/family/Videos/1/stream');
  });

  it('rejects cross-origin destinations', () => {
    expect(() => assertSafeInstallationUrl('https://evil/Videos/1/stream', root)).toThrowError(
      expect.objectContaining({ code: 'unsafe' as const }),
    );
  });

  it('rejects destinations outside a non-root prefix', () => {
    expect(() => assertSafeInstallationUrl('https://host/Videos/1/stream', prefixed)).toThrowError(
      expect.objectContaining({ code: 'unsafe' as const }),
    );
  });
});

describe('connect() probe', () => {
  it('probes System/Info/Public before any credential and binds server identity', async () => {
    const mock = createMockAxios();
    mock.get('/System/Info/Public', () => ({ data: PUBLIC_INFO }));

    const connection = await connect('https://host/web/p01.html', {
      baseUrl: 'https://host/web/p01.html',
      axiosInstance: mock.instance,
    });

    expect(connection).toBeTruthy();
    expect(mock.requests).toHaveLength(1);
    const probe = mock.requests[0];
    expect(probe.method).toBe('get');
    expect(probe.url.pathname).toBe('/System/Info/Public');
    // Probe must not carry a token.
    expect(probe.headers['authorization'] ?? '').toContain('Token=""');
  });

  it('does not probe for a cancelled connection', async () => {
    const mock = createMockAxios();
    const entry = 'https://host/web/p01.html';
    await expect(connect(entry, {
      baseUrl: entry, axiosInstance: mock.instance, signal: AbortSignal.abort(),
    })).rejects.toMatchObject({ name: 'AbortError' });
    expect(mock.requests).toHaveLength(0);
  });

  it('discards a valid probe response if the connection was cancelled', async () => {
    const mock = createMockAxios();
    const entry = 'https://host/web/p01.html';
    const controller = new AbortController();
    mock.get('/System/Info/Public', () => ({ data: PUBLIC_INFO }));
    mock.instance.interceptors.response.use(response => {
      controller.abort();
      return response;
    });
    await expect(connect(entry, {
      baseUrl: entry, axiosInstance: mock.instance, signal: controller.signal,
    })).rejects.toMatchObject({ name: 'AbortError' });
    expect(mock.requests[0].signal).toBe(controller.signal);
  });

  it('probes under the derived prefix for /family/web/index.html', async () => {
    const mock = createMockAxios();
    mock.get('/family/System/Info/Public', () => ({ data: PUBLIC_INFO }));

    await connect('https://host/family/web/index.html', {
      baseUrl: 'https://host/family/web/index.html',
      axiosInstance: mock.instance,
    });
    expect(mock.requests[0].url.pathname).toBe('/family/System/Info/Public');
  });

  it('fails closed when the probe returns HTML instead of JSON', async () => {
    const mock = createMockAxios();
    mock.get('/System/Info/Public', () => ({ data: '<!doctype html><html></html>' }));

    await expect(
      connect('https://host/web/p01.html', { baseUrl: 'https://host/web/p01.html', axiosInstance: mock.instance }),
    ).rejects.toEqual(expect.objectContaining({ code: 'unsafe' as const }));
  });

  it('fails closed when the probe JSON has no server ID', async () => {
    const mock = createMockAxios();
    mock.get('/System/Info/Public', () => ({ data: { ServerName: 'no-id' } }));

    await expect(
      connect('https://host/web/p01.html', { baseUrl: 'https://host/web/p01.html', axiosInstance: mock.instance }),
    ).rejects.toEqual(expect.objectContaining({ code: 'unsafe' as const }));
  });

  it('fails closed when the probe JSON has no product name or version', async () => {
    const mock = createMockAxios();
    mock.get('/System/Info/Public', () => ({ data: { Id: 'server-123', ServerName: 'Lab' } }));

    await expect(
      connect('https://host/web/p01.html', { baseUrl: 'https://host/web/p01.html', axiosInstance: mock.instance }),
    ).rejects.toEqual(expect.objectContaining({ code: 'unsafe' as const }));
  });

  it('fails closed when the probe identity fields are empty strings', async () => {
    const mock = createMockAxios();
    mock.get('/System/Info/Public', () => ({ data: { Id: 'server-123', ProductName: '', Version: '' } }));

    await expect(
      connect('https://host/web/p01.html', { baseUrl: 'https://host/web/p01.html', axiosInstance: mock.instance }),
    ).rejects.toEqual(expect.objectContaining({ code: 'unsafe' as const }));
  });

  it('reports a network failure as network, not a path mistake', async () => {
    const mock = createMockAxios();
    mock.get('/System/Info/Public', () => {
      throw networkFailure();
    });

    await expect(
      connect('https://host/web/p01.html', { baseUrl: 'https://host/web/p01.html', axiosInstance: mock.instance }),
    ).rejects.toEqual(expect.objectContaining({ code: 'network' as const }));
  });
});
