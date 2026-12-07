import type { Track } from '../media/contracts';

// UI-facing snapshots only. No SDK objects, tokens, or media URLs cross this boundary.
export type ErrorKind = 'invalid' | 'denied' | 'network' | 'unsupported' | 'unsafe' | 'malformed';

export type PlayerSnapshot = {
  itemId?: string;
  method?: 'DirectPlay' | 'Transcode';
  tracks: Track[];
  error?: string;
  errorCode?: ErrorKind;
  reportError?: string;
  ticks?: number;
};

export type PosterStatus = 'loading' | 'ready' | 'missing' | 'error';

export type PosterView = { status: PosterStatus; url?: string };

export type PlaybackIntent = {
  itemId: string | null;
  busy: boolean;
  error: string | null;
  startTicks: number;
  audioIndex?: number;
  subtitleIndex?: number;
  snapshot: PlayerSnapshot;
};

export type LoginMessage = { kind: ErrorKind | 'expired'; text: string } | null;

export type BrowseError = { kind: 'network' | 'denied' | 'malformed' } | null;
