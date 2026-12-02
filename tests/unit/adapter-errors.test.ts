import { describe, expect, it } from 'vitest';
import { AxiosError } from 'axios';

import { isAbortError, isAuthInvalidError, isNetworkError, mediaError, toMediaError } from '../../src/jellyfin/errors';
import { MediaError } from '../../src/media/contracts';

function axiosStatus(status: number): AxiosError {
  return new AxiosError('request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: String(status),
    data: 'sensitive body',
    headers: {},
    config: {} as never,
    request: {},
  });
}

describe('error mapping', () => {
  it('maps status codes to sanitised MediaError codes', () => {
    expect(toMediaError(axiosStatus(401))).toEqual(expect.objectContaining({ code: 'invalid' }));
    expect(toMediaError(axiosStatus(403))).toEqual(expect.objectContaining({ code: 'denied' }));
    expect(toMediaError(axiosStatus(404))).toEqual(expect.objectContaining({ code: 'unsupported' }));
    expect(toMediaError(axiosStatus(500))).toEqual(expect.objectContaining({ code: 'network' }));
    expect(toMediaError(axiosStatus(429))).toEqual(expect.objectContaining({ code: 'network' }));
    expect(toMediaError(axiosStatus(302))).toEqual(expect.objectContaining({ code: 'unsafe' }));
  });

  it('maps a transport failure (no response) to network', () => {
    const error = new AxiosError('Network Error', AxiosError.ERR_NETWORK);
    expect(isNetworkError(error)).toBe(true);
    expect(toMediaError(error)).toEqual(expect.objectContaining({ code: 'network' }));
  });

  it('distinguishes a confirmed invalid credential from a network outage', () => {
    expect(isAuthInvalidError(axiosStatus(401))).toBe(true);
    expect(isNetworkError(axiosStatus(401))).toBe(false);
    expect(isNetworkError(new AxiosError('Network Error', AxiosError.ERR_NETWORK))).toBe(true);
  });

  it('passes through existing MediaError values unchanged', () => {
    const error = mediaError('denied', 'item is not in the authorised projection');
    expect(toMediaError(error)).toBe(error);
  });

  it('converts aborts to an AbortError DOMException', () => {
    const domAbort = new DOMException('aborted', 'AbortError');
    expect(isAbortError(domAbort)).toBe(true);
    expect(toMediaError(domAbort)).toBeInstanceOf(DOMException);

    const canceled = new AxiosError('canceled', AxiosError.ERR_CANCELED);
    expect(isAbortError(canceled)).toBe(true);
    const mapped = toMediaError(canceled);
    expect(mapped).toBeInstanceOf(DOMException);
    expect((mapped as DOMException).name).toBe('AbortError');
  });

  it('never leaks URLs or tokens in messages', () => {
    const samples = [
      toMediaError(axiosStatus(401)),
      toMediaError(new AxiosError('Network Error', AxiosError.ERR_NETWORK)),
      mediaError('unsafe', 'installation probe did not return Jellyfin JSON'),
    ];
    for (const sample of samples) {
      const message = sample instanceof Error ? sample.message : String(sample);
      expect(message).not.toContain('https://');
      expect(message).not.toContain('token');
      expect(message).not.toContain('Authorization');
    }
  });

  it('keeps MediaError messages as the code when no static detail is supplied', () => {
    expect(new MediaError('network').message).toBe('network');
  });
});
