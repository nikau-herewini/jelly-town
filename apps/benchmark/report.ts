import type { CircuitReport, RenderStats, Size } from './contracts.ts';
declare const __P04_SOURCE__: string;
export const id = <T extends HTMLElement = HTMLElement>(name: string) => document.getElementById(name) as T;
export const paint = () => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
export const ms = (n: number) => Math.round(n * 1000) / 1000;
export type Stage = 'browse' | 'boot' | 'loading-street' | 'street' | 'running' | 'ran' | 'presenting' | 'complete' | 'error';
export type Work = RenderStats['work'];
export type Presentation = {
  clip: string; startupMs: number; fullscreenEntries: number; fullscreenExits: number; readyState: number;
  initialIdleCallbacks: number; initialDraws: number; settledMs: number; callbacks: number; draws: number; uploads: number;
  advancedSeconds: number; presentedFrames: number; sameVideo: boolean; sameSource: boolean;
  worldReturned: boolean; postReturnDraws: number;
};
export type Report = {
  schema: 'p04-long-street-1'; size: Size; profile: string; sourceSha256: string; stage: Stage;
  viewport: number[]; dpr: number; browseMs: number | null; streetMs: number | null; streetFromOptInMs: number | null;
  searchMs: number | null; panelMs: number | null; maxRows: number; lastPanelId: string | null;
  queryMeasurements: { query: 'all' | 'title-or-id'; keyClass: 'id' | 'title' | 'none'; chars: number; rows: number; ms: number }[];
  planMs: number | null; rendererImportMs: number | null; firstMountMs: number | null;
  device: null | {vendor: string; renderer: string; version: string}; home: RenderStats | null;
  extent: null | {parcels: number; occupiedCells: number; farCell: string; homeId: string; midId: string; farId: string};
  heap: { phase: string; usedBytes: number | null; totalBytes: number | null }[];
  circuits: CircuitReport[]; presentation: Presentation | null; errors: string[]; foregroundInterruptions: number;
  failureCheckpoint?: unknown;
};
export function newReport(size: Size): Report {
  return { schema: 'p04-long-street-1', size, profile: 'Eco candidate / 3 x 3 cells', sourceSha256: __P04_SOURCE__,
    stage: 'boot', viewport: [innerWidth,innerHeight], dpr: devicePixelRatio, browseMs: null, streetMs: null, streetFromOptInMs: null,
    searchMs: null, panelMs: null, maxRows: 0, lastPanelId: null, queryMeasurements: [], planMs: null, rendererImportMs: null,
    firstMountMs: null, device: null, home: null, extent: null, heap: [], circuits: [], presentation: null, errors: [], foregroundInterruptions: 0 };
}
export function sampleHeap(report: Report, phase: string) {
  // Nonstandard and often coarse. Never translate it into process or GPU memory.
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory;
  report.heap.push({ phase, usedBytes: memory?.usedJSHeapSize ?? null, totalBytes: memory?.totalJSHeapSize ?? null });
}
export function stage(report: Report, value: Stage) { report.stage = value; document.documentElement.dataset.stage = value; }
declare global { interface Window { p04Report: Report } }
