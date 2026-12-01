export function BootScreen(props: { error: 'network' | 'unsafe' | 'malformed' | null; onRetry: () => void }) {
  if (props.error === 'unsafe' || props.error === 'malformed') {
    return (
      <main className="screen boot-screen">
        <div className="card status status--error" role="alert" data-testid="boot-error">
          <h1>Jelly Town</h1>
          <p>This page cannot be used as a Jellyfin client from this address. The installation is not recognised or is not safe.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="screen boot-screen">
      <div className="card" role="status" data-testid="boot">
        <h1>Jelly Town</h1>
        {props.error === 'network' ? (
          <>
            <p className="status status--error" role="alert" data-testid="boot-error">
              Cannot reach the server.
            </p>
            <button className="primary" onClick={props.onRetry} data-testid="boot-retry">
              Retry connection
            </button>
          </>
        ) : (
          <p className="status">Connecting…</p>
        )}
      </div>
    </main>
  );
}
