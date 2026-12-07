import { MediaError, type Movie, type Session } from './contracts';

type Result = Awaited<ReturnType<Session['page']>>;
type Slice = { start: number; consumed: number; ids: string[] };

// A projection belongs to exactly one verified server/account. Its outer key is the
// account scope, so an item ID is the complete remaining part of the lookup key.
// Page offsets count server rows; movie identity and page ownership do not.
export class Catalogue {
  private slices: Slice[] = [];
  private movies = new Map<string, Movie>();
  private first = new Map<string, number>();
  total = 0;

  constructor(readonly limit: number) {}

  offset(page: number): number | undefined {
    if (page === 0) return 0;
    const prev = this.slices[page - 1];
    if (prev && prev.consumed > 0 && prev.start + prev.consumed < this.total) return prev.start + prev.consumed;
  }

  // False means that counts or membership changed while paging. Do not combine
  // snapshots with incompatible offsets. The caller revokes and restarts at zero.
  accept(page: number, result: Result): boolean {
    const { total, consumed, items } = result;
    const start = this.offset(page);
    if (start === undefined || !Number.isSafeInteger(total) || total < 0 ||
      !Number.isSafeInteger(consumed) || consumed < items.length || consumed > this.limit) throw new MediaError('malformed');
    if (this.slices.length && this.total !== total) return false;
    if (start + consumed > total || (consumed === 0 && start < total)) throw new MediaError('malformed');
    const ids = [...new Set(items.map(m => m.id))];
    const old = this.slices[page];
    if (old && (old.consumed !== consumed || old.ids.length !== ids.length || old.ids.some((id, i) => id !== ids[i]))) return false;
    this.total = total;
    this.slices[page] = { start, consumed, ids };
    for (const m of items) {
      this.movies.set(m.id, m);
      if (!this.first.has(m.id)) this.first.set(m.id, page);
    }
    return true;
  }

  get(id: string | null) { return id === null ? undefined : this.movies.get(id); }
  pageOf(id: string) { return this.first.get(id); }
  range(page: number) { return this.slices[page]; }
  rows(page: number): Movie[] {
    return (this.slices[page]?.ids ?? []).filter(id => this.first.get(id) === page).map(id => this.movies.get(id)!);
  }
  // The diagnostic searches visited pages; production filters the displayed page.
  visited() { return this.movies.values(); }
  watched(id: string, watched: boolean) {
    const movie = this.movies.get(id);
    if (movie) this.movies.set(id, { ...movie, watched });
  }
  deny(id: string) {
    this.movies.delete(id);
    this.first.delete(id);
    for (const slice of this.slices) slice.ids = slice.ids.filter(key => key !== id);
  }
  clear() {
    this.slices = [];
    this.movies.clear();
    this.first.clear();
    this.total = 0;
  }
}
