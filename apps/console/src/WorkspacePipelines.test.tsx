// The Pipelines layer in the workspace (F-456-10), with a stand-in for the base map that keeps
// what is drawn and fires clicks on its layers. Made-up records only.

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { MapHandle } from './map/BaseMap';
import { MADE_UP_PIPELINES } from './pipelines/madeUp';
import {
  PIPELINES_HIT,
  PIPELINES_LAYER,
  PIPELINES_PICKED,
  PIPELINES_PICKED_PERMITTED,
  PIPELINES_PICKED_UNKNOWN,
  PIPELINES_SOURCE,
} from './pipelines/mapLayer';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { WELLS_LAYER } from './wells/mapLayer';
import { MADE_UP_WELLS } from './wells/madeUp';
import { ONE_PANEL, Workspace } from './Workspace';
import { FOUR_ROWS } from './test/rows';

const PICKED_LAYERS = [PIPELINES_PICKED, PIPELINES_PICKED_PERMITTED, PIPELINES_PICKED_UNKNOWN];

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

const show = () => {
  render(
    <Workspace
      startColumn={FOUR_ROWS}
      me={me}
      onSignOut={() => undefined}
      mapboxToken="pk.made-up"
    />,
  );
};

/** Switches the layer on and waits for its lines; gives the first line drawn. */
async function switchOn() {
  await userEvent.click(screen.getByRole('button', { name: 'Show Pipelines' }));
  await waitFor(() => {
    expect(host.current.features(PIPELINES_SOURCE).length).toBeGreaterThan(0);
  });
  const [first] = host.current.features(PIPELINES_SOURCE) as {
    properties: { id: number; line: string };
  }[];
  if (!first) throw new Error('no line drawn');
  return first.properties;
}

const clickLine = (id: number) => {
  act(() => {
    host.current.fire('click', PIPELINES_HIT, {
      features: [{ properties: { id } }],
      point: { x: 1, y: 1 },
    });
  });
};

