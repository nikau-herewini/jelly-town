import { createRoot } from 'react-dom/client';
import { PictureHouse } from '../interaction/Visit.tsx';
import type { Visit } from '../interaction/booth.ts';
import { createPlayer } from '../../src/playback/player.ts';
import { MediaError, TICKS_PER_SECOND, type Movie, type Session } from '../../src/media/contracts.ts';
import clip from './leader.mp4?url';
import '../interaction/ticket.css';

const rows: Movie[] = ['House Lights', 'Projection Leader'].map((title, i) => ({
  id: `practice-${i + 1}`, title, genres: ['Practice'], runtimeTicks: 10 * TICKS_PER_SECOND,
  watched: false, resumeTicks: 0, overview: 'An original film leader with quiet audio cues. Both practice films use the same local recording.',
}));

function practiceVisit(): Visit {
  const life = new AbortController();
  const url = new URL(clip, location.href).href;
  let sequence = 0;
  let revision = 0;
  const listed = new Set<string>();
  const denied = new Set<string>();
  const check = (signal?: AbortSignal) => { life.signal.throwIfAborted(); signal?.throwIfAborted(); };
  const checkItem = (id: string) => {
    check();
    if (!listed.has(id)) throw new MediaError('denied');
  };
  const session: Session = {
    name: 'Local practice',
    serverId: 'local-review',
    isAdministrator: false,
    async verifyAdministrator(signal) { check(signal); return false; },
    async page(start, limit, signal) {
      check(signal);
      const slice = rows.slice(start, start + limit);
      const items = slice.filter(row => !denied.has(row.id));
      for (const row of items) listed.add(row.id);
      return { items, total: rows.length, consumed: slice.length };
    },
    resetCatalogue() { revision += 1; listed.clear(); denied.clear(); },
    denyItem(id) { listed.delete(id); denied.add(id); },
    async poster(id, signal) { check(signal); checkItem(id); throw new MediaError('unsupported'); },
    async setWatched(id) { checkItem(id); },
    async negotiate(id, _choice, signal) {
      check(signal);
      checkItem(id);
      const planRevision = revision;
      return {
        itemId: id, sourceId: 'leader', playSessionId: `practice-${++sequence}`, method: 'DirectPlay',
        url, tracks: [], timelineOriginTicks: 0,
        mediaRequest(source, init) {
          checkItem(id);
          if (planRevision !== revision) throw new MediaError('denied');
          if (source !== url) throw new MediaError('unsafe');
          return new Request(source, { ...init, credentials: 'omit', redirect: 'error' });
        },
      };
    },
    async report() { /* Practice has no server or progress store. */ },
    async release() { /* The native player owns its media element. */ },
    forgetLogin() { /* There was no sign-in. */ },
    async logout() { life.abort(); return true; },
    invalidate() { life.abort(); },
  };
  return { life, session, serverId: session.serverId, player: createPlayer(session) };
}

export function mountPractice(element: HTMLElement, end: () => void) {
  const visit = practiceVisit();
  const root = createRoot(element);
  root.render(<PictureHouse visit={visit} leave={end}/>);
  return () => {
    visit.life.abort();
    root.unmount();
    void visit.player.stop().catch(() => {});
  };
}
