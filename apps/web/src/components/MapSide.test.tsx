import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mockApi } from '../test/api';
import { Fold } from './MapSide';
import { FormationProduction, NotReadList } from './Production';

// F-338-R1-02: a fold whose contents exist only while it is open, so the play's production is
// asked again each time it is opened (the owner, 2026-11-28, on F-338-D1-01). Made-up volumes.

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Opens or closes a fold as a click on its summary does. */
function toggle(container: HTMLElement, open: boolean) {
  const details = container.querySelector('details');
  if (!details) throw new Error('no fold');
  details.open = open;
  fireEvent(details, new Event('toggle'));
}

describe('Fold', () => {
  it('keeps its contents while closed, unless asked to hold them only while open', () => {
    const kept = render(
      <Fold label="Kept">
        <p>always here</p>
      </Fold>,
    );
    expect(screen.getByText('always here')).toBeInTheDocument();
    kept.unmount();
    const { container } = render(
      <Fold label="Production" mountWhenOpen>
        <p>only while open</p>
      </Fold>,
    );
    expect(screen.queryByText('only while open')).not.toBeInTheDocument();
    toggle(container, true);
    expect(screen.getByText('only while open')).toBeInTheDocument();
    toggle(container, false);
    expect(screen.queryByText('only while open')).not.toBeInTheDocument();
  });

  it("asks again for the play's production each time its fold is opened", async () => {
    let oil = 1300;
    const calls = mockApi({
      'GET /petroleum/production/formation?organization_id=org-a&formation=duvernay': () =>
        Response.json({
          source: {
            name: 'Petrinex public data',
            loadedAt: '2026-11-20T22:00:00.000Z',
            firstMonth: '2026-09',
            lastMonth: '2026-09',
            revision: String(oil),
          },
          months: [{ month: '2026-09', oil, gas: null, water: null, condensate: null, wells: 2 }],
        }),
    });
    const { container } = render(
      <Fold label="Production" mountWhenOpen>
        <FormationProduction
          formation="duvernay"
          name="Duvernay"
          organizationId="org-a"
          token="token"
        />
      </Fold>,
    );
    toggle(container, true);
    expect(await screen.findByText('1,300')).toBeInTheDocument();
    toggle(container, false);
    oil = 1400;
    toggle(container, true);
    expect(await screen.findByText('1,400')).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/petroleum/production/formation'))).toHaveLength(
      2,
    );
  });

  // F-338-2: the list of well-months not read is read afresh each time the fold opens.
  it('asks again for the months not read each time the fold is opened', async () => {
    let total = 1;
    const calls = mockApi({
      'GET /petroleum/production/not-read?organization_id=org-a': () =>
        Response.json({
          source: {
            name: 'Petrinex public data',
            loadedAt: '2026-11-20T22:00:00.000Z',
            revision: '9',
          },
          latestLoadNotRead: total,
          total,
          items: [{ uwi: '00/11-23-030-27W4/2', month: '2026-09' }],
        }),
    });
    const { container } = render(
      <Fold label="Production" mountWhenOpen>
        <NotReadList organizationId="org-a" token="token" />
      </Fold>,
    );
    expect(calls).toHaveLength(0);
    toggle(container, true);
    expect(await screen.findByText(/^1 well-month across all wells/)).toBeInTheDocument();
    toggle(container, false);
    total = 2;
    toggle(container, true);
    expect(await screen.findByText(/^2 well-months across all wells/)).toBeInTheDocument();
    expect(calls).toHaveLength(2);
  });
});
