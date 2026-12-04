import { PROFILE, type Parcel, type Point, type StreetPlan } from '../../src/generation/streets/types.ts';
export const stationNames = ['arrival', 'crossing', 'connector', 'far', 'frontage'] as const;
export type StationName = (typeof stationNames)[number];
export type SurveyPose = { eye: Point; target: Point };
const hd = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const up = (p: Point, cm: number): Point => [p[0], p[1] + cm, p[2]];
export function poseFor(
  plan: StreetPlan,
  name: StationName,
  selected: Parcel | undefined,
): SurveyPose | null {
  if (!plan.arrival || !plan.parcels.length) return null;
  const map = new Map(plan.nodes.map((n) => [n.id, n.at]));
  const arrival = map.get(plan.arrival)!;
  const ordered = [...plan.parcels].sort((a, b) => a.block - b.block || a.slot - b.slot);
  const lot = name === 'far' ? ordered.at(-1)! : (selected ?? ordered[0]);
  const sidewalk = new Set(
    plan.edges.filter((e) => e.kind === 'pavement' || e.kind === 'connector').flatMap((e) => [e.a, e.b]),
  );
  const points = [...sidewalk].map((id) => map.get(id)!);
  const closest = (xs: Point[], to: Point) => xs.reduce((a, b) => (hd(a, to) <= hd(b, to) ? a : b));
  if (name === 'far' || name === 'frontage') {
    // Photograph the facade obliquely from the opposing pavement, not from inside another lot.
    const ideal: Point = [lot.door[0] - lot.facing * 1050, lot.door[1], lot.door[2] + lot.facing * 1900];
    const facing = points.filter((p) => (p[2] - lot.door[2]) * lot.facing > 750);
    return {
      eye: up(closest(facing.length ? facing : points.length ? points : [arrival], ideal), PROFILE.eye),
      target: up(lot.door, 330),
    };
  }
  if (name === 'crossing') {
    const cross = plan.edges.find((e) => e.kind === 'crossing');
    if (cross) {
      const a = map.get(cross.a)!,
        b = map.get(cross.b)!;
      const houses = ordered.filter((p) => (p.origin[2] - a[2]) * (b[2] - a[2]) > 0);
      const beyond = [...(houses.length ? houses : ordered)].sort(
        (p, q) => hd(p.door, b) - hd(q.door, b),
      )[0];
      // Keep the crossing's far lip in view as well as the facade beyond it.
      return {
        eye: up(a, PROFILE.eye),
        target: [b[0] + (beyond.door[0] - b[0]) * 0.32, beyond.door[1] + 200, beyond.door[2]],
      };
    }
  }
  if (name === 'connector') {
    const link = plan.edges.find((e) => e.kind === 'connector');
    if (link) {
      let a = map.get(link.a)!,
        b = map.get(link.b)!;
      if (a[0] > b[0]) [a, b] = [b, a];
      const len = hd(a, b) || 1;
      return {
        eye: up(a, PROFILE.eye),
        target: [
          b[0] + ((b[0] - a[0]) * 650) / len,
          b[1] + PROFILE.eye + 60,
          b[2] + ((b[2] - a[2]) * 650) / len,
        ],
      };
    }
  }
  // A street overview, not a second frontage portrait. Look along the spine and slightly across it.
  // This offset is fixed for all catalogues; even a vacant opposite plot cannot redirect the camera.
  return {
    eye: up(arrival, PROFILE.eye),
    target: [arrival[0] + 3200, arrival[1] + 235, arrival[2] + 1100],
  };
}
