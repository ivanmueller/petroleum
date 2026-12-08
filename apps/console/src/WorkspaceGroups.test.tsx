// The layers column's order and its groups in the workspace (F-491-2, F-495; the board "Layer groups
// and reordering (made-up records)"), with a stand-in for the base map that keeps its layers in
// order. Made-up records only.

import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import { LAND_SALES_FILL } from './landSales/mapLayer';
import type { MapHandle } from './map/BaseMap';
import { PIPELINES_LAYER, PIPELINES_SOURCE } from './pipelines/mapLayer';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { MADE_UP_WELLS } from './wells/madeUp';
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
        onReady({ zoomIn: noop, zoomOut: noop, zoomTo: noop, layers: host.current });
      }, [onReady]);
      return <div className="map" role="region" aria-label="Map" tabIndex={-1} />;
    },
  };
});

const me = parseMe(ME('a'));
if (!me) throw new Error('the made-up account does not parse');

beforeEach(() => {
  host.current = new FakeHost();
  host.current.bounds = { west: -120, south: 49, east: -110, north: 60 };
  host.current.zoom = 5;
  vi.stubGlobal('fetch', vi.fn());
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
const column = () => screen.getByRole('complementary', { name: 'Layers' });
/** The layers' rows, top first, by their eyes. */
const order = () =>
  within(column())
    .getAllByRole('button', { name: /^Show (?!the group)/ })
    .map((b) => b.getAttribute('aria-label')?.replace('Show ', ''));
const said = () => column().querySelector('[aria-live]')?.textContent;

async function addGroup() {
  await userEvent.click(within(column()).getByRole('button', { name: 'Add a layer or a group' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Add a group' }));
}

describe('the layers column’s order (F-491-2)', () => {
  it('moves a layer with the arrow keys on its handle, keeps the focus there, and says where', async () => {
    show();
    expect(order()).toEqual(['Wells', 'Pipelines', 'Formations', 'Land sales']);
    const grip = within(column()).getByRole('button', { name: 'Move Land sales' });
    grip.focus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(order()).toEqual(['Wells', 'Land sales', 'Pipelines', 'Formations']);
    expect(within(column()).getByRole('button', { name: 'Move Land sales' })).toHaveFocus();
    expect(said()).toBe('Moved Land sales, 2 of 4');
    // At the top, a step up does nothing.
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(order()).toEqual(['Land sales', 'Wells', 'Pipelines', 'Formations']);
  });

  it('moves a layer with Move up and Move down in its menu, offered only where it can go', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    expect(screen.queryByRole('menuitem', { name: 'Move up' })).toBeNull();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Move down' }));
    expect(order()).toEqual(['Pipelines', 'Wells', 'Formations', 'Land sales']);
  });

  it('draws the top of the column on top of the map', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Show Pipelines' }));
    await userEvent.click(screen.getByRole('button', { name: 'Show Land sales' }));
    await waitFor(() => {
      expect(host.current.features(PIPELINES_SOURCE).length).toBeGreaterThan(0);
      expect(host.current.order).toContain(LAND_SALES_FILL);
    });
    const above = () =>
      host.current.order.indexOf(PIPELINES_LAYER) > host.current.order.indexOf(LAND_SALES_FILL);
    expect(above()).toBe(true);
    within(column()).getByRole('button', { name: 'Move Land sales' }).focus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(order()).toEqual(['Wells', 'Land sales', 'Pipelines', 'Formations']);
    expect(above()).toBe(false);
  });

  it('marks the workspace not saved when the order changes', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    within(column()).getByRole('button', { name: 'Move Wells' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });
});

describe('the layers column’s groups (F-495)', () => {
  it('adds "Group 1" at the bottom, its name open for typing; Enter keeps the name typed', async () => {
    show();
    await addGroup();
    const input = within(column()).getByRole('textbox', { name: 'Group name' });
    expect(input).toHaveFocus();
    expect(input).toHaveValue('Group 1');
    await userEvent.clear(input);
    await userEvent.type(input, 'Land and lines{Enter}');
    const name = within(column()).getByRole('button', { name: /^Land and lines/ });
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute('aria-expanded', 'true');
    expect(within(column()).getByText(/No layers in this group yet/)).toBeVisible();
  });

  it('renames on a double-click or F2; Escape drops the change, an empty name keeps the old', async () => {
    show();
    await addGroup();
    await userEvent.keyboard('{Enter}');
    const name = () => within(column()).getByRole('button', { name: /^Group 1|^Wells I watch/ });
    await userEvent.dblClick(name());
    await userEvent.keyboard('{Control>}a{/Control}Wells I watch{Escape}');
    expect(name()).toHaveAccessibleName(/^Group 1/);
    expect(name()).toHaveFocus();
    await userEvent.keyboard('{F2}');
    await userEvent.keyboard('{Control>}a{/Control}{Backspace}{Enter}');
    expect(name()).toHaveAccessibleName(/^Group 1/);
    await userEvent.keyboard('{F2}');
    await userEvent.keyboard('{Control>}a{/Control}Wells I watch');
    // Leaving the field keeps the name.
    await userEvent.click(screen.getByRole('heading', { name: 'Layers' }));
    expect(name()).toHaveAccessibleName(/^Wells I watch/);
  });

  it('names the group hiding the Wells when an operator is chosen in the search (F-495-R1-03)', async () => {
    show();
    await addGroup();
    await userEvent.keyboard('{Enter}');
    within(column()).getByRole('button', { name: 'Move Wells' }).focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(said()).toBe('Moved Wells, in Group 1, 1 of 1');
    await userEvent.click(screen.getByRole('button', { name: 'Show the group Group 1' }));
    const operator = MADE_UP_WELLS[0]?.licensee ?? '';
    await userEvent.type(
      screen.getByRole('combobox', { name: 'Search wells, licences and operators' }),
      operator,
    );
    await userEvent.click(
      screen.getByRole('option', { name: new RegExp(operator.replace('.', '\\.')) }),
    );
    expect(
      screen.getByText(
        `Wells filtered to the operator ${operator}. They are hidden with the group Group 1: show the group to see them.`,
      ),
    ).toBeInTheDocument();
    // The group stays hidden: showing it would show its other layers too.
    expect(screen.getByRole('button', { name: 'Show the group Group 1' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    // The table says what hides them (F-495-D1-02); shown, the group's wells are that operator's.
    await userEvent.click(screen.getByRole('button', { name: 'Table' }));
    const table = screen.getByRole('region', { name: 'Table' });
    expect(within(table).getByText('The Wells are hidden with the group Group 1.')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Show the group Group 1' }));
    const rows = await within(table).findAllByRole('row');
    expect(rows.length - 1).toBe(MADE_UP_WELLS.filter((w) => w.licensee === operator).length);
  });

  it('gives the focus back to a folded group’s name when its layer’s editor closes (F-495-D1-04)', async () => {
    show();
    await addGroup();
    await userEvent.keyboard('{Enter}');
    within(column()).getByRole('button', { name: 'Move Wells' }).focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    await userEvent.click(within(column()).getByRole('button', { name: 'Group 1' }));
    expect(within(column()).queryByRole('button', { name: 'More for Wells' })).toBeNull();
    screen.getByRole('button', { name: 'Dots' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(within(column()).getByRole('button', { name: 'Group 1' })).toHaveFocus();
  });

  it('keeps a name on Tab and leaves the focus where Tab sent it (F-495-R1-02)', async () => {
    show();
    await addGroup();
    await userEvent.keyboard('{Control>}a{/Control}Lines');
    await userEvent.tab();
    expect(
      within(column()).getByRole('button', { name: 'More for the group Lines' }),
    ).toHaveFocus();
  });

  it('takes a layer stepped into it, folds, and its eye hides its layers, each keeping its own', async () => {
    show();
    await addGroup();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Show Pipelines' }));
    await waitFor(() => {
      expect(host.current.features(PIPELINES_SOURCE).length).toBeGreaterThan(0);
    });
    within(column()).getByRole('button', { name: 'Move Pipelines' }).focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(said()).toBe('Moved Pipelines, in Group 1, 1 of 1');
    expect(within(column()).getByRole('button', { name: 'Group 1' })).toHaveAccessibleDescription(
      '1 layer',
    );
    // The group's eye hides the pipelines on the map; their own eye stays pressed.
    await userEvent.click(screen.getByRole('button', { name: 'Show the group Group 1' }));
    await waitFor(() => {
      expect(host.current.features(PIPELINES_SOURCE)).toEqual([]);
    });
    expect(screen.getByRole('button', { name: 'Show Pipelines' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(column()).getByText('Hidden with its group')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Show the group Group 1' }));
    await waitFor(() => {
      expect(host.current.features(PIPELINES_SOURCE).length).toBeGreaterThan(0);
    });
    // Folded, its layers' rows go; a layer stepping past it does not go in.
    await userEvent.click(within(column()).getByRole('button', { name: /^Group 1/ }));
    expect(within(column()).queryByRole('button', { name: 'Show Pipelines' })).toBeNull();
    within(column()).getByRole('button', { name: 'Move Land sales' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(said()).toBe('Moved Land sales, 4 of 4');
  });

  it('moves a layer out of its group from its menu, and ungroups, the layers staying', async () => {
    show();
    await addGroup();
    await userEvent.keyboard('{Enter}');
    within(column()).getByRole('button', { name: 'Move Land sales' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    within(column()).getByRole('button', { name: 'Move Formations' }).focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(order()).toEqual(['Wells', 'Pipelines', 'Land sales', 'Formations']);
    await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Move out of Group 1' }));
    expect(said()).toBe('Moved Formations, 4 of 4');
    await userEvent.click(screen.getByRole('button', { name: 'More for the group Group 1' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ungroup' }));
    expect(within(column()).queryByRole('button', { name: /^Group 1/ })).toBeNull();
    expect(order()).toEqual(['Wells', 'Pipelines', 'Land sales', 'Formations']);
  });

  it('removes an empty group; one holding layers says removing its layers is not built yet', async () => {
    show();
    await addGroup();
    await userEvent.keyboard('{Enter}');
    within(column()).getByRole('button', { name: 'Move Land sales' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.click(screen.getByRole('button', { name: 'More for the group Group 1' }));
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Remove the group and its layers' }),
    );
    // The board asks first, in the menu (F-495-R2-02); Cancel leaves the group.
    expect(screen.getByRole('menuitem', { name: 'Yes, remove it and its 1 layer' })).toHaveFocus();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Cancel' }));
    expect(within(column()).getByRole('button', { name: /^Group 1/ })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'More for the group Group 1' }));
    expect(screen.getByRole('menuitem', { name: 'Remove the group and its layers' })).toBeVisible();
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Remove the group and its layers' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Yes, remove it and its 1 layer' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Removing a group’s layers is not built yet',
    );
    expect(order()).toContain('Land sales');
    // Emptied, then removed.
    await userEvent.click(screen.getByRole('button', { name: 'More for Land sales' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Move out of Group 1' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for the group Group 1' }));
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Remove the group and its layers' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Yes, remove the group' }));
    expect(within(column()).queryByRole('button', { name: /^Group 1/ })).toBeNull();
    expect(within(column()).getByRole('button', { name: 'Add a layer or a group' })).toHaveFocus();
  });

  it('drops a dragged layer on the middle of a group’s row into it, and above a row above it', () => {
    show();
    act(() => {
      fireEvent.click(within(column()).getByRole('button', { name: 'Add a layer or a group' }));
    });
    act(() => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Add a group' }));
    });
    fireEvent.keyDown(within(column()).getByRole('textbox', { name: 'Group name' }), {
      key: 'Enter',
    });
    const slot = (name: RegExp | string) => {
      const el = within(column()).getByRole('button', { name }).closest<HTMLElement>('.layer-slot');
      if (!el) throw new Error(`no row for ${String(name)}`);
      return el;
    };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 300, 40),
    );
    const data = { effectAllowed: '', setData: () => undefined };
    // jsdom's drag events carry no pointer position: it is set on each.
    const over = (el: HTMLElement, y: number) => {
      const e = createEvent.dragOver(el, { dataTransfer: data });
      Object.defineProperty(e, 'clientY', { value: y });
      fireEvent(el, e);
    };
    // Wells onto the group's middle: into it.
    fireEvent.dragStart(slot('Move Wells'), { dataTransfer: data });
    over(slot('Move the group Group 1'), 20);
    expect(slot('Move the group Group 1')).toHaveClass('drop-into');
    fireEvent.drop(slot('Move the group Group 1'), { dataTransfer: data });
    expect(said()).toBe('Moved Wells, in Group 1, 1 of 1');
    // Land sales onto the top of Pipelines' row: just above it.
    fireEvent.dragStart(slot('Move Land sales'), { dataTransfer: data });
    over(slot('Move Pipelines'), 5);
    fireEvent.drop(slot('Move Pipelines'), { dataTransfer: data });
    expect(order()).toEqual(['Land sales', 'Pipelines', 'Formations', 'Wells']);
    // A group dragged onto a layer inside a group does not land there.
    fireEvent.dragStart(slot('Move the group Group 1'), { dataTransfer: data });
    over(slot('Move Wells'), 5);
    expect(slot('Move Wells')).not.toHaveClass('drop-above');
    // Under the unfolded last group, a place for the bottom of the column, outside it (F-495-R2-04).
    expect(column().querySelector('.column-end')).not.toBeNull();
    fireEvent.dragEnd(slot('Move the group Group 1'));
    expect(column().querySelector('.column-end')).toBeNull();
    fireEvent.dragStart(slot('Move Land sales'), { dataTransfer: data });
    const end = column().querySelector<HTMLElement>('.column-end');
    if (!end) throw new Error('no place at the bottom');
    over(end, 5);
    expect(end).toHaveClass('drop-above');
    fireEvent.drop(end, { dataTransfer: data });
    expect(said()).toBe('Moved Land sales, 4 of 4');
    expect(order()).toEqual(['Pipelines', 'Formations', 'Wells', 'Land sales']);
  });

  it('keeps each workspace’s groups apart, and drops a name being typed on a change of workspace', async () => {
    show();
    await addGroup();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'New workspace' }));
    expect(within(column()).queryByRole('button', { name: /^Group 1/ })).toBeNull();
    await addGroup();
    expect(within(column()).getByRole('textbox', { name: 'Group name' })).toHaveFocus();
    const [first] = screen.getAllByRole('tab');
    if (!first) throw new Error('no tab');
    await userEvent.click(first);
    expect(within(column()).queryByRole('textbox', { name: 'Group name' })).toBeNull();
    expect(within(column()).getByRole('button', { name: 'Group 1' })).toBeVisible();
  });
});
