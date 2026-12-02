import { TICKS_PER_SECOND } from '../media/contracts';

export function formatTicks(ticks: number): string {
  const totalSeconds = Math.max(0, Math.round(ticks / TICKS_PER_SECOND));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
