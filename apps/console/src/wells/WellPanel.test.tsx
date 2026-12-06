import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { OilMonth, WellRow } from './answer';
import { MADE_UP_SOURCE_META } from './madeUp';
import {
  addMonths,
  type ProductionAnswer,
  type ProductionMonth,
  type ProductionSource,
} from './production';
import { preliminaryText, WellPanel, type PickedWell } from './WellPanel';

const row = (over: Partial<WellRow> = {}): WellRow => ({
  uwi: '100/00-00-001-01W0/00',
  licenceNumber: 'X010000',
  wellName: 'Made-up 001',
  licensee: 'Example Energy Ltd.',
  statusClass: 'producing',
  spudDate: '2019-04-12',
  totalDepthM: 2345,
  surface: [-114, 54],
  path: null,
  fieldName: 'Example Lake',
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  ...over,
});

const oilMonth = (oil: number | null, preliminary = true): OilMonth => ({
  month: '2026-10',
  unit: 'm3',
  preliminary,
  loadedOn: '2026-11-30',
  oil: new Map([['100/00-00-001-01W0/00', oil]]),
});

const picked = (over: Partial<PickedWell> = {}): PickedWell => ({
  row: row(),
  source: MADE_UP_SOURCE_META,
  madeUp: true,
  oilMonth: oilMonth(312),
  ...over,
});

const month = (m: string, oil: number | null): ProductionMonth => ({
  month: m,
  oil,
  gas: 4,
  water: null,
  condensate: null,
  hours: null,
});

const twelve = (oil: (i: number) => number | null) =>
  Array.from({ length: 12 }, (_, i) => month(addMonths('2025-11', i), oil(i)));

const production = (
  months: ProductionMonth[],
  extra: Partial<ProductionAnswer> = {},
): ProductionAnswer => ({
  source: {
    name: 'Made-up production',
    loadedAt: '2026-11-30T16:00:00Z',
    firstMonth: months[0]?.month ?? null,
    lastMonth: months[months.length - 1]?.month ?? null,
    revision: null,
  },
  units: { oil: 'm3', gas: 'e3m3', water: 'm3', condensate: 'm3' },
  months,
  notRead: [],
  ...extra,
});

/** A source whose answers the test releases one by one. */
function held() {
  const asked: {
    uwi: string;
    signal: AbortSignal;
    resolve: (a: ProductionAnswer) => void;
    reject: (e: unknown) => void;
  }[] = [];
  const source: ProductionSource = {
    madeUp: true,
    wellProduction: (uwi, signal) =>
      new Promise((resolve, reject) => {
        asked.push({ uwi, signal, resolve, reject });
      }),
  };
  return { source, asked };
}

function show(p: PickedWell = picked(), source: ProductionSource = held().source, more = {}) {
  const props = {
    picked: p,
    production: source,
    canZoom: true,
    zoomReason: undefined,
    headingRef: createRef<HTMLHeadingElement>(),
    onZoom: vi.fn(),
    onNotBuilt: vi.fn(),
    onClose: vi.fn(),
    ...more,
  };
  const r = render(<WellPanel {...props} />);
  return { ...r, props };
}

const overview = () => screen.getByRole('tabpanel');

describe('the well’s panel: Overview (F-456-8)', () => {
  it('names the well, its status, and the board’s rows from the picked row', () => {
    show();
    expect(screen.getByRole('heading', { name: '100/00-00-001-01W0/00' })).toBeVisible();
    expect(screen.getByText('Producing or injecting')).toBeVisible();
    expect(screen.getByText('Made-up records')).toBeVisible();
    const panel = within(overview());
    expect(panel.getByText('Example Energy Ltd.')).toBeVisible();
    expect(panel.getByText('X010000')).toBeVisible();
    expect(panel.getByText('Example Lake')).toBeVisible();
    expect(panel.getByText('2019-04-12')).toBeVisible();
    expect(panel.getByText('2,345 m')).toBeVisible();
    expect(panel.getByText('Oil, Oct 2026')).toBeVisible();
    expect(panel.getByText('312 m³, preliminary')).toBeVisible();
  });

  it('keeps the dates of the answer the well came from beside its values (F-456-8-D1-03)', () => {
    show();
    expect(
      within(overview()).getByText(
        'File of 15 Jan 2026, loaded 16 Jan 2026 (made up); oil loaded 30 Nov 2026',
      ),
    ).toBeVisible();
  });

  it('a zero oil is 0, an unknown one is never 0, and a month not preliminary is not called so', () => {
    const { unmount } = show(picked({ oilMonth: oilMonth(0, false) }));
    expect(within(overview()).getByText('0 m³')).toBeVisible();
    unmount();
    show(picked({ oilMonth: oilMonth(null) }));
    expect(within(overview()).getByText('—, not known')).toBeVisible();
  });

  it('leaves the oil out on a source without a month of oil (gap G1)', () => {
    show(picked({ oilMonth: undefined }));
    expect(within(overview()).queryByText(/^Oil,/)).toBeNull();
  });

  it('a well not drilled says so; elsewhere a value missing is a dash', () => {
    const { unmount } = show(
      picked({ row: row({ statusClass: 'licensed', spudDate: null, totalDepthM: null }) }),
    );
    expect(within(overview()).getAllByText('—, not drilled')).toHaveLength(2);
    unmount();
    show(picked({ row: row({ licensee: null, fieldName: null, spudDate: null }) }));
    expect(within(overview()).getAllByText('—')).toHaveLength(3);
  });
});

