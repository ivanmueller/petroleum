// The land sales answer, in the shape of the Worker's `GET /land-sales` (close in, a box) and
// `GET /land-sales/dots` (far out, every parcel) as the workspace's contract gives them
// (docs/contracts/map-workspace.md, section 3; `landSalesAnswer` in apps/api/src/land-sales.ts and
// `LandSaleParcelRow` in apps/api/src/land-sales-db.ts). The app does not import the Worker's
// code, so the shape is written again here, with only the fields the workspace reads. Money is a
// string exact to the cent, in Canadian dollars, never parsed here. A layer reads one source, the
// made-up records or the route, never both.

import type { Box } from '../wells/answer';

export interface LandSalesSourceMeta {
  name: string;
  /** When the load was written (an ISO time), or null when nothing is loaded. */
  loadedAt: string | null;
  /** The first and the newest sale loaded (`YYYY-MM-DD`), or null. */
  firstSale: string | null;
  lastSale: string | null;
  area: Box | null;
}

export interface LandSaleParcel {
  id: string;
  saleDate: string;
  contractNo: string;
  hectares: string | null;
  land: string;
  /** Its shape placed on the grid by its land, not drawn by the publisher. */
  inexact: boolean;
  /** The result as published; null until the sale has results. */
  status: string | null;
  bonus: string | null;
  dollarsPerHectare: string | null;
  buyers: string | null;
  /** A GeoJSON MultiPolygon's coordinates; `[]` from the dots. */
  shape: [number, number][][][];
  /** Where its dot goes, the middle of its box: from the dots only. */
  centre?: [number, number];
}

export interface LandSalesAnswer {
  source: LandSalesSourceMeta;
  truncated: boolean;
  documents: unknown;
  parcels: LandSaleParcel[];
}

/** The most parcels one answer holds (the Worker's LAND_SALES_MAX). */
export const LAND_SALES_MAX = 50_000;

export interface LandSalesSource {
  /** Says on screen that the records are made up. */
  readonly madeUp: boolean;
  /** Close in: the parcels whose shape meets the box, with their shapes. */
  inBox(box: Box, signal: AbortSignal): Promise<LandSalesAnswer>;
  /** Far out: every parcel as a dot, with no shape. */
  dots(signal: AbortSignal): Promise<LandSalesAnswer>;
}
