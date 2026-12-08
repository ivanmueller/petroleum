import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LONGEST_WAIT_MS, untilAlbertaMidnight, useToday } from './useToday';

describe('the workspace’s date (F-499-1-D1-01, R1-01, R2-01)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits until just after Alberta’s midnight, at most a quarter of an hour', () => {
    // 23:59:30 in Alberta (UTC-7): 30 s to midnight, and a second after.
    expect(untilAlbertaMidnight(new Date('2026-03-01T06:59:30Z'))).toBe(31_000);
    expect(untilAlbertaMidnight(new Date('2026-03-01T12:00:00Z'))).toBe(LONGEST_WAIT_MS);
  });

  it('moves on to the new day just after Alberta’s midnight, and again the next', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-01T06:59:30Z'));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe('2026-02-28');
    act(() => {
      vi.advanceTimersByTime(29_000);
    });
    expect(result.current).toBe('2026-02-28');
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(result.current).toBe('2026-03-01');
    act(() => {
      vi.advanceTimersByTime(86_400_000);
    });
    expect(result.current).toBe('2026-03-02');
  });

  it('reads the day again when the tab comes back into view', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-01T06:59:30Z'));
    const { result } = renderHook(() => useToday());
    // A hidden tab's timers can be held back: the clock moves on without them.
    vi.setSystemTime(new Date('2026-03-01T08:00:00Z'));
    expect(result.current).toBe('2026-02-28');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe('2026-03-01');
  });
});
