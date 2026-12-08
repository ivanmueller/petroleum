// The workspace tabs and Save in the top bar (F3; F-456-14), on the made-up records, with no map.

import { readFileSync } from 'node:fs';

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import { ME } from './test/fakeAuth';
import type { ProductionSource } from './wells/production';
import { ONE_PANEL, Workspace } from './Workspace';
import { SAVED_IN_PAGE_NOTE } from './workspaces/workspaces';
import { FOUR_ROWS } from './test/rows';

const me = parseMe(ME('a'));
if (!me) throw new Error('the made-up account does not parse');

/** A stand-in for the browser's width query: narrow means the editor and the well share a place. */
const width = {
  narrow: false,
  query(q: string) {
    return {
      get matches() {
        return q === ONE_PANEL && width.narrow;
      },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
  },
};

beforeEach(() => {
  width.narrow = false;
  vi.stubGlobal('matchMedia', (q: string) => width.query(q));
  // jsdom lays nothing out: everything counts as on show, except what the style sheet hides when
  // the well's panel holds the shared place.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (
    this: HTMLElement,
  ) {
    const hidden = this.closest('[hidden]') !== null;
    return (hidden ? [] : [new DOMRect(0, 0, 10, 10)]) as unknown as DOMRectList;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const show = (production?: ProductionSource) => {
  render(
    <Workspace
      startColumn={FOUR_ROWS}
      me={me}
      onSignOut={() => undefined}
      mapboxToken={null}
      {...(production ? { productionSource: production } : {})}
    />,
  );
};

const bar = () => within(screen.getByRole('tablist', { name: 'Workspaces' }));
const tabs = () => bar().getAllByRole('tab');
const selected = () => tabs().find((t) => t.getAttribute('aria-selected') === 'true');
const save = () => screen.getByRole('button', { name: /^Save/ });
const firstUwi = () => {
  const b = within(screen.getByRole('table')).getAllByRole('button')[0];
  if (!b) throw new Error('no row');
  return b;
};
const eyeFor = (name: string) => screen.getByRole('button', { name: `Show ${name}` });
/** Wells shown in the workspace in force (off in every new one, F-468). */
const wellsOn = async () => {
  await userEvent.click(eyeFor('Wells'));
};
/** Wells on and the table opened (closed at the page's start, F-468). */
const wellsAndTable = async () => {
  await wellsOn();
  await userEvent.click(
    within(screen.getByRole('toolbar', { name: 'Map tools' })).getByRole('button', {
      name: 'Table',
    }),
  );
};

describe('the workspace tabs (F-456-14)', () => {
  it('start with one untitled workspace, its changes not saved', () => {
    show();
    expect(tabs()).toHaveLength(1);
    expect(selected()).toHaveTextContent('Untitled workspace');
    expect(within(tabs()[0] ?? document.body).getByLabelText('changes not saved')).toBeVisible();
    expect(save()).toHaveTextContent('Save');
    expect(save()).toBeEnabled();
  });

  it('the first workspace and a new one start with every layer off, the grid not among them (F-468)', async () => {
    show();
    const column = () => screen.getByRole('complementary', { name: 'Layers' });
    expect(within(column()).getAllByRole('button', { name: /^Show (?!the )/ })).toHaveLength(4);
    expect(eyeFor('Wells')).toHaveAttribute('aria-pressed', 'false');
    expect(eyeFor('Pipelines')).toHaveAttribute('aria-pressed', 'false');
    expect(eyeFor('Land sales')).toHaveAttribute('aria-pressed', 'false');
    expect(eyeFor('Formations')).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    expect(tabs()).toHaveLength(2);
    expect(selected()).toBe(tabs()[1]);
    expect(selected()).toHaveFocus();
    expect(within(column()).getAllByRole('button', { name: /^Show (?!the )/ })).toHaveLength(4);
    expect(eyeFor('Wells')).toHaveAttribute('aria-pressed', 'false');
    expect(eyeFor('Pipelines')).toHaveAttribute('aria-pressed', 'false');
    expect(eyeFor('Land sales')).toHaveAttribute('aria-pressed', 'false');
    expect(eyeFor('Formations')).toHaveAttribute('aria-pressed', 'false');
  });

  it('switching Wells on, in the first workspace or a new one, opens no well’s details (F-469-R1-01)', async () => {
    show();
    await wellsOn();
    expect(document.querySelector('.well-panel')).toBeNull();
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    await wellsOn();
    // The well's panel, and the segment's or parcel's in its place, share the class.
    expect(document.querySelector('.well-panel')).toBeNull();
  });

  it('the Township grid is shared by the workspaces and is never a change to save (F-468)', async () => {
    show();
    await userEvent.click(save());
    await userEvent.click(screen.getByRole('button', { name: 'Map settings' }));
    const grid = screen.getByRole('switch', { name: 'Township grid' });
    expect(grid).toBeChecked();
    await userEvent.click(grid);
    expect(grid).not.toBeChecked();
    expect(save()).toHaveTextContent('Saved');
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    expect(screen.getByRole('switch', { name: 'Township grid' })).not.toBeChecked();
    await userEvent.click(tabs()[0] ?? document.body);
    expect(screen.getByRole('switch', { name: 'Township grid' })).not.toBeChecked();
    expect(save()).toHaveTextContent('Saved');
  });

  it('each workspace keeps its own layers: a change in one is not in the other, and comes back', async () => {
    show();
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    await userEvent.click(eyeFor('Pipelines'));
    expect(eyeFor('Pipelines')).toHaveAttribute('aria-pressed', 'true');
    const [first, second] = tabs();
    if (!first || !second) throw new Error('two tabs');
    await userEvent.click(first);
    expect(eyeFor('Pipelines')).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(second);
    expect(eyeFor('Pipelines')).toHaveAttribute('aria-pressed', 'true');
  });

  it('Save turns to Saved and the dot goes; a change brings both back', async () => {
    show();
    await userEvent.click(save());
    expect(save()).toHaveTextContent('Saved');
    expect(save()).toBeDisabled();
    expect(within(selected() ?? document.body).queryByLabelText('changes not saved')).toBeNull();
    await userEvent.click(eyeFor('Pipelines'));
    expect(save()).toHaveTextContent('Save');
    expect(save()).toBeEnabled();
    expect(within(selected() ?? document.body).getByLabelText('changes not saved')).toBeVisible();
  });

  it('the first Save of the page says it is kept in this page only; a later one says nothing', async () => {
    show();
    await userEvent.click(save());
    expect(screen.getByRole('status')).toHaveTextContent(SAVED_IN_PAGE_NOTE);
    expect(SAVED_IN_PAGE_NOTE).toMatch(/this page only/);
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    // Hide the first note, then save the second workspace.
    screen.getByRole('status').textContent = '';
    await userEvent.click(save());
    expect(screen.getByRole('status')).not.toHaveTextContent(SAVED_IN_PAGE_NOTE);
  });

  it('picking a well is not a change to save, and the pick stays with its workspace', async () => {
    show();
    await wellsAndTable();
    await userEvent.click(save());
    const uwi = firstUwi().textContent;
    await userEvent.click(firstUwi());
    expect(screen.getByRole('region', { name: uwi })).toBeVisible();
    expect(save()).toHaveTextContent('Saved');
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    expect(screen.queryByRole('region', { name: uwi })).toBeNull();
    await userEvent.click(tabs()[0] ?? document.body);
    expect(screen.getByRole('region', { name: uwi })).toBeVisible();
  });

  it('closing the tab in force hands over to the one before, which takes the focus', async () => {
    show();
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    const middle = tabs()[1];
    await userEvent.click(middle ?? document.body);
    const closes = bar().getAllByRole('button', { name: 'Close Untitled workspace' });
    await userEvent.click(closes[1] ?? document.body);
    expect(tabs()).toHaveLength(2);
    expect(selected()).toBe(tabs()[0]);
    expect(selected()).toHaveFocus();
  });

  it('closing the only tab leaves one new untitled workspace', async () => {
    show();
    await userEvent.click(eyeFor('Pipelines'));
    await userEvent.click(bar().getByRole('button', { name: 'Close Untitled workspace' }));
    expect(tabs()).toHaveLength(1);
    expect(selected()).toHaveFocus();
    expect(eyeFor('Pipelines')).toHaveAttribute('aria-pressed', 'false');
  });

  it('All workspaces still says it is not built', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'All workspaces' }));
    expect(screen.getByRole('status')).toHaveTextContent('Workspaces are not built yet.');
  });

  it('the layer’s editor closes on a switch of workspace', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    expect(document.querySelector('.edit-layer')).not.toBeNull();
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    expect(document.querySelector('.edit-layer')).toBeNull();
  });

  it('closing a tab not in force leaves the editor of the one in force on show (F-456-14-D1-01)', async () => {
    width.narrow = true;
    show();
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    await wellsAndTable();
    await userEvent.click(firstUwi());
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    expect(document.querySelector('.well-panel')).toHaveAttribute('hidden');
    const closes = bar().getAllByRole('button', { name: 'Close Untitled workspace' });
    await userEvent.click(closes[0] ?? document.body);
    expect(screen.getByRole('heading', { name: 'Wells' })).toBeVisible();
    expect(document.querySelector('.well-panel')).toHaveAttribute('hidden');
  });

  it('the same well in two workspaces keeps no Production state across a switch (F-456-14-D1-02)', async () => {
    const signals: AbortSignal[] = [];
    const held: ProductionSource = {
      madeUp: true,
      wellProduction: (_uwi, signal) => {
        signals.push(signal);
        // Never answers: a request left pending, as a slow answer would be.
        return new Promise(() => undefined);
      },
    };
    show(held);
    await wellsAndTable();
    const uwi = firstUwi().textContent;
    await userEvent.click(firstUwi());
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    await wellsOn();
    await userEvent.click(firstUwi());
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    const asked = signals.length;
    expect(asked).toBeGreaterThan(0);
    await userEvent.click(tabs()[0] ?? document.body);
    // The first workspace's panel for the same well is on Overview, and the request it never made
    // is abandoned.
    expect(screen.getByRole('region', { name: uwi })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(signals[asked - 1]?.aborted).toBe(true);
  });

  it('closing a panel brought back by a switch does not focus a row another workspace picked (F-456-14-D1-03)', async () => {
    show();
    await wellsAndTable();
    const rows = within(screen.getByRole('table')).getAllByRole('button');
    const [a] = rows;
    if (!a) throw new Error('no row');
    await userEvent.click(a);
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    await wellsOn();
    const b = within(screen.getByRole('table')).getAllByRole('button')[1];
    if (!b) throw new Error('no second row');
    await userEvent.click(b);
    await userEvent.click(tabs()[0] ?? document.body);
    await userEvent.click(screen.getByRole('button', { name: 'Close the well' }));
    const rowB = within(screen.getByRole('table')).getAllByRole('button')[1];
    expect(rowB).not.toHaveFocus();
  });

  it('keeps nothing in the browser’s storage', async () => {
    const local = vi.spyOn(Storage.prototype, 'setItem');
    show();
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    await userEvent.click(eyeFor('Pipelines'));
    await userEvent.click(save());
    expect(local).not.toHaveBeenCalled();
  });

  it('switching keeps the layers column and the legend as they were, and the editor still closes (F-456-14-R1-03, F-491)', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    await userEvent.click(bar().getByRole('button', { name: 'New workspace' }));
    expect(document.querySelector('.edit-layer')).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Layers' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Legend' })).toBeVisible();
    await userEvent.click(tabs()[0] ?? document.body);
    expect(screen.getByRole('complementary', { name: 'Layers' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Legend' })).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('the style sheet of the workspace tabs (F-456-14)', () => {
  const css = readFileSync('src/styles/app.css', 'utf8');
  const block = (start: string) => {
    const at = css.indexOf(start);
    if (at < 0) throw new Error(`no ${start}`);
    let depth = 0;
    for (let i = css.indexOf('{', at); i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      if (css[i] === '}') depth -= 1;
      if (depth === 0) return css.slice(at, i + 1);
    }
    throw new Error(`${start} is not closed`);
  };

  it('keeps New workspace at phone width, as the board (F-456-14-R1-01)', () => {
    expect(block('@media (max-width: 760px)')).not.toMatch(/addtab/);
  });

  it('a close button cannot be pressed while unseen, and a touch screen shows them all (F-456-14-R1-02)', () => {
    expect(block('.wt-x {')).toMatch(/opacity: 0;[\s\S]*pointer-events: none;/);
    const touch = block('@media (hover: none)');
    expect(touch).toMatch(/\.wt-x[\s\S]*opacity: 1;[\s\S]*pointer-events: auto;/);
  });
});
