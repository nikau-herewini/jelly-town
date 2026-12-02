// connect(entry) resolves and probes the installation, then returns a Connection
// that can restore a remembered login or authenticate by name.

import type { AxiosInstance } from 'axios';
import axios from 'axios';

import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api';
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api';
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api';

import type { Connection, Session } from '../media/contracts';
import type { AdapterContext } from './context';
import { isAuthInvalidError, mediaError, toMediaError } from './errors';
import { assertSafeInstallationUrl, isPublicSystemInfo, resolveInstallation, type ResolvedInstallation } from './installation';
import { CLIENT_NAME, CLIENT_VERSION, DEVICE_NAME, createDeviceId } from './profile';
import { JellyfinSession } from './session';
import {
  authStorageKey,
  createLocalStorageStore,
  createMemoryStore,
  hasLocalStorage,
  type AuthRecord,
  type AuthStore,
} from './storage';
import { makeApi } from './api';

/** Finite request timeout; the browser fetch adapter otherwise has no upper bound. */
const HTTP_TIMEOUT_MS = 30_000;

export interface ConnectOptions {
  /** Current document URL used to resolve the entry and enforce same-origin. */
  baseUrl?: string;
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

function recordMatches(record: AuthRecord, installation: ResolvedInstallation): boolean {
  // Origin and prefix are bound by the storage key; the verified server must match.
  return !installation.serverId || record.serverId === installation.serverId;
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
  constructor(private readonly ctx: AdapterContext) {}

  async restore(): Promise<Session | null> {
    const record = this.ctx.authStore.get();
    if (!record) return null;
    if (!recordMatches(record, this.ctx.installation)) {
      this.ctx.authStore.remove();
      return null;
    }

    const api = makeApi(this.ctx, record.deviceId, record.token);
    let user: UserIdentity;
    try {
      user = readUser((await getUserApi(api).getCurrentUser()).data);
    } catch (error) {
      // Confirmed invalid credentials: clear the record and require login.
      if (isAuthInvalidError(error)) {
        this.ctx.authStore.remove();
        return null;
      }
      // Network failure is not evidence of expiry; surface a retry state without data.
      throw toMediaError(error);
    }

    if (
      typeof user.ServerId === 'string' &&
      user.ServerId.length > 0 &&
      this.ctx.installation.serverId &&
      user.ServerId !== this.ctx.installation.serverId
    ) {
      this.ctx.authStore.remove();
      return null;
    }
    if (typeof user.Id !== 'string' || user.Id.length === 0) {
      throw mediaError('malformed', 'missing user id');
    }
    return new JellyfinSession(this.ctx, api, user.Id, user.Name ?? '', record.deviceId, user.Policy?.IsAdministrator === true);
  }

  async login(username: string, password: string, remember: boolean): Promise<Session> {
    const deviceId = this.ctx.deviceIdFactory();
    const api = makeApi(this.ctx, deviceId, '');

    let authResult;
    try {
      authResult = (
        await getAuthenticationApi(api).authenticateUserByName({
          authenticateUserByName: { Username: username, Pw: password },
        })
      ).data;
    } catch (error) {
      throw toMediaError(error);
    }

    const token = authResult?.AccessToken;
    if (typeof token !== 'string' || token.length === 0) {
      throw mediaError('malformed', 'missing access token');
    }
    if (
      typeof authResult.ServerId === 'string' &&
      authResult.ServerId.length > 0 &&
      this.ctx.installation.serverId &&
      authResult.ServerId !== this.ctx.installation.serverId
    ) {
      throw mediaError('unsafe', 'server identity mismatch');
    }

    // Explicitly bind the issued token before any authenticated call. This must not
    // rely on the SDK's convenience wrapper mutating the Api instance.
    api.update({ accessToken: token });

    // Authoritative current user; also validates the freshly issued token.
    let user: UserIdentity;
    try {
      user = readUser((await getUserApi(api).getCurrentUser()).data);
    } catch (error) {
      throw toMediaError(error);
    }
    if (typeof user.Id !== 'string' || user.Id.length === 0) {
      throw mediaError('malformed', 'missing user id');
    }

    if (user.ServerId && user.ServerId !== this.ctx.installation.serverId) {
      throw mediaError('unsafe', 'current user server identity mismatch');
    }
    const session = new JellyfinSession(this.ctx, api, user.Id, user.Name ?? '', deviceId, user.Policy?.IsAdministrator === true);

    if (remember) {
      const record: AuthRecord = {
        token,
        serverId: this.ctx.installation.serverId ?? '',
        deviceId,
      };
      // An unavailable store still yields a working RAM-only session.
      this.ctx.authStore.set(record);
    } else {
      // A default RAM-only login must not leave a previously remembered session behind.
      this.ctx.authStore.remove();
    }
    return session;
  }
}

export async function connect(entry: string, options: ConnectOptions = {}): Promise<Connection> {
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
    info = (await getSystemApi(makeApi(ctx, deviceIdFactory(), '')).getPublicSystemInfo()).data;
  } catch (error) {
    throw toMediaError(error);
  }
  if (!isPublicSystemInfo(info)) {
    throw mediaError('unsafe', 'installation probe did not return Jellyfin JSON');
  }

  installation.serverId = info.Id ?? undefined;
  installation.serverName = info.ServerName ?? undefined;
  installation.version = info.Version ?? undefined;
  installation.productName = info.ProductName ?? undefined;

  return new JellyfinConnection(ctx);
}
