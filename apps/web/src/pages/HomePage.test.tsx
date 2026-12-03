import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MAP_STARTS } from '../lib/mapStarts';
import { HomePage } from './HomePage';

// The home page, first version (F-426): the map one click away, and where to start from.

describe('HomePage', () => {
  it('opens the map in one click', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    // On a phone the page has the button; on a wide screen the top bar has it (AppShell).
    expect(screen.getByRole('link', { name: 'Open the map' })).toHaveAttribute('href', '/map');
  });

  it('lists every starting point, each opening the map set up', () => {
    render(<HomePage />);
    const start = screen.getByRole('region', { name: 'Start from' });
    const links = within(start).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      MAP_STARTS.map((s) => `/map?start=${s.key}`),
    );
    expect(links[0]).toHaveTextContent(/^Duvernay/);
    expect(links[0]).toHaveTextContent(/every well in its area/);
  });

  it('shows nothing that is not built yet', () => {
    render(<HomePage />);
    expect(screen.queryByText(/Your maps|alerts|New in your areas/i)).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });
});
