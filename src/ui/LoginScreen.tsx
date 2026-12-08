import { useState } from 'react';
import type { LoginMessage } from './types';

export function LoginScreen(props: {
  production?: boolean;
  busy: boolean;
  message: LoginMessage;
  canRetry: boolean;
  onLogin: (username: string, password: string, remember: boolean) => void;
  onRetry: () => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);

  return (
    <main className="screen login-screen">
      <h1 className="login-title">Jelly Town</h1>
      <p className="login-subtitle">{props.production ? 'Sign in to your Jellyfin movie directory.' : 'Diagnostic movie client'}</p>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          props.onLogin(username, password, remember);
        }}
      >
        <div className="field">
          <label htmlFor="username">Username</label>
          <input
            id="username"
            name="username"
            autoComplete="username"
            autoFocus
            aria-label="Username"
            data-testid="login-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={props.busy}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            aria-label="Password"
            data-testid="login-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={props.busy}
          />
        </div>
        <label className="check">
          <input
            type="checkbox"
            aria-label="Remember me"
            data-testid="login-remember"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            disabled={props.busy}
          />
          Remember me
        </label>
        {props.message && (
          <p className="status status--error" role="alert" data-testid="login-error">
            {props.message.text}
          </p>
        )}
        <div className="row">
          <button
            type="submit"
            className="primary"
            disabled={props.busy || username.length === 0 || password.length === 0}
            data-testid="login-submit"
          >
            {props.busy ? 'Signing in…' : 'Sign in'}
          </button>
          {props.canRetry && (
            <button type="button" onClick={props.onRetry} data-testid="login-retry">
              Retry connection
            </button>
          )}
        </div>
      </form>
    </main>
  );
}
