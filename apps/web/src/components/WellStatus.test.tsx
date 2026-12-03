import { ST37_STATUS_CLASSES, ST37_STATUS_LABELS } from '@grain/domain';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ST37_COLOURS } from '../lib/st37Map';
import { WellStatusLegend, WellStatusSymbol, WellStatusTag } from './WellStatus';

// Wells by status (F-425): the symbol, the tag and the legend take the map's own colours and the
// loader's own words, so none can disagree with the map. Made-up counts only.

describe('WellStatus', () => {
  it('draws each status in the colour the map paints it, in both tones', () => {
    for (const tone of ['light', 'dark'] as const)
      for (const status of ST37_STATUS_CLASSES) {
        const { container, unmount } = render(<WellStatusSymbol status={status} tone={tone} />);
        expect(container.querySelector('circle')).toHaveAttribute(
          'fill',
          ST37_COLOURS[tone][status],
        );
        unmount();
      }
  });

  it('lists every status in the loader order, with its words', () => {
    render(<WellStatusLegend tone="light" />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(
      ST37_STATUS_CLASSES.map((status) => ST37_STATUS_LABELS[status]),
    );
  });

  it('shows a count only where one is given, never a zero for a missing one', () => {
    render(
      <WellStatusLegend
        tone="light"
        statuses={['producing', 'suspended']}
        counts={{ producing: 12345 }}
      />,
    );
    const [producing, suspended] = screen.getAllByRole('listitem');
    if (!producing) throw new Error('no producing row');
    expect(within(producing).getByText('12,345')).toBeInTheDocument();
    expect(suspended).toHaveTextContent(/^Suspended$/);
  });

  it('names the status in words in its tag', () => {
    render(<WellStatusTag status="abandoned" tone="dark" />);
    expect(screen.getByText('Abandoned')).toBeInTheDocument();
  });
});
