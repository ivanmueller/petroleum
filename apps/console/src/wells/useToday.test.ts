import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useToday } from './useToday';

describe('the workspace’s date (F-499-1-D1-01, R1-01)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('moves on to the new day at Alberta’s midnight, within a minute, and again the next', () => {
    vi.useFakeTimers();
    // 23:59:30 on 28 Feb in Alberta (UTC-7).
    vi.setSystemTime(new Date('2026-03-01T06:59:30Z'));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe('2026-02-28');
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe('2026-03-01');
    act(() => {
      vi.advanceTimersByTime(86_400_000);
    });
    expect(result.current).toBe('2026-03-02');
  });
});
