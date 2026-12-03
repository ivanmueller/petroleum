import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  goBackTo,
  Link,
  matchRoute,
  navigate,
  setSearchParams,
  usePath,
  useRestoredScroll,
  useSearch,
} from './router';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('matchRoute', () => {
  it('opens home at /, the map at /map, and knows Team (F-426)', () => {
    expect(matchRoute('/')).toEqual({ page: 'home' });
    expect(matchRoute('//')).toEqual({ page: 'home' });
    expect(matchRoute('/map')).toEqual({ page: 'map' });
    expect(matchRoute('/map/')).toEqual({ page: 'map' });
    expect(matchRoute('/team/')).toEqual({ page: 'team' });
  });

  it('treats anything else, the old grain pages included, as not found', () => {
    for (const path of ['/counterparties', '/quotes', '/freight', '/grains', '/follow-ups', '/x'])
      expect(matchRoute(path)).toEqual({ page: 'not-found' });
  });
});

function Where() {
  return <p>at {usePath()}</p>;
}

describe('Link', () => {
  it('changes the page without reloading', async () => {
    render(
      <>
        <Link href="/counterparties">Counterparties</Link>
        <Where />
      </>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Counterparties' }));
    expect(screen.getByText('at /counterparties')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/counterparties');
  });
});

function Query() {
  return <p>query {useSearch() || '(none)'}</p>;
}

describe('setSearchParams', () => {
  it('changes the query in place, without a new history entry', () => {
    window.history.replaceState(null, '', '/counterparties?view=table&q=a');
    const entries = window.history.length;
    render(<Query />);
    act(() => {
      setSearchParams({ view: 'map', q: null, type: 'seller' });
    });
    expect(screen.getByText('query ?view=map&type=seller')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/counterparties');
    expect(window.history.length).toBe(entries);
  });
});

// The owner's request of 2026-11-04: Back from a counterparty returns to the list as it was.
describe('going back', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('remembers where a page was scrolled and where the next one was opened from', () => {
    window.history.replaceState(null, '', '/counterparties?type=seller&q=oat');
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(1234);
    const replace = vi.spyOn(window.history, 'replaceState');
    navigate('/counterparties/00000000-0000-4000-8000-00000000c001');
    expect(replace).toHaveBeenCalledWith(
      { scrollY: 1234 },
      '',
      '/counterparties?type=seller&q=oat',
    );
    expect(window.history.state).toEqual({ from: '/counterparties?type=seller&q=oat' });
  });

  it('uses the browser’s Back when the page was opened from the one asked for', () => {
    window.history.replaceState({ from: '/counterparties?type=seller' }, '', '/counterparties/x');
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    goBackTo('/counterparties');
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('opens the page afresh when it was not opened from it', () => {
    window.history.replaceState({ from: '/follow-ups' }, '', '/counterparties/x');
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    goBackTo('/counterparties');
    expect(back).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/counterparties');
  });

  it('scrolls back once the content shows, and only when returning', () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    function Page({ ready }: { ready: boolean }) {
      useRestoredScroll(ready);
      return null;
    }
    window.history.replaceState({ scrollY: 900 }, '', '/counterparties');
    const { rerender, unmount } = render(<Page ready={false} />);
    expect(scroll).not.toHaveBeenCalled();
    rerender(<Page ready />);
    expect(scroll).toHaveBeenCalledWith(0, 900);
    unmount();
    scroll.mockClear();
    window.history.replaceState(null, '', '/counterparties');
    render(<Page ready />);
    expect(scroll).not.toHaveBeenCalled();
  });
});
