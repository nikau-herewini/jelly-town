import { useEffect, useState } from 'react';
import { MediaError, TICKS_PER_SECOND, type Movie } from '../../src/media/contracts';
import type { Visit } from './booth';

export function Mark() {
  return <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden="true" shapeRendering="crispEdges"><path fill="#f3cf86" d="M3 4h18v3h2v13h-3v2H4v-2H1V7h2z"/><path fill="#503a31" d="M5 7h14v3H5zm1 5h3v3H6zm9 0h3v3h-3zm-4 0h2v8h-2z"/><path fill="#ac7864" d="M2 16h7v2H2zm13 0h7v2h-7z"/></svg>;
}
export function Brand() {
  return <div className="brand"><Mark/><span>Jelly Town<small>Municipal picture houses</small></span></div>;
}
export const duration = (ticks: number) => Math.max(1, Math.round(ticks / TICKS_PER_SECOND / 60)) + ' min';
export const time = (ticks: number) => {
  const sec = Math.max(0, Math.floor(ticks / TICKS_PER_SECOND));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};
export const billing = (movie: Movie) => [movie.year, movie.genres.join(' / '), movie.runtimeTicks > 0 ? duration(movie.runtimeTicks) : ''].filter(Boolean).join(' · ');

export function Art({ movie, visit, expired }: { movie: Movie; visit: Visit; expired(): void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!movie.primaryTag) return;
    let url: string | undefined;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, visit.life.signal]);
    void visit.session.poster(movie.id, signal).then(blob => {
      if (signal.aborted) return;
      url = URL.createObjectURL(blob); setSrc(url);
    }).catch(error => { if (!signal.aborted && error instanceof MediaError && error.code === 'invalid') expired(); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [movie.id, movie.primaryTag, visit, expired]);
  return <div className="art" aria-hidden="true">{src ? <img src={src} alt="" onError={() => setSrc(null)}/> : <span className="missing"><b>JT</b><small>PICTURES</small></span>}</div>;
}
