import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { Account } from '../../src/media/account';
import { Catalogue } from '../../src/media/catalogue';
import { MediaError, type Movie, type Choice } from '../../src/media/contracts';
import { BrowseScreen } from '../../src/ui/BrowseScreen';
import type { BrowseError, PlaybackIntent } from '../../src/ui/types';
import { PosterWindow } from './poster-window';

const MOVIES = '#/movies';
const DETAILS = '#/details';
export function replaceWithDirectory() {
  if (location.hash !== MOVIES) history.replaceState(null, '', MOVIES);
}
const EMPTY: PlaybackIntent = { itemId: null, busy: false, error: null, startTicks: 0, snapshot: { tracks: [] } };

type Props = { account: Account; production: boolean; officialHref?: string; leave: (a: Account, invalid: boolean) => void };
export function MovieDirectory({ account, production, officialHref, leave }: Props) {
  const { session, life, player } = account;
  const hashed = !!officialHref;
  const [catalogue] = useState(() => new Catalogue(production ? 24 : 1));
  const [, changed] = useReducer(n => n + 1, 0);
  const [page, setPage] = useState(0);
  const visiblePage = useRef(0);
  const listing = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<BrowseError>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedId, setSelected] = useState<string | null>(null);
  const detailIntent = useRef<string | null>(null);
  const focus = useRef<string | null>(production ? 'search' : null);
  const [admin, setAdmin] = useState(session.isAdministrator);
  const [playback, setPlayback] = useState<PlaybackIntent>(EMPTY);
  const playing = useRef<string | null>(null);
  const command = useRef(0);
  // Each revision has its own ordinary watched requests. An abort cannot undo a
  // write that already reached Jellyfin, but it cancels the wait and any UI update.
  const writes = useRef(new Map<string, AbortController>());
  function cancelWrites() { for (const job of writes.current.values()) job.abort(); writes.current.clear(); }
  const [art] = useState(() => new PosterWindow(session, changed, (id, code) => {
    if (life.signal.aborted) return;
    if (code === 'invalid') leave(account, true);
    else deny(id, 'Removed a movie because access was denied.');
  }));

  function clearDetail() {
    detailIntent.current = null;
    setSelected(null);
    if (hashed) replaceWithDirectory();
  }
  function cancelPlayback() {
    ++command.current;
    playing.current = null;
    setPlayback(EMPTY);
    return player.stop();
  }
  function revoke() {
    cancelWrites();
    listing.current?.abort(); listing.current = null;
    session.resetCatalogue();
    art.clear(); catalogue.clear(); clearDetail();
    visiblePage.current = 0; setPage(0); setSearch('');
    void cancelPlayback();
  }
  function deny(id: string, message: string) {
    writes.current.get(id)?.abort(); writes.current.delete(id);
    session.denyItem(id); art.remove(id); catalogue.deny(id);
    if (playing.current === id) void cancelPlayback();
    if (detailIntent.current === id) { clearDetail(); focus.current = 'search'; }
    setNotice(message); changed();
  }

  async function load(index: number, preserveDetail = false) {
    const offset = catalogue.offset(index);
    if (life.signal.aborted || offset === undefined) return;
    listing.current?.abort();
    const job = new AbortController();
    listing.current = job;
    setLoading(true); setError(null);
    if (!preserveDetail && hashed) clearDetail();
    try {
      const result = await session.page(offset, catalogue.limit, job.signal);
      if (job.signal.aborted || life.signal.aborted) return;
      if (!catalogue.accept(index, result)) {
        // Jellyfin does not promise a transactional paged snapshot.
        revoke(); setNotice('The library changed. Showing a fresh directory.');
        void load(0); return;
      }
      visiblePage.current = index; setPage(index);
    } catch (cause) {
      if (job.signal.aborted || life.signal.aborted) return;
      if (cause instanceof MediaError && cause.code === 'invalid') { leave(account, true); return; }
      revoke(); setNotice(null);
      setError({ kind: cause instanceof MediaError && cause.code === 'denied' ? 'denied'
        : cause instanceof MediaError && cause.code === 'network' ? 'network' : 'malformed' });
      setLoading(false);
    } finally {
      if (listing.current === job) { listing.current = null; setLoading(false); }
    }
  }
  function refresh() {
    revoke(); setNotice(null); void load(0);
  }

  useEffect(() => {
    void load(0);
    const unsubscribe = player.subscribe(() => {
      if (life.signal.aborted) return;
      const snapshot = player.snapshot();
      if (snapshot.errorCode === 'invalid') { leave(account, true); return; }
      if (snapshot.errorCode === 'denied' && playing.current !== null) {
        deny(playing.current, 'Playback was denied for this item.'); return;
      }
      setPlayback(b => ({ ...b, snapshot }));
    });
    function abortJobs() { listing.current?.abort(); cancelWrites(); art.clear(); unsubscribe(); }
    life.signal.addEventListener('abort', abortJobs, { once: true });
    // Let the player queue its native ended report before we wait for the final position.
    const ended = () => { const ticket = command.current; queueMicrotask(() => {
      if (!life.signal.aborted && command.current === ticket) void stop();
    }); };
    player.video.addEventListener('ended', ended);
    return () => {
      abortJobs(); life.signal.removeEventListener('abort', abortJobs);
      player.video.removeEventListener('ended', ended);
    };
  }, [account]);

  useEffect(() => {
    if (!hashed) return;
    function navigate() {
      const id = detailIntent.current;
      if (location.hash === DETAILS && catalogue.get(id)) {
        if (!document.getElementById('film-heading')) focus.current = 'film-heading';
        setSelected(id);
      } else {
        setSelected(null); focus.current = id ? `row-${id}` : 'search';
        if (location.hash !== MOVIES) { detailIntent.current = null; replaceWithDirectory(); }
      }
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, [hashed, catalogue]);

  function select(id: string | null) {
    if (id !== null && !catalogue.get(id)) return;
    if (id === null) {
      if (hashed && location.hash === DETAILS) history.back();
      else { setSelected(null); focus.current = detailIntent.current ? `row-${detailIntent.current}` : 'search'; }
    } else {
      detailIntent.current = id; focus.current = 'film-heading';
      setSelected(id);
      if (hashed && location.hash !== DETAILS) location.hash = DETAILS;
    }
  }

  async function play(movie: Movie, choice: Choice, focusPlayer = true) {
    if (life.signal.aborted || !catalogue.get(movie.id)) return;
    const ticket = ++command.current;
    playing.current = movie.id;
    if (focusPlayer) focus.current = 'now-heading';
    setPlayback({ ...EMPTY, ...choice, itemId: movie.id, busy: true });
    try { await player.play(movie.id, choice); }
    catch (cause) {
      if (life.signal.aborted || ticket !== command.current) return;
      if (cause instanceof MediaError && cause.code === 'invalid') { leave(account, true); return; }
      if (cause instanceof MediaError && cause.code === 'denied') { deny(movie.id, 'Playback was denied for this item.'); return; }
      setPlayback(b => ({ ...b, error: player.snapshot().error ?? 'Playback could not start.' }));
    } finally {
      if (!life.signal.aborted && ticket === command.current) setPlayback(b => ({ ...b, busy: false }));
    }
  }
  async function stop() {
    const id = playing.current;
    focus.current = detailIntent.current && (!hashed || location.hash === DETAILS) ? 'film-heading' : 'search';
    const finished = cancelPlayback();
    const ticket = command.current;
    await finished;
    if (life.signal.aborted || ticket !== command.current || id === null) return;
    const final = player.snapshot();
    if (final.errorCode === 'invalid') { leave(account, true); return; }
    if (final.errorCode === 'denied') { deny(id, 'Playback was denied for this item.'); return; }
    if (final.reportError) setNotice(final.reportError);
    // Re-read user data from Jellyfin. Never manufacture a resume position locally.
    if (!listing.current && catalogue.pageOf(id) === visiblePage.current) void load(visiblePage.current, true);
  }
  function tracks(kind: 'audio' | 'subtitle', value: string) {
    const movie = catalogue.get(playing.current);
    if (!movie || movie.id !== selectedId) return;
    const index = value === '' ? undefined : Number(value);
    void play(movie, { startTicks: player.snapshot().ticks ?? playback.startTicks,
      audioIndex: kind === 'audio' ? index : playback.audioIndex,
      subtitleIndex: kind === 'subtitle' ? index : playback.subtitleIndex }, false);
  }
  async function watched(movie: Movie) {
    if (life.signal.aborted || !catalogue.get(movie.id) || writes.current.has(movie.id)) return;
    const job = new AbortController(); writes.current.set(movie.id, job); changed();
    const target = !movie.watched;
    try {
      await session.setWatched(movie.id, target, job.signal);
      if (job.signal.aborted || !catalogue.get(movie.id)) return;
      catalogue.watched(movie.id, target); changed();
    } catch (cause) {
      if (job.signal.aborted) return;
      if (cause instanceof MediaError && cause.code === 'invalid') leave(account, true);
      else if (cause instanceof MediaError && cause.code === 'denied') deny(movie.id, 'Removed a movie because access was denied.');
      else setNotice('Could not update watched status. Check the connection and retry.');
    } finally {
      if (writes.current.get(movie.id) === job) { writes.current.delete(movie.id); changed(); }
    }
  }
  async function dashboard() {
    if (!officialHref || !admin || life.signal.aborted) return;
    const tab = window.open('about:blank', '_blank');
    if (!tab) { setNotice('Allow popups to open the official dashboard.'); return; }
    tab.opener = null;
    let opened = false;
    try {
      const allowed = await session.verifyAdministrator(life.signal);
      if (life.signal.aborted) return;
      if (!allowed) { setAdmin(false); setNotice('This account no longer has administrator access.'); return; }
      if (!tab.closed) { tab.location.replace(new URL(officialHref, location.href).href); opened = true; }
    } catch (cause) {
      if (life.signal.aborted) return;
      if (cause instanceof MediaError && cause.code === 'invalid') leave(account, true);
      else { if (cause instanceof MediaError && cause.code === 'denied') setAdmin(false); setNotice('Administrator access could not be verified.'); }
    } finally { if (!opened && !tab.closed) tab.close(); }
  }

  const selected = catalogue.get(selectedId) ?? null;
  const rows = catalogue.rows(page);
  const needle = search.trim().toLocaleLowerCase();
  const matches = needle ? [...(production ? rows : catalogue.visited())].filter(m =>
    `${m.title} ${m.genres.join(' ')}`.toLocaleLowerCase().includes(needle)).slice(0, production ? catalogue.limit : 50) : null;
  useLayoutEffect(() => {
    const visible = production && (selected || loading) ? [] : matches ?? rows;
    if (!life.signal.aborted) art.show(selected ? [selected, ...visible] : visible);
    if (focus.current && production) {
      const target = document.getElementById(focus.current) ?? document.getElementById('search');
      if (target) { target.focus(); focus.current = null; }
    }
  });
  const slice = catalogue.range(page);
  const active = catalogue.get(playback.itemId);
  return <BrowseScreen player={player} accountName={session.name} production={production} officialHref={admin ? officialHref : undefined}
    onOfficialDashboard={() => void dashboard()} directoryOnly={hashed && !production} pageMovies={rows}
    total={catalogue.total} page={page} pageCount={Math.ceil(catalogue.total / catalogue.limit)}
    hasNext={catalogue.offset(page + 1) !== undefined} range={slice && [slice.start, slice.start + slice.consumed]}
    loading={loading} error={error} notice={notice} search={search} searchResults={matches} selected={selected}
    posterFor={id => { const m = catalogue.get(id); return m ? art.view(m) : { status: 'missing' }; }}
    playback={playback} playingTitle={active?.title} watchedBusy={!!selected && writes.current.has(selected.id)} onSearch={setSearch} onSelect={select} onPrev={() => void load(page - 1)}
    onNext={() => void load(page + 1)} onRetryPage={refresh} onLogout={() => leave(account, false)}
    onPlay={(m, startTicks) => void play(m, { startTicks })} onStop={() => void stop()}
    onToggleWatched={m => void watched(m)} onTrackChange={tracks}
    onRetryPlayback={() => { if (active) void play(active, { startTicks: playback.startTicks, audioIndex: playback.audioIndex, subtitleIndex: playback.subtitleIndex }); }} />;
}
