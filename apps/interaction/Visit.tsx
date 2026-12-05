import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MediaError, type Movie } from '../../src/media/contracts';
import { VideoHost } from '../../src/ui/VideoHost';
import { Art, billing, Brand, time } from './Print';
import { StreetSurface } from './StreetSurface';
import type { StreetMode, WorldHandle } from './world-contract';
import type { Visit } from './booth';

type View = 'directory' | 'street' | 'details' | 'watch';
const MAX_ROWS = 8; // A single diagnostic block; never silently truncate a catalogue.

export function PictureHouse({ visit, leave }: { visit: Visit; leave(invalid: boolean): void }) {
  const { player, life } = visit;
  const [view, setView] = useState<View>('directory');
  const [rows, setRows] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [selection, select] = useState<string | null>(null);
  const [origin, setOrigin] = useState<'directory' | 'street'>('directory');
  const [alert, setAlert] = useState('');
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState(player.snapshot);
  const [worldRows, setWorldRows] = useState<Movie[] | null>(null);
  const [ready, setReady] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [mode, setMode] = useState<StreetMode>('keyboard');
  const [hint, setHint] = useState('');
  const [full, setFull] = useState(false);
  const focusNext = useRef<string | null>('search');
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<WorldHandle>(null);
  const theatre = useRef<HTMLElement>(null);
  const listing = useRef(0);
  const action = useRef(0);
  const pendingStop = useRef(false);
  const expired = useCallback(() => leave(true), [leave]);
  const current = rows.find(movie => movie.id === selection);
  const nearby = rows.find(movie => movie.id === preview);
  const isStreet = view === 'street';
  const scenic = isStreet || (view === 'details' && origin === 'street' && !!worldRows);

  const refresh = useCallback(async () => {
    const ticket = ++listing.current;
    try {
      const result = await visit.session.page(0, MAX_ROWS, life.signal);
      if (life.signal.aborted || ticket !== listing.current) return;
      if (result.total > MAX_ROWS || result.total !== result.items.length || new Set(result.items.map(m => m.id)).size !== result.items.length) {
        throw new Error('Not a complete one-block projection');
      }
      setRows(result.items);
      return result.items;
    } catch (error) {
      if (life.signal.aborted || ticket !== listing.current) return;
      if (error instanceof MediaError && error.code === 'invalid') { expired(); return; }
      // The old projection no longer authorises a selection or a frozen street.
      setRows([]); select(null); setWorldRows(null); setReady(false); setPreview(null); setView('directory');
      setAlert('Could not load a complete one-block directory. Retry with a library of eight films or fewer.');
      focusNext.current = 'search';
    } finally { if (!life.signal.aborted && ticket === listing.current) setLoading(false); }
  }, [visit, life, expired]);

  useEffect(() => {
    void refresh();
    return player.subscribe(() => {
      if (life.signal.aborted) return;
      const next = player.snapshot();
      if (next.errorCode === 'invalid') { expired(); return; }
      setSnapshot(next);
    });
  }, [player, life, refresh, expired]);

  useLayoutEffect(() => {
    const id = focusNext.current;
    if (!id) return;
    const el = id === 'street' ? canvas.current : document.getElementById(id);
    if (!el || !el.getClientRects().length || (id === 'street' && !ready)) return;
    focusNext.current = null; el.focus({ preventScroll: true });
  });

  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === theatre.current);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  function open(id: string, source: 'directory' | 'street') {
    if (life.signal.aborted || view !== source || !rows.some(movie => movie.id === id)) return;
    world.current?.setActive(false);
    setAlert(''); setPreview(null); setOrigin(source); select(id);
    focusNext.current = 'film-title'; setView('details');
  }
  function explore() {
    if (life.signal.aborted || !rows.length) return;
    setAlert(''); setHint('');
    if (!worldRows) { setReady(false); setWorldRows(rows); }
    focusNext.current = 'street'; setView('street');
  }
  function directory() {
    world.current?.setActive(false);
    if (!ready) setWorldRows(null);
    setAlert(''); setPreview(null); select(null); focusNext.current = 'search'; setView('directory');
  }
  function lost() {
    setWorldRows(null); setReady(false); setPreview(null); setHint('');
    const message = 'The street view is unavailable. You can still choose and watch every film in the directory.';
    setAlert(message);
    if (isStreet) { focusNext.current = 'search'; setView('directory'); }
    // Do not touch the player, its screen, or its focused controls on context loss.
  }
  async function start(resume: boolean) {
    if (view !== 'details' || !current || busy) return;
    const id = ++action.current;
    setAlert(''); setBusy(true); world.current?.setActive(false);
    focusNext.current = 'screen-title'; setView('watch');
    try { await player.play(current.id, { startTicks: resume ? current.resumeTicks : 0 }); }
    catch {
      if (life.signal.aborted || id !== action.current) return;
      setAlert(player.snapshot().error || 'Playback could not start. Choose another film or try again.');
      focusNext.current = 'film-title'; setView('details');
    } finally { if (!life.signal.aborted && id === action.current) setBusy(false); }
  }
  async function stop() {
    if (pendingStop.current) return;
    const id = ++action.current;
    pendingStop.current = true; setBusy(true);
    try {
      if (document.fullscreenElement === theatre.current) await document.exitFullscreen().catch(() => {});
      await player.stop();
      if (life.signal.aborted || id !== action.current) return;
      const list = await refresh();
      if (life.signal.aborted || id !== action.current || !list) return;
      // Never retain old scene geometry after a membership change.
      if (worldRows && (list.length !== worldRows.length || list.some(m => !worldRows.some(w => w.id === m.id)))) {
        setReady(false); setWorldRows(null); setPreview(null);
      }
      if (!list.some(m => m.id === selection)) { directory(); return; }
      focusNext.current = 'film-title'; setView('details');
    } finally { pendingStop.current = false; if (!life.signal.aborted) setBusy(false); }
  }
  function back() {
    if (view === 'watch') { void stop(); return; }
    if (view === 'street') { directory(); return; }
    if (view !== 'details') return;
    const toStreet = origin === 'street' && ready;
    // A film reached on foot may not match the last directory search. After
    // context loss, do not try to return focus to an unmounted result row.
    const rowVisible = current?.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
    focusNext.current = toStreet ? 'street' : selection && rowVisible ? 'row-' + selection : 'search';
    setAlert(''); select(null); setView(toStreet ? 'street' : 'directory');
  }
  async function presentation() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await theatre.current!.requestFullscreen();
    } catch { if (!life.signal.aborted) setAlert('Fullscreen is unavailable. The film can keep playing here.'); }
  }
  const visible = rows.filter(movie => movie.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  const message = alert || (view === 'watch' ? snapshot.error || snapshot.reportError : null);
  const hasPoster = current && <Art key={current.id} movie={current} visit={visit} expired={expired}/>;
  return <main className={'house view-' + view} onKeyDown={event => {
    if (event.key === 'Escape' && !event.repeat && !document.fullscreenElement && !document.pointerLockElement && view !== 'street') {
      event.preventDefault(); back();
    }
  }}>
    <header className="mast"><Brand/><div className="mast-right"><span className="account">{visit.session.name}</span>
      <button className="quiet" data-testid="logout" onClick={() => leave(false)}>Sign out</button></div></header>
    {message && view !== 'watch' && <p className="error" data-testid="alert" role="alert">{message}</p>}
    <div className={'floor' + (scenic ? ' scenic' : '')}>
      {worldRows && <div className="scene" hidden={!scenic} inert={!isStreet}>
        <StreetSurface visit={visit} movies={worldRows} active={isStreet} canvas={canvas} handle={world}
          ready={() => setReady(true)} failed={lost} expired={expired} preview={setPreview} open={id => open(id, 'street')}
          mode={(value, note) => { setMode(value); if (note) setHint(note); }}/>
      </div>}
      {view === 'directory' && <section className="register" aria-labelledby="register-title">
        <div className="eyebrow"><span className="rule"/> Box office <span>/</span> Film register</div>
        <div className="intro"><div><h1 id="register-title">The picture register</h1><p>Choose a film here, or step outside and find its door.</p></div>
          <button className="ink" data-testid="explore" disabled={!rows.length || loading} onClick={explore}>Explore the street <span aria-hidden="true">→</span></button></div>
        <label className="field-label" htmlFor="search">Find a film</label>
        <input type="search" id="search" data-testid="search" placeholder="Search by title" value={filter} onChange={e => setFilter(e.target.value)}/>
        <div className="register-line"><b>Today's programme</b><span role="status">{loading ? 'Loading films' : `${visible.length} ${visible.length === 1 ? 'film' : 'films'}`}</span></div>
        {!loading && !visible.length && <p>{filter ? 'No matching titles.' : 'No films in this directory.'} {alert && <button onClick={() => { setAlert(''); void refresh(); }}>Retry directory</button>}</p>}
        <ol className="list">{visible.map((movie, index) => <li key={movie.id}><button id={'row-' + movie.id} data-testid={'row-' + movie.id} onClick={() => open(movie.id, 'directory')}>
          <span className="serial" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><span className="entry"><b>{movie.title}</b><small>{billing(movie)}</small></span>
          <span className="arrow" aria-hidden="true">→</span></button></li>)}</ol>
      </section>}
      {isStreet && <>
        <div className="station"><span className="lamp" aria-hidden="true"/><div><small>LANTERN LANE</small><b>Picture house row</b></div></div>
        <div className="hud-nav"><button data-testid="directory" onClick={directory}>Film directory</button><button data-testid="capture" disabled={!ready} onClick={() => world.current?.capture()}>Capture mouse</button></div>
        <p className="controls" id="street-controls"><b>{mode === 'locked' ? 'Mouse captured' : mode === 'drag' ? 'Drag look' : 'Keyboard / drag look'}</b><span>WASD walk · ← → turn · Drag to look · E details</span></p>
        {ready ? <div className="reticle" aria-hidden="true"/> : <p className="loading" role="status">Opening the street…</p>}
        {hint && <p className="hint" role="status">{hint}</p>}
        {nearby && <aside className="glance" data-testid="preview" aria-label="Nearby cinema"><span className="kicker">At the door</span><h2>{nearby.title}</h2><p>{nearby.watched ? 'Watched' : nearby.resumeTicks ? 'In progress' : 'Feature presentation'}</p>
          <button data-testid="open-preview" onPointerDown={e => e.preventDefault()} onClick={() => open(nearby.id, 'street')}><kbd>E</kbd> Open film details</button></aside>}
      </>}
      {view === 'details' && current && <article className={'ticket' + (scenic ? ' at-door' : '')} data-testid="details" aria-labelledby="film-title">
        <div className="stub"><b>JELLY TOWN</b><span>Admission / 01</span></div>
        <div className="ticket-body"><div className="poster-box">{hasPoster}</div>
          <p className="eyebrow">Picture house <span>/</span> Programme note</p><h1 id="film-title" tabIndex={-1}>{current.title}</h1>
          <p className="billing">{billing(current)}</p><p className="synopsis">{current.overview || 'No synopsis on file.'}</p>
          <p className="status-line"><i aria-hidden="true"/>{current.watched ? 'Watched' : current.resumeTicks > 0 ? `Saved place · ${time(current.resumeTicks)}` : 'Not yet watched'}</p>
          <div className="ticket-actions">{current.resumeTicks > 0 && <button className="ink" data-testid="resume" onClick={() => void start(true)}>Resume at {time(current.resumeTicks)}</button>}
            <button className={current.resumeTicks > 0 ? '' : 'ink'} data-testid="play" onClick={() => void start(false)}>{current.resumeTicks > 0 ? 'Play from start' : 'Play film'}</button>
            <button data-testid="back" onClick={back}>Back to {origin === 'street' && ready ? 'street' : 'directory'}</button></div></div>
      </article>}
      <section className="theatre" ref={theatre} hidden={view !== 'watch'} aria-labelledby="screen-title">
        <div className="screen-head"><div><span className="kicker">Screen 01 / Now showing</span><h1 id="screen-title" tabIndex={-1}>{current?.title}</h1></div></div>
        {view === 'watch' && message && <p className="error" data-testid="alert" role="alert">{message}</p>}
        <VideoHost player={player} active={view === 'watch'}/>
        <div className="screen-actions"><button data-testid="fullscreen" onClick={() => void presentation()}>{full ? 'Exit fullscreen' : 'Enter fullscreen'}</button>
          <button data-testid="stop" onClick={() => void stop()}>Stop &amp; return</button></div>
        <p className="screen-note" role="status">{busy ? 'Contacting the projection booth…' : snapshot.method === 'Transcode' ? 'Jellyfin transcode' : snapshot.method === 'DirectPlay' ? 'Direct play' : ''}</p>
      </section>
    </div>
    <footer className="colophon"><span>JT <i>/</i> EXHIBITION DEPT.</span><span>Lantern Lane · Film district</span></footer>
  </main>;
}
