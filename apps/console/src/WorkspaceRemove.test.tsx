// Removing a layer, and a group with its layers (F-496), in the workspace, with a stand-in for the
// base map that keeps what is drawn. Removing asks first (the owner, 2026-12-08); a removed layer
// keeps nothing of its settings, and comes back fresh. Made-up records only.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { MapHandle } from './map/BaseMap';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { FOUR_ROWS } from './test/rows';
import { madeUpSource } from './wells/madeUp';
import { WELLS_LEGS_SOURCE, WELLS_SOURCE } from './wells/mapLayer';
import { ONE_PANEL, Workspace } from './Workspace';

const host = { current: new FakeHost() };

vi.mock('./map/BaseMap', async (original) => {
  const real = await original<typeof import('./map/BaseMap')>();
  return {
    ...real,
    BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
      useEffect(() => {
        const noop = () => undefined;
        onReady({ zoomIn: noop, zoomOut: noop, zoomTo: noop, fit: noop, layers: host.current });
      }, [onReady]);
      return <div className="map" role="region" aria-label="Map" tabIndex={-1} />;
    },
  };
});

const me = parseMe(ME('a'));
if (!me) throw new Error('the made-up account does not parse');

const fetchSpy = vi.fn();
beforeEach(() => {
  host.current = new FakeHost();
  host.current.bounds = { west: -120, south: 49, east: -110, north: 60 };
  host.current.zoom = 5;
  fetchSpy.mockReset();
  vi.stubGlobal('fetch', fetchSpy);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    new DOMRect(0, 0, 10, 10),
  ] as unknown as DOMRectList);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const show = (token: string | null = 'pk.made-up', wellsSource = madeUpSource()) => {
  render(
    <Workspace
      startColumn={FOUR_ROWS}
      me={me}
      onSignOut={() => undefined}
      mapboxToken={token}
      wellsSource={wellsSource}
    />,
  );
};
const column = () => screen.getByRole('complementary', { name: 'Layers' });
const plus = () => within(column()).getByRole('button', { name: 'Add a layer or a group' });
const said = () => column().querySelector('.layer-list [aria-live]')?.textContent;
const rows = () =>
  within(column())
    .queryAllByRole('button', { name: /^Show (?!the )/ })
    .map((b) => b.getAttribute('aria-label')?.replace(/^Show /, ''));

