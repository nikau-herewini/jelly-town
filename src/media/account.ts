import type { Player, Session } from './contracts';

// One verified binding and one native element for the whole visit, not one per view.
export function openAccount(session: Session, makePlayer: (session: Session) => Player) {
  return { serverId: session.serverId, session, player: makePlayer(session), life: new AbortController() };
}
export type Account = ReturnType<typeof openAccount>;

export async function closeAccount(account: Account, invalid: boolean): Promise<boolean> {
  account.life.abort();
  account.session.resetCatalogue();
  account.session.forgetLogin();
  // Stop synchronously detaches the source. Its final queued reports and release still
  // need the old account, even if another reader has already reached the login screen.
  try { await account.player.stop(); } catch { /* Remote cleanup is best effort. */ }
  if (invalid) { account.session.invalidate(); return false; }
  return account.session.logout().catch(() => false);
}
