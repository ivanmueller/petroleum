import { useState, useSyncExternalStore } from 'react';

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

const parcelIn = (hash: string) => /^#parcel\/(\d{1,18})$/.exec(hash)?.[1] ?? null;
/** A parcel's own page (F-550), a part of Home's address, so the browser's Back leaves it. */
export const parcelAddress = (id: string) => `#parcel/${id}`;

/** The parcel whose page is open, or null. While the map is in front it stays as it was. */
export function useParcelPage(): string | null {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [kept, setKept] = useState(hash);
  if (hash !== '#map' && hash !== kept) setKept(hash);
  return parcelIn(hash === '#map' ? kept : hash);
}
