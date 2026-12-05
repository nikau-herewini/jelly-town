// Development-only boundary between the corpus, regional renderer and benchmark driver.
import type { Parcel, Point, StreetPlan, StreetRow } from '../../src/generation/streets/types.ts';
import type { WalkPoint, WalkPose, WalkScene } from '../../src/interaction/types.ts';

export const SIZES = [100, 1000, 5000, 20000] as const;
export type Size = typeof SIZES[number];
export type MovieRow = StreetRow & { overview: string; artId: string | null };
export type Catalogue = { rows: MovieRow[]; byId: Map<string, MovieRow> };
export type Stop = WalkPose & { itemId: string };
export type LocalWindow = { key: string; cells: string[]; plan: StreetPlan; rows: MovieRow[] }; // rows align with local parcels
export interface BenchIndex {
  plan: StreetPlan;
  byKey: Map<string, Parcel>;
  stops: { home: Stop; mid: Stop; far: Stop };
  farCell: string;
  windowAt(feet: WalkPoint): LocalWindow;
}
export const cellKey = (feet: WalkPoint) => `${Math.floor(feet[0] / 4096)},${Math.floor(feet[2] / 4096)}`;
export const LIMITS = { regions: 9, entries: 20, activeJobs: 2, pending: 20, bitmaps: 2, maps: 40, geometries: 32, materials: 96, proxies: 2000, textureBytes: 96 * 1024 * 1024 } as const;
export type Residency = Record<keyof typeof LIMITS, number>;
export type RenderStats = {
  resident: Residency; peak: Residency;
  gpu: { geometries: number; textures: number; programs: number; calls: number; triangles: number };
  work: { draws: number; uploads: number; mounts: number; jobsStarted: number; jobsFinished: number; bitmapsClosed: number };
  timings: { composeMs: number; decodeMs: number; mountMs: number }; // last window, decode includes fetch, units explicit in notes
  art: { titles: number; posters: number; placeholders: number; drawnTitles: number; drawnPosters: number }; // last draw, real non-placeholder posters
  keys: string[];
};
export interface BenchRenderer {
  device: { vendor: string; renderer: string; version: string };
  mount(window: LocalWindow, eye: Point): Promise<WalkScene>;
  draw(pose: WalkPose): void;
  stats(): RenderStats;
  dispose(): void;
}
export type Distribution = { n: number; medianMs: number; p95Ms: number; maxMs: number; over50: number; over100: number };
export type CircuitReport = {
  label: string; all: Distribution; walking: Distribution; raw: { phase: string; ms: number; calls: number; triangles: number }[];
  stations: { name: string; cell: string; feet: WalkPoint; stats: RenderStats }[];
  returnMatched: boolean; [key: string]: unknown;
};
export interface RouteDriver {
  home(): Promise<void>;  // mount, verify and draw the actual arrival
  run(onCircuit: (result: CircuitReport) => void): Promise<void>; // warmup then 5; labels warmup, repeat-1 ... repeat-5
  startIdle(): void; stopIdle(): void; idleCallbacks(): number; // real optional frames around presentation only
}
