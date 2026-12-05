import type { Building } from '../generation/buildings/types.ts';
import type { Parcel, Surface } from '../generation/streets/types.ts';

export type WalkPoint = readonly [x: number, y: number, z: number];
export type WalkEntry = Readonly<{ parcel: Parcel; building: Building }>;
export type WalkBox = Readonly<{ id: string; min: WalkPoint; max: WalkPoint }>;
export type WalkDoor = Readonly<{
  key: string;
  itemId: string;
  at: WalkPoint; // Bottom centre of the panel.
  center: WalkPoint;
  facing: 1 | -1; // Outward Z normal.
}>;
export type WalkScene = Readonly<{
  arrival: WalkPoint | null;
  solids: readonly WalkBox[];
  doors: readonly WalkDoor[];
  surfaces: readonly Surface[];
  lots: readonly { minX: number; minZ: number; maxX: number; maxZ: number; y: number }[];
}>;
export type WalkPose = Readonly<{ feet: WalkPoint; yaw: number; pitch: number }>;
export type WalkState = WalkPose & Readonly<{
  candidate: WalkDoor | null;
  dwellMs: number;
  preview: WalkDoor | null;
  suspended: boolean;
}>;
export type WalkInput = Readonly<{ forward?: number; strafe?: number; turn?: number }>;
