// Shared internal context passed from connect() to each Connection/Session.
// It never carries a password, token or any account-scoped state.

import type { AxiosInstance } from 'axios';
import type { ResolvedInstallation } from './installation';
import type { AuthStore } from './storage';

export interface AdapterContext {
  installation: ResolvedInstallation;
  axiosInstance: AxiosInstance;
  authStore: AuthStore;
  clientName: string;
  clientVersion: string;
  deviceName: string;
  deviceIdFactory: () => string;
}

export interface VerifiedAdapterContext extends AdapterContext {
  readonly serverId: string;
}
