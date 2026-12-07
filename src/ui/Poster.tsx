import { useState } from 'react';
import type { PosterView } from './types';

export function Poster(props: { title: string; view: PosterView }) {
  const { title, view } = props;
  const [failedUrl, setFailedUrl] = useState<string>();
  if (view.status === 'ready' && view.url && failedUrl !== view.url) {
    return (
      <img key={view.url} className="poster" src={view.url} onError={() => setFailedUrl(view.url)} alt={`Poster for ${title}`} data-testid="poster" />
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
  if (view.status === 'error' || (view.status === 'ready' && view.url === failedUrl)) {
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