describe('the Pipelines layer in the workspace (F-456-10)', () => {
  it('starts off, asks nothing and draws nothing', async () => {
    show();
    expect(screen.getByRole('button', { name: 'Show Pipelines' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    // Wells, Formations, Land sales and Pipelines: every layer off at start (F-468).
    for (const name of ['Wells', 'Formations', 'Land sales', 'Pipelines'])
      expect(screen.getByRole('button', { name: `Show ${name}` })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    expect(host.current.features(PIPELINES_SOURCE)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    expect(screen.queryByRole('heading', { name: 'Pipelines' })).toBeNull();
  });

  it('switched on: its lines drawn under the wells, its date in its legend, its row its name alone (F-503)', async () => {
    show();
    await switchOn();
    expect(host.current.order.indexOf(PIPELINES_LAYER)).toBeLessThan(
      host.current.order.indexOf(WELLS_LAYER),
    );
    const date = 'File of 15 Jan 2026, loaded 16 Jan 2026 (made up)';
    const column = screen.getByRole('complementary', { name: 'Layers' });
    expect(within(column).queryByText(date)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    const group = screen.getByRole('heading', { name: 'Pipelines' }).parentElement;
    if (!group) throw new Error('no legend group');
    expect(within(group).getByText(date)).toBeVisible();
    expect(within(group).getByText('In view')).toBeVisible();
    expect(within(group).getByRole('list', { name: 'What the pipelines carry' })).toBeVisible();
    expect(within(group).getByRole('list', { name: 'The pipelines’ statuses' })).toBeVisible();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('with Wells off and Pipelines on, the legend shows Pipelines and no “no layer” line', async () => {
    show();
    await switchOn();
    // Wells is off at start (F-468).
    expect(screen.getByRole('button', { name: 'Show Wells' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    expect(screen.getByRole('heading', { name: 'Pipelines' })).toBeVisible();
    expect(screen.queryByText(/No layer is (on|shown)/)).toBeNull();
  });

  it('More for Pipelines: each item not built says so', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'More for Pipelines' }));
    const menu = screen.getByRole('menu', { name: 'More for Pipelines' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((m) => m.textContent),
    ).toEqual([
      'Edit the layer',
      'Rename',
      'Zoom to the layer',
      'Move up',
      'Move down',
      'Duplicate',
      'Remove',
    ]);
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Rename' }));
    expect(screen.getByRole('status')).toHaveTextContent('Renaming a layer is not built yet.');
  });

  it('a click on a line opens the segment with what its line gives, its heading focused; Escape closes it', async () => {
    show();
    const line = await switchOn();
    clickLine(line.id);
    const panel = screen.getByRole('region', { name: line.line });
    for (const label of ['Status', 'Carries', 'Size', 'Licensee'])
      expect(within(panel).getByText(label)).toBeVisible();
    expect(within(panel).getByText('Made-up records')).toBeVisible();
    expect(document.getElementById('other-panel-title')).toHaveFocus();
    expect(document.querySelector('.stage')).toHaveClass('has-well');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: line.line })).toBeNull();
    expect(screen.getByRole('region', { name: 'Map' })).toHaveFocus();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a click naming a line not held opens nothing', async () => {
    show();
    await switchOn();
    clickLine(999_999);
    expect(document.getElementById('other-panel-title')).toBeNull();
  });

  it('the segment and the well share one place: picking one closes the other', async () => {
    show();
    const line = await switchOn();
    const well = MADE_UP_WELLS[0];
    if (!well) throw new Error('no made-up well');
    act(() => {
      host.current.fire('click', WELLS_LAYER, { features: [{ properties: { uwi: well.uwi } }] });
    });
    expect(screen.getByRole('region', { name: well.uwi })).toBeVisible();
    clickLine(line.id);
    expect(screen.queryByRole('region', { name: well.uwi })).toBeNull();
    expect(screen.getByRole('region', { name: line.line })).toBeVisible();
    act(() => {
      host.current.fire('click', WELLS_LAYER, { features: [{ properties: { uwi: well.uwi } }] });
    });
    expect(screen.queryByRole('region', { name: line.line })).toBeNull();
  });

  it('kept when the layer is switched off, with its load’s date, until closed (F-456-10-R1-01)', async () => {
    show();
    const line = await switchOn();
    clickLine(line.id);
    await userEvent.click(screen.getByRole('button', { name: 'Show Pipelines' }));
    const panel = screen.getByRole('region', { name: line.line });
    expect(panel).toBeVisible();
    // Its date stays with it, the layer's row and legend no longer showing it (F-456-10-R1-01).
    expect(
      within(panel).getByText('File of 15 Jan 2026, loaded 16 Jan 2026 (made up)'),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Close the segment' }));
    expect(screen.queryByRole('region', { name: line.line })).toBeNull();
  });

  it('where the editor and the panel share one place, a segment opened over the editor takes it, and Close gives it back (F-456-10-D1-03)', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === ONE_PANEL,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    show();
    const line = await switchOn();
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    expect(document.querySelector('.edit-layer')).not.toBeNull();
    clickLine(line.id);
    // The segment's panel is on show and the stage hides the editor (app.css, has-well).
    expect(document.querySelector('.stage')).toHaveClass('has-well');
    expect(document.getElementById('other-panel-title')).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Close the segment' }));
    expect(document.querySelector('.stage')).not.toHaveClass('has-well');
    expect(document.querySelector('.edit-layer')).not.toBeNull();
  });

  it('where they share one place, the editor opened over a segment sets it aside, and closing the editor brings it back focused', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === ONE_PANEL,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    show();
    const line = await switchOn();
    clickLine(line.id);
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    const panel = document.querySelector('.well-panel');
    expect(panel).toHaveAttribute('hidden');
    expect(screen.queryByRole('button', { name: 'Close the segment' })).toBeNull();
    expect(document.querySelector('.stage')).not.toHaveClass('has-well');
    const editor = document.querySelector<HTMLElement>('.edit-layer');
    if (!editor) throw new Error('no editor');
    await userEvent.click(within(editor).getByRole('button', { name: 'Close' }));
    expect(document.getElementById('other-panel-title')).toHaveFocus();
    expect(document.querySelector('.stage')).toHaveClass('has-well');
  });
});

describe('the pipelines as the old map drew them (F-515)', () => {
  const drawnKinds = () =>
    new Set(
      (host.current.features(PIPELINES_SOURCE) as { properties: { kind: string } }[]).map(
        (f) => f.properties.kind,
      ),
    );

  it('what they carry, switched off in the column, is not drawn; Toggle all brings all back', async () => {
    show();
    await switchOn();
    const before = drawnKinds();
    const [kind] = [...before];
    if (!kind) throw new Error('no kind drawn');
    await userEvent.click(screen.getByRole('button', { name: 'Unfold Pipelines' }));
    const group = screen.getByRole('group', { name: 'What the pipelines carry, in the column' });
    const names: Record<string, string> = {
      gas: 'Natural gas',
      sour_gas: 'Sour natural gas',
      effluent: 'Oil-well effluent',
      crude: 'Crude oil',
      products: 'HVP and LVP products',
      water: 'Water',
      other: 'Other',
      none: 'Not stated',
    };
    const row = within(group).getByRole('button', { name: new RegExp(`^${names[kind] ?? ''}`) });
    await userEvent.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'false');
    expect(row).toHaveTextContent('Off');
    expect(drawnKinds().has(kind)).toBe(false);
    await userEvent.click(within(group).getByRole('button', { name: /^Toggle all/ }));
    expect(drawnKinds()).toEqual(before);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the picked line drawn bolder; its panel says a size or substance not given (rule 6)', async () => {
    show();
    await switchOn();
    const drawn = new Set(
      (host.current.features(PIPELINES_SOURCE) as { properties: { id: number } }[]).map(
        (f) => f.properties.id,
      ),
    );
    const noSize = MADE_UP_PIPELINES.find((s) => drawn.has(s.id) && s.diameterMm === null);
    if (!noSize) throw new Error('no line without a size in view');
    clickLine(noSize.id);
    // Each look's picked layer keeps that segment, in its own pattern (F-516).
    for (const id of PICKED_LAYERS)
      expect((host.current.layers.get(id)?.filter as unknown[])[2]).toEqual([
        '==',
        ['get', 'id'],
        noSize.id,
      ]);
    const panel = screen.getByRole('region', { name: /^X/ });
    expect(within(panel).getByText('Size not given')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    for (const id of PICKED_LAYERS)
      expect((host.current.layers.get(id)?.filter as unknown[])[2]).toEqual([
        '==',
        ['get', 'id'],
        -1,
      ]);
  });
});

describe('the Pipelines editor (F-515-2)', () => {
  interface Drawn {
    properties: { id: number; colour: string };
  }
  const drawnIds = () =>
    (host.current.features(PIPELINES_SOURCE) as Drawn[]).map((f) => f.properties.id).sort();
  const byId = new Map(MADE_UP_PIPELINES.map((l) => [l.id, l]));
  const openEditor = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'More for Pipelines' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    const editor = screen.getByRole('region', { name: 'Pipelines' });
    expect(within(editor).getByRole('heading', { name: 'Pipelines' })).toHaveFocus();
    return editor;
  };

  it('starts with operating lines only; each status ticked adds its lines', async () => {
    show();
    await switchOn();
    const start = drawnIds();
    expect(start.every((id) => byId.get(id)?.status === 'Operating')).toBe(true);
    const editor = await openEditor();
    await userEvent.click(within(editor).getByRole('checkbox', { name: /^Permitted/ }));
    const withPermitted = drawnIds();
    expect(withPermitted.some((id) => byId.get(id)?.status === 'Permitted')).toBe(true);
    await userEvent.click(within(editor).getByRole('checkbox', { name: /^Status not given/ }));
    expect(drawnIds().some((id) => byId.get(id)?.status === 'Shut In')).toBe(true);
    await userEvent.click(within(editor).getByRole('checkbox', { name: /^Operating/ }));
    expect(drawnIds().some((id) => byId.get(id)?.status === 'Operating')).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a smallest size leaves out the lines with no size; a licensee search keeps its own (rule 6)', async () => {
    show();
    await switchOn();
    const editor = await openEditor();
    expect(drawnIds().some((id) => byId.get(id)?.diameterMm === null)).toBe(true);
    await userEvent.selectOptions(
      within(editor).getByRole('combobox', { name: 'Smallest size' }),
      '114.3 mm (4-inch)',
    );
    expect(
      within(editor).getByText('A pipeline whose size is not given is left out.'),
    ).toBeVisible();
    const sized = drawnIds();
    expect(sized.length).toBeGreaterThan(0);
    expect(sized.every((id) => (byId.get(id)?.diameterMm ?? 0) >= 114.3)).toBe(true);
    const who = sized.map((id) => byId.get(id)?.company?.name).find((n) => n);
    if (!who) throw new Error('no licensee drawn');
    await userEvent.type(within(editor).getByRole('searchbox', { name: 'Licensee' }), who);
    const kept = drawnIds();
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((id) => byId.get(id)?.company?.name?.includes(who))).toBe(true);
    await userEvent.type(within(editor).getByRole('searchbox', { name: 'Licensee' }), 'zzz');
    expect(drawnIds()).toEqual([]);
    expect(screen.getByRole('button', { name: /^Toggle all/ })).toBeDefined();
  });

  it('one colour colours every line and every swatch alike', async () => {
    show();
    await switchOn();
    const editor = await openEditor();
    await userEvent.selectOptions(
      within(editor).getByRole('combobox', { name: 'Colour by' }),
      'One colour',
    );
    const colours = new Set(
      (host.current.features(PIPELINES_SOURCE) as Drawn[]).map((f) => f.properties.colour),
    );
    expect(colours.size).toBe(1);
    const [colour] = [...colours];
    const group = within(editor).getByRole('group', {
      name: 'What the pipelines carry, in the editor',
    });
    const swatches = [...group.querySelectorAll<HTMLElement>('.pipeline-swatch')].map(
      (e) => e.style.background,
    );
    expect(new Set(swatches).size).toBe(1);
    expect(colour).toMatch(/^#/);
  });

  it('Escape closes it, the focus on More for Pipelines alone, a segment picked (F-515-2-D1-02)', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === ONE_PANEL,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    show();
    const line = await switchOn();
    clickLine(line.id);
    await openEditor();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Pipelines' })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'More for Pipelines' })).toHaveFocus();
    });
  });

  it('asked for again while open, it takes the focus again, and Escape still closes it (F-515-2-R1-01)', async () => {
    show();
    await switchOn();
    await openEditor();
    screen.getByRole('button', { name: 'More for Pipelines' }).focus();
    await userEvent.keyboard('{Enter}');
    const item = screen.getByRole('menuitem', { name: 'Edit the layer' });
    item.focus();
    await userEvent.keyboard('{Enter}');
    const editor = screen.getByRole('region', { name: 'Pipelines' });
    expect(within(editor).getByRole('heading', { name: 'Pipelines' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Pipelines' })).toBeNull();
  });

  it('removing the layer closes its editor', async () => {
    show();
    await switchOn();
    const editor = await openEditor();
    await userEvent.click(within(editor).getByRole('checkbox', { name: /^Permitted/ }));
    await userEvent.click(within(editor).getByRole('button', { name: 'Close' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Pipelines' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(screen.queryByRole('region', { name: 'Pipelines' })).toBeNull();
  });
});
