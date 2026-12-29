// The Formations layer in the workspace (F-475-5a), with a stand-in for the base map that keeps what
// is drawn. Made-up records only.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import { madeUpFormationsSource } from './formations/madeUp';
import { FORMATION_ZONES_SOURCE, FORMATIONS_SOURCE } from './formations/mapLayer';
import type { MapHandle } from './map/BaseMap';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { Workspace } from './Workspace';
import { FOUR_ROWS } from './test/rows';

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

const show = () => {
  render(
    <Workspace
      startColumn={FOUR_ROWS}
      me={me}
      onSignOut={() => undefined}
      mapboxToken="pk.made-up"
      formationsSource={madeUpFormationsSource()}
    />,
  );
};
const editor = () => screen.getByRole('region', { name: 'Formations' });

async function switchOn() {
  await userEvent.click(screen.getByRole('button', { name: 'Show Formations' }));
  await waitFor(() => {
    expect(host.current.features(FORMATIONS_SOURCE).length).toBeGreaterThan(0);
  });
}
async function openEditor() {
  await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
}

describe('the Formations layer in the workspace (F-475-5a)', () => {
  it('starts off, asks for nothing and draws nothing, with no request to the network', () => {
    show();
    expect(screen.getByRole('button', { name: 'Show Formations' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(host.current.features(FORMATIONS_SOURCE)).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('switched on shows the Duvernay, drawn with its zones, its row and legend saying it is made up', async () => {
    show();
    await switchOn();
    expect(host.current.features(FORMATIONS_SOURCE)).toHaveLength(1);
    expect(host.current.features(FORMATION_ZONES_SOURCE)).toHaveLength(3);
    // Its row holds its name alone; the legend says it is made up (F-503).
    const column = screen.getByRole('complementary', { name: 'Layers' });
    expect(within(column).queryByText('Outlines and zones made up')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    const group = screen.getByRole('heading', { name: 'Formations' }).parentElement;
    if (!group) throw new Error('no legend group');
    expect(within(group).getByText('Outlines and zones made up')).toBeVisible();
    expect(within(group).getByText('Duvernay')).toBeVisible();
    expect(within(group).queryByText(/full extent/)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the editor switches formations and zones; a formation without zones says so', async () => {
    show();
    await switchOn();
    await openEditor();
    expect(editor()).toBeVisible();
    // Never a licence or credit line (AGENTS.md, rule 4).
    expect(within(editor()).queryByText(/licen[cs]e|Open Government|Rokosh/i)).toBeNull();
    await userEvent.click(within(editor()).getByRole('switch', { name: 'Show Cardium' }));
    await waitFor(() => {
      expect(host.current.features(FORMATIONS_SOURCE)).toHaveLength(2);
    });
    expect(host.current.features(FORMATION_ZONES_SOURCE)).toHaveLength(6);
    await userEvent.click(within(editor()).getByRole('switch', { name: 'Show Wilrich' }));
    await userEvent.click(within(editor()).getByRole('switch', { name: 'Show Viking' }));
    await waitFor(() => {
      expect(host.current.features(FORMATIONS_SOURCE)).toHaveLength(4);
    });
    // Zones are drawn only for the formations that have them.
    expect(host.current.features(FORMATION_ZONES_SOURCE)).toHaveLength(6);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    expect(screen.getByText('No zones found')).toBeVisible();
    expect(screen.getByText('No zones available')).toBeVisible();
    // The zones' switch.
    await openEditor();
    await userEvent.click(within(editor()).getByRole('switch', { name: 'Zones' }));
    expect(host.current.features(FORMATION_ZONES_SOURCE)).toHaveLength(0);
    expect(host.current.features(FORMATIONS_SOURCE)).toHaveLength(4);
  });

  it('keeps each workspace’s own formations: a new one is off, the first still has its own', async () => {
    show();
    await switchOn();
    await userEvent.click(screen.getByRole('button', { name: 'New workspace' }));
    await waitFor(() => {
      expect(host.current.features(FORMATIONS_SOURCE)).toHaveLength(0);
    });
    expect(screen.getByRole('button', { name: 'Show Formations' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    // The first workspace's tab again: the layer is on and drawn afresh for it.
    const [firstTab] = screen.getAllByRole('tab', { name: /workspace/i });
    if (!firstTab) throw new Error('no tab');
    await userEvent.click(firstTab);
    await waitFor(() => {
      expect(host.current.features(FORMATIONS_SOURCE)).toHaveLength(1);
    });
  });

  it('marks the workspace not saved when the formations change', async () => {
    show();
    await switchOn();
    const save = () => screen.getByRole('button', { name: /^Save/ });
    await userEvent.click(save());
    expect(save()).toHaveTextContent('Saved');
    await openEditor();
    await userEvent.click(within(editor()).getByRole('switch', { name: 'Show Montney' }));
    expect(save()).toHaveTextContent('Save');
    expect(save()).not.toHaveTextContent('Saved');
  });

  it('closes the editor with Escape and gives the focus back to More for Formations', async () => {
    show();
    await switchOn();
    await openEditor();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Formations' })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'More for Formations' })).toHaveFocus();
    });
  });

  it('with the legend opened while the editor stays open, closing the editor gives the focus back to More for Formations (F-475-5a-R1-02, F-491)', async () => {
    show();
    await switchOn();
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    await userEvent.click(within(editor()).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'More for Formations' })).toHaveFocus();
    });
  });

  it('draws the legend’s and the row’s swatches in the palette of the map type (F-475-5a-R1-01)', async () => {
    show();
    await switchOn();
    const swatch = () => document.querySelector<HTMLElement>('.layer-row .formation-swatch');
    const light = swatch()?.style.borderColor;
    await userEvent.click(screen.getByRole('button', { name: 'Map settings' }));
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Map settings' })).getByRole('button', {
        name: 'Satellite',
      }),
    );
    await waitFor(() => {
      expect(swatch()?.style.borderColor).not.toBe(light);
    });
  });
});
