import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import { ME } from './test/fakeAuth';
import { ONE_PANEL, Workspace } from './Workspace';
import { FOUR_ROWS } from './test/rows';
import { MADE_UP_WELLS } from './wells/madeUp';

const me = parseMe(ME('a'));
if (!me) throw new Error('the made-up account does not parse');

/**
 * jsdom lays nothing out, so every element has no box; this says which are on show, as a phone's
 * width would leave them (the toolbar hidden) or a desktop's.
 */
function onShow(phone: boolean) {
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (
    this: HTMLElement,
  ) {
    // As the style sheet hides them at phone width, the well's panel's rule included (F-456-8).
    const hidden =
      phone &&
      this.closest('.toolbar, .work.has-well .layers-legend, .work.has-well .edit-layer') !== null;
    return (hidden ? [] : [new DOMRect(0, 0, 10, 10)]) as unknown as DOMRectList;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

const tableButton = () =>
  within(screen.getByRole('toolbar', { name: 'Map tools' })).getByRole('button', {
    name: 'Table',
  });
/** The workspace as the page starts it (F-468: every layer off, the table closed). */
const start = () => {
  render(
    <Workspace startColumn={FOUR_ROWS} me={me} onSignOut={() => undefined} mapboxToken={null} />,
  );
};
/**
 * The workspace with Wells shown in the layers column and the table opened by its button, as most of
 * these tests begin (before F-468 the page started so).
 */
const show = () => {
  start();
  fireEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
  fireEvent.click(tableButton());
};

describe('the table in the workspace (F-456-7)', () => {
  it('is closed at first (F-468), and the toolbar’s Table button opens and closes it', async () => {
    onShow(false);
    start();
    expect(screen.queryByRole('region', { name: 'Table' })).toBeNull();
    expect(tableButton()).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(tableButton());
    expect(screen.getByRole('region', { name: 'Table' })).toBeVisible();
    expect(tableButton()).toHaveAttribute('aria-pressed', 'true');
    // The made-up records hold the whole layer, so the table opens on All.
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(tableButton());
    expect(screen.queryByRole('region', { name: 'Table' })).toBeNull();
    expect(tableButton()).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(tableButton());
    expect(screen.getByRole('region', { name: 'Table' })).toBeVisible();
  });

  it('Close returns to the Table button that opened it', async () => {
    onShow(false);
    show();
    await userEvent.click(tableButton());
    await userEvent.click(tableButton());
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    expect(tableButton()).toHaveFocus();
  });

  it('at phone width, Close returns to More for Wells when View the data opened it (F-456-7-D1-02)', async () => {
    onShow(true);
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'View the data' }));
    expect(screen.getByRole('region', { name: 'Table' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    expect(screen.getByRole('button', { name: 'More for Wells' })).toHaveFocus();
  });

  it('at phone width, closing the table it opened with goes to the layers column’s plus, not the hidden toolbar (F-456-7-D1-02, F-491)', async () => {
    onShow(true);
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    const column = screen.getByRole('complementary', { name: 'Layers' });
    expect(within(column).getByRole('button', { name: 'Add a layer or a group' })).toHaveFocus();
  });

  it('at phone width, with the layer’s editor in the panel’s place, Close goes to the editor (F-456-7-R1-01)', async () => {
    onShow(true);
    show();
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    expect(screen.getByRole('heading', { name: 'Wells' })).toHaveFocus();
  });

  it('without a map, In view says no well can be in view, not that it is loading (F-456-7-R1-03)', async () => {
    onShow(false);
    show();
    await userEvent.click(screen.getByRole('button', { name: 'In view' }));
    expect(
      screen.getByText(
        'The map cannot be shown, so no well is in view. Choose All to list the whole layer.',
      ),
    ).toBeVisible();
    expect(screen.queryByText('Loading the wells in view…')).toBeNull();
  });
});

describe('the well’s panel in the workspace (F-456-8)', () => {
  const firstUwi = () => within(screen.getByRole('table')).getAllByRole('button')[0];

  it('a UWI in the table opens the well’s panel, marks its row, and the heading takes the focus', async () => {
    onShow(false);
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    const uwi = button.textContent;
    await userEvent.click(button);
    const panel = screen.getByRole('region', { name: uwi });
    expect(panel).toBeVisible();
    expect(within(panel).getByRole('heading', { name: uwi })).toHaveFocus();
    expect(button.closest('tr')).toHaveAttribute('aria-current', 'true');
    expect(document.querySelector('.stage')).toHaveClass('has-well');
  });

  it('stays open when the Wells layer is switched off, until the person closes it (F-458’s lesson)', async () => {
    onShow(false);
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
    expect(screen.getByRole('button', { name: 'Close the well' })).toBeVisible();
  });

  it('Close returns the focus to the UWI that opened it', async () => {
    onShow(false);
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: 'Close the well' }));
    expect(screen.queryByRole('button', { name: 'Close the well' })).toBeNull();
    expect(button).toHaveFocus();
    expect(document.querySelector('.stage')).not.toHaveClass('has-well');
  });

  it('with the table closed and no map, Close goes to the note in the map’s place (F-456-8-D1-05)', async () => {
    onShow(false);
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close the well' }));
    expect(screen.getByText('The map cannot be shown: no map token.')).toHaveFocus();
  });

  it('without a map, Zoom to well is off and says why', async () => {
    onShow(false);
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    await userEvent.click(button);
    const zoom = screen.getByRole('button', { name: 'Zoom to well' });
    expect(zoom).toBeDisabled();
    expect(zoom).toHaveAttribute('title', 'The map cannot be shown');
  });

  it('Open the record says the well’s page is not built', async () => {
    onShow(false);
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: 'Open the record' }));
    expect(screen.getByRole('status')).toHaveTextContent('The well’s page is not built yet.');
  });

  it('picking another well replaces the panel, back on Overview', async () => {
    onShow(false);
    show();
    const [a, b] = within(screen.getByRole('table')).getAllByRole('button');
    if (!a || !b) throw new Error('no rows');
    await userEvent.click(a);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    await userEvent.click(b);
    expect(screen.getByRole('heading', { name: b.textContent })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(a.closest('tr')).not.toHaveAttribute('aria-current');
  });

  it('at phone width, closing the table with a well open goes to the well’s tab in force (F-456-8-R1-02)', async () => {
    onShow(true);
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveFocus();
  });

  it('at phone width, closing the well once the table is gone goes to the map’s note, Layers back (F-456-8-D1-05)', async () => {
    onShow(true);
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close the well' }));
    expect(screen.getByText('The map cannot be shown: no map token.')).toHaveFocus();
    expect(document.querySelector('.stage')).not.toHaveClass('has-well');
  });

  /** A stand-in for the browser's width query: the test says when the window crosses 1,000 px. */
  const width = {
    narrow: true,
    listeners: new Set<() => void>(),
    query(q: string) {
      return {
        get matches() {
          return q === ONE_PANEL && width.narrow;
        },
        addEventListener: (_t: string, l: () => void) => width.listeners.add(l),
        removeEventListener: (_t: string, l: () => void) => width.listeners.delete(l),
      };
    },
    set(narrow: boolean) {
      width.narrow = narrow;
      for (const l of [...width.listeners]) l();
    },
  };

  /** Opens a well from the table, then the layer's editor, at a width where they share one place. */
  const wellThenEditor = async (tab?: string) => {
    onShow(false);
    width.narrow = true;
    width.listeners.clear();
    vi.stubGlobal('matchMedia', (q: string) => width.query(q));
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    await userEvent.click(button);
    if (tab) await userEvent.click(screen.getByRole('tab', { name: tab }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    return button;
  };

  it('where the editor and the well cannot stand side by side, the editor takes the place and the pick stays (F-462)', async () => {
    const button = await wellThenEditor();
    expect(screen.getByRole('heading', { name: 'Wells' })).toBeVisible();
    // The panel is set aside, not closed: out of the tab order and the accessibility tree.
    const panel = document.querySelector('.well-panel');
    expect(panel).toHaveAttribute('hidden');
    expect(screen.queryByRole('button', { name: 'Close the well' })).toBeNull();
    // The stage lets the editor show; the pick, and so the row's mark, stay.
    expect(document.querySelector('.stage')).not.toHaveClass('has-well');
    expect(button.closest('tr')).toHaveAttribute('aria-current', 'true');
    vi.unstubAllGlobals();
  });

  it('closing Add a layer, or the Wells editor it opened, at the shared width puts the focus on the plus, the well’s panel back (F-481-1-D1-03)', async () => {
    onShow(false);
    width.narrow = true;
    width.listeners.clear();
    vi.stubGlobal('matchMedia', (q: string) => width.query(q));
    // The Wells not yet in the column, so that "Add & filter" adds them (F-481-1-R1-05).
    render(
      <Workspace
        startColumn={FOUR_ROWS.filter((r) => !(r.kind === 'layer' && r.key === 'wells'))}
        me={me}
        onSignOut={() => undefined}
        mapboxToken={null}
      />,
    );
    const uwi = MADE_UP_WELLS[0]?.uwi ?? '';
    await userEvent.type(
      screen.getByRole('combobox', { name: 'Search wells, licences and operators' }),
      uwi,
    );
    await userEvent.click(screen.getAllByRole('option', { name: new RegExp(uwi) })[0] as Element);
    expect(document.querySelector('.well-panel')).not.toBeNull();
    const plus = screen.getByRole('button', { name: 'Add a layer or a group' });
    const openAdd = async () => {
      await userEvent.click(plus);
      await userEvent.click(screen.getByRole('menuitem', { name: 'Add a layer' }));
    };
    await openAdd();
    expect(screen.getByRole('region', { name: 'Add a layer' })).toBeVisible();
    expect(document.querySelector('.well-panel')).toHaveAttribute('hidden');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Add a layer' })).toBeNull();
    expect(plus).toHaveFocus();
    expect(document.querySelector('.well-panel')).not.toHaveAttribute('hidden');
    // The same from the Wells editor that "Add & filter" opens in its place.
    await openAdd();
    await userEvent.click(screen.getByRole('button', { name: 'Add Wells and choose its filters' }));
    expect(screen.getByRole('heading', { name: 'Add a filter' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(plus).toHaveFocus();
    expect(document.querySelector('.well-panel')).not.toHaveAttribute('hidden');
    // Hiding the layers with the panel open gives the space back too, the focus left on "Show the
    // layers" (F-481-1-R1-03).
    await openAdd();
    expect(document.querySelector('.well-panel')).toHaveAttribute('hidden');
    await userEvent.click(screen.getByRole('button', { name: 'Hide the layers' }));
    expect(screen.queryByRole('region', { name: 'Add a layer' })).toBeNull();
    expect(document.querySelector('.well-panel')).not.toHaveAttribute('hidden');
    expect(screen.getByRole('button', { name: 'Show the layers' })).toHaveFocus();
    vi.unstubAllGlobals();
  });

  it('closing the editor brings the well’s panel back, on its tab, with its heading focused (F-462)', async () => {
    const button = await wellThenEditor('Production');
    const editor = document.querySelector<HTMLElement>('.edit-layer');
    if (!editor) throw new Error('no editor');
    await userEvent.click(within(editor).getByRole('button', { name: 'Close' }));
    const heading = screen.getByRole('heading', { name: button.textContent });
    expect(heading).toHaveFocus();
    expect(document.querySelector('.well-panel')).not.toHaveAttribute('hidden');
    expect(screen.getByRole('tab', { name: 'Production' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(document.querySelector('.stage')).toHaveClass('has-well');
    vi.unstubAllGlobals();
  });

  it('widening past 1,000 px with the panel aside brings it back beside the editor, and narrowing again gives the place back to the editor (F-462-R1-01, R2-01)', async () => {
    const button = await wellThenEditor();
    act(() => {
      width.set(false);
    });
    expect(document.querySelector('.well-panel')).not.toHaveAttribute('hidden');
    expect(document.querySelector('.stage')).toHaveClass('has-well');
    expect(screen.getByRole('heading', { name: button.textContent })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Wells' })).toBeVisible();
    act(() => {
      width.set(true);
    });
    // The editor was opened last, so it keeps the place: the panel is set aside again.
    expect(document.querySelector('.well-panel')).toHaveAttribute('hidden');
    expect(document.querySelector('.stage')).not.toHaveClass('has-well');
    expect(button.closest('tr')).toHaveAttribute('aria-current', 'true');
    vi.unstubAllGlobals();
  });

  it('the well picked after the editor keeps the place across a narrow, wide, narrow resize (F-462-R2-01)', async () => {
    await wellThenEditor();
    const second = within(screen.getByRole('table')).getAllByRole('button')[1];
    if (!second) throw new Error('no second row');
    await userEvent.click(second);
    act(() => {
      width.set(false);
    });
    act(() => {
      width.set(true);
    });
    expect(document.querySelector('.well-panel')).not.toHaveAttribute('hidden');
    expect(document.querySelector('.stage')).toHaveClass('has-well');
    vi.unstubAllGlobals();
  });

  it('Escape in the editor does the same (F-462)', async () => {
    const button = await wellThenEditor();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('heading', { name: button.textContent })).toHaveFocus();
    vi.unstubAllGlobals();
  });

  it('picking another well while the editor has the place shows that well, and the editor is set aside (F-462)', async () => {
    await wellThenEditor();
    const second = within(screen.getByRole('table')).getAllByRole('button')[1];
    if (!second) throw new Error('no second row');
    await userEvent.click(second);
    expect(screen.getByRole('heading', { name: second.textContent })).toHaveFocus();
    expect(document.querySelector('.well-panel')).not.toHaveAttribute('hidden');
    expect(document.querySelector('.stage')).toHaveClass('has-well');
    vi.unstubAllGlobals();
  });

  it('where they fit side by side, the well stays open beside the editor', async () => {
    onShow(false);
    width.narrow = false;
    width.listeners.clear();
    vi.stubGlobal('matchMedia', (q: string) => width.query(q));
    show();
    const button = firstUwi();
    if (!button) throw new Error('no row');
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    expect(screen.getByRole('button', { name: 'Close the well' })).toBeVisible();
    vi.unstubAllGlobals();
  });
});
