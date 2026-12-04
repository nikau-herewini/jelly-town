import { PROFILE, type Parcel, type Rect, type StreetPlan } from './types.ts';

// Half-open cm rectangles. In particular, an upper edge of 0 belongs to cell -1,
// while a lower edge of 0 belongs to cell 0.
function cells([x0, z0, x1, z1]: Rect, size: number): Rect {
  return [Math.floor(x0 / size), Math.floor(z0 / size), Math.ceil(x1 / size) - 1, Math.ceil(z1 / size) - 1];
}

export function indexParcel(regions: StreetPlan['regions'], parcel: Parcel): void {
  const [rx0, rz0, rx1, rz1] = cells(parcel.bounds, PROFILE.regionSize);
  for (let rx = rx0; rx <= rx1; rx++) {
    for (let rz = rz0; rz <= rz1; rz++) {
      (regions[`${rx},${rz}`] ??= []).push(parcel.id);
    }
  }
}

// Parcel IDs are ordered by block and slot in the canonical array. Resolve
// candidates without allocating another catalogue index or scanning all plots.
function byId(parcels: readonly Parcel[], id: string): Parcel | undefined {
  let lo = 0;
  let hi = parcels.length;
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (parcels[mid].id < id) lo = mid + 1;
    else hi = mid;
  }
  return parcels[lo]?.id === id ? parcels[lo] : undefined;
}

export function parcelQuery(plan: StreetPlan, rect: Rect): Parcel[] {
  const [x0, z0, x1, z1] = rect;
  if (!rect.every(Number.isFinite)) throw new RangeError('Finite parcel query coordinates required');
  if (x0 >= x1 || z0 >= z1) return [];
  const [rx0, rz0, rx1, rz1] = cells(rect, plan.regionSize);
  const ids = new Set<string>();
  const add = (idsInCell: readonly string[] = []) => {
    for (const id of idsInCell) ids.add(id);
  };
  // A very large camera/map query can span mostly empty cells. In that case
  // visit occupied cells only. Also avoids incrementing unsafe cell indices.
  if (![rx0, rz0, rx1, rz1].every(Number.isSafeInteger) || (rx1 - rx0 + 1) * (rz1 - rz0 + 1) > 4096) {
    for (const [cell, idsInCell] of Object.entries(plan.regions)) {
      const [rx, rz] = cell.split(',').map(Number);
      if (rx0 <= rx && rx <= rx1 && rz0 <= rz && rz <= rz1) add(idsInCell);
    }
  } else {
    for (let rx = rx0; rx <= rx1; rx++) {
      for (let rz = rz0; rz <= rz1; rz++) add(plan.regions[`${rx},${rz}`]);
    }
  }
  const result: Parcel[] = [];
  for (const id of [...ids].sort()) {
    const parcel = byId(plan.parcels, id);
    if (!parcel) continue;
    const [px0, pz0, px1, pz1] = parcel.bounds;
    if (px0 < x1 && px1 > x0 && pz0 < z1 && pz1 > z0) result.push(parcel);
  }
  return result;
}
