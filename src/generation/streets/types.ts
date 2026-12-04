import type { BuildingInput, Plot, Vec3 } from '../buildings/types.ts';
export type Point = Vec3; // X east, bottom Y up, Z south; integer centimetres
export type Rect = [x0: number, z0: number, x1: number, z1: number]; // half-open
export type StreetRow = { input: BuildingInput; collection?: string };
export type Parcel = {
  id: string; // physical slot ID
  key: string; // JSON.stringify([serverId,itemId]); never a hash
  group: string; collection: string | null; block: number; slot: number;
  origin: Point; facing: 1 | -1; // front-edge centre, yaw 0/pi. Multiply BOTH local X and Z by facing.
  plot: Plot; bounds: Rect; owner: [number, number];
  door: Point; stop: Point; terminal: string; // threshold, exterior approach, graph node at stop
};
export type StreetNode = { id: string; at: Point };
export type StreetEdge = { a: string; b: string; kind: 'pavement' | 'connector' | 'crossing' | 'approach'; width: number };
export type Surface = { id: string; kind: 'road' | 'pavement' | 'crossing' | 'apron'; corners: [Point, Point, Point, Point] }; // convex, perimeter order, coplanar
export type StreetPlan = {
  rule: 'lantern-lane-1'; regionSize: number; arrival: string | null;
  parcels: Parcel[]; nodes: StreetNode[]; edges: StreetEdge[]; surfaces: Surface[];
  // Each intersected cell lists physical parcel IDs once. Canonical owner is independent of extent membership.
  regions: Record<string, string[]>; // `rx,rz`
};
export const PROFILE = { regionSize: 4096, radius: 30, height: 180, stopOffset: 65, maxGrade: 0.05, eye: 165, blockCapacity: 8 } as const;
