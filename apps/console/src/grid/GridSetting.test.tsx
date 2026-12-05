// The Township grid's setting in Map settings (F-468): its line for each state, Try again after a
// failure and the note on a cut answer. Made-up states only.

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { GridSetting, gridStatus } from './GridSetting';
import type { GridState } from './useGrid';

const ready = (truncated: boolean): GridState => ({
  phase: 'ready',
  level: 'section',
  truncated,
  edges: 4,
});

describe('the Township grid’s setting (F-468)', () => {
  it('says what it shows in each state, as its layer row did', () => {
    expect(gridStatus(false, ready(false), true)).toBe('Hidden');
    expect(gridStatus(true, ready(false), true)).toBe('Alberta Township System (made up)');
    expect(gridStatus(true, ready(false), false)).toBe('Alberta Township System');
    expect(gridStatus(true, { phase: 'failed' }, true)).toBe('Could not be loaded');
    expect(gridStatus(true, { phase: 'no-map' }, true)).toBe('Waiting for the map');
    expect(gridStatus(true, { phase: 'zoom-in' }, true)).toBe('Zoom in to see it');
    expect(gridStatus(true, { phase: 'too-wide' }, true)).toBe('Zoom in to see it');
    expect(gridStatus(true, { phase: 'no-view' }, true)).toBe('None in this view');
    expect(gridStatus(true, { phase: 'loading', level: 'township' }, true)).toBe('Loading');
  });

  it('after a failure offers Try again; switched off, it does not', async () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <GridSetting
        state={{ phase: 'failed' }}
        madeUp
        on
        onToggle={() => undefined}
        onRetry={onRetry}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(
      <GridSetting
        state={{ phase: 'failed' }}
        madeUp
        on={false}
        onToggle={() => undefined}
        onRetry={onRetry}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('says when not every line in view is shown', () => {
    const { rerender } = render(
      <GridSetting
        state={ready(true)}
        madeUp
        on
        onToggle={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByText('Not every line in view is shown.')).toBeVisible();
    rerender(
      <GridSetting
        state={ready(false)}
        madeUp
        on
        onToggle={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.queryByText('Not every line in view is shown.')).toBeNull();
  });

  it('its switch is named Township grid and says whether it is on', async () => {
    const onToggle = vi.fn();
    render(
      <GridSetting state={ready(false)} madeUp on onToggle={onToggle} onRetry={() => undefined} />,
    );
    const sw = screen.getByRole('switch', { name: 'Township grid' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(sw);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
