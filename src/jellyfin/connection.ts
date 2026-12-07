// connect(entry) resolves and probes the installation, then returns a Connection
// that can restore a remembered login or authenticate by name.

import type { AxiosInstance } from 'axios';
import axios from 'axios';

import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api';
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api';
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api';

import type { Connection, Session } from '../media/contracts';
import type { AdapterContext, VerifiedAdapterContext } from './context';
import { checkAbort, isAuthInvalidError, mediaError, toMediaError } from './errors';
import { assertSafeInstallationUrl, isPublicSystemInfo, resolveInstallation, type ResolvedInstallation } from './installation';
import { CLIENT_NAME, CLIENT_VERSION, DEVICE_NAME, createDeviceId } from './profile';
import { JellyfinSession } from './session';
import {
  authStorageKey,
  createLocalStorageStore,
  createMemoryStore,
  hasLocalStorage,
  isCurrentAuthRecord,
  type AuthRecord,
  type AuthStore,
} from './storage';
import { makeApi } from './api';

/** Finite request timeout; the browser fetch adapter otherwise has no upper bound. */
const HTTP_TIMEOUT_MS = 30_000;

export interface ConnectOptions {
  /** Current document URL used to resolve the entry and enforce same-origin. */
  baseUrl?: string;
  /** Cancels the precredential installation probe. */
  signal?: AbortSignal;
  /** Axios instance; injectable for tests. Defaults to a fetch-adapter client. */
  axiosInstance?: AxiosInstance;
  /** Auth store; defaults to the browser auth store when present, otherwise RAM-only. */
  authStore?: AuthStore;
  deviceIdFactory?: () => string;
  clientName?: string;
  clientVersion?: string;
  deviceName?: string;
}

function defaultBaseUrl(): string {
  const location = (globalThis as { location?: { href?: string } }).location;
  if (location && typeof location.href === 'string' && location.href.length > 0) {
    return location.href;
  }
  return 'http://localhost/';
}

/**
 * Default HTTP client. Uses the Axios fetch adapter (not XHR) so redirects are truly
 * fail-closed in the browser, plus a finite timeout. A request interceptor confines
 * every request to the verified same-origin installation prefix.
 */
export function createAxiosInstance(installation?: ResolvedInstallation): AxiosInstance {
  const instance = axios.create({
    adapter: 'fetch',
    timeout: HTTP_TIMEOUT_MS,
    withCredentials: false,
    withXSRFToken: false,
    fetchOptions: { redirect: 'error' },
  });
  if (installation) {
    instance.interceptors.request.use((config) => {
      if (typeof config.url === 'string' && config.url.length > 0) {
        assertSafeInstallationUrl(config.url, installation);
      }
      return config;
    });
  }
  return instance;
}

function defaultAuthStore(installation: ResolvedInstallation): AuthStore {
  if (hasLocalStorage()) {
    return createLocalStorageStore(authStorageKey(installation.origin, installation.apiPathPrefix));
  }
  return createMemoryStore();
}

interface UserIdentity {
  Id?: string;
  Name?: string | null;
  ServerId?: string | null;
  Policy?: { IsAdministrator?: unknown } | null;
}

function readUser(data: unknown): UserIdentity {
  if (typeof data !== 'object' || data === null) {
    throw mediaError('malformed', 'unexpected user response');
  }
  return data as UserIdentity;
}

class JellyfinConnection implements Connection {
  constructor(private readonly ctx: VerifiedAdapterContext) {}

  async restore(signal?: AbortSignal): Promise<Session | null> {
    checkAbort(signal);
    const { authStore, serverId } = this.ctx;
    const stored = authStore.get();
    if (!stored) return null;
    const record = { ...stored };
    const current = () => {
      checkAbort(signal);
      return isCurrentAuthRecord(authStore, record);
    };
    const clear = () => {
      if (current()) authStore.remove();
      return null;
    };
    // Origin and prefix are bound by the storage key; the verified server must match.
    if (record.serverId !== serverId) return clear();

    const api = makeApi(this.ctx, record.deviceId, record.token);
    let data: unknown;
    try {
      ({ data } = await getUserApi(api).getCurrentUser({ signal }));
    } catch (error) {
      // Only confirmed invalid credentials clear a record. Network failures permit retry.
      if (isAuthInvalidError(error)) return clear();
      if (!current()) return null;
      throw toMediaError(error);
    }
    if (!current()) return null;

    const user = readUser(data);
    if (user.ServerId && user.ServerId !== serverId) return clear();
    if (typeof user.Id !== 'string' || user.Id.length === 0) {
      throw mediaError('malformed', 'missing user id');
    }
    return new JellyfinSession(this.ctx, api, user.Id, user.Name ?? '', record.deviceId, user.Policy?.IsAdministrator === true);
  }

