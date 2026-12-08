// The workspace's date (F-499-1-D1-01, R1-01): Alberta's calendar day, read once and checked each
// minute, so the spud date's presets are resolved with one date for the map, the legend, the table
// and the search, and a new day in Alberta redraws them all together, whatever the browser's zone.

import { useEffect, useState } from 'react';

import { albertaToday } from './filters';

/** How often the day is checked: a new day is taken up within this long. */
export const CHECK_MS = 60_000;

export function useToday(): string {
  const [today, setToday] = useState(() => albertaToday());
  useEffect(() => {
    // The same text again changes nothing, so the filters are resolved again only on a new day.
    const timer = setInterval(() => {
      setToday(albertaToday());
    }, CHECK_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return today;
}
