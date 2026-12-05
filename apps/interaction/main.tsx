import { useCallback, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { admit, depart, type Visit } from './booth';
import { PictureHouse } from './Visit';
import { Brand } from './Print';
import './ticket.css';

function BoxOffice() {
  const [visit, setVisit] = useState<Visit | null>(null);
  const active = useRef<Visit | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const epoch = useRef(0);
  async function login(form: HTMLFormElement) {
    if (busy || active.current) return;
    const seq = ++epoch.current;
    const data = new FormData(form);
    setBusy(true); setMessage('');
    try {
      const next = await admit(String(data.get('username')), String(data.get('password')));
      if (epoch.current !== seq) { await depart(next, false); return; }
      form.reset(); active.current = next; setVisit(next);
    } catch { if (epoch.current === seq) setMessage('Sign-in failed. Check your account and connection, then try again.'); }
    finally { if (epoch.current === seq) setBusy(false); }
  }
  const leave = useCallback((invalid: boolean) => {
    const old = active.current;
    if (!old) return;
    const seq = ++epoch.current;
    active.current = null; setVisit(null); setBusy(false);
    setMessage(invalid ? 'Your session has ended. Sign in again.' : '');
    void depart(old, invalid).then(revoked => {
      if (!revoked && !invalid && epoch.current === seq) setMessage('Signed out here. The server could not confirm sign-out.');
    }).catch(() => { if (epoch.current === seq && !invalid) setMessage('Signed out here. The server could not confirm sign-out.'); });
  }, []);
  return visit ? <PictureHouse visit={visit} leave={leave}/> : <main className="house admission"><header className="mast"><Brand/><small>BOX OFFICE</small></header>
    <section className="sign-in"><span className="eyebrow">Lantern Lane <span>/</span> Admissions</span><h1>Welcome to the pictures.</h1><p>Sign in to your Jellyfin library. No street visit is required.</p>
      <form onSubmit={e => { e.preventDefault(); void login(e.currentTarget); }}>
        <label htmlFor="username">Username</label><input id="username" name="username" data-testid="username" autoComplete="username" autoFocus required/>
        <label htmlFor="password">Password</label><input id="password" name="password" data-testid="password" type="password" autoComplete="current-password" required/>
        {message && <p data-testid="alert" role="alert" className="error">{message}</p>}
        <button className="ink" type="submit" data-testid="login" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form><p className="sign-note">Session only · Your login is not remembered.</p></section></main>;
}
createRoot(document.getElementById('app')!).render(<BoxOffice/>);
