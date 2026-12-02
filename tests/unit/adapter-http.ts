// Test-only HTTP fixture: an Axios instance with an in-process adapter that routes
// requests by method + pathname and records everything the adapter sent. This is the
// "controlled promises and HTTP fixtures" layer from docs/TESTING.md.

import type { AxiosInstance, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import axios, { AxiosError } from 'axios';

export interface RecordedRequest {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: unknown;
  signal?: unknown;
}

export interface MockResponse {
  status?: number;
  statusText?: string;
  data?: unknown;
  headers?: Record<string, string>;
}

export type RouteMatch = string | RegExp | ((url: URL) => boolean);
export type RouteHandler = (req: RecordedRequest) => MockResponse | Promise<MockResponse>;

function parseBody(data: unknown): unknown {
  if (typeof data !== 'string') return data;
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

function headersToRecord(headers: unknown): Record<string, string> {
  const record: Record<string, string> = {};
  const source = headers as { toJSON?: () => Record<string, unknown> } | null;
  if (source && typeof source === 'object' && typeof source.toJSON === 'function') {
    Object.assign(record, source.toJSON());
  } else if (source && typeof source === 'object') {
    Object.assign(record, source);
  }
  const folded: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined && value !== null) {
      folded[key.toLowerCase()] = String(value);
    }
  }
  return folded;
}

function matches(match: RouteMatch, url: URL): boolean {
  if (typeof match === 'string') return url.pathname === match;
  if (match instanceof RegExp) return match.test(url.pathname);
  return match(url);
}

export interface MockAxios {
  instance: AxiosInstance;
  requests: RecordedRequest[];
  route(method: string, match: RouteMatch, handler: RouteHandler): void;
  get(match: RouteMatch, handler: RouteHandler): void;
  post(match: RouteMatch, handler: RouteHandler): void;
  del(match: RouteMatch, handler: RouteHandler): void;
}

export function createMockAxios(): MockAxios {
  const requests: RecordedRequest[] = [];
  const routes: { method: string; match: RouteMatch; handler: RouteHandler }[] = [];

  const instance = axios.create({
    adapter: async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      if (config.signal && config.signal.aborted) {
        throw new AxiosError('canceled', AxiosError.ERR_CANCELED, config);
      }
      const method = (config.method ?? 'get').toLowerCase();
      const url = new URL(config.url ?? '/');
      const req: RecordedRequest = {
        method,
        url,
        headers: headersToRecord(config.headers),
        body: parseBody(config.data),
        signal: config.signal ?? undefined,
      };
      requests.push(req);
      const route = routes.find((candidate) => candidate.method === method && matches(candidate.match, url));
      if (!route) {
        return { data: undefined, status: 404, statusText: 'Not Found', headers: {}, config, request: {} };
      }
      const out = await route.handler(req);
      const response = {
        data: out.data,
        status: out.status ?? 200,
        statusText: out.statusText ?? 'OK',
        headers: out.headers ?? {},
        config,
        request: {},
      };
      const validateStatus = config.validateStatus ?? ((status: number) => status >= 200 && status < 300);
      if (!validateStatus(response.status)) {
        const code = response.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST;
        throw new AxiosError(
          `Request failed with status code ${response.status}`,
          code,
          config,
          undefined,
          response,
        );
      }
      return response;
    },
  });

  const route = (method: string, match: RouteMatch, handler: RouteHandler) => {
    // Latest registration wins so a test can override a fixture route.
    routes.unshift({ method, match, handler });
  };

  return {
    instance,
    requests,
    route,
    get: (match, handler) => route('get', match, handler),
    post: (match, handler) => route('post', match, handler),
    del: (match, handler) => route('delete', match, handler),
  };
}

/** Simulate a transport failure (no HTTP response). */
export function networkFailure(): AxiosError {
  return new AxiosError('Network Error', AxiosError.ERR_NETWORK);
}

/** Simulate a 401 confirmation of an invalid credential. */
export function unauthorized(): MockResponse {
  return { status: 401, statusText: 'Unauthorized' };
}

/** A small valid-looking Blob for poster responses. */
export function fakeBlob(content = 'image'): Blob {
  return new Blob([content], { type: 'image/jpeg' });
}