  async login(username: string, password: string, remember: boolean, signal?: AbortSignal): Promise<Session> {
    checkAbort(signal);
    const { authStore } = this.ctx;
    const stored = authStore.get();
    const recordAtStart = stored ? { ...stored } : null;
    const deviceId = this.ctx.deviceIdFactory();
    const api = makeApi(this.ctx, deviceId, '');

    let authResult;
    try {
      authResult = (
        await getAuthenticationApi(api).authenticateUserByName({
          authenticateUserByName: { Username: username, Pw: password },
        }, { signal })
      ).data;
    } catch (error) {
      checkAbort(signal);
      throw toMediaError(error);
    }
    checkAbort(signal);

    const token = authResult?.AccessToken;
    if (typeof token !== 'string' || token.length === 0) {
      throw mediaError('malformed', 'missing access token');
    }
    if (authResult.ServerId && authResult.ServerId !== this.ctx.serverId) {
      throw mediaError('unsafe', 'server identity mismatch');
    }

    // Explicitly bind the issued token before any authenticated call. This must not
    // rely on the SDK's convenience wrapper mutating the Api instance.
    api.update({ accessToken: token });

    // Authoritative current user; also validates the freshly issued token.
    let user: UserIdentity;
    try {
      const { data } = await getUserApi(api).getCurrentUser({ signal });
      checkAbort(signal);
      user = readUser(data);
    } catch (error) {
      checkAbort(signal);
      throw toMediaError(error);
    }
    if (typeof user.Id !== 'string' || user.Id.length === 0) {
      throw mediaError('malformed', 'missing user id');
    }

    if (user.ServerId && user.ServerId !== this.ctx.serverId) {
      throw mediaError('unsafe', 'current user server identity mismatch');
    }
    const session = new JellyfinSession(this.ctx, api, user.Id, user.Name ?? '', deviceId, user.Policy?.IsAdministrator === true);

    checkAbort(signal);
    // Another tab may have changed the remembered login during verification.
    // Keep this session in RAM rather than replacing or clearing that record.
    if (!isCurrentAuthRecord(authStore, recordAtStart)) return session;
    checkAbort(signal);
    if (remember) {
      const record: AuthRecord = { token, serverId: this.ctx.serverId, deviceId };
      // An unavailable store still yields a working RAM-only session.
      authStore.set(record);
    } else if (recordAtStart) {
      // Clear an unchanged opt-in record for a RAM-only login.
      authStore.remove();
    }
    return session;
  }
}

export async function connect(entry: string, options: ConnectOptions = {}): Promise<Connection> {
  const { signal } = options;
  checkAbort(signal);
  const baseUrl = options.baseUrl ?? defaultBaseUrl();
  const installation = resolveInstallation(entry, baseUrl);
  const axiosInstance = options.axiosInstance ?? createAxiosInstance(installation);
  const clientName = options.clientName ?? CLIENT_NAME;
  const clientVersion = options.clientVersion ?? CLIENT_VERSION;
  const deviceName = options.deviceName ?? DEVICE_NAME;
  const deviceIdFactory = options.deviceIdFactory ?? createDeviceId;
  const authStore = options.authStore ?? defaultAuthStore(installation);

  const ctx: AdapterContext = {
    installation,
    axiosInstance,
    authStore,
    clientName,
    clientVersion,
    deviceName,
    deviceIdFactory,
  };

  // Probe before any credential is sent. The derived prefix must return Jellyfin JSON.
  let info: unknown;
  try {
    info = (await getSystemApi(makeApi(ctx, deviceIdFactory(), '')).getPublicSystemInfo({ signal })).data;
  } catch (error) {
    checkAbort(signal);
    throw toMediaError(error);
  }
  checkAbort(signal);
  if (!isPublicSystemInfo(info)) {
    throw mediaError('unsafe', 'installation probe did not return Jellyfin JSON');
  }

  return new JellyfinConnection({ ...ctx, serverId: info.Id });
}
