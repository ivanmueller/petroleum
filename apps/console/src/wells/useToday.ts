// The workspace's date (F-499-1-D1-01): the browser's local calendar day, read once and moved on at
// the next local midnight, so the spud date's presets are resolved with one date for the map, the
// legend, the table and the search, and a new day redraws them all together.

import { useEffect, useState } from 'react';

import { localToday } from './filters';

/** Milliseconds from `now` to just after the next local midnight. */
export function untilTomorrow(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  return Math.max(1000, next.getTime() - now.getTime());
}

export function useToday(): string {
  const [today, setToday] = useState(() => localToday());
  useEffect(() => {
    const timer = setTimeout(() => {
      setToday(localToday());
    }, untilTomorrow(new Date()));
    return () => {
      clearTimeout(timer);
    };
  }, [today]);
  return today;
}