describe('the well’s panel: Production (F-456-8)', () => {
  it('is asked for only when the tab is shown, once, and draws twelve months', async () => {
    const { source, asked } = held();
    show(picked(), source);
    expect(asked).toHaveLength(0);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    expect(asked).toHaveLength(1);
    expect(screen.getByText('Loading the production…')).toBeVisible();
    await act(async () => {
      asked[0]?.resolve(
        production(
          twelve((i) => 100 + i),
          { preliminary: ['2026-09', '2026-10'] },
        ),
      );
      await Promise.resolve();
    });
    expect(screen.getByText('Oil by month, m³')).toBeVisible();
    expect(screen.getByText('Last two preliminary')).toBeVisible();
    expect(
      screen.getByText('Made-up production: production to Oct 2026, loaded 30 Nov 2026 (made up)'),
    ).toBeVisible();
    const chart = screen.getByRole('img');
    expect(chart.querySelectorAll('.oil-bar')).toHaveLength(12);
    expect(chart.querySelectorAll('.oil-bar.preliminary')).toHaveLength(2);
    await userEvent.click(screen.getByRole('tab', { name: 'Overview' }));
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    expect(asked).toHaveLength(1);
  });

  it('never draws or counts a month not read, unknown or not reported, and lists each', async () => {
    const months = twelve((i) => (i === 7 ? null : i === 11 ? 1000 : 100)).filter(
      (m) => m.month !== '2026-03' && m.month !== '2026-05',
    );
    const { source, asked } = held();
    show(picked(), source);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    await act(async () => {
      asked[0]?.resolve(production(months, { notRead: ['2026-03'] }));
      await Promise.resolve();
    });
    const chart = screen.getByRole('img');
    expect(chart.querySelectorAll('.oil-bar')).toHaveLength(9);
    for (const m of ['2026-03', '2026-05', '2026-06'])
      expect(chart.querySelector(`[data-month="${m}"] .oil-bar`)).toBeNull();
    // The scale is set by known volumes only: the largest is full height.
    expect(chart.querySelector<HTMLElement>('[data-month="2026-10"] .oil-bar')?.style.height).toBe(
      '92px',
    );
    expect(chart).toHaveAccessibleName(
      /Mar 2026 not read, Apr 2026 100, May 2026 not reported, Jun 2026 not known/,
    );
    expect(screen.getByText('Not read: Mar 2026.')).toBeVisible();
    expect(screen.getByText('Oil not known: Jun 2026.')).toBeVisible();
    expect(screen.getByText('Not reported: May 2026.')).toBeVisible();
    // No preliminary month named by the answer: no tag (gap G3 on real data).
    expect(screen.queryByText(/preliminary/i)).toBeNull();
  });

  it('the unit is the answer’s, not one written in the app', async () => {
    const { source, asked } = held();
    show(picked(), source);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    await act(async () => {
      asked[0]?.resolve({
        ...production(twelve(() => 3)),
        units: { oil: 'bbl', gas: 'e3m3', water: 'm3', condensate: 'm3' },
      });
      await Promise.resolve();
    });
    expect(screen.getByText('Oil by month, bbl')).toBeVisible();
  });

  it('"No production reported" when the answer holds no month, or every month is 0', async () => {
    const { source, asked } = held();
    const { unmount } = show(picked({ row: row({ statusClass: 'suspended' }) }), source);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    await act(async () => {
      asked[0]?.resolve(
        production(twelve(() => 0).map((m) => ({ ...m, gas: 0, water: 0, condensate: 0 }))),
      );
      await Promise.resolve();
    });
    expect(
      screen.getByText(
        /No production reported: this well is suspended\. The oil of every month from Nov 2025 to Oct 2026 is 0 m³\./,
      ),
    ).toBeVisible();
    expect(screen.queryByRole('img')).toBeNull();
    unmount();
    const second = held();
    show(picked({ row: row({ statusClass: 'licensed' }) }), second.source);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    await act(async () => {
      second.asked[0]?.resolve(production([]));
      await Promise.resolve();
    });
    expect(
      screen.getByText('No production reported: this well is licensed, not drilled.'),
    ).toBeVisible();
  });

  it('never says "No production reported" over months not read (F-456-8-D1-02)', async () => {
    const { source, asked } = held();
    show(picked(), source);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    await act(async () => {
      asked[0]?.resolve(production([], { notRead: ['2026-10'] }));
      await Promise.resolve();
    });
    expect(screen.queryByText(/No production reported/)).toBeNull();
    expect(screen.getByText('Not read: Oct 2026.')).toBeVisible();
  });

  it('a failure says so, with Try again, which asks again', async () => {
    const { source, asked } = held();
    show(picked(), source);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    await act(async () => {
      asked[0]?.reject(new Error('down'));
      await Promise.resolve();
    });
    expect(screen.getByText(/The production could not be loaded\./)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(asked).toHaveLength(2);
    expect(asked[0]?.signal.aborted).toBe(true);
  });

  it('closing stops the request, and its answer is never shown', async () => {
    const { source, asked } = held();
    const { unmount } = show(picked(), source);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    unmount();
    expect(asked[0]?.signal.aborted).toBe(true);
  });
});

describe('the well’s panel: zeros, preliminary months and no load (F-456-8, round 1)', () => {
  const open = async (a: ProductionAnswer) => {
    const { source, asked } = held();
    show(picked({ row: row({ statusClass: 'suspended' }) }), source);
    await userEvent.click(screen.getByRole('tab', { name: 'Production' }));
    await act(async () => {
      asked[0]?.resolve(a);
      await Promise.resolve();
    });
  };

  it('keeps the Preliminary tag beside an all-zero summary (F-456-8-R1-04)', async () => {
    await open(
      production(
        twelve(() => 0).map((m) => ({ ...m, gas: 0, water: 0, condensate: 0 })),
        { preliminary: ['2026-09', '2026-10'] },
      ),
    );
    expect(screen.getByText(/No production reported/)).toBeVisible();
    expect(screen.getByText('Last two preliminary')).toBeVisible();
  });

  it('zero oil with gas above 0 is no oil, never no production (F-456-8-R1-05)', async () => {
    await open(production(twelve(() => 0)));
    expect(screen.queryByText(/No production reported/)).toBeNull();
    expect(
      screen.getByText(
        'No oil reported. The oil of every month from Nov 2025 to Oct 2026 is 0 m³.',
      ),
    ).toBeVisible();
  });

  it('an answer with no load shows no date (F-456-8-R1-06)', async () => {
    const a = production([]);
    await open({ ...a, source: { ...a.source, loadedAt: null } });
    expect(screen.getByText('Made-up production: not loaded (made up)')).toBeVisible();
    expect(screen.queryByText(/1969|1970/)).toBeNull();
  });
});

describe('the well’s panel: its buttons (F-456-8)', () => {
  it('Zoom to well flies there; without a map or a point it is off and says why', async () => {
    const { props, unmount } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Zoom to well' }));
    expect(props.onZoom).toHaveBeenCalledOnce();
    unmount();
    show(picked(), held().source, { canZoom: false, zoomReason: 'The map cannot be shown' });
    const zoom = screen.getByRole('button', { name: 'Zoom to well' });
    expect(zoom).toBeDisabled();
    expect(zoom).toHaveAttribute('title', 'The map cannot be shown');
  });

  it('Open the record says the well’s page is not built', async () => {
    const { props } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Open the record' }));
    expect(props.onNotBuilt).toHaveBeenCalledWith('The well’s page is not built yet.');
  });

  it('Close the well and Escape close it', async () => {
    const { props } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Close the well' }));
    expect(props.onClose).toHaveBeenCalledOnce();
    await userEvent.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });
});

describe('the tag over the chart says what the answer marks', () => {
  const w = (marked: string[]) =>
    Array.from({ length: 12 }, (_, i) => {
      const m = addMonths('2025-11', i);
      return {
        month: m,
        value: { kind: 'known' as const, oil: 1 },
        preliminary: marked.includes(m),
      };
    });
  it('the last month, the last two, or the months named', () => {
    expect(preliminaryText(w([]))).toBeNull();
    expect(preliminaryText(w(['2026-10']))).toBe('Last month preliminary');
    expect(preliminaryText(w(['2026-09', '2026-10']))).toBe('Last two preliminary');
    expect(preliminaryText(w(['2026-08', '2026-09', '2026-10']))).toBe('Last 3 preliminary');
    expect(preliminaryText(w(['2026-01']))).toBe('Preliminary: Jan 2026');
  });
});
