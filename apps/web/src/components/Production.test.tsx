import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mockApi } from '../test/api';
import {
  FormationProduction,
  FormationProductionAbout,
  monthLabel,
  NotReadList,
  notReadText,
  productionTotal,
  productSeries,
  seriesPath,
  volumeText,
  WellProduction,
  type ProductionAnswer,
} from './Production';

// Monthly production on the oil and gas map (F-252 step 3). Made-up volumes only.

const SOURCE = {
  name: 'Petrinex public data, Conventional Volumetric Data, © Government of Alberta',
  loadedAt: '2026-11-20T22:00:00.000Z',
  firstMonth: '2026-06',
  lastMonth: '2026-09',
};
const WELL: ProductionAnswer = {
  source: SOURCE,
  months: [
    { month: '2026-06', oil: 400, gas: 90.5, water: null, condensate: null, hours: 700 },
    // No line in July: the well reported nothing that month.
    { month: '2026-08', oil: 310.5, gas: 80, water: null, condensate: null, hours: 744 },
    { month: '2026-09', oil: 250, gas: 70, water: null, condensate: null, hours: 720 },
  ],
};
const UWI = '00/11-23-030-27W4/2';
const WELL_PATH = `GET /petroleum/production/well?organization_id=org-a&uwi=${encodeURIComponent(UWI)}`;
const FORMATION_PATH =
  'GET /petroleum/production/formation?organization_id=org-a&formation=duvernay';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reading the months', () => {
  it('lays a product over every month of the load, empty where there is no line', () => {
    const oil = productSeries(WELL, 'oil');
    expect(oil.months).toEqual(['2026-06', '2026-07', '2026-08', '2026-09']);
    expect(oil.values).toEqual([400, null, 310.5, 250]);
    expect(oil.total).toBe(960.5);
    expect(oil.any).toBe(true);
    expect(productSeries(WELL, 'water').any).toBe(false);
  });

  it('breaks the line where a month has no value', () => {
    const path = seriesPath([400, null, 200, 0], 400);
    // Two pen-downs: before and after the empty month; the highest month near the top.
    expect(path.match(/M/g)).toHaveLength(2);
    expect(path.startsWith('M0 2')).toBe(true);
    expect(path.endsWith('L260 39')).toBe(true);
  });

  it('draws a month alone between empty ones as a dot', () => {
    expect(seriesPath([null, 400, null, 200, 100], 400)).toBe('M65 2L65 2M195 20.5L260 29.8');
  });

  it('writes months and volumes for reading', () => {
    expect(monthLabel('2026-08')).toBe('Aug 2026');
    expect(volumeText(310.5)).toBe('311');
    expect(volumeText(12.345)).toBe('12.3');
    expect(volumeText(123456)).toBe('123,456');
  });
});

