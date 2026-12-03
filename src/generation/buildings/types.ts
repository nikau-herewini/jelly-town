// P02 contract. Right-handed plot-local centimetres. +Z faces the pavement at Z=0.
// X/Z locate the centre of a part; Y is its bottom. All plan/part values are integers.
export const FAMILIES = ['art-deco', 'futuristic', 'gothic', 'storybook-cottage', 'industrial'] as const;
export type Family = (typeof FAMILIES)[number];
export type Vec3 = [number, number, number];
export type Plot = { width: number; depth: number; height: number };
export type Shape = 'box' | 'gable' | 'hip' | 'dome' | 'barrel' | 'cylinder' | 'cone' | 'shed' | 'pointed';
// Gable/barrel ridges run along Z. Shed rises left to right. Pointed has a pentagonal front face.
export type Role =
  | 'wall'
  | 'secondary'
  | 'roof'
  | 'trim'
  | 'accent'
  | 'glass'
  | 'wood'
  | 'metal'
  | 'door'
  | 'light'
  | 'stone'
  | 'ink';
export type Use = 'mass' | 'roof' | 'detail';
export type Mount = { face: 'ground' } | { face: 'top' | 'front' | 'left' | 'right'; host: string };
export type Part = { id: string; shape: Shape; use: Use; role: Role; at: Vec3; size: Vec3; mount: Mount };
// Panels are flush with the +Z face of a rectangular host, not drawn as solid obstacles.
export type Panel = { host: string; at: Vec3; width: number; height: number };
export type Form = { composition: string; parts: Part[]; door: Panel; poster: Panel; sign: Panel };
export type Sample = (label: string, count: number) => number;
export type FormContext = { plot: Plot; sample: Sample; period: 'early' | 'late' | 'unknown' };
export type Art = { tag: string; width: number; height: number; hash?: string; hashTag?: string };
export type BuildingInput = {
  serverId: string;
  itemId: string;
  title?: string;
  genres: string[];
  year?: number;
  art?: Art;
};
export type Palette = {
  source: 'tagged-dc' | 'family';
  swatch: string;
  dc: number | null;
  colors: Record<Role, string>;
};
export type Building = Form & {
  schema: string;
  rules: { building: string; palette: string };
  identity: [string, string];
  family: Family;
  plot: Plot;
  title: string;
  palette: Palette;
  art: { tag: string; width: number; height: number } | null;
  diagnostics: string[]; // Expected missing metadata/art is not a structural failure.
  clearance: { x: number; z0: number; z1: number; width: number; height: number };
  // Collider/outline ID lists refer to the canonical part transforms, not independent estimates.
  colliders: string[];
  silhouette: string[];
};
