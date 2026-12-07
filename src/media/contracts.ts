// P01 domain boundary. The adapter owns credentials and SDK objects.
export const TICKS_PER_SECOND = 10_000_000;
export type Movie = {
  id: string; title: string; year?: number; genres: string[]; overview?: string;
  runtimeTicks: number; resumeTicks: number; watched: boolean;
  primaryTag?: string; primaryHash?: string;
};
export type Track = { index: number; kind: 'audio' | 'subtitle'; label: string };
export type Choice = { startTicks: number; audioIndex?: number; subtitleIndex?: number };
// Transient transport details go only to the player, never to UI snapshots/logs.
export type Plan = {
  itemId: string; sourceId: string; playSessionId: string; method: 'DirectPlay' | 'Transcode';
  url: string; tracks: Track[]; timelineOriginTicks: number;
  // Make a credentialed same-installation request; reject unsafe destinations/redirects.
  mediaRequest: (url: string, init: RequestInit) => Request;
  subtitleUrl?: string;
};
export type ReportKind = 'start' | 'progress' | 'stop';
export interface MediaOps {
  negotiate(id: string, choice: Choice, signal: AbortSignal): Promise<Plan>;
  report(plan: Plan, kind: ReportKind, ticks: number, paused: boolean): Promise<void>;
  release(plan: Plan): Promise<void>;
}
export interface Session extends MediaOps {
  readonly name: string;
  readonly serverId: string;
  readonly isAdministrator: boolean;
  verifyAdministrator(signal: AbortSignal): Promise<boolean>;
  // Advance the offset by consumed server rows, including duplicates and unusable rows.
  page(start: number, limit: number, signal: AbortSignal): Promise<{ items: Movie[]; total: number; consumed: number }>;
  // Revoke the current projection and start a new listing.
  resetCatalogue(): void;
  // Revoke an item and exclude it from pages until the next reset.
  denyItem(id: string): void;
  poster(id: string, signal: AbortSignal): Promise<Blob>;
  setWatched(id: string, watched: boolean, signal?: AbortSignal): Promise<void>;
  // Drop only this session's opt-in record before awaiting any final playback reports.
  forgetLogin(): void;
  // Fence future calls and clear local credentials immediately; return false if remote logout failed.
  logout(): Promise<boolean>;
  // Confirmed invalid login, not a network outage.
  invalidate(): void;
}
export interface Connection {
  restore(signal?: AbortSignal): Promise<Session | null>;
  login(username: string, password: string, remember: boolean, signal?: AbortSignal): Promise<Session>;
}
export class MediaError extends Error {
  constructor(public readonly code: 'invalid' | 'denied' | 'network' | 'unsupported' | 'unsafe' | 'malformed') { super(code); }
}
export interface Player {
  readonly video: HTMLVideoElement;
  play(id: string, choice: Choice): Promise<void>;
  stop(): Promise<void>;
  snapshot(): Readonly<{
    itemId?: string;
    method?: Plan['method'];
    tracks: Track[];
    error?: string;
    errorCode?: MediaError['code'];
    // Sanitized non-fatal reporting failure; playback may continue.
    reportError?: string;
    // Absolute position on the full VOD timebase, for re-negotiating without losing place.
    ticks?: number;
  }>;
  subscribe(fn: () => void): () => void;
}