describe('WellProduction', () => {
  const props = { uwis: [UWI], organizationId: 'org-a', token: 'token' };

  it("shows a chart per product the well has, its latest month, and Petrinex's credit", async () => {
    mockApi({ [WELL_PATH]: () => Response.json(WELL) });
    render(<WellProduction {...props} />);
    expect(screen.getByText('Production: loading…')).toBeInTheDocument();
    expect(
      await screen.findByRole('img', { name: /^Oil, m³ a month, Jun 2026 to Sep 2026/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^Gas, 10³ m³ a month/ })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^Water/ })).not.toBeInTheDocument();
    expect(screen.getByText('250')).toBeInTheDocument();
    // The source is named in the panel's About this data, not on every card.
    expect(screen.queryByText(/Petrinex/)).not.toBeInTheDocument();
  });

  it('says so when the well reported nothing, and shows nothing before any load', async () => {
    mockApi({ [WELL_PATH]: () => Response.json({ source: SOURCE, months: [] }) });
    const first = render(<WellProduction {...props} />);
    expect(await screen.findByText('No production reported since Jun 2026.')).toBeInTheDocument();
    first.unmount();
    mockApi({
      [WELL_PATH]: () =>
        Response.json({ source: { ...SOURCE, loadedAt: null, firstMonth: null }, months: [] }),
    });
    const { container } = render(<WellProduction {...props} />);
    await vi.waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  // F-338-D1-01 (the owner, 2026-11-28): nothing is kept between openings, so a load since is seen.
  it('asks again each time the well is opened, and shows what a load since says', async () => {
    let oil = 250;
    const calls = mockApi({
      [WELL_PATH]: () =>
        Response.json({
          source: { ...SOURCE, revision: String(oil) },
          months: [{ month: '2026-09', oil, gas: null, water: null, condensate: null }],
        }),
    });
    const first = render(<WellProduction {...props} />);
    expect(await screen.findByText('250')).toBeInTheDocument();
    first.unmount();
    oil = 260;
    render(<WellProduction {...props} />);
    expect(await screen.findByText('260')).toBeInTheDocument();
    expect(screen.queryByText('250')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/petroleum/production/well'))).toHaveLength(2);
  });

  it("asks once more for legs read after two loads, and shows the well's total only from one", async () => {
    const EARLIER = '00/11-23-030-27W4/0';
    const EARLIER_PATH = `GET /petroleum/production/well?organization_id=org-a&uwi=${encodeURIComponent(EARLIER)}`;
    const leg = (revision: string, oil: number): ProductionAnswer => ({
      source: { ...SOURCE, revision },
      months: [{ month: '2026-09', oil, gas: null, water: null, condensate: null }],
    });
    // The first reading straddles a load; the second is of one load: its total is shown.
    let earlierReads = 0;
    mockApi({
      [WELL_PATH]: () => Response.json(leg('8', 100)),
      [EARLIER_PATH]: () => {
        earlierReads += 1;
        return Response.json(leg(earlierReads === 1 ? '7' : '8', 50));
      },
    });
    const first = render(<WellProduction {...props} uwis={[UWI, EARLIER]} />);
    expect(await screen.findByText('150')).toBeInTheDocument();
    expect(earlierReads).toBe(2);
    first.unmount();
    // Still two loads when asked again: not shown, never a total of two loads.
    mockApi({
      [WELL_PATH]: () => Response.json(leg('8', 100)),
      [EARLIER_PATH]: () => Response.json(leg('7', 50)),
    });
    render(<WellProduction {...props} uwis={[UWI, EARLIER]} />);
    expect(await screen.findByText('Production could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText('150')).not.toBeInTheDocument();
  });

  it('says so when it cannot be loaded', async () => {
    mockApi({});
    render(<WellProduction {...props} />);
    expect(await screen.findByText('Production could not be loaded.')).toBeInTheDocument();
  });

  it("adds a well's legs together and marks the month a later leg starts (F-258)", async () => {
    const EARLIER = '00/11-23-030-27W4/0';
    const earlier: ProductionAnswer = {
      source: SOURCE,
      months: [
        { month: '2026-06', oil: 100.25, gas: null, water: 5, condensate: null },
        { month: '2026-07', oil: 50, gas: null, water: null, condensate: null },
      ],
    };
    const later: ProductionAnswer = { source: SOURCE, months: WELL.months.slice(1) };
    const total = productionTotal([later, earlier]);
    expect(total.answer?.months).toEqual([
      { month: '2026-06', oil: 100.25, gas: null, water: 5, condensate: null },
      { month: '2026-07', oil: 50, gas: null, water: null, condensate: null },
      { month: '2026-08', oil: 310.5, gas: 80, water: null, condensate: null },
      { month: '2026-09', oil: 250, gas: 70, water: null, condensate: null },
    ]);
    expect(total.starts).toEqual(['2026-08']);
    // Two legs in the same month are added; legs that start together mark nothing.
    expect(productionTotal([WELL, earlier]).answer?.months[0]).toMatchObject({
      oil: 500.25,
      gas: 90.5,
      water: 5,
    });
    expect(productionTotal([WELL, earlier]).starts).toEqual([]);
    expect(productionTotal([])).toEqual({ answer: null, starts: [] });

    const path = (uwi: string) =>
      `GET /petroleum/production/well?organization_id=org-a&uwi=${encodeURIComponent(uwi)}`;
    mockApi({
      [path(UWI)]: () => Response.json(later),
      [path(EARLIER)]: () => Response.json(earlier),
    });
    const { container } = render(<WellProduction {...props} uwis={[UWI, EARLIER]} />);
    await screen.findByRole('img', { name: /^Oil, m³ a month.*highest month 311/ });
    expect(
      [...container.querySelectorAll('[data-leg-start]')].map((line) =>
        line.getAttribute('data-leg-start'),
      ),
    ).toEqual(['2026-08', '2026-08', '2026-08']);
  });

  it('shows no total when one leg cannot be loaded', async () => {
    mockApi({ [WELL_PATH]: () => Response.json(WELL) });
    render(<WellProduction {...props} uwis={[UWI, '00/11-23-030-27W4/0']} />);
    expect(await screen.findByText('Production could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});

// F-331: legs whose histories differ.
describe('legs known over different months', () => {
  it('combines the legs over the months every leg is known for', () => {
    const leg = (firstMonth: string | null, lastMonth: string | null): ProductionAnswer => ({
      source: { ...SOURCE, firstMonth, lastMonth },
      months: WELL.months,
    });
    expect(
      productionTotal([leg('2022-01', '2026-09'), leg('2023-01', '2026-08')]).answer?.source,
    ).toMatchObject({ firstMonth: '2023-01', lastMonth: '2026-08' });
    expect(
      productionTotal([leg('2022-01', '2026-09'), leg(null, null)]).answer?.source.firstMonth,
    ).toBeNull();
    // F-331-R6-01: legs known over months that do not meet are not known together.
    expect(
      productionTotal([leg('2022-01', '2022-06'), leg('2022-07', '2022-12')]).answer?.source,
    ).toMatchObject({ firstMonth: null, lastMonth: null });
  });
});

// F-331-R4-01: figures kept from before F-331, whose history no new load has confirmed yet, are
// shown with a note, never hidden and never presented as a whole history.
describe('figures whose history is not confirmed', () => {
  it('shows them, with a note', async () => {
    const kept: ProductionAnswer = {
      ...WELL,
      source: { ...SOURCE, firstMonth: null, lastMonth: null },
    };
    mockApi({ [WELL_PATH]: () => Response.json(kept) });
    render(<WellProduction uwis={[UWI]} organizationId="org-a" token="t" />);
    expect(
      await screen.findByText(
        /not yet confirmed by a full Petrinex load: a month, or a well or leg in a total, may be missing/,
      ),
    ).toBeInTheDocument();
  });

  it('says a well with nothing kept is not confirmed, never that it reported nothing', async () => {
    const none: ProductionAnswer = {
      source: { ...SOURCE, firstMonth: null, lastMonth: null },
      months: [],
    };
    mockApi({ [WELL_PATH]: () => Response.json(none) });
    render(<WellProduction uwis={[UWI]} organizationId="org-a" token="t" />);
    expect(
      await screen.findByText(
        'No production kept for this well, whose history is not yet confirmed by a full Petrinex load.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No production reported/)).toBeNull();
  });

  // F-331-R5-01: a play's total while one of its wells has no confirmed history.
  it("says a play's total may leave out a well", async () => {
    const partial: ProductionAnswer = {
      source: { ...SOURCE, firstMonth: null, lastMonth: null },
      months: [{ month: '2026-08', oil: 50, gas: null, water: null, condensate: null, wells: 1 }],
    };
    mockApi({ [FORMATION_PATH]: () => Response.json(partial) });
    render(
      <FormationProduction formation="duvernay" name="Duvernay" organizationId="org-a" token="t" />,
    );
    expect(
      await screen.findByText(/a month, or a well or leg in a total, may be missing/),
    ).toBeInTheDocument();
  });

  it('spaces the months read by the calendar, a month without a line left as a gap', () => {
    const kept: ProductionAnswer = {
      ...WELL,
      source: { ...SOURCE, firstMonth: null, lastMonth: null },
    };
    expect(productSeries(kept, 'oil')).toMatchObject({
      months: ['2026-06', '2026-07', '2026-08', '2026-09'],
      values: [400, null, 310.5, 250],
    });
  });
});

describe('FormationProduction', () => {
  it('shows the total by month, and the month pointed at in every chart', async () => {
    mockApi({
      [FORMATION_PATH]: () =>
        Response.json({
          source: SOURCE,
          months: [
            { month: '2026-06', oil: 1000, gas: 5000, water: 300, condensate: 50, wells: 10 },
            { month: '2026-07', oil: 1100, gas: 5100, water: 310, condensate: 55, wells: 11 },
            { month: '2026-08', oil: 1200, gas: 5200, water: 320, condensate: 60, wells: 12 },
            { month: '2026-09', oil: 1300, gas: 5300, water: 330, condensate: 65, wells: 12 },
          ],
        }),
    });
    render(
      <FormationProduction
        formation="duvernay"
        name="Duvernay"
        organizationId="org-a"
        token="token"
      />,
    );
    const oil = await screen.findByRole('img', { name: /^Oil, m³ a month/ });
    expect(screen.getByText('Duvernay production')).toBeInTheDocument();
    // What it shows and its source are in the panel's About this data.
    expect(screen.queryByText(/Petrinex/)).not.toBeInTheDocument();
    // Nothing is kept between openings (F-338-D1-01): the panel's text asks again.
    render(<FormationProductionAbout formation="duvernay" organizationId="org-a" token="token" />);
    expect(
      await screen.findByText(
        /Production: the total of the formation's wells, by month, Jun 2026 to Sep 2026; 12 wells in Sep 2026\. Point at a chart for a month\. A well drilled before Jun 2026 shows only its production since then\. Petrinex public data, Conventional Volumetric Data, © Government of Alberta\. Not an official record\./,
      ),
    ).toBeInTheDocument();
    // The latest month until a month is pointed at.
    expect(screen.getByText('1,300')).toBeInTheDocument();
    oil.getBoundingClientRect = () => ({ left: 0, width: 300 }) as DOMRect;
    fireEvent.pointerMove(oil, { clientX: 100 });
    expect(screen.getByText('1,100')).toBeInTheDocument();
    expect(screen.getByText('5,100')).toBeInTheDocument();
    fireEvent.pointerLeave(oil);
    expect(screen.getByText('5,300')).toBeInTheDocument();
  });

  it('shows nothing until production is loaded', async () => {
    const calls = mockApi({
      [FORMATION_PATH]: () => Response.json({ source: { ...SOURCE, loadedAt: null }, months: [] }),
    });
    const { container } = render(
      <FormationProduction
        formation="duvernay"
        name="Duvernay"
        organizationId="org-a"
        token="token"
      />,
    );
    await vi.waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(container).toBeEmptyDOMElement();
  });
});

// F-338-2: a month whose line Petrinex's file could not be read shows nothing, never a partial
// figure or zero, and is said so. Made-up wells and volumes only.
describe('months not read', () => {
  const LEG = '00/12-23-030-27W4/0';
  const LEG_PATH = `GET /petroleum/production/well?organization_id=org-a&uwi=${encodeURIComponent(LEG)}`;
  const leg = (months: ProductionAnswer['months'], notRead: string[] = []): ProductionAnswer => ({
    source: { ...SOURCE, revision: '9' },
    months,
    notRead,
  });
  const m = (month: string, oil: number) => ({
    month,
    oil,
    gas: null,
    water: null,
    condensate: null,
  });

  it("leaves a month out of the well's total when one leg could not read it", () => {
    const { answer } = productionTotal([
      leg([m('2026-06', 10), m('2026-07', 10)]),
      leg([m('2026-06', 5)], ['2026-07']),
    ]);
    expect(answer?.months.map((x) => `${x.month}=${String(x.oil)}`)).toEqual(['2026-06=15']);
    expect(answer?.notRead).toEqual(['2026-07']);
  });

  it('names the months, at most six, then how many more', () => {
    expect(notReadText(['2026-03'], 'not read')).toBe('1 month not read: Mar 2026.');
    const eight = ['01', '02', '03', '04', '05', '06', '07', '08'].map((x) => `2025-${x}`);
    expect(notReadText(eight, 'not read')).toBe(
      '8 months not read: Jan 2025, Feb 2025, Mar 2025, Apr 2025, May 2025, Jun 2025, and 2 more.',
    );
  });

  it('reads "not read" at such a month, and says so under the charts', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json(leg([m('2026-06', 400), m('2026-08', 300)], ['2026-07'])),
    });
    render(<WellProduction uwis={[UWI]} organizationId="org-a" token="token" interactive />);
    const oil = await screen.findByRole('img', { name: /^Oil, m³ a month/ });
    expect(
      screen.getByText('1 month not read in Petrinex’s file, not shown or added: Jul 2026.'),
    ).toBeInTheDocument();
    oil.getBoundingClientRect = () => ({ left: 0, width: 300 }) as DOMRect;
    // Four months, June to September: July is the second.
    fireEvent.pointerMove(oil, { clientX: 100 });
    expect(screen.getByText('not read')).toBeInTheDocument();
    // September has no line at all: "none", not "not read".
    fireEvent.pointerMove(oil, { clientX: 300 });
    expect(screen.getByText('none')).toBeInTheDocument();
  });

  // F-338-2-D1-04, round 1: a row kept outside the chart's months leaves the charts empty.
  it('names the source with the notice even when rows are kept outside the months shown', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json(leg([m('2025-01', 3)], ['2026-07'])),
    });
    render(<WellProduction uwis={[UWI]} organizationId="org-a" token="token" />);
    expect(
      await screen.findByText('1 month not read in Petrinex’s file, not shown or added: Jul 2026.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Petrinex public data, .*, loaded .*\. Not an official record\.$/),
    ).toBeInTheDocument();
  });

  it('a well with every month not read: the notice and its source, never "no production"', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json(leg([], ['2026-06', '2026-07'])),
      [LEG_PATH]: () => Response.json(leg([m('2026-06', 1)])),
    });
    render(<WellProduction uwis={[UWI, LEG]} organizationId="org-a" token="token" />);
    expect(
      await screen.findByText(
        '2 months not read in Petrinex’s file, not shown or added: Jun 2026, Jul 2026.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No production reported/)).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(
      screen.getByText(/^Petrinex public data, .*, loaded .*\. Not an official record\.$/),
    ).toBeInTheDocument();
  });

  it('a play: says which months are left out, and its source when nothing is left', async () => {
    mockApi({
      [FORMATION_PATH]: () => Response.json({ source: SOURCE, months: [], notRead: ['2026-09'] }),
    });
    render(
      <FormationProduction
        formation="duvernay"
        name="Duvernay"
        organizationId="org-a"
        token="token"
      />,
    );
    expect(
      await screen.findByText(
        '1 month left out, as a well’s line was not read in Petrinex’s file: Sep 2026.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Petrinex public data, .*, loaded /)).toBeInTheDocument();
    // Its About still names the source.
    render(<FormationProductionAbout formation="duvernay" organizationId="org-a" token="token" />);
    expect(
      await screen.findByText(/Not an official record\./, { selector: 'p:not([class])' }),
    ).toBeInTheDocument();
  });

  it('a play whose last month was not read: the well count names the month it counts', async () => {
    mockApi({
      [FORMATION_PATH]: () =>
        Response.json({
          source: SOURCE,
          months: [
            { month: '2026-08', oil: 1, gas: null, water: null, condensate: null, wells: 2 },
          ],
          notRead: ['2026-09'],
        }),
    });
    render(<FormationProductionAbout formation="duvernay" organizationId="org-a" token="token" />);
    expect(
      await screen.findByText(/Jun 2026 to Sep 2026; 2 wells in Aug 2026\./),
    ).toBeInTheDocument();
  });
});

describe('NotReadList', () => {
  const PATH = 'GET /petroleum/production/not-read?organization_id=org-a';
  const LIST = {
    source: { name: SOURCE.name, loadedAt: SOURCE.loadedAt, revision: '9' },
    latestLoadNotRead: 2,
    total: 3,
    items: [
      { uwi: '00/11-23-030-27W4/2', month: '2026-09' },
      { uwi: '00/12-23-030-27W4/0', month: '2026-08' },
    ],
  };

  it('lists the well-months not read, how many more, and the source, never kept', async () => {
    const calls = mockApi({ [PATH]: () => Response.json(LIST) });
    const first = render(<NotReadList organizationId="org-a" token="token" />);
    expect(await screen.findByText(/^3 well-months across all wells/)).toBeInTheDocument();
    expect(screen.getByText('00/11-23-030-27W4/2')).toBeInTheDocument();
    expect(screen.getByText('and 1 more.')).toBeInTheDocument();
    expect(screen.getByText(/^Petrinex public data, .*, loaded /)).toBeInTheDocument();
    // Not kept by the browser's cache either (F-338-2-D1-05).
    const init = vi.mocked(fetch).mock.calls[0]?.[1];
    expect(init?.cache).toBe('no-store');
    first.unmount();
    render(<NotReadList organizationId="org-a" token="token" />);
    await vi.waitFor(() => {
      expect(calls).toHaveLength(2);
    });
  });

  it('shows nothing while there are none, and says so when it cannot be loaded', async () => {
    mockApi({ [PATH]: () => Response.json({ ...LIST, total: 0, items: [] }) });
    const none = render(<NotReadList organizationId="org-a" token="token" />);
    await vi.waitFor(() => {
      expect(vi.mocked(fetch)).toHaveBeenCalled();
    });
    expect(none.container).toBeEmptyDOMElement();
    none.unmount();
    mockApi({ [PATH]: () => new Response(null, { status: 500 }) });
    render(<NotReadList organizationId="org-a" token="token" />);
    expect(await screen.findByText('The months not read could not be loaded.')).toBeInTheDocument();
  });
});
