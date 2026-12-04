import type { Movie } from '../../src/media/contracts.ts';

// The optional street receives only a bounded, authorised projection and decoded art.
// It never sees a Session, a player, a login or a transport URL.
export type StreetMode = 'keyboard' | 'locked' | 'drag';
export interface WorldInput {
  canvas: HTMLCanvasElement;
  serverId: string;
  movies: readonly Movie[];
  poster(id: string): Promise<ImageBitmap | null>;
  signal: AbortSignal;
  onPreview(id: string | null): void;
  onOpen(id: string): void;
  onMode(mode: StreetMode, notice?: string): void;
  onLoss(): void;
}
export interface WorldHandle {
  setActive(active: boolean): void;
  capture(): void;
  dispose(): void;
}
