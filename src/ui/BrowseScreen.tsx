import type { Movie, Player } from '../media/contracts';
import type { BrowseError, PlaybackIntent, PosterView } from './types';
import { formatTicks } from './format';
import { Poster } from './Poster';
import { VideoHost } from './VideoHost';

type Props = {
  player: Player | null;
  accountName: string;
  officialHref?: string;
  onOfficialDashboard: () => void;
  directoryOnly?: boolean;
  pageMovies: Movie[];
  total: number;
  page: number;
  pageCount: number;
  loading: boolean;
  error: BrowseError;
  notice: string | null;
  search: string;
  searchResults: Movie[] | null;
  selected: Movie | null;
  posterFor: (id: string) => PosterView;
  playback: PlaybackIntent;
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
  const showVideo = props.selected !== null && (props.playback.itemId !== null || props.playback.busy);

  return (
    <main className="screen browse-screen">
      <header className="toolbar">
        <div className="brand">Jelly Town</div>
        <div className="account" data-testid="account-name">
          Signed in as {props.accountName}
        </div>
        {props.officialHref && (
          <a
            className="official-dashboard"
            href={props.officialHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="official-dashboard"
            onClick={(event) => {
              event.preventDefault();
              props.onOfficialDashboard();
            }}
            onAuxClick={(event) => {
              if (event.button !== 1) return;
              event.preventDefault();
              props.onOfficialDashboard();
            }}
          >
            Official dashboard
          </a>
        )}
        <button className="ghost" onClick={props.onLogout} data-testid="logout">
          Sign out
        </button>
      </header>

      {!props.directoryOnly && (
        <div className="search-bar">
          <label htmlFor="search">Search movies</label>
          <input
            id="search"
            type="search"
            autoComplete="off"
            aria-label="Search movies"
            data-testid="search"
            placeholder="Search titles and genres"
            value={props.search}
            onChange={(e) => props.onSearch(e.target.value)}
          />
        </div>
      )}

      {props.notice && (
        <div className="notice" role="status" data-testid="notice">
          {props.notice}
        </div>
      )}

      {props.error && (
        <div className="status status--error" role="alert" data-testid="browse-error">
          {props.error.kind === 'denied'
            ? 'Access denied for this library or operation.'
            : 'Cannot reach the server.'}{' '}
          <button onClick={props.onRetryPage} data-testid="browse-retry">
            Retry
          </button>
        </div>
      )}

      {props.searchResults ? (
        <SearchList {...props} />
      ) : props.total === 0 && !props.loading ? (
        <div className="empty card" role="status" data-testid="empty">
          No movies available in this library.
        </div>
      ) : (
        <PagedList {...props} />
      )}

      {props.selected && (
        <DetailsPanel
          movie={props.selected}
          poster={props.posterFor(props.selected.id)}
          playback={props.playback}
          onBack={() => props.onSelect(null)}
          onPlay={props.onPlay}
          onStop={props.onStop}
          onToggleWatched={props.onToggleWatched}
          onTrackChange={props.onTrackChange}
          onRetryPlayback={props.onRetryPlayback}
        />
      )}

      <VideoHost player={props.player} active={showVideo} />
    </main>
  );
}

function PagedList(props: Props) {
  return (
    <section className="list card" aria-label="Movies" data-testid="movie-list">
      <div className="pager">
        <button onClick={props.onPrev} disabled={props.page <= 0 || props.loading} data-testid="pager-prev">
          Previous page
        </button>
        <span className="pager-status" data-testid="pager-status">
          Page {props.page + 1} of {props.pageCount} · {props.total} movie{props.total === 1 ? '' : 's'}
        </span>
        <button
          onClick={props.onNext}
          disabled={props.page + 1 >= props.pageCount || props.loading}
          data-testid="pager-next"
        >
          Next page
        </button>
      </div>
      {props.loading ? (
        <p className="status" role="status" data-testid="loading">
          Loading movies…
        </p>
      ) : (
        <ul className="movie-list">
          {props.pageMovies.map((m) => (
            <MovieRow
              key={m.id}
              movie={m}
              poster={props.posterFor(m.id)}
              selected={props.selected?.id === m.id}
              onSelect={() => props.onSelect(m.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function SearchList(props: Props) {
  const results = props.searchResults ?? [];
  if (results.length === 0) {
    return (
      <div className="empty card" role="status" data-testid="search-empty">
        No matches for “{props.search}”.
      </div>
    );
  }
  return (
    <section className="list card" aria-label="Search results" data-testid="search-results">
      <h2 className="list-heading">Search results</h2>
      <ul className="movie-list">
        {results.map((m) => (
          <MovieRow
            key={m.id}
            movie={m}
            poster={props.posterFor(m.id)}
            selected={props.selected?.id === m.id}
            onSelect={() => props.onSelect(m.id)}
          />
        ))}
      </ul>
    </section>
  );
}

function MovieRow(props: { movie: Movie; poster: PosterView; selected: boolean; onSelect: () => void }) {
  const m = props.movie;
  return (
    <li className={`movie-row${props.selected ? ' movie-row--selected' : ''}`} data-testid={`movie-row-${m.id}`}>
      <Poster title={m.title} view={props.poster} />
      <div className="movie-meta">
        <h2 className="movie-title">{m.title}</h2>
        <p className="movie-sub">{[m.year, m.genres.join(', ')].filter(Boolean).join(' · ')}</p>
        <p className="movie-status">
          {m.watched ? 'Watched' : m.resumeTicks > 0 ? 'In progress' : 'Unwatched'}
        </p>
        <button
          className="primary"
          onClick={props.onSelect}
          aria-label={`Details for ${m.title}`}
          data-testid={`movie-select-${m.id}`}
        >
          Details
        </button>
      </div>
    </li>
  );
}

function DetailsPanel(props: {
  movie: Movie;
  poster: PosterView;
  playback: PlaybackIntent;
  onBack: () => void;
  onPlay: (movie: Movie, startTicks: number) => void;
  onStop: () => void;
  onToggleWatched: (movie: Movie) => void;
  onTrackChange: (kind: 'audio' | 'subtitle', value: string) => void;
  onRetryPlayback: () => void;
}) {
  const m = props.movie;
  const p = props.playback;
  const resume = m.resumeTicks > 0 && !m.watched;
  const activeItem = p.itemId === m.id;
  const audioTracks = p.snapshot.tracks.filter((t) => t.kind === 'audio');
  const subtitleTracks = p.snapshot.tracks.filter((t) => t.kind === 'subtitle');
  const showError = p.error !== null || p.snapshot.error !== undefined;
  const statusText = m.watched
    ? 'Watched'
    : m.resumeTicks > 0
      ? `In progress (resume at ${formatTicks(m.resumeTicks)}${m.runtimeTicks > 0 ? ` of ${formatTicks(m.runtimeTicks)}` : ''})`
      : 'Unwatched';

  return (
    <section className="details card" aria-label="Movie details" data-testid="details">
      <button className="ghost" onClick={props.onBack} data-testid="back">
        Back
      </button>
      <div className="details-grid">
        <Poster title={m.title} view={props.poster} />
        <div className="details-body">
          <h2 className="movie-title">{m.title}</h2>
          <p className="movie-sub">{[m.year, ...m.genres].filter(Boolean).join(' · ')}</p>
          {m.overview && <p className="overview">{m.overview}</p>}
          <p className="movie-status">{statusText}</p>

          <div className="actions">
            {resume ? (
              <button className="primary" onClick={() => props.onPlay(m, m.resumeTicks)} data-testid="resume">
                Resume
              </button>
            ) : (
              <button className="primary" onClick={() => props.onPlay(m, 0)} data-testid="play">
                Play
              </button>
            )}
            {activeItem && (
              <button className="danger" onClick={props.onStop} data-testid="stop">
                Stop
              </button>
            )}
            <button onClick={() => props.onToggleWatched(m)} data-testid="watch-toggle">
              {m.watched ? 'Mark as unwatched' : 'Mark as watched'}
            </button>
          </div>

          <div className="tracks">
            <label className="track-field">
              <span>Audio track</span>
              <select
                aria-label="Audio track"
                data-testid="audio-track"
                disabled={!activeItem || audioTracks.length === 0}
                value={p.audioIndex ?? ''}
                onChange={(e) => props.onTrackChange('audio', e.target.value)}
              >
                <option value="">Default</option>
                {audioTracks.map((t) => (
                  <option key={t.index} value={t.index}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="track-field">
              <span>Subtitle track</span>
              <select
                aria-label="Subtitle track"
                data-testid="subtitle-track"
                disabled={!activeItem || subtitleTracks.length === 0}
                value={p.subtitleIndex ?? ''}
                onChange={(e) => props.onTrackChange('subtitle', e.target.value)}
              >
                <option value="">Off</option>
                {subtitleTracks.map((t) => (
                  <option key={t.index} value={t.index}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {activeItem && audioTracks.length === 0 && subtitleTracks.length === 0 && (
            <p className="status" data-testid="no-tracks">
              No audio or subtitle tracks were reported for this movie.
            </p>
          )}

          {p.busy && (
            <p className="status" role="status" data-testid="playback-status">
              Starting playback…
            </p>
          )}
          {p.snapshot.method && activeItem && (
            <p className="status" data-testid="playback-method">
              Method: {p.snapshot.method}
            </p>
          )}
          {showError && (
            <div className="status status--error" role="alert" data-testid="playback-error">
              {p.error ?? p.snapshot.error ?? 'Playback failed.'}
              <button onClick={props.onRetryPlayback} data-testid="retry-playback">
                Retry playback
              </button>
            </div>
          )}
          {p.snapshot.reportError && (
            <p className="status" role="status" data-testid="report-error">
              {p.snapshot.reportError}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
