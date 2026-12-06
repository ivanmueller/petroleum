// The top bar's search in the workspace (F-456-9), with a stand-in for the base map so a pick's
// flight can be seen. Made-up records only.

import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { MapHandle } from './map/BaseMap';
import { ME } from './test/fakeAuth';
import { MADE_UP_WELLS } from './wells/madeUp';
import { Workspace } from './Workspace';

const zoomTo = vi.fn();
const noop = () => undefined;
const handle: MapHandle = {
  zoomIn: noop,
  zoomOut: noop,
  zoomTo,
  layers: {
    gl: {
      getBounds: () => null,
      getZoom: () => 5,
      on: noop,
      off: noop,
      hasImage: () => false,
      addImage: noop,
      getSource: () => undefined,
      addSource: noop,
      getLayer: () => undefined,
      addLayer: noop,
      setLayoutProperty: noop,
      setFilter: () => undefined,
      setPaintProperty: () => undefined,
    },
    pick: {
      on: noop,
      off: noop,
      getCanvas: () => ({ style: { cursor: '' } }),
      queryRenderedFeatures: () => [],
    },
    isStyled: () => false,
    onStyled: () => noop,
  },
};

// The map is handed over at once, unless a test holds it back to hand it over later.
const mapGate: { hold: boolean; give: (() => void) | null } = { hold: false, give: null };

vi.mock('./map/BaseMap', async (original) => {
  const real = await original<typeof import('./map/BaseMap')>();
  return {
    ...real,
    BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
      useEffect(() => {
        if (mapGate.hold)
          mapGate.give = () => {
            onReady(handle);
          };
        else onReady(handle);
      }, [onReady]);
      return <div className="map" tabIndex={-1} />;
    },
  };
});

const me = parseMe(ME('a'));
if (!me) throw new Error('the made-up account does not parse');

const fetchSpy = vi.fn();
beforeEach(() => {
  mapGate.hold = false;
  mapGate.give = null;
  zoomTo.mockReset();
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
  render(<Workspace me={me} onSignOut={noop} mapboxToken="pk.made-up" />);
};
const box = () => screen.getByRole('combobox', { name: 'Search wells, licences and operators' });
const first = MADE_UP_WELLS[0];
if (!first?.surface || !first.licensee) throw new Error('the first made-up well is drawn');
const operator: string = first.licensee;

describe('the search in the workspace (F-456-9)', () => {
  it('picking a well opens its panel, focuses its heading and flies the map to it', async () => {
    show();
    await userEvent.type(box(), first.licenceNumber);
    await userEvent.keyboard('{Enter}');
    const panel = screen.getByRole('region', { name: first.uwi });
    expect(panel).toBeVisible();
    expect(document.getElementById('well-panel-title')).toHaveFocus();
    expect(zoomTo).toHaveBeenCalledTimes(1);
    expect(zoomTo.mock.calls[0]?.slice(0, 2)).toEqual(first.surface);
    expect(box()).toHaveValue('');
  });

  it('a well picked while the map loads is flown to once the map is ready (F-456-9-R1-01)', async () => {
    mapGate.hold = true;
    show();
    await userEvent.type(box(), first.licenceNumber);
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: first.uwi })).toBeVisible();
    expect(zoomTo).not.toHaveBeenCalled();
    act(() => {
      mapGate.give?.();
    });
    expect(zoomTo).toHaveBeenCalledTimes(1);
    expect(zoomTo.mock.calls[0]?.slice(0, 2)).toEqual(first.surface);
  });

  it('a waiting flight is dropped when the well is closed before the map is ready', async () => {
    mapGate.hold = true;
    show();
    await userEvent.type(box(), first.licenceNumber);
    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Close the well' }));
    act(() => {
      mapGate.give?.();
    });
    expect(zoomTo).not.toHaveBeenCalled();
  });

  it('Close goes back to the search field that opened the well', async () => {
    show();
    await userEvent.type(box(), first.uwi);
    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Close the well' }));
    expect(box()).toHaveFocus();
  });

  it('picking an operator filters the Wells layer to it and keeps the other filters', async () => {
    show();
    // The table is closed at start (F-468).
    await userEvent.click(screen.getByRole('button', { name: 'Table' }));
    await userEvent.type(box(), operator);
    const option = screen.getByRole('option', {
      name: new RegExp(operator.replace('.', '\\.')),
    });
    await userEvent.click(option);
    expect(screen.getByText(`Wells filtered to the operator ${operator}`)).toBeInTheDocument();
    // The table follows the layer's filters: every row it lists is now that operator's.
    const rows = within(screen.getByRole('region', { name: 'Table' }))
      .getAllByRole('row')
      .slice(1);
    expect(rows.length).toBe(MADE_UP_WELLS.filter((w) => w.licensee === operator).length);
    for (const row of rows) expect(row).toHaveTextContent(operator);
    expect(zoomTo).not.toHaveBeenCalled();
  });

  it('switches the Wells layer on when an operator is picked with it off', async () => {
    show();
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    // Off at start (F-468).
    const toggle = screen.getByRole('switch', { name: 'Show Wells' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.type(box(), operator);
    await userEvent.keyboard('{ArrowDown}');
    // Move to the operator: past every well found.
    const options = screen.getAllByRole('option');
    const at = options.findIndex((o) => o.textContent.startsWith(operator));
    for (let i = 1; i <= at; i += 1) await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('switch', { name: 'Show Wells' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('sends nothing anywhere while typing and picking (F-456-9-D1-01)', async () => {
    show();
    await userEvent.type(box(), 'made-up 00');
    await userEvent.keyboard('{Enter}');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
