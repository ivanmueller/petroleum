import { readFileSync } from 'node:fs';

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import { ME } from './test/fakeAuth';
import { PHONE, Workspace } from './Workspace';
import { FOUR_ROWS } from './test/rows';

const me = parseMe(ME('a'));
if (!me) throw new Error('the made-up account does not parse');

/** The browser's width: phone or not, as the test says. */
const width = { phone: false };

beforeEach(() => {
  width.phone = false;
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === PHONE && width.phone,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  // jsdom lays nothing out: everything counts as on show but what is hidden.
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

const start = () => {
  render(
    <Workspace startColumn={FOUR_ROWS} me={me} onSignOut={() => undefined} mapboxToken={null} />,
  );
};
const column = () => screen.queryByRole('complementary', { name: 'Layers' });

describe('the layers column and the legend’s button (F-491)', () => {
  it('starts with the column on show and the legend closed; each layer has its eye', () => {
    start();
    const layers = column();
    expect(layers).not.toBeNull();
    if (!layers) return;
    expect(within(layers).getByRole('heading', { name: 'Layers' })).toBeVisible();
    for (const name of ['Wells', 'Formations', 'Land sales', 'Pipelines']) {
      const eye = within(layers).getByRole('button', { name: `Show ${name}` });
      expect(eye).toHaveAttribute('aria-pressed', 'false');
      expect(eye).toHaveAttribute('title', `Show ${name}`);
    }
    expect(screen.getByRole('button', { name: 'Legend' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('region', { name: 'Legend' })).toBeNull();
    expect(document.querySelector('.work')).toHaveClass('has-column');
  });

  it('an eye pressed shows its layer, and its title then says Hide', async () => {
    start();
    const eye = screen.getByRole('button', { name: 'Show Pipelines' });
    await userEvent.click(eye);
    expect(eye).toHaveAttribute('aria-pressed', 'true');
    expect(eye).toHaveAttribute('title', 'Hide Pipelines');
  });

  it('Hide the layers, at the column’s foot, hides it and gives the focus to Show the layers on the map, which brings it back', async () => {
    start();
    await userEvent.click(screen.getByRole('button', { name: 'Hide the layers' }));
    expect(column()).toBeNull();
    expect(document.querySelector('.work')).not.toHaveClass('has-column');
    const showLayers = screen.getByRole('button', { name: 'Show the layers' });
    expect(showLayers).toHaveFocus();
    expect(showLayers).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(showLayers);
    expect(column()).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Hide the layers' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Show the layers' })).toBeNull();
  });

  it('the legend’s button opens and closes it; Escape in it closes it and gives the focus back', async () => {
    start();
    const button = screen.getByRole('button', { name: 'Legend' });
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const legend = screen.getByRole('region', { name: 'Legend' });
    expect(document.querySelector('.work')).toHaveClass('has-legend');
    within(legend).getByRole('button', { name: 'Close the legend' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Legend' })).toBeNull();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.click(button);
    expect(screen.queryByRole('region', { name: 'Legend' })).toBeNull();
  });

  it('keeps the layer’s editor open while the column is hidden, and its Close then goes to Show the layers', async () => {
    start();
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hide the layers' }));
    const editor = document.querySelector<HTMLElement>('.edit-layer');
    expect(editor).not.toBeNull();
    if (!editor) return;
    await userEvent.click(within(editor).getByRole('button', { name: 'Close' }));
    expect(document.querySelector('.edit-layer')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show the layers' })).toHaveFocus();
  });

  it('marks the work area while the table is open, so the phone’s column can stop above it (F-491-R1-02)', async () => {
    start();
    const toolbar = screen.getByRole('toolbar', { name: 'Map tools' });
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Table' }));
    expect(document.querySelector('.work')).toHaveClass('has-table');
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    expect(document.querySelector('.work')).not.toHaveClass('has-table');
  });

  it('at phone width the column starts hidden, behind Show the layers', () => {
    width.phone = true;
    start();
    expect(column()).toBeNull();
    expect(screen.getByRole('button', { name: 'Show the layers' })).toBeVisible();
  });
});

describe('the style sheet of the layers column (F-491)', () => {
  const css = readFileSync('src/styles/app.css', 'utf8');

  it('shows a row’s eye and menu on hover or focus, a hidden layer’s eye always, and all where nothing hovers', () => {
    expect(css).toContain('.layer-row .hv {\n  opacity: 0;\n}');
    expect(css).toContain('.layer-row:focus-within .hv');
    expect(css).toContain(".layer-row .hv[aria-pressed='false']");
    expect(css).toMatch(/@media \(hover: none\) \{\s*\.layer-row \.hv \{\s*opacity: 1;/);
  });

  it('opens the layer’s editor beside the column, and beside the legend while it is open, inside the window (F-501, F-491-R1-01)', () => {
    expect(css).toMatch(
      /\.edit-layer \{[^}]*left: var\(--edge\);[^}]*width: min\(288px, calc\(100% - var\(--edge\) - 12px\)\);/,
    );
    expect(css).toMatch(
      /\.work\.has-legend \.edit-layer:not\(\.attached\) \{\s*left: max\(var\(--edge\), min\(calc\(var\(--edge\) \+ 296px\), calc\(100% - 300px\)\)\);/,
    );
    // At phone width the editor keeps its place at the bottom, the legend open or not.
    const phone = css.slice(css.indexOf('@media (max-width: 760px)'));
    expect(phone).toMatch(
      /\.edit-layer,\s*\.work\.has-legend \.edit-layer:not\(\.attached\) \{[^}]*left: 8px;/,
    );
  });

  it('starts the legend and the map’s corner past the attached editor, where the three fit and no well is open (F-505)', () => {
    expect(css).toMatch(
      /@media \(min-width: 936px\) \{\s*\.work\.has-column:not\(\.has-well\):has\(\.edit-layer\.attached\) \{\s*--edge: 651px;/,
    );
    expect(css).not.toMatch(/:has\(\.add-layer/);
  });

  it('at phone width, stops the open column above the base map’s credit, and hides the legend’s button with the legend while a detail panel is open (F-491-R1-02, R1-03)', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 760px)'));
    expect(phone).toMatch(/\.layers-column \{[^}]*bottom: 56px;/);
    // The phone's column keeps the 70 % glass (F-493-R1-01).
    expect(/\.layers-column \{[^}]*bottom: 56px;[^}]*\}/.exec(phone)?.[0]).not.toContain(
      '--glass-no-filter',
    );
    expect(phone).toMatch(/\.wells-table \{\s*height: 45%;/);
    expect(phone).toMatch(/\.work\.has-table \.layers-column \{\s*bottom: calc\(45% \+ 56px\);/);
    expect(phone).toMatch(/\.work\.has-well \.legend-box \{\s*display: none;/);
  });

  it('keeps the switches of the editors and Map settings drawn, their state shown (F-491-BOT-01)', () => {
    expect(css).toMatch(/\.switch \.track \{[^}]*background: var\(--line-strong\);/);
    expect(css).toMatch(
      /\.switch\[aria-checked='true'\] \.track \{\s*background: var\(--action\);/,
    );
    expect(css).toMatch(/\.switch\[aria-checked='true'\] \.knob \{\s*left: 14px;/);
  });

  it('greys the eyes and the hide button only under the pointer, never as pressed or open, and sizes the hide button as the corner buttons (F-493)', () => {
    expect(css).toMatch(
      /\.layer-row \.eye,\s*\.layer-row \.eye\[aria-pressed\],\s*\.side-toggle,\s*\.side-toggle\[aria-expanded\] \{\s*background: transparent;/,
    );
    expect(css).toMatch(
      /\.layer-row \.eye:hover,\s*\.side-toggle:hover \{\s*background: var\(--tint\);/,
    );
    expect(css).not.toMatch(/\.eye\[aria-pressed='false'\] \{/);
    expect(css).toMatch(/\.side-toggle \{\s*width: 36px;\s*height: 36px;/);
    expect(css).toMatch(/\.corner-button \{\s*width: 36px;\s*height: 36px;/);
    expect(css).toMatch(/\.column-foot \{[^}]*padding: 8px 12px 12px;/);
    expect(css).toMatch(/\.map-corner \{[^}]*bottom: 12px;/);
  });

  it('gives the column the plainer fill where nothing blurs, after its own fills so it wins (F-493-R2-01)', () => {
    const own = css.indexOf('.sat .layers-column {');
    const fallback = css.indexOf(
      '@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {\n  .layers-column,',
    );
    expect(own).toBeGreaterThan(-1);
    expect(fallback).toBeGreaterThan(own);
    expect(css.slice(fallback, css.indexOf('\n}\n', fallback))).toContain(
      'background: var(--glass-no-filter);',
    );
    // Nothing later sets the column's fill again outside a media rule's own column rule.
    expect(css.slice(css.indexOf('\n}\n', fallback))).not.toMatch(
      /\.layers-column \{[^}]*background:/,
    );
  });

  it('fills the column with its own glass token, and keeps the base map’s credit past it', () => {
    expect(css).toMatch(/\.layers-column \{[^}]*background: var\(--glass-column\);/);
    expect(css).toMatch(
      /\.stage \.mapboxgl-ctrl-bottom-left \{\s*left: calc\(var\(--edge\) \+ 44px\);/,
    );
    expect(css).toMatch(
      /\.work:not\(\.has-column\) \.stage \.mapboxgl-ctrl-bottom-left \{\s*left: calc\(var\(--edge\) \+ 88px\);/,
    );
  });
});