/** "Remove" in the layer's menu, then the answer to its question. */
async function remove(name: string, answer: 'yes' | 'cancel' = 'yes') {
  await userEvent.click(screen.getByRole('button', { name: `More for ${name}` }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
  const yes = screen.getByRole('menuitem', { name: `Yes, remove ${name}` });
  expect(yes).toHaveFocus();
  await userEvent.click(answer === 'yes' ? yes : screen.getByRole('menuitem', { name: 'Cancel' }));
}

describe('removing a layer (F-496)', () => {
  it('asks first; Cancel keeps it; Yes takes it off the map and out of the column, the focus on the plus', async () => {
    // The Wells source watched itself, so a listener left behind would show (F-496-R1-03).
    const source = madeUpSource();
    const inBox = vi.spyOn(source, 'wellsInBox');
    show('pk.made-up', source);
    await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
    await waitFor(() => {
      expect(host.current.features(WELLS_SOURCE).length).toBeGreaterThan(0);
    });
    await remove('Wells', 'cancel');
    expect(rows()).toContain('Wells');
    expect(host.current.features(WELLS_SOURCE).length).toBeGreaterThan(0);

    await remove('Wells');
    expect(rows()).not.toContain('Wells');
    expect(plus()).toHaveFocus();
    expect(said()).toBe('Wells removed');
    // Its data leaves the map, and asks for nothing more (F-496-D1-02).
    await waitFor(() => {
      expect(host.current.features(WELLS_SOURCE)).toHaveLength(0);
    });
    const asked = inBox.mock.calls.length;
    host.current.zoom = 7;
    for (const l of [...host.current.moveListeners]) l();
    expect(inBox.mock.calls).toHaveLength(asked);
    // The workspace is changed, not saved.
    expect(screen.getByRole('button', { name: /^Save/ })).toBeEnabled();
  });

  it('added back, the layer starts fresh: none of its old settings come back (the owner, 2026-12-08)', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Show the laterals' }));
    await waitFor(() => {
      expect(host.current.features(WELLS_LEGS_SOURCE).length).toBeGreaterThan(0);
    });
    await remove('Wells');
    // Its editor went with it.
    expect(screen.queryByRole('heading', { name: 'Wells' })).toBeNull();
    expect(host.current.features(WELLS_LEGS_SOURCE)).toHaveLength(0);

    await userEvent.click(plus());
    await userEvent.click(screen.getByRole('menuitem', { name: 'Add a layer' }));
    const panel = screen.getByRole('region', { name: 'Add a layer' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Add Wells to your layers' }));
    // On, and drawn as dots again, not legs.
    await waitFor(() => {
      expect(host.current.features(WELLS_SOURCE).length).toBeGreaterThan(0);
    });
    expect(host.current.features(WELLS_LEGS_SOURCE)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Show Wells' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('a well picked from a removed Wells layer closes with it, the focus on the plus (F-496-D1-01)', async () => {
    show(null);
    await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
    await userEvent.click(
      within(screen.getByRole('toolbar', { name: 'Map tools' })).getByRole('button', {
        name: 'Table',
      }),
    );
    const first = within(screen.getByRole('table')).getAllByRole('button')[0];
    if (!first) throw new Error('no row');
    await userEvent.click(first);
    expect(screen.getByRole('button', { name: 'Close the well' })).toBeVisible();
    await remove('Wells');
    expect(screen.queryByRole('button', { name: 'Close the well' })).toBeNull();
    expect(plus()).toHaveFocus();
  });

  it('at the shared width, removing Formations while its editor holds the well’s place gives the place back, the focus on the plus (F-496-D1-01)', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === ONE_PANEL,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    show(null);
    await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
    await userEvent.click(
      within(screen.getByRole('toolbar', { name: 'Map tools' })).getByRole('button', {
        name: 'Table',
      }),
    );
    const first = within(screen.getByRole('table')).getAllByRole('button')[0];
    if (!first) throw new Error('no row');
    await userEvent.click(first);
    await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    expect(document.querySelector('.well-panel')).toHaveAttribute('hidden');
    await remove('Formations');
    expect(screen.queryByRole('region', { name: 'Formations' })).toBeNull();
    // The well stays picked, its panel back, and the focus stays on the plus.
    expect(document.querySelector('.well-panel')).not.toHaveAttribute('hidden');
    expect(plus()).toHaveFocus();
  });

  it('removed, added back and removed again, it is announced again (F-496-R1-02)', async () => {
    show();
    await remove('Pipelines');
    expect(said()).toBe('Pipelines removed');
    await userEvent.click(plus());
    await userEvent.click(screen.getByRole('menuitem', { name: 'Add a layer' }));
    const panel = screen.getByRole('region', { name: 'Add a layer' });
    await userEvent.click(
      within(panel).getByRole('button', { name: 'Add Pipelines to your layers' }),
    );
    await userEvent.click(within(panel).getByRole('button', { name: /^Close/ }));
    await remove('Pipelines');
    expect(said()).toBe('Pipelines removed\u00a0');
  });

  it('removing the last layer leaves the column’s empty note', async () => {
    show();
    for (const name of ['Wells', 'Pipelines', 'Land sales', 'Formations']) await remove(name);
    expect(rows()).toEqual([]);
    expect(within(column()).getByText(/No layers yet/)).toBeVisible();
  });
});

describe('removing a group with its layers (F-496)', () => {
  it('asks first, then takes the group and its layers away', async () => {
    show();
    await userEvent.click(plus());
    await userEvent.click(screen.getByRole('menuitem', { name: 'Add a group' }));
    await userEvent.keyboard('{Enter}');
    // Land sales, then Pipelines, moved into the group by their handles' arrow keys.
    within(column()).getByRole('button', { name: 'Move Land sales' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    within(column()).getByRole('button', { name: 'Move Pipelines' }).focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(within(column()).getByText('2 layers')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'More for the group Group 1' }));
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Remove the group and its layers' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Cancel' }));
    expect(rows()).toEqual(['Wells', 'Formations', 'Land sales', 'Pipelines']);

    await userEvent.click(screen.getByRole('button', { name: 'More for the group Group 1' }));
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Remove the group and its layers' }),
    );
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Yes, remove it and its 2 layers' }),
    );
    expect(within(column()).queryByRole('button', { name: /^Group 1/ })).toBeNull();
    expect(rows()).toEqual(['Wells', 'Formations']);
    expect(said()).toBe('Group 1 removed with its 2 layers');
    expect(plus()).toHaveFocus();
  });

  it('removes an empty group as before', async () => {
    show();
    await userEvent.click(plus());
    await userEvent.click(screen.getByRole('menuitem', { name: 'Add a group' }));
    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'More for the group Group 1' }));
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Remove the group and its layers' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Yes, remove the group' }));
    expect(within(column()).queryByRole('button', { name: /^Group 1/ })).toBeNull();
    expect(said()).toBe('Group 1 removed');
    expect(plus()).toHaveFocus();
  });
});
