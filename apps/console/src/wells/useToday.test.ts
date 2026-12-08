import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { untilTomorrow, useToday } from './useToday';

describe('the workspace’s date (F-499-1-D1-01)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits until just after the next local midnight', () => {
    expect(untilTomorrow(new Date(2026, 2, 1, 23, 59, 0))).toBe(61_000);
    expect(untilTomorrow(new Date(2026, 2, 1, 23, 59, 59, 999))).toBe(1001);
  });

  it('moves on to the new day at midnight, and again the next', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 28, 23, 59, 30));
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
});
