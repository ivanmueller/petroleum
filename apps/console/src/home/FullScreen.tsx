import { useEffect, useState, type RefObject } from 'react';

import { Icon } from '../frame/icons';
import { HOME_PATHS } from './icons';

/**
 * Two arrows that give a piece of the page the whole screen, and take it back (F-543). Escape leaves
 * too. Not shown where the browser cannot do it (an iPhone's).
 */
export function FullScreen({ of }: { of: RefObject<HTMLElement | null> }) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const changed = () => {
      setFull(document.fullscreenElement !== null && document.fullscreenElement === of.current);
    };
    // Another page opened: it must not stand behind this one.
    const leave = () => {
      if (document.fullscreenElement) void document.exitFullscreen();
    };
    document.addEventListener('fullscreenchange', changed);
    window.addEventListener('hashchange', leave);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      window.removeEventListener('hashchange', leave);
    };
  }, [of]);
  if (!document.fullscreenEnabled) return null;
  const name = full ? 'Leave full screen' : 'Full screen';
  return (
    <button
      type="button"
      className="home-full"
      aria-label={name}
      title={name}
      onClick={() => {
        // A refusal leaves the page as it was.
        void (full ? document.exitFullscreen() : of.current?.requestFullscreen())?.catch(
          () => undefined,
        );
      }}
    >
      <Icon d={full ? HOME_PATHS.shrink : HOME_PATHS.enlarge} />
    </button>
  );
}
