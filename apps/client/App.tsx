import { useEffect, useMemo, useRef, useState } from 'react';

import { connect } from '../../src/jellyfin/index';
import { createPlayer } from '../../src/playback/index';
import { MediaError } from '../../src/media/contracts';
import type { Connection, Movie, Player, Session } from '../../src/media/contracts';

import { BootScreen } from '../../src/ui/BootScreen';
import { LoginScreen } from '../../src/ui/LoginScreen';
import { BrowseScreen } from '../../src/ui/BrowseScreen';
import type {
  BrowseError,
  ErrorKind,
  LoginMessage,
  PlaybackIntent,
  PlayerSnapshot,
  PosterStatus,
  PosterView,
} from '../../src/ui/types';

import '../../src/ui/theme.css';

// Shared validation shell, not a production client.
const PAGE_SIZE = 1;
const MAX_SEARCH_RESULTS = 50;
const MOVIES_HASH = '#/movies';
const DETAILS_HASH = '#/details';

function replaceWithDirectory() {
  if (window.location.hash !== MOVIES_HASH) window.history.replaceState(null, '', MOVIES_HASH);
}

const EMPTY_SNAPSHOT: PlayerSnapshot = { tracks: [] };
const EMPTY_PLAYBACK: PlaybackIntent = {
  itemId: null,
  busy: false,
  error: null,
  startTicks: 0,
  snapshot: EMPTY_SNAPSHOT,
};

function errorKind(e: unknown): ErrorKind | null {
  if (e instanceof MediaError) return e.code;
  return null;
}

function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

function playbackErrorMessage(kind: ErrorKind | null): string {
  switch (kind) {
    case 'denied':
      return 'Playback was denied for this item.';
    case 'unsupported':
      return 'No compatible, permitted playback method is available for this movie.';
    case 'network':
      return 'Cannot reach the server to start playback.';
    case 'unsafe':
      return 'The playback source was blocked as unsafe.';
    case 'malformed':
      return 'The server returned an invalid playback response.';
    case 'invalid':
      return 'Session expired. Please sign in again.';
    default:
      return 'Playback could not start.';
  }
}

