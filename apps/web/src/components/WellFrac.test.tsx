import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mockApi } from '../test/api';
import type { FracAnswer } from '../lib/wellRoyalty';
import { clearFrac, WellFrac } from './WellFrac';

// A well's fracs on its panel (F-288). Made-up wells only.

const PATH = 'GET /petroleum/frac/v3/licence?organization_id=org-a&licence=0999999';
const SOURCE = {
  name: 'Alberta Energy Regulator',
  page: 'https://www.aer.ca/',
  loadedAt: '2026-11-20T00:00:00.000Z',
  sourceDate: '2026-11-16',
};
const LEG = {
  uwi: '00/11-23-030-27W4/0',
  firstFracDate: '2023-10-01',
  lastFracDate: '2023-10-10',
  fracs: 1,
  stages: 30,
  waterM3: '40000.5',
  waterUnknownReports: 0,
  proppantUnknownComponents: 0,
  refracUnknownComponents: 0,
  proppantT: '4000.25',
  upgradeHintT: '1000',
  refracProppantT: '0',
  maxTvdM: '2233',
  suspect: false,
};
const props = { organizationId: 'org-a', token: 't', licence: '0999999' };

afterEach(() => {
  clearFrac();
  vi.unstubAllGlobals();
});

describe('the frac section', () => {
  it("shows the licence's legs together, and names the AER", async () => {
    const answer: FracAnswer = {
      source: SOURCE,
      wells: [
        LEG,
        {
          ...LEG,
          uwi: '00/11-23-030-27W4/2',
          firstFracDate: '2023-09-20',
          stages: 10,
          proppantT: '1000',
          upgradeHintT: '0',
          refracProppantT: '250',
          waterM3: '9999.5',
        },
      ],
    };
    mockApi({ [PATH]: () => Response.json(answer) });
    render(<WellFrac {...props} />);
    expect(screen.getByText('Frac: loading…')).toBeInTheDocument();
    expect(await screen.findByText('2023-09-20')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(screen.getByText('5,000 t')).toBeInTheDocument();
    expect(
      screen.getByText('Water 50,000 m³ · re-fractured later with 250 t · 2 legs reported.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/1,000 t of it is named as coated or ceramic/)).toBeInTheDocument();
    // The file's date and its warning are behind More info, closed at first; no credit line.
    const source = screen.getByText(/an official version\./);
    expect(source).not.toHaveTextContent(/Source|Alberta Energy Regulator/);
    expect(source.closest('details')).not.toHaveAttribute('open');
    expect(source.closest('details')?.querySelector('summary')).toHaveTextContent('More info');
  });

  it('says when nothing was reported, when the data is not loaded, and a likely error', async () => {
    mockApi({ [PATH]: () => Response.json({ source: SOURCE, wells: [] }) });
    const first = render(<WellFrac {...props} />);
    expect(await screen.findByText(/^No frac reported to the AER/)).toBeInTheDocument();
    first.unmount();
    clearFrac();
    mockApi({
      [PATH]: () => Response.json({ source: { ...SOURCE, loadedAt: null }, wells: [] }),
    });
    const second = render(<WellFrac {...props} />);
    expect(await screen.findByText(/is not loaded yet/)).toBeInTheDocument();
    second.unmount();
    clearFrac();
    mockApi({
      [PATH]: () => Response.json({ source: SOURCE, wells: [{ ...LEG, suspect: true }] }),
    });
    render(<WellFrac {...props} />);
    expect(await screen.findByText(/reads as a reporting error/)).toBeInTheDocument();
  });

  it('says when the frac data cannot be read', async () => {
    mockApi({});
    render(<WellFrac {...props} />);
    expect(await screen.findByText('The frac data could not be loaded.')).toBeInTheDocument();
  });

  it('shows a water not given as unknown, with the reports that gave none (F-333)', async () => {
    mockApi({
      [PATH]: () =>
        Response.json({
          source: SOURCE,
          wells: [
            LEG,
            { ...LEG, uwi: '00/11-23-030-27W4/2', fracs: 3, waterM3: null, waterUnknownReports: 2 },
          ],
        }),
    });
    render(<WellFrac {...props} />);
    expect(
      await screen.findByText('Water unknown: 2 of 4 reports give no volume · 2 legs reported.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/m³/)).not.toBeInTheDocument();
  });

  it('shows the water of a row loaded before F-333 as not known, and a written 0 as 0', async () => {
    mockApi({
      [PATH]: () =>
        Response.json({
          source: SOURCE,
          wells: [{ ...LEG, waterM3: null, waterUnknownReports: null }],
        }),
    });
    const first = render(<WellFrac {...props} />);
    expect(
      await screen.findByText('Water not known: loaded before missing volumes were recorded.'),
    ).toBeInTheDocument();
    first.unmount();
    mockApi({
      [PATH]: () => Response.json({ source: SOURCE, wells: [{ ...LEG, waterM3: '0' }] }),
    });
    render(<WellFrac {...props} />);
    expect(await screen.findByText('Water 0 m³.')).toBeInTheDocument();
  });

  it('asks again when the panel is opened again, so a new load shows (F-333-D1-03)', async () => {
    mockApi({
      [PATH]: () => Response.json({ source: { ...SOURCE, loadedAt: null }, wells: [] }),
    });
    const first = render(<WellFrac {...props} />);
    expect(await screen.findByText(/is not loaded yet/)).toBeInTheDocument();
    first.unmount();
    // No clearFrac(): the panel is simply opened again after a load.
    mockApi({ [PATH]: () => Response.json({ source: SOURCE, wells: [LEG] }) });
    render(<WellFrac {...props} />);
    expect(await screen.findByText('Water 40,001 m³.')).toBeInTheDocument();
  });

  it('shares one request between the panel and the royalty opened together', async () => {
    let asked = 0;
    mockApi({
      [PATH]: () => {
        asked += 1;
        return Response.json({ source: SOURCE, wells: [LEG] });
      },
    });
    render(
      <>
        <WellFrac {...props} />
        <WellFrac {...props} />
      </>,
    );
    expect(await screen.findAllByText('Water 40,001 m³.')).toHaveLength(2);
    expect(asked).toBe(1);
  });

  it('shows a proppant left out as unknown, each count beside its own total (F-360)', async () => {
    mockApi({
      [PATH]: () =>
        Response.json({
          source: SOURCE,
          wells: [
            {
              ...LEG,
              proppantT: null,
              upgradeHintT: null,
              refracProppantT: null,
              proppantUnknownComponents: 1,
              refracUnknownComponents: 3,
            },
          ],
        }),
    });
    render(<WellFrac {...props} />);
    expect(await screen.findByText('Unknown')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Proppant unknown: 1 component of the first completion left out (another unit, or an amount that cannot be read).',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/re-fractured later, its proppant unknown \(3 components left out\)/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/coated or ceramic/)).not.toBeInTheDocument();
  });

  it('shows later fracs unknown alone, the first completion known', async () => {
    mockApi({
      [PATH]: () =>
        Response.json({
          source: SOURCE,
          wells: [{ ...LEG, refracProppantT: null, refracUnknownComponents: 1 }],
        }),
    });
    render(<WellFrac {...props} />);
    expect(await screen.findByText('4,000 t')).toBeInTheDocument();
    expect(
      screen.getByText(/re-fractured later, its proppant unknown \(1 component left out\)/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Proppant unknown/)).not.toBeInTheDocument();
  });

  it('says a row loaded before F-360 is not known, and never that it was re-fractured', async () => {
    mockApi({
      [PATH]: () =>
        Response.json({
          source: SOURCE,
          wells: [
            {
              ...LEG,
              proppantT: null,
              upgradeHintT: null,
              refracProppantT: null,
              proppantUnknownComponents: null,
              refracUnknownComponents: null,
            },
          ],
        }),
    });
    render(<WellFrac {...props} />);
    expect(await screen.findByText('Not known')).toBeInTheDocument();
    expect(
      screen.getByText('Proppant not known: loaded before left-out proppant was recorded.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/re-fractured/)).not.toBeInTheDocument();
  });
});
