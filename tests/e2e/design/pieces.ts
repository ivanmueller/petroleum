import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The pieces the design loop draws (F-453), one at a time and each inside its whole page (the
 * owner, 2026-12-04). A piece names its page in the fixture view, what shows the page has loaded
 * (never a fixed wait), what marks the piece, and its anchor picture: the picture agreed with the
 * owner that the piece is drawn beside (`docs/DESIGN_REFERENCES.md`, "The look").
 */
export interface Piece {
  name: string;
  path: string;
  /** The page is drawn at this size: the anchor picture's own, so the two can be set side by side. */
  viewport: { width: number; height: number };
  /** Under `docs/design/references/`. */
  anchor: string;
  /** The page shows a map: without a Mapbox token it shows the app's "not set up" notice. */
  map: boolean;
  ready: (page: Page) => Promise<void>;
  /** What is measured and cut out; the whole page when absent. Must match exactly one element. */
  piece?: (page: Page) => Locator;
}

const NOT_SET_UP = 'The map is not set up yet';

const mapReady = async (page: Page): Promise<void> => {
  const legend = page.getByRole('complementary', { name: 'Layers' });
  await expect(page.getByText(NOT_SET_UP).or(legend).first()).toBeVisible({ timeout: 20_000 });
};

export const PIECES: Piece[] = [
  {
    name: 'map-frame',
    path: '/map',
    viewport: { width: 1536, height: 1082 },
    anchor: 'felt/whole-map-screen-with-legend-panel-and-table.jpg',
    map: true,
    ready: mapReady,
  },
  {
    name: 'map-legend',
    path: '/map',
    viewport: { width: 1536, height: 1082 },
    anchor: 'felt/legend-over-the-map.jpg',
    map: true,
    ready: mapReady,
    piece: (page) => page.getByRole('complementary', { name: 'Layers' }),
  },
];

export const noMapNotice = (page: Page): Locator => page.getByText(NOT_SET_UP);
