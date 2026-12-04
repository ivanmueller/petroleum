import type { LayerInspection, MapLayerView } from '@grain/domain';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearApiCache } from '../lib/useApiResource';
import { mockApi, ORG, SESSION } from '../test/api';
import { setLetterKeys } from '../lib/letterKeys';
import { choose } from '../test/select';
import type { FacilityMapProps } from './FacilityMap';
import { FrameTools } from './AppShell';
import { CANADA, FullPageMap, LAYER_GROUPS } from './FullPageMap';
import { TOWNSHIP_FILE } from './TownshipGrid';

// Mapbox GL JS needs WebGL and Mapbox's servers; a stand-in reports what it was given.
vi.mock('./FacilityMap', () => ({
  default: (props: FacilityMapProps) => (
    <div>
      <p>{`Stand-in map: ${props.basemap}, ${String(props.pins.length)} pins`}</p>
      <p>{`Starts at ${props.start?.join(' ') ?? 'the default view'}`}</p>
      <p>{`Drawn: ${(props.overlays ?? []).map((o) => (o.kind === 'pictures' ? o.tiles : o.id)).join(' ') || 'nothing'}`}</p>
      <button type="button" onClick={props.onTokenRefused}>
        Refuse the token
      </button>
      <button
        type="button"
        onClick={() =>
          props.onOverlayClick?.({ layerId: LINES_ID, properties: { STATUS: 'Active' } })
        }
      >
        Click a shape
      </button>
      <p>{`Asked again: ${String(props.layersRetry ?? 0)}`}</p>
      <p>{`Outlines: ${[...new Set((props.formations?.outlines.features ?? []).map((f) => String(f.properties?.key)))].join(' ') || 'none'}`}</p>
      <p>{`Rigs drawn: ${String(props.rigs?.points.features.length ?? 'off')}`}</p>
      <button type="button" onClick={() => props.onLayersStale?.('missing')}>
        A picture is refused
      </button>
      <button type="button" onClick={() => props.onLayersStale?.('refused')}>
        The person is refused
      </button>
      <button
        type="button"
        onClick={() => props.onViewChange?.({ west: -115, south: 50, east: -110, north: 54 }, 7)}
      >
        Move the map
      </button>
      <button
        type="button"
        onClick={() => props.onViewChange?.({ west: -114, south: 52, east: -113, north: 53 }, 12)}
      >
        Zoom in close
      </button>
      <button type="button" onClick={() => props.onEmptyClick?.(-113.5, 52.5)}>
        Click an empty place
      </button>
      <button type="button" onClick={() => props.onLandClick?.({ keys: ['sale:P1'], x: 5, y: 5 })}>
        Click a parcel
      </button>
    </div>
  ),
}));

const LINES_ID = '00000000-0000-4000-8000-0000000a1a02';

/** The township grid's file and the formations' outlines come with the app, not the API. */
const servedWithTheApp = (path: string) => path === TOWNSHIP_FILE || path.startsWith('/outlines/');

/** A made-up outline: one square, served as a formation's file would be. */
const OUTLINE_FILE = () =>
  Response.json({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { Shale_Unit: 'Synthetic' },
        geometry: {
          type: 'MultiPolygon',
          coordinates: [
            [
              [
                [-116, 54],
                [-115, 54],
                [-115, 55],
                [-116, 54],
              ],
            ],
          ],
        },
      },
    ],
  });

// A zoomed-out view is never prepared on the oil and gas side: the test fails if it is tried.
const prepare = vi.hoisted(() => vi.fn());
vi.mock('../lib/mapOverview', () => ({ prepareOverview: prepare }));

// The Settings tests type whole addresses into forms: slow when the whole suite runs at once.
vi.setConfig({ testTimeout: 20_000 });

const MAPBOX = { status: 'ok', token: 'pk.synthetic' } as const;
const ORGANIZATION = `organization_id=${ORG.id}`;
const LIST = `GET /petroleum/layers?${ORGANIZATION}`;
const SERVICE = 'https://services.example.com/rest/services/Land/MapServer/8';
const PICTURES = '00000000-0000-4000-8000-0000000a1a01';
const LINES = LINES_ID;

/** Every layer, address and value is synthetic. */
const pictures: MapLayerView = {
  id: PICTURES,
  name: 'Synthetic townships',
  kind: 'arcgis_image',
  url: 'https://services.example.com/rest/services/Grid/MapServer',
  wmsLayers: null,
  sourceName: 'Synthetic publisher',
  colour: '#2f6baa',
  colourField: null,
  colours: [],
  fileName: null,
  featureCount: null,
  createdByName: null,
  createdAt: '2026-11-19T18:00:00Z',
  version: 'v1',
  alsoFields: [],
  onlyField: null,
  onlyValues: [],
  overview: null,
  lineWidth: null,
  opacity: 1,
  minZoom: null,
  maxZoom: null,
  definitionExpression: null,
  othersShown: true,
  map: null,
  mapVisible: true,
  tileLevels: null,
};
const offAtFirst: MapLayerView = {
  ...pictures,
  id: LINES,
  name: 'Synthetic agreements',
  mapVisible: false,
};

function listOf(...layers: MapLayerView[]) {
  return () => Response.json({ layers });
}

const noLegend = {
  [`GET /petroleum/layers/${PICTURES}/legend?c=2&${ORGANIZATION}`]: () =>
    Response.json({ entries: [] }),
  [`GET /petroleum/layers/${LINES}/legend?c=2&${ORGANIZATION}`]: () =>
    Response.json({ entries: [] }),
};

