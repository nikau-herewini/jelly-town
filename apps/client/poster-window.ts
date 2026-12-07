import { MediaError, type Movie, type Session } from '../../src/media/contracts';
import type { PosterView } from '../../src/ui/types';

type Entry = { id: string; tag: string; view: PosterView; job?: AbortController };
const MAX_ACTIVE = 4;

// Only displayed movies have handles. Superseded fetches count against the limit
// until they settle, even if the transport ignores cancellation.
export class PosterWindow {
  private entries = new Map<string, Entry>();
  private running = 0;
  constructor(private session: Session, private changed: () => void,
    private failure: (id: string, code: 'invalid' | 'denied') => void) {}

  view(m: Movie): PosterView {
    const e = this.entries.get(m.id);
    return e && e.tag === m.primaryTag ? e.view : { status: m.primaryTag ? 'loading' : 'missing' };
  }
  show(movies: readonly Movie[]) {
    const keep = new Map(movies.filter(m => m.primaryTag).map(m => [m.id, m.primaryTag!]));
    for (const [id, entry] of this.entries) if (keep.get(id) !== entry.tag) this.remove(id);
    for (const [id, tag] of keep) if (!this.entries.has(id)) this.entries.set(id, { id, tag, view: { status: 'loading' } });
    this.pump();
  }
  remove(id: string) {
    const e = this.entries.get(id);
    if (!e) return;
    this.entries.delete(id);
    e.job?.abort();
    if (e.view.url) URL.revokeObjectURL(e.view.url);
  }
  clear() { for (const id of this.entries.keys()) this.remove(id); }

  private pump() {
    for (const e of this.entries.values()) {
      if (this.running >= MAX_ACTIVE) break;
      if (e.view.status !== 'loading' || e.job) continue;
      e.job = new AbortController();
      this.running++;
      void this.load(e, e.job.signal);
    }
  }
  private async load(e: Entry, signal: AbortSignal) {
    try {
      const blob = await this.session.poster(e.id, signal);
      if (this.entries.get(e.id) !== e) return;
      e.view = { status: 'ready', url: URL.createObjectURL(blob) };
    } catch (error) {
      if (this.entries.get(e.id) !== e) return;
      if (error instanceof MediaError && (error.code === 'invalid' || error.code === 'denied')) {
        this.failure(e.id, error.code);
        return;
      }
      e.view = { status: error instanceof MediaError && error.code === 'unsupported' ? 'missing' : 'error' };
    } finally {
      this.running--;
      if (this.entries.get(e.id) === e) this.changed();
      this.pump();
    }
  }
}
