import { useEffect, useRef, useState } from 'react';
import type { Movie, Player } from '../media/contracts';
import type { BrowseError, PlaybackIntent, PosterView } from './types';
import { formatTicks } from './format';
import { Poster } from './Poster';
import { VideoHost } from './VideoHost';

type Props = {
  player: Player;
  accountName: string;
  officialHref?: string;
  onOfficialDashboard: () => void;
  production: boolean;
  directoryOnly: boolean;
  pageMovies: Movie[];
  total: number;
  page: number;
  pageCount: number;
  hasNext: boolean;
  range?: [number, number];
  loading: boolean;
  error: BrowseError;
  notice: string | null;
  search: string;
  searchResults: Movie[] | null;
  selected: Movie | null;
  posterFor: (id: string) => PosterView;
  playback: PlaybackIntent;
  playingTitle?: string;
  watchedBusy: boolean;
  onSearch: (q: string) => void;
  onSelect: (id: string | null) => void;
  onPrev: () => void;
  onNext: () => void;
  onRetryPage: () => void;
  onLogout: () => void;
  onPlay: (movie: Movie, startTicks: number) => void;
  onStop: () => void;
  onToggleWatched: (movie: Movie) => void;
  onTrackChange: (kind: 'audio' | 'subtitle', value: string) => void;
  onRetryPlayback: () => void;
};

export function BrowseScreen(props: Props) {
  const showList = !props.production || !props.selected;
  return (
    <main className={`screen browse-screen${props.production ? ' programme-screen' : ''}`}>
      <header className="toolbar">
        <div className="brand">Jelly Town</div>
        <div className="account" data-testid="account-name">Signed in as {props.accountName}</div>
        {props.officialHref && (
          <a className="official-dashboard" href={props.officialHref} target="_blank" rel="noopener noreferrer"
            data-testid="official-dashboard" aria-describedby="stock-note"
            onClick={event => { event.preventDefault(); props.onOfficialDashboard(); }}
            onAuxClick={event => { if (event.button === 1) { event.preventDefault(); props.onOfficialDashboard(); } }}>
            Official dashboard
          </a>
        )}
        <button className="ghost" onClick={props.onLogout} data-testid="logout">Sign out</button>
      </header>
      {props.officialHref && <p id="stock-note" className="movie-sub">The official client signs in separately. Signing out here does not sign it out.</p>}
      {props.notice && <div className="notice" role="status" data-testid="notice">{props.notice}</div>}
      {props.error && (
        <div className="status status--error" role="alert" data-testid="browse-error">
          {props.error.kind === 'denied' ? 'Access denied for this library or operation.'
            : props.error.kind === 'network' ? 'Cannot reach the server.' : 'The server returned an inconsistent movie page.'}{' '}
          <button onClick={props.onRetryPage} data-testid="browse-retry">Retry</button>
        </div>
      )}
      <Theatre {...props} />
      {showList && <>
        {props.production && <header className="programme"><p className="eyebrow">Picture house / Box office</p><h1>Movie directory</h1></header>}
        {!props.directoryOnly && <div className="search-bar">
          <label htmlFor="search">{props.production ? 'Filter this page by title or genre' : 'Search movies on visited pages'}</label>
          <input id="search" type="search" autoComplete="off" data-testid="search" placeholder="Title or genre" value={props.search}
            onChange={e => props.onSearch(e.target.value)} />
        </div>}
        {(!props.error || props.searchResults) && <Directory {...props} />}
      </>}
      {props.selected && <DetailsPanel {...props} movie={props.selected} />}
    </main>
  );
}

function Directory(props: Props) {
  const rows = props.searchResults ?? props.pageMovies;
  return <section className="list card" aria-label="Movies" data-testid="movie-list">
    <div className="pager">
      <button onClick={props.onPrev} disabled={props.page <= 0 || props.loading} data-testid="pager-prev">Previous page</button>
      <span className="pager-status" role="status" data-testid="pager-status">
        {props.production ? (props.total > 0 && props.range ? `Rows ${props.range[0] + 1}-${props.range[1]} of ${props.total}` : 'Programme')
          : `Page ${props.page + 1} of ${props.pageCount} · ${props.total} movie${props.total === 1 ? '' : 's'}`}
      </span>
      <button onClick={props.onNext} disabled={!props.hasNext || props.loading} data-testid="pager-next">Next page</button>
      {props.production && <button className="ghost" onClick={props.onRetryPage} disabled={props.loading || props.playback.itemId !== null}
        title="Reload permissions and start from the first page" data-testid="refresh">Refresh directory</button>}
    </div>
    {props.loading ? <p className="status" role="status" data-testid="loading">Loading movies…</p>
      : !rows.length && props.searchResults ? <p className="empty" role="status" data-testid="search-empty">No matches for &quot;{props.search}&quot;.</p>
      : props.total === 0 ? <p className="empty" role="status" data-testid="empty">No movies available in this library.</p>
      : !rows.length ? <p className="empty" role="status">No additional permitted movies on this page.</p>
      : <ul className="movie-list" data-testid={props.searchResults ? 'search-results' : undefined}>
        {rows.map(m => <MovieRow key={m.id} movie={m} poster={props.posterFor(m.id)} selected={props.selected?.id === m.id} onSelect={() => props.onSelect(m.id)} />)}
      </ul>}
  </section>;
}

