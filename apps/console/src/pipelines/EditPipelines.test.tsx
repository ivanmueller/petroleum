// The Pipelines editor on its own (F-515-2): what its counts cover is said beside them. Made-up
// lines only.

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EditPipelines } from './EditPipelines';
import { START_FILTERS } from './filters';
import type { PipelinesLayer } from './LayerParts';
import type { PipelineLine } from './lines';
import { MADE_UP_PIPELINE_LOAD } from './madeUp';

const line: PipelineLine = {
  id: 1,
  line: 'X10001-1',
  parts: [
    [
      [-114, 53],
      [-113.9, 53.1],
    ],
  ],
  status: 'Operating',
  substance: 'Natural Gas',
  licensee: { code: 'X0A1', name: 'Made-up Midstream Ltd.' },
  diameterMm: 219.1,
};

const layer = (over: Partial<PipelinesLayer> = {}): PipelinesLayer => ({
  state: {
    phase: 'ready',
    load: MADE_UP_PIPELINE_LOAD,
    level: 'far',
    truncated: true,
    lines: [line],
    view: { west: -115, south: 52, east: -113, north: 54 },
  },
  madeUp: true,
  on: true,
  onToggle: () => undefined,
  onRetry: () => undefined,
  hiddenKinds: [],
  onHiddenKinds: () => undefined,
  filters: { ...START_FILTERS, licensee: 'nobody' },
  onFilters: () => undefined,
  colourBy: 'carries',
  onColourBy: () => undefined,
  ...over,
});

describe('the Pipelines editor’s counts (F-515-2-D1-01)', () => {
  it('a search with no line loaded for the view says what the view’s answer left out', () => {
    render(<EditPipelines layer={layer()} onClose={() => undefined} />);
    expect(screen.getByRole('checkbox', { name: /^Operating/ }).closest('label')).toHaveTextContent(
      /0$/,
    );
    expect(screen.getByText('The counts are of the pipelines loaded for this view.')).toBeVisible();
    expect(
      screen.getByText('Zoomed out, only the larger or longer lines are drawn.'),
    ).toBeVisible();
    expect(screen.getByText('Not every pipeline in view is shown.')).toBeVisible();
  });

  it('off, no counts: the settings are kept for when it is on', () => {
    render(<EditPipelines layer={layer({ on: false })} onClose={() => undefined} />);
    expect(screen.queryByText('The counts are of the pipelines loaded for this view.')).toBeNull();
    expect(screen.getByText(/Pipelines is off: these settings are kept/)).toBeVisible();
  });
});
