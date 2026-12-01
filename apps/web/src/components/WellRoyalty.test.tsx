import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mockApi } from '../test/api';
import type { PricesAnswer } from './Prices';
import { type ProductionAnswer } from './Production';
import { clearFrac } from './WellFrac';
import { clearRoyaltyPrices, WellRoyalty } from './WellRoyalty';

// A well's estimated Crown royalty on its panel (F-285 part 4). Made-up wells and prices only.

const UWI = '00/11-23-030-27W4/2';
const WELL_PATH = `GET /petroleum/production/well?organization_id=org-a&uwi=${encodeURIComponent(UWI)}`;
const PRICES_PATH = 'GET /petroleum/prices?organization_id=org-a';

const PRODUCTION: ProductionAnswer = {
  source: {
    name: 'Petrinex',
    loadedAt: '2026-11-20T22:00:00.000Z',
    firstMonth: '2022-01',
    lastMonth: '2026-06',
  },
  months: [{ month: '2026-06', oil: 150, gas: null, water: 3, condensate: null, hours: 720 }],
};
const PRICES: PricesAnswer = {
  load: null,
  sources: ['https://www.alberta.ca/'],
  series: [
    {
      key: 'oil_light_par',
      name: 'Light oil par price',
      unit: '$/m3',
      points: [['2026-06', '389.61', 0]],
    },
  ],
};

afterEach(() => {
  clearRoyaltyPrices();
  clearFrac();
  vi.unstubAllGlobals();
});

const props = { uwis: [UWI], organizationId: 'org-a', token: 't', licence: '0999999' };
const FRAC_PATH = 'GET /petroleum/frac/v3/licence?organization_id=org-a&licence=0999999';
const FRAC = {
  source: {
    name: 'Alberta Energy Regulator',
    page: 'https://www.aer.ca/',
    loadedAt: '2026-11-20T00:00:00.000Z',
    sourceDate: '2026-11-16',
  },
  wells: [
    {
      uwi: UWI,
      firstFracDate: '2023-10-01',
      lastFracDate: '2023-10-10',
      fracs: 1,
      stages: 30,
      waterM3: '40000',
      waterUnknownReports: 0,
      proppantUnknownComponents: 0,
      refracUnknownComponents: 0,
      proppantT: '4000',
      upgradeHintT: '0',
      refracProppantT: '0',
      maxTvdM: '2233',
      suspect: false,
    },
  ],
};

