import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import { ME } from './test/fakeAuth';
import { Workspace } from './Workspace';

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
    const hidden = phone && this.closest('.toolbar, .layers-panel.has-editor') !== null;
    return (hidden ? [] : [new DOMRect(0, 0, 10, 10)]) as unknown as DOMRectList;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

const show = () => {
  render(<Workspace me={me} onSignOut={() => undefined} mapboxToken={null} />);
};
const tableButton = () =>
  within(screen.getByRole('toolbar', { name: 'Map tools' })).getByRole('button', {
    name: 'Table',
  });

describe('the table in the workspace (F-456-7)', () => {
  it('is open at first, as the board draws it, and the toolbar’s Table button closes and opens it', async () => {
    onShow(false);
    show();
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
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'View the data' }));
    expect(screen.getByRole('region', { name: 'Table' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    expect(screen.getByRole('button', { name: 'More for Wells' })).toHaveFocus();
  });

  it('at phone width, closing the table it opened with goes to the panel’s tab, not the hidden toolbar (F-456-7-D1-02)', async () => {
    onShow(true);
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    expect(screen.getByRole('tab', { name: 'Legend' })).toHaveFocus();
  });

  it('at phone width, with the layer’s editor in the panel’s place, Close goes to the editor (F-456-7-R1-01)', async () => {
    onShow(true);
    show();
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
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
