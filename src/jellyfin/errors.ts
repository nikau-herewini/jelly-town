// Error mapping for the Jellyfin adapter. The adapter owns credentials, so every
// error that leaves this module is a MediaError with a sanitised, static message.
// Raw request URLs, headers, bodies and tokens never appear in thrown messages.

import { isAxiosError } from 'axios';
import { MediaError } from '../media/contracts';

export type MediaErrorCode = MediaError['code'];

/** Build a MediaError whose message is the code plus an optional static detail. */
export function mediaError(code: MediaErrorCode, detail?: string): MediaError {
  const error = new MediaError(code);
  if (detail) {
    error.message = `${code}: ${detail}`;
  }
  return error;
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return true;
  }
  if (typeof error === 'object' && error !== null) {
    const record = error as { name?: string; code?: string };
    if (record.name === 'AbortError' || record.name === 'CanceledError') {
      return true;
    }
    // Axios 1.x reports AbortController cancellations as ERR_CANCELED.
    if (record.code === 'ERR_CANCELED') {
      return true;
    }
  }
  return false;
}

export function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError');
}

export function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

/** True when the request never produced an HTTP response (not a 401/403 denial). */
export function isNetworkError(error: unknown): boolean {
  if (isAxiosError(error)) {
    if (!error.response) {
      return true;
    }
    const status = error.response.status;
    // Server and retryable upstream errors are reported as network failures so the
    // caller can offer a retry state. They are never treated as expired credentials.
    return status >= 500 || status === 408 || status === 429;
  }
  return false;
}

/** True when the server confirmed the credential is no longer valid. */
export function isAuthInvalidError(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === 401;
}

/**
 * Convert any caught value to a sanitised MediaError. Abort signals are rethrown as
 * an AbortError so callers can distinguish cancellation from failure.
 */
export function toMediaError(error: unknown): unknown {
  if (error instanceof MediaError) {
    return error;
  }
  if (isAbortError(error)) {
    return abortError();
  }
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 401) return mediaError('invalid');
    if (status === 403) return mediaError('denied');
    if (status === 404) return mediaError('unsupported');
    if (status === 408 || status === 429 || (status !== undefined && status >= 500)) {
      return mediaError('network');
    }
    if (status !== undefined && status >= 300 && status < 400) {
      // The adapter configures Axios not to follow redirects: an unexpected hop is unsafe.
      return mediaError('unsafe', 'redirect not followed');
    }
    if (status !== undefined) return mediaError('malformed');
    return mediaError('network');
  }
  return mediaError('malformed');
}