describe('the royalty section', () => {
  it('shows the effective rate, the royalty and the rules of an older well', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json(PRODUCTION),
      [PRICES_PATH]: () => Response.json(PRICES),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2012-05-01', totalDepthM: 1800, trueVerticalDepthM: 1700 }}
        {...props}
      />,
    );
    expect(screen.getByText('Royalty: loading…')).toBeInTheDocument();
    expect(await screen.findByText('21.9%')).toBeInTheDocument();
    expect(screen.getByText('Jun 2026: oil 21.9%.')).toBeInTheDocument();
    // The rules and what is assumed are behind More info, closed at first.
    for (const text of [/^Under the earlier rules/, /^An estimate, as if all Crown land/]) {
      const details = screen.getByText(text).closest('details');
      expect(details).not.toHaveAttribute('open');
      expect(details?.querySelector('summary')).toHaveTextContent('More info');
    }
    expect(screen.getByText(/37\.3 GJ per 10³ m³/)).toBeInTheDocument();
  });

  // F-338-2-D1-03: months left out are said beside the figures, not only in More info.
  it('says how many months were not read, in view beside the figures', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json({ ...PRODUCTION, notRead: ['2026-05'] }),
      [PRICES_PATH]: () => Response.json(PRICES),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2012-05-01', totalDepthM: 1800, trueVerticalDepthM: 1700 }}
        {...props}
      />,
    );
    expect(await screen.findByText('21.9%')).toBeInTheDocument();
    const note = screen.getByText(/^1 month not read in Petrinex’s file, not included: May 2026\./);
    expect(note).toHaveTextContent('The figures add up estimated months only.');
    expect(note.closest('details')).toBeNull();
  });

  it('a well with every month not read: the note, not "no production loaded"', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json({ ...PRODUCTION, months: [], notRead: ['2026-06'] }),
      [PRICES_PATH]: () => Response.json(PRICES),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2012-05-01', totalDepthM: 1800, trueVerticalDepthM: 1700 }}
        {...props}
      />,
    );
    expect(
      await screen.findByText(/^1 month not read in Petrinex’s file, not included/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No production loaded/)).not.toBeInTheDocument();
  });

  // F-338-2-R1-01: rows kept outside the legs' shared history are not "no production loaded".
  it('says when the rows kept are all outside the months every leg is known for', async () => {
    mockApi({
      [WELL_PATH]: () =>
        Response.json({
          ...PRODUCTION,
          source: { ...PRODUCTION.source, firstMonth: '2027-01', lastMonth: '2027-02' },
        }),
      [PRICES_PATH]: () => Response.json(PRICES),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2012-05-01', totalDepthM: 1800, trueVerticalDepthM: 1700 }}
        {...props}
      />,
    );
    expect(
      await screen.findByText(
        'No production in the months every leg is known for (from Jan 2027), so no royalty: the month kept outside them is not estimated.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No production loaded/)).not.toBeInTheDocument();
  });

  it('says a newer well is waiting on frac data', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json(PRODUCTION),
      [PRICES_PATH]: () => Response.json(PRICES),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2023-09-03', totalDepthM: 5846, trueVerticalDepthM: 2233 }}
        {...props}
      />,
    );
    // With nothing estimated, the reason stays in view, not behind More info.
    const reason = await screen.findByText(/^Royalty estimate waiting on frac data/);
    expect(reason.closest('details')).toBeNull();
    expect(screen.queryByText('Effective rate')).not.toBeInTheDocument();
  });

  it('works out a newer well from its frac data: 5% while below its C*', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json(PRODUCTION),
      [PRICES_PATH]: () => Response.json(PRICES),
      [FRAC_PATH]: () => Response.json(FRAC),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2023-09-03', totalDepthM: 5846, trueVerticalDepthM: 2233 }}
        {...props}
      />,
    );
    expect(await screen.findByText('5.0%')).toBeInTheDocument();
    expect(screen.getByText(/still paying 5% until its revenue reaches/)).toBeInTheDocument();
  });

  it('does not use a frac report that reads as a reporting error', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json(PRODUCTION),
      [PRICES_PATH]: () => Response.json(PRICES),
      [FRAC_PATH]: () => Response.json({ ...FRAC, wells: [{ ...FRAC.wells[0], suspect: true }] }),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2023-09-03', totalDepthM: 5846, trueVerticalDepthM: 2233 }}
        {...props}
      />,
    );
    expect(await screen.findByText(/reads as a reporting error/)).toBeInTheDocument();
  });

  // F-332-3: a kept price is used, and said in view beside the figures, with the load it is from.
  it('says when the estimate uses a price kept from an earlier load', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json(PRODUCTION),
      [PRICES_PATH]: () =>
        Response.json({
          ...PRICES,
          load: {
            loadedAt: '2026-09-02T02:00:00.000Z',
            prices: 1,
            firstMonth: '2026-06',
            lastMonth: '2026-06',
            unread: 1,
          },
          series: [
            { ...PRICES.series[0], points: [['2026-06', '389.61', 0, '2026-07-10T18:00:00.000Z']] },
          ],
        }),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2012-05-01', totalDepthM: 1800, trueVerticalDepthM: 1700 }}
        {...props}
      />,
    );
    // The same figures as with the price read.
    expect(await screen.findByText('21.9%')).toBeInTheDocument();
    const note = screen.getByText(/^1 of the estimated months uses a price kept/);
    // Dates in Alberta: 02:00 UTC on 2 September is 1 September there.
    expect(note).toHaveTextContent(
      '1 of the estimated months uses a price kept from an earlier load (the oldest last read 2026-07-10): it was not among the results of the load these prices are from, 2026-09-01 20:00 Alberta time.',
    );
    expect(note.closest('details')).toBeNull();
    expect(note).not.toHaveTextContent(/C\*/);
  });

  it('says a kept price before a later month can change its rate through C*', async () => {
    const kept = '2026-07-10T18:00:00.000Z';
    mockApi({
      [WELL_PATH]: () =>
        Response.json({
          ...PRODUCTION,
          source: { ...PRODUCTION.source, lastMonth: '2026-07' },
          months: [
            { month: '2026-06', oil: 150, gas: null, water: 3, condensate: null, hours: 720 },
            { month: '2026-07', oil: 150, gas: null, water: 3, condensate: null, hours: 720 },
          ],
        }),
      [PRICES_PATH]: () =>
        Response.json({
          ...PRICES,
          series: [
            {
              ...PRICES.series[0],
              points: [
                ['2026-06', '389.61', 0, kept],
                ['2026-07', '389.61', 0],
              ],
            },
          ],
        }),
      [FRAC_PATH]: () => Response.json(FRAC),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2023-09-03', totalDepthM: 5846, trueVerticalDepthM: 2233 }}
        {...props}
      />,
    );
    expect(await screen.findByText('5.0%')).toBeInTheDocument();
    // No load named: an answer without one says only what it knows.
    expect(screen.getByText(/^1 of the estimated months uses a price kept/)).toHaveTextContent(
      '1 of the estimated months uses a price kept from an earlier load (the oldest last read 2026-07-10): it was not among the results of the load these prices are from. Through its drilling and completion cost allowance (C*), it can also change the rates of the months after.',
    );
  });

  // F-332-4-D1-02: every estimate names the load its prices are from, kept prices or none.
  it('names the load its prices are from, with no kept price', async () => {
    mockApi({
      [WELL_PATH]: () => Response.json(PRODUCTION),
      [PRICES_PATH]: () =>
        Response.json({
          ...PRICES,
          load: {
            id: '7',
            loadedAt: '2026-09-02T02:00:00.000Z',
            prices: 1,
            firstMonth: '2026-06',
            lastMonth: '2026-06',
            unread: 0,
          },
        }),
    });
    render(
      <WellRoyalty
        well={{ spudDate: '2012-05-01', totalDepthM: 1800, trueVerticalDepthM: 1700 }}
        {...props}
      />,
    );
    expect(await screen.findByText('21.9%')).toBeInTheDocument();
    expect(screen.queryByText(/uses a price kept/)).not.toBeInTheDocument();
    expect(screen.getByText(/^An estimate, as if all Crown land/)).toHaveTextContent(
      /Prices from the load no\. 7, 2026-09-01 20:00 Alberta time\.$/,
    );
  });

  it('says when the prices cannot be read', async () => {
    mockApi({ [WELL_PATH]: () => Response.json(PRODUCTION) });
    render(
      <WellRoyalty
        well={{ spudDate: '2012-05-01', totalDepthM: 1800, trueVerticalDepthM: 1700 }}
        {...props}
      />,
    );
    expect(
      await screen.findByText('The royalty estimate could not be loaded.'),
    ).toBeInTheDocument();
  });
});
