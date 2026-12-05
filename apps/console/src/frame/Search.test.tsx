import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WellRow, WellsAnswer } from '../wells/answer';
import type { WellFilter } from '../wells/filters';
import { MADE_UP_SOURCE_META } from '../wells/madeUp';
import { Search } from './Search';

// Made-up wells only: section 00, meridian W0, licences beginning with X.
const well = (n: number, over: Partial<WellRow> = {}): WellRow => ({
  uwi: `100/00-00-${String(n).padStart(3, '0')}-01W0/00`,
  licenceNumber: `X${String(10_000 + n).padStart(6, '0')}`,
  wellName: `Made-up ${String(n).padStart(3, '0')}`,
  licensee: 'Example Energy Ltd.',
  statusClass: 'producing',
  spudDate: '2020-05-01',
  totalDepthM: 1500,
  surface: [-114, 53],
  path: null,
  fieldName: null,
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  ...over,
});

const layerOf = (wells: WellRow[]): WellsAnswer => ({
  source: MADE_UP_SOURCE_META,
  formations: [],
  truncated: false,
  wells,
});

const WELLS = [
  ...Array.from({ length: 10 }, (_, i) => well(i + 1)),
  well(11, { licensee: 'Demo Oil Ltd.', wellName: 'Demo side 011' }),
];

function show(
  over: {
    layer?: WellsAnswer | null;
    filters?: WellFilter[];
    on?: boolean;
    mapMissing?: boolean;
  } = {},
) {
  const onPickWell = vi.fn();
  const onPickOperator = vi.fn();
  render(
    <>
      <Search
        layer={over.layer === undefined ? layerOf(WELLS) : over.layer}
        madeUp
        filters={over.filters ?? []}
        on={over.on ?? true}
        mapMissing={over.mapMissing ?? false}
        onPickWell={onPickWell}
        onPickOperator={onPickOperator}
      />
      <button type="button">Elsewhere</button>
      <textarea aria-label="Notes" />
    </>,
  );
  return { onPickWell, onPickOperator };
}

const box = () => screen.getByRole('combobox', { name: 'Search wells, licences and operators' });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    new DOMRect(0, 0, 10, 10),
  ] as unknown as DOMRectList);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the search (F-456-9)', () => {
  it('is a closed combobox until something is typed, and says what it does not search', () => {
    show();
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    expect(box()).toHaveAttribute('placeholder', 'Search wells, licences, operators');
    expect(box()).toHaveAttribute('maxlength', '100');
  });

  it('lists wells and operators in two groups, with the totals and the layer’s dates', async () => {
    show();
    await userEvent.type(box(), 'made-up');
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    const wells = screen.getByRole('group', { name: /Wells/ });
    expect(within(wells).getAllByRole('option')).toHaveLength(8);
    expect(wells).toHaveTextContent('8 of 10; type more to narrow');
    expect(screen.queryByRole('group', { name: /Operators/ })).toBeNull();
    expect(
      screen.getByText(/Made-up wells: File of 15 Jan 2026, loaded 16 Jan 2026 \(made up\)/),
    ).toBeVisible();
  });

  it('says so when nothing matches, and that place names are not searched', async () => {
    show();
    await userEvent.type(box(), 'Calgary');
    expect(
      screen.getByText('No well, licence or operator matches. Place names are not searched.', {
        selector: 'p',
      }),
    ).toBeVisible();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('Enter picks the first result when no other was moved to', async () => {
    const { onPickWell } = show();
    await userEvent.type(box(), 'X010003{Enter}');
    expect(onPickWell).toHaveBeenCalledTimes(1);
    expect(onPickWell.mock.calls[0]?.[0]).toEqual(WELLS[2]);
    expect(onPickWell.mock.calls[0]?.[2]).toBe(box());
    expect(box()).toHaveValue('');
    expect(box()).toHaveAttribute('aria-expanded', 'false');
  });

  it('the arrows move through both groups and wrap; Enter picks the one moved to', async () => {
    const { onPickOperator, onPickWell } = show();
    await userEvent.type(box(), 'demo');
    // One well (its name) and one operator.
    await userEvent.keyboard('{ArrowDown}');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(box()).toHaveAttribute('aria-activedescendant', options[0]?.id);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowDown}');
    expect(box()).toHaveAttribute('aria-activedescendant', options[1]?.id);
    await userEvent.keyboard('{ArrowDown}');
    expect(box()).toHaveAttribute('aria-activedescendant', options[0]?.id);
    await userEvent.keyboard('{ArrowUp}{Enter}');
    expect(onPickOperator).toHaveBeenCalledWith('Demo Oil Ltd.');
    expect(onPickWell).not.toHaveBeenCalled();
  });

  it('scrolls the option moved to into view (F-456-9-D1-03)', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      show();
      await userEvent.type(box(), 'made-up{ArrowUp}');
      expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' });
    } finally {
      // jsdom has none of its own.
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('Escape closes the list, and a second Escape clears the field', async () => {
    show();
    await userEvent.type(box(), 'made-up{Escape}');
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    expect(box()).toHaveValue('made-up');
    await userEvent.keyboard('{Escape}');
    expect(box()).toHaveValue('');
  });

  it('a click picks an operator and keeps the field focused', async () => {
    const { onPickOperator } = show();
    await userEvent.type(box(), 'example');
    await userEvent.click(screen.getByRole('option', { name: /Example Energy Ltd\./ }));
    expect(onPickOperator).toHaveBeenCalledWith('Example Energy Ltd.');
    expect(box()).toHaveFocus();
  });

  it('closes when the focus leaves it', async () => {
    show();
    await userEvent.type(box(), 'made-up');
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(box()).toHaveAttribute('aria-expanded', 'false');
  });

  it('"/" takes the focus to the search, but not while typing in another field', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    await userEvent.keyboard('/');
    expect(box()).toHaveFocus();
    expect(box()).toHaveValue('');
    await userEvent.click(screen.getByRole('textbox', { name: 'Notes' }));
    await userEvent.keyboard('/');
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('/');
  });

  it('says why a found well cannot be drawn: filters, the layer off, no map (F-456-9-D1-02)', async () => {
    show({ filters: [{ kind: 'operator', values: ['Demo Oil Ltd.'] }] });
    await userEvent.type(box(), 'X010001');
    expect(screen.getByRole('option', { name: /X010001/ })).toHaveTextContent(
      'Hidden by the layer’s filters',
    );
  });

  it('gives no reason for a well that is drawn, only outside the view', async () => {
    show();
    await userEvent.type(box(), 'X010001');
    const option = screen.getByRole('option', { name: /X010001/ });
    expect(option).not.toHaveTextContent(/Hidden|is off|cannot be shown/);
  });

  it('says the layer is off', async () => {
    show({ on: false });
    await userEvent.type(box(), 'X010001');
    expect(screen.getByRole('option', { name: /X010001/ })).toHaveTextContent(
      'The Wells layer is off',
    );
  });

  it('says the map cannot be shown', async () => {
    show({ mapMissing: true });
    await userEvent.type(box(), 'X010001');
    expect(screen.getByRole('option', { name: /X010001/ })).toHaveTextContent(
      'The map cannot be shown',
    );
  });

  it('is switched off without the whole layer: a search on real data waits for its route', async () => {
    show({ layer: null });
    expect(box()).toBeDisabled();
    expect(box()).toHaveAccessibleDescription(/waits for its route/);
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    await userEvent.keyboard('/');
    expect(box()).not.toHaveFocus();
  });
});
