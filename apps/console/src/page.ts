import { useSyncExternalStore } from 'react';

export type Page = 'home' | 'map';

/**
 * The console's page, from the address after `#` (F-539): `#map` is the map, anything else is Home.
 * After the `#`, so that the Worker's paths stay as they are and the browser's Back works.
 */
function read(): Page {
  return window.location.hash === '#map' ? 'map' : 'home';
}

function subscribe(changed: () => void): () => void {
  window.addEventListener('hashchange', changed);
  return () => {
    window.removeEventListener('hashchange', changed);
  };
}

export function usePage(): Page {
  return useSyncExternalStore(subscribe, read);
}
