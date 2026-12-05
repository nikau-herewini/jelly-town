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
  const check = (signal: AbortSignal) => { life.signal.throwIfAborted(); signal.throwIfAborted(); };
  const session: Session = {
    name: 'Local practice',
    isAdministrator: false,
    async verifyAdministrator(signal) { check(signal); return false; },
    async page(start, limit, signal) {
      check(signal);
      return { items: rows.slice(start, start + limit), total: rows.length };
    },
    async poster(_id, signal) { check(signal); throw new MediaError('denied'); },
    async setWatched() { life.signal.throwIfAborted(); },
    async negotiate(id, _choice, signal) {
      check(signal);
      if (!rows.some(row => row.id === id)) throw new MediaError('denied');
      return {
        itemId: id, sourceId: 'leader', playSessionId: `practice-${++sequence}`, method: 'DirectPlay',
        url, tracks: [], timelineOriginTicks: 0,
        mediaRequest(source, init) {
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
  return { life, session, serverId: 'local-review', player: createPlayer(session) };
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
