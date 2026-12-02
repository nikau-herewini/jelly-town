import type { PosterView } from './types';

export function Poster(props: { title: string; view: PosterView }) {
  const { title, view } = props;
  if (view.status === 'ready' && view.url) {
    return (
      <img className="poster" src={view.url} alt={`Poster for ${title}`} data-testid="poster" />
    );
  }
  if (view.status === 'loading') {
    return (
      <div
        className="poster poster--placeholder"
        role="img"
        aria-label={`Loading poster for ${title}`}
        data-testid="poster-loading"
      >
        Loading poster…
      </div>
    );
  }
  if (view.status === 'error') {
    return (
      <div
        className="poster poster--placeholder poster--error"
        role="img"
        aria-label={`Poster unavailable for ${title}`}
        data-testid="poster-error"
      >
        Poster unavailable
      </div>
    );
  }
  return (
    <div
      className="poster poster--placeholder"
      role="img"
      aria-label={`No poster available for ${title}`}
      data-testid="poster-placeholder"
    >
      No poster
    </div>
  );
}