function MovieRow(props: { movie: Movie; poster: PosterView; selected: boolean; onSelect: () => void }) {
  const m = props.movie;
  return <li className={`movie-row${props.selected ? ' movie-row--selected' : ''}`} data-testid={`movie-row-${m.id}`}>
    <Poster title={m.title} view={props.poster} />
    <div className="movie-meta"><h2 className="movie-title">{m.title}</h2>
      <p className="movie-sub">{[m.year, m.genres.join(', ')].filter(Boolean).join(' · ')}</p>
      <p className="movie-status">{m.watched ? 'Watched' : m.resumeTicks > 0 ? 'In progress' : 'Unwatched'}</p>
      <button className="primary" id={`row-${m.id}`} onClick={props.onSelect} aria-label={`Details for ${m.title}`} data-testid={`movie-select-${m.id}`}>Details</button>
    </div>
  </li>;
}

function DetailsPanel(props: Props & { movie: Movie }) {
  const m = props.movie, p = props.playback;
  const resume = m.resumeTicks > 0 && !m.watched;
  const active = p.itemId === m.id && p.snapshot.itemId === m.id;
  const status = m.watched ? 'Watched' : resume ? `In progress (resume at ${formatTicks(m.resumeTicks)}${m.runtimeTicks > 0 ? ` of ${formatTicks(m.runtimeTicks)}` : ''})` : 'Unwatched';
  return <section className="details card" aria-labelledby="film-heading" data-testid="details">
    <button className="ghost" onClick={() => props.onSelect(null)} data-testid="back">Back to directory</button>
    <div className="details-grid"><Poster title={m.title} view={props.posterFor(m.id)} />
      <div className="details-body">
        <h2 className="movie-title" id="film-heading" tabIndex={-1}>{m.title}</h2>
        <p className="movie-sub">{[m.year, ...m.genres].filter(Boolean).join(' · ')}</p>
        {m.overview && <p className="overview">{m.overview}</p>}
        <p className="movie-status">{status}</p>
        <div className="actions">
          {resume && <button className="primary" onClick={() => props.onPlay(m, m.resumeTicks)} data-testid="resume">Resume</button>}
          {(!resume || props.production) && <button className={resume ? '' : 'primary'} onClick={() => props.onPlay(m, 0)} data-testid="play">{resume ? 'Play from start' : 'Play'}</button>}
          <button disabled={props.watchedBusy} onClick={() => props.onToggleWatched(m)} data-testid="watch-toggle">{m.watched ? 'Mark as unwatched' : 'Mark as watched'}</button>
        </div>
        {active && <div className="tracks">{(['audio', 'subtitle'] as const).map(kind => {
          const tracks = p.snapshot.tracks.filter(t => t.kind === kind);
          const name = kind === 'audio' ? 'Audio track' : 'Subtitle track';
          return <label className="track-field" key={kind}><span>{name}</span>
            <select aria-label={name} data-testid={`${kind}-track`} disabled={!tracks.length}
              value={(kind === 'audio' ? p.audioIndex : p.subtitleIndex) ?? ''} onChange={e => props.onTrackChange(kind, e.target.value)}>
              <option value="">{kind === 'audio' ? 'Default' : 'Off'}</option>
              {tracks.map(t => <option key={t.index} value={t.index}>{t.label}</option>)}
            </select></label>;
        })}</div>}
        {active && !p.snapshot.tracks.length && <p className="status" data-testid="no-tracks">No audio or subtitle tracks were reported for this movie.</p>}
      </div>
    </div>
  </section>;
}

// The theatre stays mounted when the directory or details panel changes.
function Theatre(props: Props) {
  const ref = useRef<HTMLElement>(null);
  const [full, setFull] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === ref.current);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  const p = props.playback, active = p.itemId !== null;
  useEffect(() => { if (!active) setNote(''); }, [active]);
  async function presentation() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await ref.current!.requestFullscreen(); }
    catch { setNote('Fullscreen is unavailable. You can keep watching here.'); }
  }
  return <section className="theatre card" ref={ref} hidden={!active} aria-label="Movie player">
    <h2 id="now-heading" tabIndex={-1}>{props.playingTitle}</h2>
    <VideoHost player={props.player} active={active} />
    <div className="actions"><button className="danger" onClick={() => { if (full) void document.exitFullscreen().catch(() => {}); props.onStop(); }} data-testid="stop">Stop</button>
      <button onClick={() => void presentation()} data-testid="fullscreen">{full ? 'Exit fullscreen' : 'Enter fullscreen'}</button></div>
    {note && <p role="status">{note}</p>}
    {p.busy && <p className="status" role="status" data-testid="playback-status">Starting playback…</p>}
    {p.snapshot.method && <p className="status" data-testid="playback-method">Method: {p.snapshot.method}</p>}
    {(p.error || p.snapshot.error) && <div className="status status--error" role="alert" data-testid="playback-error">{p.error ?? p.snapshot.error}{' '}
      <button onClick={props.onRetryPlayback} data-testid="retry-playback">Retry playback</button></div>}
    {p.snapshot.reportError && <p className="status" role="status" data-testid="report-error">{p.snapshot.reportError}</p>}
  </section>;
}