export function App({ officialHref }: { officialHref?: string }) {
  const p06 = officialHref !== undefined;
  const [phase, setPhase] = useState<'boot' | 'login' | 'browse'>('boot');
  const [bootError, setBootError] = useState<'network' | 'unsafe' | 'malformed' | null>(null);

  const [loginBusy, setLoginBusy] = useState(false);
  const [loginMessage, setLoginMessage] = useState<LoginMessage>(null);
  const [loginRetry, setLoginRetry] = useState(false);

  const [accountName, setAccountName] = useState('');
  const [accountIsAdmin, setAccountIsAdmin] = useState(false);
  // The hash names only a view. This intent never survives a page load or session change.
  const detailIntent = useRef<string | null>(null);
  const [catalog, setCatalog] = useState<Movie[]>([]);
  const [pageMovies, setPageMovies] = useState<Movie[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [browseError, setBrowseError] = useState<BrowseError>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<Movie[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [posterUrls, setPosterUrls] = useState<Record<string, string>>({});
  const [posterStates, setPosterStates] = useState<Record<string, PosterStatus>>({});
  const [playback, setPlayback] = useState<PlaybackIntent>(EMPTY_PLAYBACK);
  const [player, setPlayer] = useState<Player | null>(null);

  // Session epoch fences every async result; bumping invalidates outstanding work even when
  // a fetch could not be aborted in time.
  const epochRef = useRef(0);
  const connectionRef = useRef<Connection | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const playerRef = useRef<Player | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const pendingRef = useRef<Set<AbortController>>(new Set());
  const postersRef = useRef<Map<string, { controller: AbortController; url?: string }>>(new Map());

  const selected = useMemo(
    () => catalog.find((m) => m.id === selectedId) ?? null,
    [catalog, selectedId],
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Honor a structured invalid-session signal from the player (e.g. a 401 on a
  // progress/release report) without parsing the player's error text.
  useEffect(() => {
    if (playback.snapshot.errorCode === 'invalid') {
      void invalidateSession('Session expired. Please sign in again.');
    }
  }, [playback.snapshot.errorCode]);

  function newOperation(): { epoch: number; controller: AbortController } {
    const controller = new AbortController();
    pendingRef.current.add(controller);
    return { epoch: epochRef.current, controller };
  }

  function finishOperation(controller: AbortController) {
    pendingRef.current.delete(controller);
  }

  function clearRows() {
    detailIntent.current = null;
    if (p06) replaceWithDirectory();
    for (const controller of pendingRef.current) controller.abort();
    pendingRef.current.clear();
    for (const entry of postersRef.current.values()) {
      if (entry.url) URL.revokeObjectURL(entry.url);
    }
    postersRef.current.clear();
    setCatalog([]);
    setPageMovies([]);
    setTotal(0);
    setPage(0);
    setPageCount(0);
    setLoading(false);
    setBrowseError(null);
    setSearch('');
    setSearchResults(null);
    setSelectedId(null);
    setPosterUrls({});
    setPosterStates({});
    setPlayback(EMPTY_PLAYBACK);
  }

  function teardownSession(): { session: Session | null; player: Player | null } {
    epochRef.current += 1;
    clearRows();
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    const p = playerRef.current;
    playerRef.current = null;
    setPlayer(null);
    const s = sessionRef.current;
    sessionRef.current = null;
    setAccountName('');
    setAccountIsAdmin(false);
    setNotice(null);
    return { session: s, player: p };
  }

  function startSession(session: Session, fetchPage = true) {
    const old = teardownSession();
    if (old.player) void old.player.stop().catch(() => {});
    sessionRef.current = session;
    setAccountName(session.name);
    setAccountIsAdmin(session.isAdministrator);
    const p = createPlayer(session);
    playerRef.current = p;
    setPlayer(p);
    const subscribeEpoch = epochRef.current;
    unsubscribeRef.current = p.subscribe(() => {
      if (epochRef.current !== subscribeEpoch) return;
      setPlayback((b) => ({ ...b, snapshot: p.snapshot() }));
    });
    setPhase('browse');
    if (fetchPage) void loadPage(0);
  }

  useEffect(() => {
    if (!p06) return;
    function onHashChange() {
      if (window.location.hash === DETAILS_HASH && detailIntent.current !== null) {
        setSelectedId(detailIntent.current);
      } else {
        if (window.location.hash !== MOVIES_HASH) {
          detailIntent.current = null;
          replaceWithDirectory();
        }
        void playerRef.current?.stop().catch(() => {});
        setPlayback(EMPTY_PLAYBACK);
        setSelectedId(null);
      }
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [p06]);

  function selectP06(id: string | null) {
    if (id === null) {
      if (window.location.hash === DETAILS_HASH) window.history.back();
    } else if (pageMovies.some((movie) => movie.id === id)) {
      detailIntent.current = id;
      window.location.hash = DETAILS_HASH;
    }
  }

  async function loadPage(pageIndex: number) {
    const session = sessionRef.current;
    if (!session) return;
    const op = newOperation();
    if (p06) {
      detailIntent.current = null;
      replaceWithDirectory();
      handleSelect(null);
      setPageMovies([]);
      setNotice(null);
      prunePosters(new Set());
    }
    setLoading(true);
    setBrowseError(null);
    try {
      const result = await session.page(pageIndex, PAGE_SIZE, op.controller.signal);
      if (op.epoch !== epochRef.current || op.controller.signal.aborted) return;
      const nextPageCount = result.total === 0 ? 0 : Math.ceil(result.total / PAGE_SIZE);
      setPageMovies(result.items);
      setTotal(result.total);
      setPage(pageIndex);
      setPageCount(nextPageCount);
      setCatalog((prev) => p06 ? result.items : mergeMovies(prev, result.items));
      setLoading(false);
      const keep = new Set<string>(result.items.map((m) => m.id));
      if (!p06 && selectedId) keep.add(selectedId);
      prunePosters(keep);
      for (const m of result.items) void loadPoster(session, op.epoch, m.id);
    } catch (e) {
      if (op.epoch !== epochRef.current || op.controller.signal.aborted) return;
      if (isAbort(e)) return;
      const kind = errorKind(e);
      if (kind === 'invalid') {
        setLoading(false);
        void invalidateSession('Session expired. Please sign in again.');
        return;
      }
      if (kind === 'denied') {
        // Keep verified auth on 403, not previously permitted rows, images or player work.
        startSession(session, false);
        setBrowseError({ kind: 'denied' });
        return;
      }
      setLoading(false);
      setBrowseError({ kind: 'network' });
    } finally {
      finishOperation(op.controller);
    }
  }

  function loadPoster(session: Session, epochAt: number, id: string) {
    // Replace any in-flight or resolved poster for this id so a repeated page fetch cannot
    // leave a stale completion or an unreleased object URL behind.
    const previous = postersRef.current.get(id);
    if (previous) {
      previous.controller.abort();
      if (previous.url) URL.revokeObjectURL(previous.url);
    }
    const controller = new AbortController();
    pendingRef.current.add(controller);
    const entry: { controller: AbortController; url?: string } = { controller };
    postersRef.current.set(id, entry);
    setPosterStates((s) => ({ ...s, [id]: 'loading' }));
    setPosterUrls((u) => {
      if (!(id in u)) return u;
      const next = { ...u };
      delete next[id];
      return next;
    });

    void (async () => {
      try {
        const blob = await session.poster(id, controller.signal);
        if (epochAt !== epochRef.current) return;
        if (postersRef.current.get(id) !== entry) return; // superseded by a newer request
        const url = URL.createObjectURL(blob);
        if (epochAt !== epochRef.current) {
          URL.revokeObjectURL(url);
          return;
        }
        entry.url = url;
        setPosterUrls((u) => ({ ...u, [id]: url }));
        setPosterStates((s) => ({ ...s, [id]: 'ready' }));
      } catch (e) {
        if (epochAt !== epochRef.current) return;
        if (postersRef.current.get(id) !== entry) return; // superseded
        if (isAbort(e)) return;
        const kind = errorKind(e);
        if (kind === 'invalid') {
          void invalidateSession('Session expired. Please sign in again.');
          return;
        }
        if (kind === 'denied') {
          removeItem(id, 'Removed a movie because access was denied.');
          return;
        }
        if (kind === 'network') {
          setPosterStates((s) => ({ ...s, [id]: 'error' }));
          return;
        }
        setPosterStates((s) => ({ ...s, [id]: 'missing' }));
      } finally {
        pendingRef.current.delete(controller);
      }
    })();
  }

  function mergeMovies(list: Movie[], incoming: Movie[]): Movie[] {
    const map = new Map(list.map((m) => [m.id, m]));
    for (const m of incoming) map.set(m.id, m);
    return [...map.values()];
  }

  function prunePosters(keep: Set<string>) {
    for (const [id, entry] of postersRef.current) {
      if (!keep.has(id)) {
        entry.controller.abort();
        if (entry.url) URL.revokeObjectURL(entry.url);
        postersRef.current.delete(id);
      }
    }
    setPosterUrls((u) => {
      const next = { ...u };
      for (const id of Object.keys(next)) if (!keep.has(id)) delete next[id];
      return next;
    });
    setPosterStates((s) => {
      const next = { ...s };
      for (const id of Object.keys(next)) if (!keep.has(id)) delete next[id];
      return next;
    });
  }

  function removeItem(id: string, message?: string) {
    if (detailIntent.current === id) {
      detailIntent.current = null;
      replaceWithDirectory();
    }
    const entry = postersRef.current.get(id);
    if (entry) {
      entry.controller.abort();
      if (entry.url) URL.revokeObjectURL(entry.url);
      postersRef.current.delete(id);
    }
    setPosterUrls((u) => {
      const next = { ...u };
      delete next[id];
      return next;
    });
    setPosterStates((s) => {
      const next = { ...s };
      delete next[id];
      return next;
    });
    setCatalog((c) => c.filter((m) => m.id !== id));
    setPageMovies((rows) => rows.filter((m) => m.id !== id));
    setSearchResults((rows) => (rows ? rows.filter((m) => m.id !== id) : rows));
    setSelectedId((current) => (current === id ? null : current));
    setPlayback((b) => (b.itemId === id ? EMPTY_PLAYBACK : b));
    const p = playerRef.current;
    if (p && p.snapshot().itemId === id) void p.stop().catch(() => {});
    if (message) setNotice(message);
  }

  async function invalidateSession(message: string) {
    const { session, player } = teardownSession();
    session?.forgetLogin();
    setLoginMessage({ kind: 'expired', text: message });
    setLoginRetry(false);
    setLoginBusy(false);
    setPhase('login');
    // Final best-effort player stop/report before the auth record is removed.
    if (player) {
      try {
        await player.stop();
      } catch {
        // Best-effort; the local view is already fenced.
      }
    }
    if (session) {
      try {
        session.invalidate();
      } catch {
        // Best-effort; local auth removal is the adapter's job.
      }
    }
  }

  async function logout() {
    const { session, player } = teardownSession();
    const logoutEpoch = epochRef.current;
    session?.forgetLogin();
    setLoginMessage(null);
    setLoginRetry(false);
    setLoginBusy(false);
    setPhase('login');
    // Coordinate the final stop/report with auth removal: report first, then revoke.
    if (player) {
      try {
        await player.stop();
      } catch {
        // Best-effort; remote revocation is reported separately below.
      }
    }
    if (session) {
      const ok = await session.logout().catch(() => false);
      if (ok === false && epochRef.current === logoutEpoch) {
        setLoginMessage({
          kind: 'network',
          text: 'Signed out locally. The server could not be reached, so remote sign-out was not confirmed.',
        });
      }
    }
  }

  async function openOfficialDashboard() {
    const session = sessionRef.current;
    if (!officialHref || !accountIsAdmin || !session) return;
    // Reserve the tab within the user's gesture so popup blockers do not stop a
    // later navigation. It must not contact the official client until verified.
    const tab = window.open('about:blank', '_blank');
    if (!tab) {
      setNotice('Allow popups to open the official dashboard.');
      return;
    }
    tab.opener = null;
    const op = newOperation();
    let opened = false;
    try {
      const allowed = await session.verifyAdministrator(op.controller.signal);
      if (op.epoch !== epochRef.current) return;
      if (!allowed) {
        setAccountIsAdmin(false);
        setNotice('This account no longer has administrator access.');
        return;
      }
      if (!tab.closed) {
        tab.location.replace(new URL(officialHref, window.location.href).href);
        opened = true;
      }
    } catch (error) {
      if (op.epoch !== epochRef.current || isAbort(error)) return;
      const kind = errorKind(error);
      if (kind === 'invalid') {
        void invalidateSession('Session expired. Please sign in again.');
      } else {
        if (kind === 'denied') setAccountIsAdmin(false);
        setNotice('Administrator access could not be verified.');
      }
    } finally {
      if (!opened && !tab.closed) tab.close();
      finishOperation(op.controller);
    }
  }

  async function boot() {
    if (p06) replaceWithDirectory();
    setPhase('boot');
    setBootError(null);
    setLoginMessage(null);
    setLoginRetry(false);
    try {
      const connection = await connect(window.location.href);
      connectionRef.current = connection;
      try {
        const restored = await connection.restore();
        if (restored) {
          startSession(restored);
          return;
        }
        setLoginMessage(null);
        setLoginRetry(false);
        setLoginBusy(false);
        setPhase('login');
      } catch (e) {
        const kind = errorKind(e);
        if (kind === 'network') {
          setLoginMessage({ kind: 'network', text: 'Cannot reach the server. Check the connection and retry.' });
          setLoginRetry(true);
        } else if (kind === 'invalid') {
          setLoginMessage({ kind: 'expired', text: 'Session expired. Please sign in again.' });
          setLoginRetry(false);
        } else {
          setLoginMessage({ kind: 'network', text: 'Cannot restore the session. Sign in again.' });
          setLoginRetry(false);
        }
        setLoginBusy(false);
        setPhase('login');
      }
    } catch (e) {
      const kind = errorKind(e);
      if (kind === 'unsafe') setBootError('unsafe');
      else if (kind === 'malformed') setBootError('malformed');
      else setBootError('network');
    }
  }

  useEffect(() => {
    void boot();
    return () => {
      const old = teardownSession();
      if (old.player) void old.player.stop().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogin(username: string, password: string, remember: boolean) {
    const connection = connectionRef.current;
    if (!connection) return;
    setLoginBusy(true);
    setLoginMessage(null);
    try {
      const session = await connection.login(username, password, remember);
      setLoginBusy(false);
      startSession(session);
    } catch (e) {
      setLoginBusy(false);
      const kind = errorKind(e);
      if (kind === 'invalid') setLoginMessage({ kind, text: 'Invalid username or password.' });
      else if (kind === 'denied') setLoginMessage({ kind, text: 'Access denied for this account.' });
      else if (kind === 'network')
        setLoginMessage({ kind, text: 'Cannot reach the server. Check the connection and retry.' });
      else setLoginMessage({ kind: kind ?? 'network', text: 'Sign-in failed.' });
    }
  }

  async function playMovie(
    movie: Movie,
    startTicks: number,
    audioIndex?: number,
    subtitleIndex?: number,
  ) {
    const p = playerRef.current;
    if (!p) return;
    const epochAt = epochRef.current;
    setPlayback((b) => ({
      ...b,
      itemId: movie.id,
      busy: true,
      error: null,
      startTicks,
      audioIndex,
      subtitleIndex,
    }));
    try {
      await p.play(movie.id, { startTicks, audioIndex, subtitleIndex });
      if (epochAt !== epochRef.current) return;
      setPlayback((b) => ({ ...b, busy: false }));
    } catch (e) {
      if (epochAt !== epochRef.current) return;
      const kind = errorKind(e);
      if (kind === 'invalid') {
        void invalidateSession('Session expired. Please sign in again.');
        return;
      }
      if (kind === 'denied') {
        removeItem(movie.id, 'Playback was denied for this item.');
        return;
      }
      setPlayback((b) => ({ ...b, busy: false, error: playbackErrorMessage(kind) }));
    }
  }

  async function handleStop() {
    const p = playerRef.current;
    if (!p) return;
    const epochAt = epochRef.current;
    setPlayback((b) => ({ ...b, busy: false, error: null }));
    try {
      await p.stop();
      if (epochAt !== epochRef.current) return;
      setPlayback(EMPTY_PLAYBACK);
    } catch {
      if (epochAt !== epochRef.current) return;
      setPlayback(EMPTY_PLAYBACK);
    }
  }

  function handleSelect(id: string | null) {
    if (id === selectedId) return;
    const p = playerRef.current;
    if (p && (playback.itemId !== null || playback.busy)) void p.stop().catch(() => {});
    setSelectedId(id);
    setPlayback(EMPTY_PLAYBACK);
    const session = sessionRef.current;
    if (id && session && posterStates[id] === undefined) {
      void loadPoster(session, epochRef.current, id);
    }
    const keep = new Set<string>();
    for (const m of pageMovies) keep.add(m.id);
    if (searchResults) for (const m of searchResults) keep.add(m.id);
    if (id) keep.add(id);
    prunePosters(keep);
  }

  function handleSearch(q: string) {
    setSearch(q);
    if (q.trim() === '') {
      setSearchResults(null);
      return;
    }
    const needle = q.trim().toLowerCase();
    const matches = catalog
      .filter((m) => `${m.title} ${m.genres.join(' ')}`.toLowerCase().includes(needle))
      .slice(0, MAX_SEARCH_RESULTS);
    setSearchResults(matches);
    const session = sessionRef.current;
    if (session) {
      for (const m of matches) {
        if (posterStates[m.id] === undefined) void loadPoster(session, epochRef.current, m.id);
      }
    }
  }

  function handleTrackChange(kind: 'audio' | 'subtitle', value: string) {
    const index = value === '' ? undefined : Number(value);
    const movie = selected;
    if (!movie) return;
    const nextAudio = kind === 'audio' ? index : playback.audioIndex;
    const nextSubtitle = kind === 'subtitle' ? index : playback.subtitleIndex;
    setPlayback((b) => ({ ...b, audioIndex: nextAudio, subtitleIndex: nextSubtitle }));
    if (playback.itemId === movie.id && playerRef.current) {
      // Re-negotiate from the player's live absolute position, not the original resume offset.
      const liveTicks = playerRef.current.snapshot().ticks;
      const ticks = typeof liveTicks === 'number' ? liveTicks : playback.startTicks;
      void playMovie(movie, ticks, nextAudio, nextSubtitle);
    }
  }

  async function handleToggleWatched(movie: Movie) {
    const session = sessionRef.current;
    if (!session) return;
    const epochAt = epochRef.current;
    const target = !movie.watched;
    try {
      await session.setWatched(movie.id, target);
      if (epochAt !== epochRef.current) return;
      const updated = { ...movie, watched: target };
      setCatalog((c) => c.map((m) => (m.id === movie.id ? updated : m)));
      setPageMovies((rows) => rows.map((m) => (m.id === movie.id ? updated : m)));
      if (searchResults) setSearchResults((rows) => rows?.map((m) => (m.id === movie.id ? updated : m)) ?? rows);
    } catch (e) {
      if (epochAt !== epochRef.current) return;
      const kind = errorKind(e);
      if (kind === 'invalid') {
        void invalidateSession('Session expired. Please sign in again.');
        return;
      }
      if (kind === 'denied') {
        removeItem(movie.id, 'Removed a movie because access was denied.');
        return;
      }
      if (kind === 'network') {
        setNotice('Could not update watched status. Check the connection and retry.');
        return;
      }
      setNotice('Could not update watched status.');
    }
  }

  function posterFor(id: string): PosterView {
    return { status: posterStates[id] ?? 'loading', url: posterUrls[id] };
  }

  if (phase === 'boot') {
    return <BootScreen error={bootError} onRetry={() => void boot()} />;
  }

  if (phase === 'login') {
    return (
      <LoginScreen
        busy={loginBusy}
        message={loginMessage}
        canRetry={loginRetry}
        onLogin={handleLogin}
        onRetry={() => void boot()}
      />
    );
  }

  return (
    <BrowseScreen
      player={player}
      accountName={accountName}
      officialHref={accountIsAdmin ? officialHref : undefined}
      onOfficialDashboard={() => void openOfficialDashboard()}
      directoryOnly={p06}
      pageMovies={pageMovies}
      total={total}
      page={page}
      pageCount={pageCount}
      loading={loading}
      error={browseError}
      notice={notice}
      search={search}
      searchResults={searchResults}
      selected={selected}
      posterFor={posterFor}
      playback={playback}
      onSearch={handleSearch}
      onSelect={p06 ? selectP06 : handleSelect}
      onPrev={() => void loadPage(page - 1)}
      onNext={() => void loadPage(page + 1)}
      onRetryPage={() => void loadPage(page)}
      onLogout={() => void logout()}
      onPlay={(m, ticks) => void playMovie(m, ticks, playback.audioIndex, playback.subtitleIndex)}
      onStop={() => void handleStop()}
      onToggleWatched={(m) => void handleToggleWatched(m)}
      onTrackChange={handleTrackChange}
      onRetryPlayback={() => {
        if (selected) void playMovie(selected, playback.startTicks, playback.audioIndex, playback.subtitleIndex);
      }}
    />
  );
}
