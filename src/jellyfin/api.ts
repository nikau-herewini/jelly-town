// Creates one official SDK Api instance for a given device binding and token.

import { Api } from '@jellyfin/sdk';
import type { AdapterContext } from './context';

export function makeApi(ctx: AdapterContext, deviceId: string, token: string): Api {
  return new Api(
    ctx.installation.apiBasePath,
    { name: ctx.clientName, version: ctx.clientVersion },
    { id: deviceId, name: ctx.deviceName },
    token,
    ctx.axiosInstance,
  );
}
