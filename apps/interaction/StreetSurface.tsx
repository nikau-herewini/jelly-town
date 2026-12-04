import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { Movie } from '../../src/media/contracts';
import { MediaError } from '../../src/media/contracts';
import type { Visit } from './booth';
import type { StreetMode, WorldHandle } from './world-contract';

type Props = {
  visit: Visit; movies: readonly Movie[]; active: boolean;
  canvas: RefObject<HTMLCanvasElement | null>; handle: RefObject<WorldHandle | null>;
  ready(): void; failed(): void; expired(): void;
  preview(id: string | null): void; open(id: string): void; mode(value: StreetMode, note?: string): void;
};

export function StreetSurface(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const { visit, movies, canvas, handle } = props;
  useLayoutEffect(() => {
    const surface = canvas.current!;
    const job = new AbortController();
    const signal = AbortSignal.any([job.signal, visit.life.signal]);
    let mounted: WorldHandle | undefined;
    void (async () => {
      // No generator, renderer or GPU access on the DOM-only path.
      const { mountWorld } = await import('./world');
      if (signal.aborted) return;
      mounted = await mountWorld({
        canvas: surface, serverId: visit.serverId, movies, signal,
        async poster(id) {
          signal.throwIfAborted();
          if (!movies.some(movie => movie.id === id && movie.primaryTag)) return null;
          try {
            const blob = await visit.session.poster(id, signal);
            signal.throwIfAborted();
            const bitmap = await createImageBitmap(blob);
            if (!signal.aborted) return bitmap;
            bitmap.close();
          } catch (error) {
            if (!signal.aborted && error instanceof MediaError && error.code === 'invalid') latest.current.expired();
          }
          signal.throwIfAborted();
          return null;
        },
        onLoss: () => { if (!signal.aborted) latest.current.failed(); },
        onMode: (value, note) => { if (!signal.aborted) latest.current.mode(value, note); },
        onPreview: id => { if (!signal.aborted) latest.current.preview(id); },
        onOpen: id => { if (!signal.aborted && latest.current.active) latest.current.open(id); },
      });
      if (signal.aborted) { mounted.dispose(); return; }
      handle.current = mounted;
      mounted.setActive(latest.current.active);
      latest.current.ready();
    })().catch(() => { if (!signal.aborted) latest.current.failed(); });
    return () => {
      job.abort();
      handle.current = null;
      mounted?.dispose();
    };
  }, [visit, movies, canvas, handle]);
  useLayoutEffect(() => { handle.current?.setActive(props.active); }, [props.active, handle]);
  return <canvas ref={canvas} data-testid="street" tabIndex={props.active ? 0 : -1}
    aria-label="Cinema street" aria-describedby="street-controls" />;
}
