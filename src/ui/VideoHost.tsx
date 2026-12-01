import { useEffect, useRef } from 'react';
import type { Player } from '../media/contracts';

// The media element is owned by the player and attached imperatively to a host that is
// always mounted. It is never conditionally rendered by React, so view changes do not
// remount (and thus never kill) playback.
export function VideoHost(props: { player: Player | null; active: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    while (host.firstChild) host.removeChild(host.firstChild);
    if (props.player) {
      const el = props.player.video;
      el.controls = true;
      el.setAttribute('aria-label', 'Movie playback');
      host.appendChild(el);
    }
  }, [props.player]);

  return (
    <div
      ref={hostRef}
      className={`video-host${props.active ? ' video-host--active' : ''}`}
      data-testid="video-host"
      aria-hidden={props.active ? undefined : true}
    />
  );
}
