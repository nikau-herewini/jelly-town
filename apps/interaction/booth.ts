import { connect, createAxiosInstance } from '../../src/jellyfin/connection';
import { isPublicSystemInfo, resolveInstallation } from '../../src/jellyfin/installation';
import { createMemoryStore } from '../../src/jellyfin/storage';
import { createPlayer } from '../../src/playback/player';
import { MediaError } from '../../src/media/contracts';

// Reuse the very same guarded transport and public probe as the P01 login. Take
// only its verified server identity across the media -> generation boundary.
export async function admit(username: string, password: string) {
  const entry = location.href;
  const installation = resolveInstallation(entry, entry);
  const transport = createAxiosInstance(installation);
  let serverId: string | undefined;
  const hook = transport.interceptors.response.use(response => {
    if (isPublicSystemInfo(response.data)) serverId = response.data.Id!;
    return response;
  });
  const connection = await connect(entry, { axiosInstance: transport, authStore: createMemoryStore() })
    .finally(() => transport.interceptors.response.eject(hook));
  if (!serverId) throw new MediaError('unsafe');
  const session = await connection.login(username, password, false);
  const player = createPlayer(session);
  return { serverId, session, player, life: new AbortController() };
}
export type Visit = Awaited<ReturnType<typeof admit>>;

// Final reporting gets the old player's session, never the next reader's token.
export async function depart(visit: Visit, invalid: boolean) {
  visit.life.abort();
  visit.session.forgetLogin();
  if (invalid) visit.session.invalidate();
  try { await visit.player.stop(); }
  finally { if (!invalid) return await visit.session.logout(); }
  return false;
}
