// A square of the pipelines, in the shape of the Worker's `GET /pipelines/{z}/{x}/{y}` as the
// workspace's contract gives it (docs/contracts/map-workspace.md, section 3; `PipelineSquareAnswer`
// in apps/api/src/petro-pipelines.ts). The app does not import the Worker's code, so the shape is
// written again here, with only the fields the workspace reads. A layer reads one source, the
// made-up records or the route, never both.

import type { PipelineLevel, Tile } from '@grain/domain';

import type { Box } from '../wells/answer';

/** The load a square was answered from: its date is the layer's date. */
export interface PipelineLoad {
  /** When the load was written (an ISO time). */
  loadedAt: string;
  /** The date of the publisher's file (`YYYY-MM-DD`), or null. */
  fileDate: string | null;
  area: Box;
  segments: number;
}

/**
 * One segment: its row id, its licence and line ("X1234-1"), indexes into the answer's lists of
 * statuses, substances and companies (-1 for none), its outside diameter in millimetres, and its
 * line as points in hundred-thousandths of a degree with where each new part starts.
 */
export type PipelineTuple = [
  id: number,
  line: string,
  status: number,
  substance: number,
  licensee: number,
  diameterMm: number | null,
  path: number[],
  breaks: number[],
];

export interface PipelineSquareAnswer {
  load: PipelineLoad | null;
  level: PipelineLevel;
  truncated: boolean;
  statuses: (string | null)[];
  substances: (string | null)[];
  companies: { code: string | null; name: string | null }[];
  lines: PipelineTuple[];
}

/** The most segments one square answers with (the Worker's PIPELINE_SQUARE_MAX). */
export const PIPELINE_SQUARE_MAX = 20_000;

export interface PipelinesSource {
  /** Says on screen that the records are made up. */
  readonly madeUp: boolean;
  square(tile: Tile, level: PipelineLevel, signal: AbortSignal): Promise<PipelineSquareAnswer>;
}
