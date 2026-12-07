import { connect } from '../../src/jellyfin/connection';
import { createMemoryStore } from '../../src/jellyfin/storage';
import { createPlayer } from '../../src/playback/player';
import { closeAccount, openAccount } from '../../src/media/account';

// Reuse the very same guarded transport and public probe as the P01 login. Take
// only its verified server identity across the media -> generation boundary.
export async function admit(username: string, password: string) {
  const connection = await connect(location.href, { authStore: createMemoryStore() });
  const session = await connection.login(username, password, false);
  return openAccount(session, createPlayer);
}
export type Visit = Awaited<ReturnType<typeof admit>>;

// Final reporting gets the old player's session, never the next reader's token.
export function depart(visit: Visit, invalid: boolean): Promise<boolean> {
  return closeAccount(visit, invalid);
}
