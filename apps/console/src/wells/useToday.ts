// The workspace's date (F-499-1-D1-01, R1-01, R2-01): Alberta's calendar day, so the spud date's
// presets are resolved with one date for the map, the legend, the table and the search, and a new
// day in Alberta redraws them all together, whatever the browser's zone. It moves on just after
// Alberta's midnight, and is read again whenever the tab comes back into view.

import { useEffect, useState } from 'react';

import { albertaToday } from './filters';

const ALBERTA_CLOCK = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Edmonton',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** The longest wait before the day is read again: it bounds an error from a change of clocks. */
export const LONGEST_WAIT_MS = 15 * 60_000;

/**
 * Milliseconds from `now` to just after Alberta's next midnight, as a 24-hour day counts it, at most
 * `LONGEST_WAIT_MS`: on a day the clocks change the next read, nearer midnight, is exact.
 */
export function untilAlbertaMidnight(now: Date): number {
  const part = (type: string) =>
    Number(ALBERTA_CLOCK.formatToParts(now).find((p) => p.type === type)?.value ?? 0);
  const into =
    ((part('hour') * 60 + part('minute')) * 60 + part('second')) * 1000 + now.getMilliseconds();
  return Math.min(LONGEST_WAIT_MS, Math.max(1000, 86_400_000 - into + 1000));
}

export function useToday(): string {
  const [today, setToday] = useState(() => albertaToday());
  useEffect(() => {
    // The same text again changes nothing, so the filters are resolved again only on a new day.
    let timer: ReturnType<typeof setTimeout>;
    const read = () => {
      clearTimeout(timer);
      setToday(albertaToday());
      timer = setTimeout(read, untilAlbertaMidnight(new Date()));
    };
    const onShow = () => {
      if (document.visibilityState === 'visible') read();
    };
    timer = setTimeout(read, untilAlbertaMidnight(new Date()));
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', read);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', read);
    };
  }, []);
  return today;
}
