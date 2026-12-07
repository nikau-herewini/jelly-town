import { useEffect, useRef, useState } from 'react';
import { connect } from '../../src/jellyfin/index';
import { closeAccount, openAccount, type Account } from '../../src/media/account';
import { MediaError, type Connection, type Session } from '../../src/media/contracts';
import { createPlayer } from '../../src/playback/index';
import { BootScreen } from '../../src/ui/BootScreen';
import { LoginScreen } from '../../src/ui/LoginScreen';
import type { LoginMessage } from '../../src/ui/types';
import { MovieDirectory, replaceWithDirectory } from './MovieDirectory';
import '../../src/ui/theme.css';

export function App({ officialHref, production = false }: { officialHref?: string; production?: boolean }) {
  const [phase, setPhase] = useState<'boot' | 'login' | 'browse'>('boot');
  const [bootError, setBootError] = useState<'network' | 'unsafe' | 'malformed' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<LoginMessage>(null);
  const [retry, setRetry] = useState(false);
  const connection = useRef<Connection | null>(null);
  const auth = useRef<AbortController | null>(null);
  const owner = useRef<Account | null>(null);
  const visit = useRef(0);

  function begin() {
    auth.current?.abort();
    auth.current = new AbortController();
    return auth.current.signal;
  }
  function admit(session: Session) {
    visit.current++;
    owner.current = openAccount(session, createPlayer);
    setPhase('browse');
  }
  function leave(account: Account, invalid: boolean) {
    if (owner.current !== account) return;
    const signal = begin();
    owner.current = null;
    const closing = closeAccount(account, invalid);
    if (officialHref) replaceWithDirectory();
    setMessage(invalid ? { kind: 'expired', text: 'Session expired. Please sign in again.' } : null);
    setRetry(false); setBusy(false); setPhase('login');
    void closing.then(ok => {
      if (!signal.aborted && !invalid && !ok) setMessage({ kind: 'network',
        text: 'Signed out locally. The server could not be reached, so remote sign-out was not confirmed.' });
    });
  }

  async function boot() {
    const signal = begin();
    if (officialHref) replaceWithDirectory();
    connection.current = null;
    setPhase('boot'); setBootError(null); setMessage(null); setRetry(false); setBusy(false);
    try {
      const next = await connect(window.location.href, { signal });
      if (signal.aborted) return;
      connection.current = next;
      const restored = await next.restore(signal);
      if (signal.aborted) return;
      if (restored) { admit(restored); return; }
    } catch (error) {
      if (signal.aborted) return;
      const kind = error instanceof MediaError ? error.code : null;
      if (!connection.current) { setBootError(kind === 'unsafe' || kind === 'malformed' ? kind : 'network'); return; }
      if (kind === 'network') {
        setMessage({ kind, text: 'Cannot reach the server. Check the connection and retry.' }); setRetry(true);
      } else if (kind === 'invalid') setMessage({ kind: 'expired', text: 'Session expired. Please sign in again.' });
      else setMessage({ kind: kind ?? 'malformed', text: 'Cannot restore the session. Sign in again.' });
    }
    setPhase('login');
  }

  useEffect(() => {
    void boot();
    return () => {
      auth.current?.abort();
      const account = owner.current;
      owner.current = null;
      // Unmount is not a user request to forget an explicitly remembered login.
      account?.life.abort();
      if (account) { account.session.resetCatalogue(); void account.player.stop().catch(() => {}); }
    };
  }, []);

  async function login(username: string, password: string, remember: boolean) {
    if (!connection.current || owner.current) return;
    const signal = begin();
    setBusy(true); setMessage(null); setRetry(false);
    try {
      const session = await connection.current.login(username, password, remember, signal);
      if (!signal.aborted) admit(session);
    } catch (error) {
      if (signal.aborted) return;
      const kind = error instanceof MediaError ? error.code : 'malformed';
      setMessage({ kind, text: kind === 'invalid' ? 'Invalid username or password.'
        : kind === 'denied' ? 'Access denied for this account.'
        : kind === 'network' ? 'Cannot reach the server. Check the connection and retry.' : 'Sign-in failed.' });
    } finally { if (!signal.aborted) setBusy(false); }
  }

  if (phase === 'boot') return <BootScreen error={bootError} onRetry={() => void boot()} />;
  const account = owner.current;
  if (!account || phase === 'login') return <LoginScreen production={production} busy={busy} message={message}
    canRetry={retry} onLogin={login} onRetry={() => void boot()} />;
  return <MovieDirectory key={visit.current} account={account} officialHref={officialHref} production={production} leave={leave} />;
}