beforeEach(() => {
  clearApiCache();
  window.localStorage.clear();
  prepare.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Opens a group of the Layers panel (F-427), if it is folded. */
const openGroup = async (card: HTMLElement, title: string) => {
  const [group] = within(card).getAllByRole('region', { name: title });
  if (!group) throw new Error(`No group ${title}`);
  const [heading] = within(group).getAllByRole('button');
  if (heading?.getAttribute('aria-expanded') === 'false') await userEvent.click(heading);
};

describe('a starting point from the home page (F-426)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('applies it once, then drops it from the address', async () => {
    window.history.replaceState(null, '', '/map?start=gas-pipelines&keep=1');
    mockApi({ [LIST]: listOf(), ...noLegend });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    expect(within(card).getByRole('switch', { name: 'Pipelines' })).toBeChecked();
    // Its section is the one open, with both filters set, so operating gas lines are drawn.
    expect(within(card).getByRole('button', { name: /^Natural gas/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(card).getByRole('button', { name: /^Operating/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(card).getByRole('button', { name: /^Crude oil/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    // A reload, Back or a copied address opens the map as it is by default.
    expect(window.location.pathname).toBe('/map');
    expect(window.location.search).toBe('?keep=1');
  });

  it('ignores a key it does not know, and drops it', async () => {
    window.history.replaceState(null, '', '/map?start=nonsense');
    mockApi({ [LIST]: listOf(), ...noLegend });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    await openGroup(card, 'Facilities and pipelines');
    await openGroup(card, 'Drilling');
    expect(within(card).getByRole('switch', { name: 'Pipelines' })).not.toBeChecked();
    expect(within(card).getByRole('switch', { name: 'Rigs' })).not.toBeChecked();
    expect(window.location.search).toBe('');
  });
});

describe('the side card (F-267)', () => {
  it('opens one section at a time, each with its switch, and folds away', async () => {
    const calls = mockApi({ [LIST]: listOf(), ...noLegend });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    // The page's heading stays while the legend is folded (F-440).
    expect(screen.getByRole('heading', { name: 'Alberta oil and gas map' })).toBeInTheDocument();
    for (const title of ['Land', 'Facilities and pipelines', 'Drilling']) {
      await openGroup(card, title);
    }
    // When the map opens only the wells and the formations are on (F-284).
    expect(within(card).getByRole('switch', { name: 'Wells & licences' })).toBeChecked();
    expect(within(card).getByRole('switch', { name: 'Formations' })).toBeChecked();
    for (const title of ['Land sales', 'Land today', 'Facilities', 'Pipelines', 'Rigs']) {
      expect(within(card).getByRole('switch', { name: title })).not.toBeChecked();
    }
    // The sales' totals are asked for while Land sales is off, for Jump to's next and last sale.
    await waitFor(() => {
      expect(calls.some((c) => c.path.startsWith('/petroleum/land-sales/summary'))).toBe(true);
    });
    // Wells & licences is open at first; opening another closes it.
    const sales = within(card).getByRole('button', { name: 'Land sales' });
    const wells = within(card).getByRole('button', { name: 'Wells & licences' });
    expect(wells).toHaveAttribute('aria-expanded', 'true');
    expect(sales).toHaveAttribute('aria-expanded', 'false');
    // The statuses are chips; the parts of a well have no switches any more.
    expect(within(card).getByRole('group', { name: 'Statuses shown' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Producing' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(card).queryByText('Main legs')).not.toBeInTheDocument();
    expect(within(card).queryByText('Planned lines')).not.toBeInTheDocument();
    await userEvent.click(within(card).getByRole('switch', { name: 'Land sales' }));
    await userEvent.click(sales);
    expect(wells).toHaveAttribute('aria-expanded', 'false');
    expect(sales).toHaveAttribute('aria-expanded', 'true');
    // A year, or dates from and to (F-303).
    expect(within(card).getByRole('combobox', { name: 'Sale year' })).toBeInTheDocument();
    // Every parcel at first, whatever its rights (the owner, 2026-11-25).
    expect(within(card).getByRole('combobox', { name: 'Rights include' })).toHaveDisplayValue(
      'All rights',
    );
    await userEvent.type(within(card).getByLabelText('Sales from'), '2023-03-01');
    expect(within(card).getByLabelText('Sales from')).toHaveValue('2023-03-01');
    expect(within(card).getByRole('button', { name: '2 yrs' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await userEvent.click(within(card).getByRole('button', { name: 'Land today' }));
    expect(within(card).getByRole('combobox', { name: 'Rights include' })).toHaveDisplayValue(
      'All rights',
    );
    await userEvent.click(wells);
    // A section switched off stays open with its filters, to set before switching it on
    // (F-304): a status chosen while off is kept when it comes back on.
    await userEvent.click(within(card).getByRole('switch', { name: 'Wells & licences' }));
    expect(wells).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(card).getByText(/Off: choose the filters, then switch it on/),
    ).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Producing' }));
    await userEvent.click(within(card).getByRole('switch', { name: 'Wells & licences' }));
    expect(within(card).queryByText(/Off: choose the filters/)).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Producing' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    // Folded, the card leaves the map; the toolbar's Layers brings it back.
    await userEvent.click(within(card).getByRole('button', { name: 'Hide layers' }));
    expect(screen.queryByRole('complementary', { name: 'Layers' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Layers' }));
    expect(screen.getByRole('complementary', { name: 'Layers' })).toBeInTheDocument();
  });

  // F-302: one Operator box fills the operator boxes of wells, facilities and pipelines.
  it('fills every layer’s operator box from the one Operator box', async () => {
    const calls = mockApi({
      [LIST]: listOf(),
      ...noLegend,
      [`GET /petroleum/operators?${ORGANIZATION}`]: () =>
        Response.json({
          operators: [
            {
              name: 'Sample Midstream Ltd.',
              codes: ['B0Y2'],
              wells: 0,
              facilities: 3,
              pipelines: 80,
              land: 0,
            },
          ],
        }),
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    const box = within(card).getByPlaceholderText('Every operator');
    await userEvent.click(box);
    await waitFor(() => {
      expect(calls.some((c) => c.path.startsWith('/petroleum/operators?'))).toBe(true);
    });
    await userEvent.type(box, 'Sample Midstream Ltd.');
    expect(
      await within(card).findByText('Loaded: 3 facilities · 80 pipeline segments.'),
    ).toBeInTheDocument();
    // Wells & licences is open: its own box holds the same name.
    expect(within(card).getByPlaceholderText('Any operator')).toHaveValue('Sample Midstream Ltd.');
    await openGroup(card, 'Facilities and pipelines');
    await openGroup(card, 'Land');
    await userEvent.click(within(card).getByRole('button', { name: 'Pipelines' }));
    expect(within(card).getByPlaceholderText('Any licensee')).toHaveValue('Sample Midstream Ltd.');
    // Land by name too (part 3): Land today's Holder and Land sales' Buyer.
    await userEvent.click(within(card).getByRole('button', { name: 'Land today' }));
    expect(within(card).getByPlaceholderText('Any holder')).toHaveValue('Sample Midstream Ltd.');
    await userEvent.click(within(card).getByRole('button', { name: 'Land sales' }));
    expect(within(card).getByPlaceholderText('Any buyer')).toHaveValue('Sample Midstream Ltd.');
    await userEvent.click(within(card).getByRole('button', { name: 'Every operator' }));
    expect(box).toHaveValue('');
    expect(within(card).getByPlaceholderText('Any buyer')).toHaveValue('');
  });

  // F-302 part 2: colour by operator, the ten in view in the legend in place of the statuses.
  it('colours by operator on request, with the operators in the legend', async () => {
    mockApi({ [LIST]: listOf(), ...noLegend });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    // The legend is in the Layers panel, beneath its layer (F-427): no box of its own.
    expect(screen.queryByRole('group', { name: 'Legend' })).toBeNull();
    expect(within(card).getByRole('group', { name: 'Wells legend' })).toBeInTheDocument();
    expect(within(card).queryByRole('group', { name: 'Operators in view' })).toBeNull();
    const colourBy = within(card).getByRole('group', { name: 'Colour by' });
    await userEvent.click(within(colourBy).getByRole('button', { name: 'Operator' }));
    const operators = within(card).getByRole('group', { name: 'Operators in view' });
    // Nothing drawn in view in this test: the panel says what to do.
    expect(within(operators).getByText(/None yet/)).toBeInTheDocument();
    expect(within(card).queryByRole('group', { name: 'Wells legend' })).toBeNull();
    await userEvent.click(within(colourBy).getByRole('button', { name: 'Status' }));
    expect(within(card).queryByRole('group', { name: 'Operators in view' })).toBeNull();
  });

  // F-307: what each layer shows is in a window, opened from the Layers panel's foot (F-427).
  // F-424: no licence or terms wording in it.
  it('explains the data in a window opened from the panel, with no licence wording', async () => {
    mockApi({ [LIST]: listOf(), ...noLegend });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    expect(within(card).queryByText(/Sources|terms of use/i)).toBeNull();
    await userEvent.click(within(card).getByRole('button', { name: /About the data/ }));
    const dialog = await screen.findByRole('dialog', { name: "About the map's data" });
    expect(within(dialog).getAllByText(/AER/).length).toBeGreaterThan(0);
    expect(dialog).not.toHaveTextContent(/Licence|licensed|non-commercial|not exported|©/);
    // Land today and Land sales are off, so nothing has answered: no claim that nothing is loaded.
    expect(
      within(dialog).getAllByText(/The date of its load shows once the layer is on/),
    ).toHaveLength(2);
    expect(dialog).not.toHaveTextContent(/No land( sales)? loaded yet/);
  });

  // F-427: every section in one group, and no group empty.
  it('gathers every section into one group by subject', () => {
    const all = LAYER_GROUPS.flatMap((group) => group.sections);
    expect([...all].sort()).toEqual(
      [
        'facilities',
        'formations',
        'geology',
        'land',
        'pipelines',
        'prices',
        'rigs',
        'sales',
        'wells',
      ].sort(),
    );
    for (const group of LAYER_GROUPS) expect(group.sections.length).toBeGreaterThan(0);
  });

  // F-427-D2-04: a section opened from elsewhere (Jump to here) opens its group, so its filters
  // are seen; the group stays open after the section closes.
  it('opens the group of a section opened from elsewhere', async () => {
    mockApi({ [LIST]: listOf(), ...noLegend });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    const [land] = within(card).getAllByRole('region', { name: 'Land' });
    if (!land) throw new Error('No group Land');
    expect(within(land).getByRole('button', { name: /^Land/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await userEvent.click(within(card).getByText('Jump to'));
    await userEvent.click(within(card).getByRole('button', { name: /^Duvernay/ }));
    const sales = within(card).getByRole('button', { name: 'Land sales' });
    expect(sales).toHaveAttribute('aria-expanded', 'true');
    expect(within(card).getByRole('combobox', { name: 'Sale year' })).toBeVisible();
    await userEvent.click(sales);
    expect(within(card).getByRole('button', { name: 'Land today' })).toBeVisible();
  });

  // F-427-D2-01: hidden, the panel stays mounted, so a legend still being asked for is not cut
  // off, and shows once the panel is back.
  it('keeps the panel mounted while hidden, a legend asked for arriving', async () => {
    let answer: (value: Response) => void = () => undefined;
    const calls = mockApi({
      [LIST]: listOf(pictures),
      [`GET /petroleum/layers/${PICTURES}/legend?c=2&${ORGANIZATION}`]: () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    await waitFor(() => {
      expect(calls.some((c) => c.path.includes('/legend'))).toBe(true);
    });
    await userEvent.click(within(card).getByRole('button', { name: 'Hide layers' }));
    expect(screen.queryByRole('complementary', { name: 'Layers' })).toBeNull();
    answer(Response.json({ entries: [{ label: 'Synthetic township', image: null }] }));
    await userEvent.click(screen.getByRole('button', { name: 'Layers' }));
    expect(await within(card).findByText('Synthetic township')).toBeVisible();
    expect(calls.filter((c) => c.path.includes('/legend'))).toHaveLength(1);
  });

  it('shows the rigs on a well now, then every move in 90 days, all of Alberta (F-282)', async () => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString();
    const rig = (ago: number, rigNumber: string, wellName: string) => ({
      geometry: { coordinates: [-116, 54] },
      properties: {
        wellId: '00/01-02-055-05W5/0',
        wellName,
        licenceNumber: '0500001',
        licenseeBaId: 'A1XX',
        licenseeName: 'Synthetic Energy Ltd.',
        contractorBaId: 'C1XX',
        contractorName: 'Synthetic Drilling Inc.',
        rigNumber,
        activityType: 'Drill To LD',
        activityAt: day(ago),
        listDate: day(ago).slice(0, 10),
        surfaceLocation: '01-02-055-05W5',
        place: 'well',
      },
    });
    const calls = mockApi({
      [LIST]: listOf(),
      ...noLegend,
      [`GET /petroleum/aer/rigs?${ORGANIZATION}&days=90`]: () =>
        Response.json({
          source: { latestListDate: day(0).slice(0, 10), lastSeenAt: null, preliminary: true },
          days: 90,
          listDates: [],
          located: {
            type: 'FeatureCollection',
            features: [rig(2, '7', 'NOW A'), rig(20, '7', 'BEFORE A'), rig(5, '9', 'NOW B')],
          },
          unlocated: [],
          truncated: false,
        }),
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    await openGroup(card, 'Drilling');
    // Off when the map opens (F-284), and not asked for until switched on.
    const rigsSwitch = within(card).getByRole('switch', { name: 'Rigs' });
    expect(rigsSwitch).not.toBeChecked();
    expect(calls.some((c) => c.path.startsWith('/petroleum/aer/rigs'))).toBe(false);
    await userEvent.click(rigsSwitch);
    expect(await screen.findByText('Rigs drawn: 2')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Rigs' }));
    expect(within(card).getByText(/on a well now/)).toHaveTextContent('2 rigs on a well now');
    await userEvent.click(within(card).getByRole('button', { name: '90 days' }));
    expect(await screen.findByText('Rigs drawn: 3')).toBeInTheDocument();
    expect(within(card).getByText(/on a well now/)).toHaveTextContent('3 moves in 90 days');
    // The days with no rig list are named.
    expect(within(card).getByText(/No rig list held for/)).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/petroleum/aer/rigs'))).toHaveLength(1);
  });

  it('switches each formation by itself, the Duvernay on at first, the wells untouched (F-280, F-281)', async () => {
    const calls = mockApi({
      [LIST]: listOf(),
      ...noLegend,
      'GET /outlines/duvernay.geojson': OUTLINE_FILE,
      'GET /outlines/montney.geojson': OUTLINE_FILE,
      'GET /outlines/nisku.geojson': OUTLINE_FILE,
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    expect(within(card).getByRole('switch', { name: 'Formations' })).toBeChecked();
    expect(await screen.findByText('Outlines: duvernay')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Formations' }));
    const list = within(card).getByRole('group', { name: 'Shale plays' });
    const others = within(card).getByRole('group', { name: 'Other formations' });
    for (const name of ['Cardium', 'Mannville (undivided)', 'Winterburn (Nisku)', 'Leduc']) {
      expect(within(others).getByRole('switch', { name })).not.toBeChecked();
    }
    for (const name of ['Wilrich', 'North Nordegg', 'Basal Banff / Exshaw', 'Muskwa']) {
      expect(within(list).getByRole('switch', { name })).not.toBeChecked();
    }
    expect(within(list).getByRole('switch', { name: 'Duvernay' })).toBeChecked();
    // A formation switched on is fetched once and drawn beside the others.
    await userEvent.click(within(list).getByRole('switch', { name: 'Montney' }));
    expect(await screen.findByText('Outlines: montney duvernay')).toBeInTheDocument();
    // One of the 3D model's, drawn after the shale plays.
    await userEvent.click(within(others).getByRole('switch', { name: 'Winterburn (Nisku)' }));
    expect(await screen.findByText('Outlines: montney duvernay nisku')).toBeInTheDocument();
    await userEvent.click(within(list).getByRole('switch', { name: 'Duvernay' }));
    expect(await screen.findByText('Outlines: montney nisku')).toBeInTheDocument();
    // The section's own switch takes every outline off; the wells' section stays as it was.
    await userEvent.click(within(card).getByRole('switch', { name: 'Formations' }));
    expect(await screen.findByText('Outlines: none')).toBeInTheDocument();
    expect(within(card).getByRole('switch', { name: 'Wells & licences' })).toBeChecked();
    expect(calls.filter((c) => c.path === '/outlines/montney.geojson')).toHaveLength(1);
    expect(calls.filter((c) => c.path === '/outlines/duvernay.geojson')).toHaveLength(1);
  });
});

describe('Ask the map (F-254)', () => {
  const ASK = `POST /petroleum/ask?${ORGANIZATION}`;
  // In the side card behind its button (F-305): pressed, the box shows, ready to type.
  const openAsk = async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Ask the map' }));
    const box = screen.getByRole('textbox', { name: 'Ask the map' });
    expect(box).toHaveFocus();
    return box;
  };

  it('applies Claude’s reading, names what it set, and undoes it', async () => {
    const calls = mockApi({
      [LIST]: listOf(),
      ...noLegend,
      'GET /outlines/duvernay.geojson': OUTLINE_FILE,
      'GET /outlines/cardium.geojson': OUTLINE_FILE,
      [ASK]: () =>
        Response.json({
          settings: {
            basemap: 'satellite',
            formations: { on: true, shown: ['cardium'] },
            open: 'formations',
          },
          reasons: [],
        }),
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    expect(await screen.findByText('Outlines: duvernay')).toBeInTheDocument();
    // Not on the map until asked for.
    expect(screen.queryByRole('textbox', { name: 'Ask the map' })).toBeNull();
    const box = await openAsk();
    // A panel beside the menu, opened by the button at the menu's foot (F-306).
    const panel = screen.getByRole('region', { name: 'Ask the map panel' });
    expect(within(panel).getByRole('search', { name: 'Ask the map' })).toBeInTheDocument();
    const tools = screen.getByRole('toolbar', { name: 'Map tools' });
    expect(within(tools).getByRole('button', { name: 'Ask the map' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await userEvent.type(box, 'Cardium outline on satellite{Enter}');
    expect(await screen.findByText('Stand-in map: satellite, 0 pins')).toBeInTheDocument();
    expect(await screen.findByText('Outlines: cardium', { selector: 'p' })).toBeInTheDocument();
    const status = screen.getByRole('status');
    expect(within(status).getByText('Satellite view')).toBeInTheDocument();
    expect(within(status).getByText('Outlines: cardium')).toBeInTheDocument();
    // The section the request named is the one left open.
    expect(within(card).getByRole('switch', { name: 'Cardium' })).toBeChecked();
    // The request stays in the box, to edit and send again.
    expect(box).toHaveValue('Cardium outline on satellite');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      text: 'Cardium outline on satellite',
    });
    // Read by Claude: no word for the fallback.
    expect(status).not.toHaveTextContent('word matching');
    await userEvent.click(within(status).getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Stand-in map: map, 0 pins')).toBeInTheDocument();
    expect(await screen.findByText('Outlines: duvernay')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    // The panel's close button slides it away; the menu's button brings it back.
    await userEvent.click(within(panel).getByRole('button', { name: 'Close Ask the map' }));
    expect(screen.queryByRole('region', { name: 'Ask the map panel' })).toBeNull();
  });

  // F-427-D2-03: the toolbar's Ask opens its panel while the Layers panel is hidden too.
  it('opens from the toolbar while the Layers panel is hidden', async () => {
    mockApi({ [LIST]: listOf(), ...noLegend });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const card = await screen.findByRole('complementary', { name: 'Layers' });
    await userEvent.click(within(card).getByRole('button', { name: 'Hide layers' }));
    expect(screen.queryByRole('complementary', { name: 'Layers' })).toBeNull();
    await openAsk();
    expect(screen.getByRole('region', { name: 'Ask the map panel' })).toBeVisible();
  });

  it('names the place it moved to (F-254 part 3)', async () => {
    mockApi({
      [LIST]: listOf(),
      ...noLegend,
      'GET /outlines/duvernay.geojson': OUTLINE_FILE,
      [ASK]: () =>
        Response.json({
          settings: { wells: { on: true } },
          reasons: [],
          place: { label: 'T62 R22 W5', bounds: [-117.2, 54.3, -117, 54.4] },
        }),
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const box = await openAsk();
    await userEvent.type(box, 'wells in Twp 62 Rge 22 W5{Enter}');
    const status = await screen.findByRole('status');
    expect(within(status).getByText('Moved to T62 R22 W5')).toBeInTheDocument();
    expect(within(status).getByText('Wells on')).toBeInTheDocument();
    expect(within(status).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('reads by word matching when Claude cannot answer, says so, and offers examples', async () => {
    mockApi({
      [LIST]: listOf(),
      ...noLegend,
      'GET /outlines/duvernay.geojson': OUTLINE_FILE,
      [ASK]: () =>
        Response.json(
          { error: { code: 'CLAUDE_NOT_CONFIGURED', message: 'Claude is not set up yet.' } },
          { status: 503 },
        ),
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const box = await openAsk();
    expect(screen.getByRole('button', { name: 'Rigs now' })).toBeInTheDocument();
    await userEvent.type(box, 'the weather tomorrow{Enter}');
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Nothing in the request matched what this map can show.');
    expect(within(status).queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    await userEvent.clear(box);
    await userEvent.type(box, 'Abandoned wells with production over 100 bbl{Enter}');
    expect(await screen.findByText('Wells: abandoned')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'This map cannot filter by production yet.',
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Claude could not answer, so the bar read the request by its own word matching',
    );
    const card = screen.getByRole('complementary', { name: 'Layers' });
    const chips = within(card).getByRole('group', { name: 'Statuses shown' });
    expect(within(chips).getByRole('button', { name: 'Abandoned' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(chips).getByRole('button', { name: 'Producing' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});

describe('FullPageMap', () => {
  it('shows a map of Canada with map styles, no companies and only oil and gas layers (F-239, F-247)', async () => {
    const calls = mockApi({ [LIST]: listOf(), ...noLegend });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    expect(await screen.findByText('Stand-in map: map, 0 pins')).toBeInTheDocument();
    expect(screen.getByText(`Starts at ${CANADA.join(' ')}`)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Map style' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More layers' })).toBeInTheDocument();
    await waitFor(() => {
      expect(calls.some((call) => call.path.startsWith('/petroleum/layers'))).toBe(true);
    });
    // Neither companies' places nor grain's map layers are asked for.
    expect(calls.some((call) => call.path.startsWith('/facilities'))).toBe(false);
    expect(calls.some((call) => call.path.startsWith('/map-layers'))).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'More layers' }));
    expect(screen.getByText('No map layers yet. Admins add them in Settings.')).toBeInTheDocument();
  });

  it('starts each visit from the admin’s choice, and remembers no switching (the owner, 2026-11-19)', async () => {
    const calls = mockApi({ [LIST]: listOf(pictures, offAtFirst), ...noLegend });
    const first = render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await userEvent.click(await screen.findByRole('button', { name: 'More layers (1)' }));
    const panel = screen.getByRole('region', { name: 'Map layers' });
    const on = within(panel).getByRole('switch', { name: /Synthetic townships/ });
    const off = within(panel).getByRole('switch', { name: /Synthetic agreements/ });
    expect(on).toBeChecked();
    expect(off).not.toBeChecked();
    // Its pictures are asked for under the oil and gas routes, naming the organization.
    expect(
      screen.getByText(
        `Drawn: ${window.location.origin}/api/v1/petroleum/layers/${PICTURES}/tiles/{z}/{x}/{y}.png?c=2&${ORGANIZATION}`,
      ),
    ).toBeInTheDocument();

    await userEvent.click(on);
    await userEvent.click(off);
    expect(on).not.toBeChecked();
    expect(off).toBeChecked();
    expect(screen.getByRole('button', { name: 'More layers (1)' })).toBeInTheDocument();
    expect(screen.getByText(/Drawn: .*a1a02\/tiles/)).toBeInTheDocument();

    // Opened again: the admin's choice, not the person's last switches. Nothing was stored.
    first.unmount();
    expect(window.localStorage.length).toBe(0);
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    expect(await screen.findByText(/Drawn: .*a1a01\/tiles/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More layers (1)' })).toBeInTheDocument();
    // Every request to the API names the organization (F-247-2-D1-04); the township grid's file
    // is served with the app, not by the API (F-271).
    const api = calls.filter((call) => !servedWithTheApp(call.path));
    expect(api.length).toBeGreaterThan(0);
    for (const call of api) expect(call.path).toContain(ORGANIZATION);
  });

  it('offers Settings to admins only', async () => {
    mockApi({ [LIST]: listOf(), ...noLegend });
    const { unmount } = render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    expect(await screen.findByRole('button', { name: 'Map settings' })).toBeInTheDocument();
    unmount();
    for (const role of ['viewer', 'analyst', 'trader', 'operations']) {
      const view = render(
        <FullPageMap session={{ ...SESSION, organization: { ...ORG, role } }} mapbox={MAPBOX} />,
      );
      expect(await screen.findByRole('button', { name: 'More layers' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Map settings' })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('adds a layer in Settings and removes it, the open map following (F-247-2-D1-02, D1-03)', async () => {
    let kept: MapLayerView[] = [];
    const inspection: LayerInspection = {
      kind: 'arcgis_features',
      url: SERVICE,
      wmsLayers: null,
      title: 'Synthetic agreements',
      copyright: 'Open licence.',
      fields: ['STATUS'],
      values: null,
      count: 12,
      drawing: null,
    };
    const added: MapLayerView = {
      ...pictures,
      id: LINES,
      name: 'Synthetic agreements',
      kind: 'arcgis_features',
      url: SERVICE,
    };
    const calls = mockApi({
      [LIST]: () => Response.json({ layers: kept }),
      [`POST /petroleum/layers/inspect?${ORGANIZATION}`]: () => Response.json(inspection),
      [`POST /petroleum/layers?${ORGANIZATION}`]: () => {
        kept = [added];
        return Response.json({ id: LINES }, { status: 201 });
      },
      [`POST /petroleum/layers/${LINES}/remove?${ORGANIZATION}`]: () => {
        kept = [];
        return Response.json({ id: LINES });
      },
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Map settings' }));
    const settings = await screen.findByRole('dialog', { name: 'Map settings' });
    expect(
      await within(settings).findByText(/No map layers yet. Add one from a web address;/),
    ).toBeInTheDocument();

    await userEvent.click(within(settings).getByRole('button', { name: 'Add map layer' }));
    const form = await screen.findByRole('dialog', { name: 'Add map layer' });
    // Only web addresses of live ArcGIS layers: no file, no whole ArcGIS map.
    expect(within(form).queryByRole('group', { name: 'Where the layer comes from' })).toBeNull();
    expect(within(form).getByText(/A live ArcGIS layer:/)).toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText('Web address'), SERVICE);
    await userEvent.click(within(form).getByRole('button', { name: 'Check' }));
    await within(form).findByText(/Found:/);
    await userEvent.type(within(form).getByLabelText('Published by'), 'Synthetic publisher');
    // No terms are asked for (F-432), whatever the service's copyright text says.
    expect(within(form).queryByLabelText('Link to its terms of use')).toBeNull();
    expect(within(form).queryByLabelText('What the terms allow')).toBeNull();
    const atOpen = within(form).getByRole('checkbox', { name: 'On when the map opens' });
    expect(atOpen).not.toBeChecked();
    await userEvent.click(atOpen);
    await userEvent.click(within(form).getByRole('button', { name: 'Add layer' }));

    // Saved with the admin's choice, without a zoomed-out view; the form closes normally.
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add map layer' })).not.toBeInTheDocument();
    });
    const create = calls.find(
      (c) => c.method === 'POST' && c.path === `/petroleum/layers?${ORGANIZATION}`,
    );
    expect(create?.body).toMatchObject({ source: 'web', url: SERVICE, mapVisible: true });
    expect(create?.body).not.toHaveProperty('termsUrl');
    expect(create?.body).not.toHaveProperty('termsNote');
    expect(prepare).not.toHaveBeenCalled();
    expect(calls.some((c) => /\/(count|pages|overview)/.test(c.path))).toBe(false);
    // The list in Settings and the map's own list were both read again.
    expect(await within(settings).findByText('Synthetic agreements')).toBeInTheDocument();
    expect(within(settings).getByText(/On when the map opens\./)).toBeInTheDocument();
    expect(within(settings).queryByText(/Added by/)).not.toBeInTheDocument();
    expect(within(settings).queryByRole('button', { name: /zoomed-out view/ })).toBeNull();
    expect(await screen.findByText(`Drawn: ${LINES}`)).toBeInTheDocument();

    await userEvent.click(within(settings).getByRole('button', { name: 'Remove' }));
    await userEvent.click(within(settings).getByRole('button', { name: 'Remove for everyone' }));
    expect(await screen.findByText('Drawn: nothing')).toBeInTheDocument();
    for (const call of calls.filter((c) => !servedWithTheApp(c.path))) {
      expect(call.path).toContain(ORGANIZATION);
    }
    expect(calls.some((call) => call.path.startsWith('/map-layers'))).toBe(false);
  });

  it('changes a layer’s opening default in Settings, the open map following (F-247-2-D1-02)', async () => {
    const lines: MapLayerView = {
      ...pictures,
      id: LINES,
      name: 'Synthetic agreements',
      kind: 'arcgis_features',
      url: SERVICE,
      mapVisible: false,
    };
    let kept = [lines];
    const calls = mockApi({
      [LIST]: () => Response.json({ layers: kept }),
      [`PATCH /petroleum/layers/${LINES}?${ORGANIZATION}`]: () => {
        kept = [{ ...lines, mapVisible: true, version: 'v2' }];
        return Response.json({ id: LINES });
      },
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    expect(await screen.findByText('Drawn: nothing')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Map settings' }));
    const settings = await screen.findByRole('dialog', { name: 'Map settings' });
    expect(await within(settings).findByText(/Off when the map opens\./)).toBeInTheDocument();
    await userEvent.click(within(settings).getByRole('button', { name: 'Edit' }));
    const form = await screen.findByRole('dialog', { name: 'Edit Synthetic agreements' });
    await userEvent.click(within(form).getByRole('checkbox', { name: 'On when the map opens' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));

    // Saved and closed normally, with no zoomed-out view prepared.
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Edit Synthetic agreements' }),
      ).not.toBeInTheDocument();
    });
    const change = calls.find((c) => c.method === 'PATCH');
    expect(change?.body).toMatchObject({ version: 'v1', mapVisible: true, wmsLayers: null });
    expect(prepare).not.toHaveBeenCalled();
    expect(await within(settings).findByText(/On when the map opens\./)).toBeInTheDocument();
    // Nobody switched it this visit, so the map follows the new default at once.
    expect(await screen.findByText(`Drawn: ${LINES}`)).toBeInTheDocument();
  });

  // F-247-2-R15-01: a layer added in one colour with a limit ("Only where"): choosing the
  // limit counts again without starting the form over, and the limit is saved with the layer.
  it('adds a one-colour layer with its limit', async () => {
    const inspection: LayerInspection = {
      kind: 'arcgis_features',
      url: SERVICE,
      wmsLayers: null,
      title: 'Synthetic agreements',
      copyright: 'Open licence.',
      fields: ['STATUS'],
      values: null,
      count: 12,
      drawing: null,
    };
    const calls = mockApi({
      [LIST]: listOf(),
      [`POST /petroleum/layers/inspect?${ORGANIZATION}`]: () => Response.json(inspection),
      [`POST /petroleum/layers?${ORGANIZATION}`]: () =>
        Response.json({ id: LINES }, { status: 201 }),
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Map settings' }));
    const settings = await screen.findByRole('dialog', { name: 'Map settings' });
    await userEvent.click(await within(settings).findByRole('button', { name: 'Add map layer' }));
    const form = await screen.findByRole('dialog', { name: 'Add map layer' });
    await userEvent.type(within(form).getByLabelText('Web address'), SERVICE);
    await userEvent.click(within(form).getByRole('button', { name: 'Check' }));
    await within(form).findByText(/Found:/);
    await userEvent.type(within(form).getByLabelText('Published by'), 'Synthetic publisher');
    // No terms are asked for (F-432), whatever the service's copyright text says.
    expect(within(form).queryByLabelText('Link to its terms of use')).toBeNull();
    expect(within(form).queryByLabelText('What the terms allow')).toBeNull();
    // Colour by stays "One colour"; the limit is chosen and typed.
    await userEvent.click(within(form).getByText('Shared track and limits (optional)'));
    await choose(within(form).getByLabelText('Only where'), 'STATUS');
    const values = await within(form).findByLabelText('is one of');
    await userEvent.type(values, 'Active');
    await userEvent.tab();
    // Counted again under the limit, and the limit is still in the form.
    await waitFor(() => {
      const counts = calls.filter((c) => c.path === `/petroleum/layers/inspect?${ORGANIZATION}`);
      expect(counts.at(-1)?.body).toMatchObject({
        field: null,
        onlyField: 'STATUS',
        onlyValues: ['Active'],
      });
    });
    expect(within(form).getByLabelText('is one of')).toHaveValue('Active');
    expect(within(form).getByLabelText('Published by')).toHaveValue('Synthetic publisher');

    await userEvent.click(within(form).getByRole('button', { name: 'Add layer' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add map layer' })).not.toBeInTheDocument();
    });
    const create = calls.find(
      (c) => c.method === 'POST' && c.path === `/petroleum/layers?${ORGANIZATION}`,
    );
    expect(create?.body).toMatchObject({
      colourField: null,
      alsoFields: [],
      onlyField: 'STATUS',
      onlyValues: ['Active'],
    });
  });

  // F-247-2-R14-02: a layer in one colour with a limit ("Only where") keeps the limit when an
  // admin edits something else about it.
  it('keeps a one-colour layer’s limit when only its opening default is changed', async () => {
    const limited: MapLayerView = {
      ...pictures,
      id: LINES,
      name: 'Synthetic agreements',
      kind: 'arcgis_features',
      url: SERVICE,
      mapVisible: false,
      colourField: null,
      onlyField: 'NET',
      onlyValues: ['M'],
    };
    const calls = mockApi({
      [LIST]: listOf(limited),
      [`PATCH /petroleum/layers/${LINES}?${ORGANIZATION}`]: () => Response.json({ id: LINES }),
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Map settings' }));
    const settings = await screen.findByRole('dialog', { name: 'Map settings' });
    await userEvent.click(await within(settings).findByRole('button', { name: 'Edit' }));
    const form = await screen.findByRole('dialog', { name: 'Edit Synthetic agreements' });
    await userEvent.click(within(form).getByRole('checkbox', { name: 'On when the map opens' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'PATCH')).toBe(true);
    });
    expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      mapVisible: true,
      colourField: null,
      alsoFields: [],
      onlyField: 'NET',
      onlyValues: ['M'],
    });
  });

  // F-247-2-R20-02: a layer kept with a colour field and no colours of its own (the API takes
  // it; the map draws it in its one colour) can still be edited when its colouring stays.
  it('saves an edit of a layer coloured by a field with no colours kept', async () => {
    const plain: MapLayerView = {
      ...pictures,
      id: LINES,
      name: 'Synthetic agreements',
      kind: 'arcgis_features',
      url: SERVICE,
      mapVisible: false,
      colourField: 'STATUS',
      colours: [],
    };
    const calls = mockApi({
      [LIST]: listOf(plain),
      [`PATCH /petroleum/layers/${LINES}?${ORGANIZATION}`]: () => Response.json({ id: LINES }),
    });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Map settings' }));
    const settings = await screen.findByRole('dialog', { name: 'Map settings' });
    await userEvent.click(await within(settings).findByRole('button', { name: 'Edit' }));
    const form = await screen.findByRole('dialog', { name: 'Edit Synthetic agreements' });
    await userEvent.click(within(form).getByRole('checkbox', { name: 'On when the map opens' }));
    const save = within(form).getByRole('button', { name: 'Save' });
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'PATCH')).toBe(true);
    });
    expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      mapVisible: true,
      colourField: 'STATUS',
      colours: [],
    });
  });

  // F-301, F-305: the legend is bottom right, the clicked shape's details bottom left; on a wide
  // screen both stay (on a phone the legend still makes way, F-247-2-R3-02).
  it('keeps the legend, bottom right, while a clicked shape’s details are open', async () => {
    const lines: MapLayerView = {
      ...pictures,
      id: LINES,
      name: 'Synthetic agreements',
      kind: 'arcgis_features',
      url: SERVICE,
      colourField: 'STATUS',
      colours: [['Active', '#e6194b']],
    };
    mockApi({ [LIST]: listOf(lines) });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    expect(await screen.findByRole('list', { name: 'Map layers shown' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Click a shape' }));
    await screen.findByRole('button', { name: 'Close details' });
    expect(screen.getByRole('list', { name: 'Map layers shown' })).toBeInTheDocument();
    // In the Layers panel, beneath the township grid (F-427).
    const card = screen.getByRole('complementary', { name: 'Layers' });
    expect(within(card).getByRole('list', { name: 'Map layers shown' })).toBeVisible();
  });

  // F-247-2-R9-02: an admin removes a picture layer while a teammate has the map open. The
  // map reports its picture refused; the list is read again and the layer leaves the map.
  it('reads the list again when a picture is refused, and draws only what it holds', async () => {
    let listed = [pictures];
    const calls = mockApi({ [LIST]: () => Response.json({ layers: listed }), ...noLegend });
    const lists = () => calls.filter((call) => `${call.method} ${call.path}` === LIST).length;
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    expect(await screen.findByText(/Drawn: .*a1a01.tiles/)).toBeInTheDocument();
    expect(lists()).toBe(1);

    listed = [];
    await userEvent.click(screen.getByRole('button', { name: 'A picture is refused' }));
    expect(await screen.findByText('Drawn: nothing')).toBeInTheDocument();
    expect(lists()).toBe(2);
    // Not once per refused picture: a view asks for many at once.
    await userEvent.click(screen.getByRole('button', { name: 'A picture is refused' }));
    await userEvent.click(screen.getByRole('button', { name: 'A picture is refused' }));
    expect(lists()).toBe(2);
  });

  // F-247-2-R10-01: a second layer removed just after the first. Its refusal comes during the
  // pause after the first re-read: the list is read once more when the pause ends.
  it('reads the list once more after the pause for a refusal that came during it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
      const second: MapLayerView = { ...pictures, id: LINES, name: 'Synthetic agreements' };
      let listed = [pictures, second];
      const calls = mockApi({ [LIST]: () => Response.json({ layers: listed }), ...noLegend });
      const lists = () => calls.filter((call) => `${call.method} ${call.path}` === LIST).length;
      render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
      expect(await screen.findByText(/Drawn: .*a1a01.tiles.*a1a02.tiles/)).toBeInTheDocument();

      listed = [second];
      await user.click(screen.getByRole('button', { name: 'A picture is refused' }));
      await waitFor(() => {
        expect(screen.queryByText(/Drawn: .*a1a01.tiles/)).not.toBeInTheDocument();
      });
      expect(lists()).toBe(2);

      listed = [];
      await user.click(screen.getByRole('button', { name: 'A picture is refused' }));
      expect(lists()).toBe(2);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await screen.findByText('Drawn: nothing')).toBeInTheDocument();
      expect(lists()).toBe(3);
      // The same list read again changes nothing, and nothing more is asked.
      await vi.advanceTimersByTimeAsync(30_000);
      expect(lists()).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  // F-247-2-R12-02: a square or picture refused ("not a member"), and access back before the
  // list is read again: the list comes back the same, so nothing else would ask again. The map
  // is told to, standing still. A layer merely missing is not asked for again by itself.
  it('asks the map again for what a refusal let go once the list is read well', async () => {
    const calls = mockApi({ [LIST]: listOf(pictures), ...noLegend });
    const lists = () => calls.filter((call) => `${call.method} ${call.path}` === LIST).length;
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    expect(await screen.findByText(/Drawn: .*a1a01.tiles/)).toBeInTheDocument();
    expect(screen.getByText('Asked again: 0')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'The person is refused' }));
    expect(await screen.findByText('Asked again: 1')).toBeInTheDocument();
    expect(lists()).toBe(2);
    expect(screen.getByText(/Drawn: .*a1a01.tiles/)).toBeInTheDocument();
  });

  // F-247-2-R12-02 (round 13): grain's database answers "not found" to a suspended member, so
  // a "not found" followed by the same list read well also has the map ask again; but only once
  // a minute, so a layer that is listed yet keeps answering "not found" ends there.
  it('asks the map again after a "not found" too, and not in a circle', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
      const calls = mockApi({ [LIST]: listOf(pictures), ...noLegend });
      const lists = () => calls.filter((call) => `${call.method} ${call.path}` === LIST).length;
      render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
      expect(await screen.findByText(/Drawn: .*a1a01.tiles/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'A picture is refused' }));
      expect(await screen.findByText('Asked again: 1')).toBeInTheDocument();
      expect(lists()).toBe(2);

      // "Not found" again within the minute (a second suspension and return, or a layer that
      // keeps answering so): the list is read once more, and the map is told to ask again when
      // the minute ends, not at once and not never (F-247-2-R14-01).
      await user.click(screen.getByRole('button', { name: 'A picture is refused' }));
      await vi.advanceTimersByTimeAsync(10_000);
      await waitFor(() => {
        expect(lists()).toBe(3);
      });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(lists()).toBe(3);
      expect(screen.getByText('Asked again: 1')).toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(25_000);
      expect(await screen.findByText('Asked again: 2')).toBeInTheDocument();
      // And nothing more by itself after that.
      await vi.advanceTimersByTimeAsync(120_000);
      expect(lists()).toBe(3);
      expect(screen.getByText('Asked again: 2')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  // F-247-2-R13-02: with many layers on, the legend scrolls within the Layers panel (F-427),
  // its heading and foot staying put.
  it('keeps a long legend within the panel, scrolling', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      ...pictures,
      id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      name: `Synthetic layer ${String(i)}`,
    }));
    mockApi({ [LIST]: listOf(...many) });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    const legend = await screen.findByRole('list', { name: 'Map layers shown' });
    expect(within(legend).getAllByRole('listitem')).toHaveLength(30);
    const card = screen.getByRole('complementary', { name: 'Layers' });
    const body = legend.closest('.overflow-y-auto');
    expect(body).not.toBeNull();
    expect(card).toContainElement(body as HTMLElement);
    expect(card).toContainElement(screen.getByRole('button', { name: /About the data/ }));
    expect(body).not.toContainElement(screen.getByRole('button', { name: /About the data/ }));
    expect(
      within(screen.getByRole('toolbar', { name: 'Map tools' })).getByRole('button', {
        name: 'More layers (30)',
      }),
    ).toBeInTheDocument();
  });

  // F-247-2-R9-01: a member suspended, then restored, with the map open. While the list is
  // refused there are no layers to ask about; moving the map asks for the list again.
  it('asks for the list again when the map moves after it was refused', async () => {
    let member = false;
    const calls = mockApi({
      [LIST]: () =>
        member
          ? Response.json({ layers: [pictures] })
          : Response.json(
              {
                error: { code: 'FORBIDDEN', message: 'You are not a member of this organization.' },
              },
              { status: 403 },
            ),
      ...noLegend,
    });
    const lists = () => calls.filter((call) => `${call.method} ${call.path}` === LIST).length;
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await waitFor(() => {
      expect(lists()).toBe(1);
    });
    expect(screen.getByText('Drawn: nothing')).toBeInTheDocument();

    member = true;
    await userEvent.click(screen.getByRole('button', { name: 'Move the map' }));
    expect(await screen.findByText(/Drawn: .*a1a01.tiles/)).toBeInTheDocument();
    expect(lists()).toBe(2);
    // Read well: moving the map asks for nothing more.
    await userEvent.click(screen.getByRole('button', { name: 'Move the map' }));
    expect(lists()).toBe(2);
  });

  // F-247-2-R17-01: a picture layer's legend is not shown from the page's memory. Switched
  // off, access removed, switched back on: nothing of it shows, at once or after the refusal,
  // and the refusal has the list read again.
  it('shows no kept legend when a picture layer is switched back on and refused', async () => {
    let member = true;
    const calls = mockApi({
      [LIST]: listOf(pictures),
      [`GET /petroleum/layers/${PICTURES}/legend?c=2&${ORGANIZATION}`]: () =>
        member
          ? Response.json({ entries: [{ label: 'Synthetic township', image: null }] })
          : Response.json(
              {
                error: { code: 'FORBIDDEN', message: 'You are not a member of this organization.' },
              },
              { status: 403 },
            ),
    });
    const lists = () => calls.filter((call) => `${call.method} ${call.path}` === LIST).length;
    const legends = () => calls.filter((call) => call.path.includes('/legend')).length;
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    expect(await screen.findByText('Synthetic township')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'More layers (1)' }));
    const panel = screen.getByRole('region', { name: 'Map layers' });
    const layer = within(panel).getByRole('switch', { name: /Synthetic townships/ });
    await userEvent.click(layer);
    expect(screen.queryByText('Synthetic township')).not.toBeInTheDocument();

    member = false;
    const before = legends();
    await userEvent.click(layer);
    // Not from memory while the Worker is asked...
    expect(screen.queryByText('Synthetic township')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(legends()).toBe(before + 1);
    });
    // ...nor after it refused; and the list is read again.
    await waitFor(() => {
      expect(lists()).toBe(2);
    });
    expect(screen.queryByText('Synthetic township')).not.toBeInTheDocument();
  });

  // F-247-2-R9-03: a clicked shape's details go with its layer, not kept for when it is back.
  it('forgets a clicked shape’s details when its layer is switched off', async () => {
    const lines: MapLayerView = {
      ...pictures,
      id: LINES,
      name: 'Synthetic agreements',
      kind: 'arcgis_features',
      url: SERVICE,
      colourField: 'STATUS',
      colours: [['Active', '#e6194b']],
    };
    mockApi({ [LIST]: listOf(lines) });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await userEvent.click(await screen.findByRole('button', { name: 'More layers (1)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Click a shape' }));
    expect(await screen.findByRole('region', { name: 'Map layer details' })).toBeInTheDocument();

    const panel = screen.getByRole('region', { name: 'Map layers' });
    const layer = within(panel).getByRole('switch', { name: /Synthetic agreements/ });
    await userEvent.click(layer);
    expect(screen.queryByRole('region', { name: 'Map layer details' })).not.toBeInTheDocument();
    await userEvent.click(layer);
    expect(layer).toBeChecked();
    expect(screen.queryByRole('region', { name: 'Map layer details' })).not.toBeInTheDocument();
  });

  it('starts on the provinces where oil and gas is produced, coast to coast', () => {
    const [west, south, east, north] = CANADA;
    const places = {
      'Fort McMurray': [-111.38, 56.73],
      'Fort St. John': [-120.85, 56.25],
      Estevan: [-102.99, 49.14],
      Vancouver: [-123.12, 49.28],
      "St. John's": [-52.71, 47.56],
      'Point Pelee': [-82.51, 41.91],
      Inuvik: [-133.72, 68.36],
    } as const;
    for (const [name, [lng, lat]] of Object.entries(places)) {
      expect({ name, inside: lng >= west && lng <= east && lat >= south && lat <= north }).toEqual({
        name,
        inside: true,
      });
    }
  });

  it('says what is wrong when there is no Mapbox token, or Mapbox refuses it', async () => {
    mockApi({ [LIST]: listOf() });
    const { unmount } = render(<FullPageMap session={SESSION} mapbox={{ status: 'missing' }} />);
    expect(screen.getByText(/The map is not set up yet/)).toBeInTheDocument();
    unmount();

    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    (await screen.findByRole('button', { name: 'Refuse the token' })).click();
    expect(await screen.findByText(/Mapbox refused the token/)).toBeInTheDocument();
  });
});

// F-440: the legend on the left, what is selected on the right; first docked columns (part 2,
// direction A), then boxes over the map (drawn again beside the map's anchor).
describe('the map’s legend and details boxes (F-440)', () => {
  /** A screen of this width, as matchMedia answers it. */
  function screenOf(width: number) {
    vi.stubGlobal('matchMedia', (query: string) => {
      const min = /min-width: (\d+)px/.exec(query);
      const max = /max-width: (\d+)px/.exec(query);
      const matches =
        (min ? width >= Number(min[1]) : true) && (max ? width <= Number(max[1]) : true);
      return {
        matches,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
    });
  }

  /** The map page in the frame's content, and a grid square picked (it asks the province). */
  async function pickASquare() {
    mockApi({ [LIST]: listOf(), ...noLegend });
    render(
      <main id="main" tabIndex={-1}>
        <FullPageMap session={SESSION} mapbox={MAPBOX} />
      </main>,
    );
    await screen.findByText('Stand-in map: map, 0 pins');
    await userEvent.click(screen.getByRole('button', { name: 'Zoom in close' }));
    await userEvent.click(screen.getByRole('button', { name: 'Click an empty place' }));
    return screen.findByRole('dialog', { name: 'Land location' });
  }

  const details = () => screen.getByRole('button', { name: 'Details' });

  it('has no details column with nothing selected, then docks what is picked on the right', async () => {
    screenOf(1440);
    mockApi({ [LIST]: listOf(), ...noLegend });
    const { unmount } = render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await screen.findByText('Stand-in map: map, 0 pins');
    expect(details()).toBeDisabled();
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();

    const panel = await pickASquare();
    expect(panel.parentElement).toHaveClass('w-details');
    expect(panel).not.toHaveClass('absolute');
    expect(details()).toBeEnabled();
    expect(details()).toHaveAttribute('aria-pressed', 'true');
    // Both columns at once, where they fit beside the map.
    expect(screen.getByRole('complementary', { name: 'Layers' })).toBeVisible();
  });

  it('hides and shows the details, by its button and by "]", and folds the legend with "["', async () => {
    screenOf(1440);
    await pickASquare();
    await userEvent.click(details());
    expect(screen.queryByRole('dialog', { name: 'Land location' })).toBeNull();
    expect(details()).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(details());
    expect(screen.getByRole('dialog', { name: 'Land location' })).toBeVisible();

    await userEvent.click(document.body);
    await userEvent.keyboard(']');
    expect(screen.queryByRole('dialog', { name: 'Land location' })).toBeNull();
    await userEvent.keyboard(']');
    expect(screen.getByRole('dialog', { name: 'Land location' })).toBeVisible();
    await userEvent.keyboard('[[');
    expect(screen.queryByRole('complementary', { name: 'Layers' })).toBeNull();
    await userEvent.keyboard('[[');
    expect(screen.getByRole('complementary', { name: 'Layers' })).toBeVisible();

    // Not while typing, and not with the single-key shortcuts off.
    const operator = screen.getByRole('combobox', { name: /operator/i });
    await userEvent.type(operator, '[[');
    expect(screen.getByRole('complementary', { name: 'Layers' })).toBeVisible();
    await userEvent.click(document.body);
    setLetterKeys(false);
    await userEvent.keyboard('[[');
    expect(screen.getByRole('complementary', { name: 'Layers' })).toBeVisible();
    setLetterKeys(true);
  });

  it('gives the keyboard to the page when the details close', async () => {
    screenOf(1440);
    const panel = await pickASquare();
    await userEvent.click(within(panel).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('main'));
    expect(details()).toBeDisabled();
  });

  it('closes the details with Esc from the map, the keyboard then on the page', async () => {
    screenOf(1440);
    await pickASquare();
    await userEvent.click(document.body);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Land location' })).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('main'));
  });

  // F-440-2-R1-03: a click on the thing shows its details again, the same thing too.
  it('shows the details again on a second click of the same thing', async () => {
    screenOf(1440);
    mockApi({ [LIST]: listOf(), ...noLegend });
    render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await screen.findByText('Stand-in map: map, 0 pins');
    await userEvent.click(screen.getByRole('button', { name: 'Click a parcel' }));
    expect(details()).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(details());
    expect(details()).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Click a parcel' }));
    expect(details()).toHaveAttribute('aria-pressed', 'true');
  });

  // F-440, drawn again beside the map's anchor: one bar across the top with the tools in its
  // middle, the legend and the details in boxes over the map.
  it('draws its tools in the frame’s top bar where the frame offers it, and in its own row elsewhere', async () => {
    screenOf(1440);
    mockApi({ [LIST]: listOf(), ...noLegend });
    const bar = document.createElement('div');
    document.body.append(bar);
    const { unmount } = render(
      <FrameTools value={bar}>
        <FullPageMap session={SESSION} mapbox={MAPBOX} />
      </FrameTools>,
    );
    await screen.findByText('Stand-in map: map, 0 pins');
    const tools = screen.getByRole('toolbar', { name: 'Map tools' });
    expect(bar).toContainElement(tools);
    expect(within(tools).getByRole('button', { name: 'Layers' })).toBeInTheDocument();
    expect(within(tools).getByRole('button', { name: 'Details' })).toBeInTheDocument();
    unmount();
    bar.remove();

    const page = render(<FullPageMap session={SESSION} mapbox={MAPBOX} />);
    await screen.findByText('Stand-in map: map, 0 pins');
    expect(page.container).toContainElement(screen.getByRole('toolbar', { name: 'Map tools' }));
  });

  it('keeps the legend and the details in boxes over the map, clear of its zoom buttons', async () => {
    screenOf(1440);
    const panel = await pickASquare();
    const legend = screen.getByRole('complementary', { name: 'Layers' });
    expect(legend).toHaveClass('absolute', 'left-3', 'rounded-floating', 'shadow-md');
    expect(panel.parentElement).toHaveClass('rounded-floating', 'shadow-md');
    expect(panel.parentElement?.parentElement).toHaveClass('absolute', 'right-3');
    // The zoom buttons move left by the details box's width while it shows (base.css).
    const map = document.querySelector<HTMLElement>('.map-page');
    expect(map?.style.getPropertyValue('--map-right-inset')).toContain('--spacing-details');
    await userEvent.click(details());
    expect(map?.style.getPropertyValue('--map-right-inset')).toBe('0px');
  });

  it('floats the details over the map on a phone', async () => {
    screenOf(390);
    const panel = await pickASquare();
    expect(panel).toHaveClass('absolute');
    expect(screen.queryByRole('button', { name: 'Details' })).toBeNull();
  });

  // F-440-2-D1-02: where both columns and a map do not fit, the one opened last stays.
  it('keeps one column at a time where both do not fit, on a resize too', async () => {
    screenOf(1100);
    let width = 900;
    let report: (() => void) | null = null;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          report = callback;
        }
        observe() {
          report?.();
        }
        disconnect() {
          return undefined;
        }
      },
    );
    const clientWidth = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(() => width);
    try {
      await pickASquare();
      const layers = () => screen.queryByRole('complementary', { name: 'Layers' });
      // The details were opened last: the legend makes way.
      expect(layers()).toBeNull();
      expect(screen.getByRole('button', { name: 'Layers' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      // The legend asked for: the details make way, their selection kept.
      await userEvent.click(screen.getByRole('button', { name: 'Layers' }));
      expect(layers()).toBeVisible();
      expect(screen.queryByRole('dialog', { name: 'Land location' })).toBeNull();
      expect(details()).toHaveAttribute('aria-pressed', 'false');
      // Wider, both fit.
      width = 1400;
      act(() => {
        report?.();
      });
      expect(layers()).toBeVisible();
      expect(screen.getByRole('dialog', { name: 'Land location' })).toBeVisible();
      // Each box sits 12 px from the map's edge: 272 + 320 + 24 + 352 px of map is the least
      // (F-440-3-R1-03).
      width = 968;
      act(() => {
        report?.();
      });
      expect(screen.getByRole('dialog', { name: 'Land location' })).toBeVisible();
      width = 960;
      act(() => {
        report?.();
      });
      expect(layers()).toBeVisible();
      expect(screen.queryByRole('dialog', { name: 'Land location' })).toBeNull();
      // Narrower again: the one opened last, the legend, stays.
      width = 900;
      act(() => {
        report?.();
      });
      expect(layers()).toBeVisible();
      expect(screen.queryByRole('dialog', { name: 'Land location' })).toBeNull();
    } finally {
      clientWidth.mockRestore();
    }
  });
});
